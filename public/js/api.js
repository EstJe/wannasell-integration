const userRateLimit = {"requests":5,"seconds":1};

// Лимит относится к числу стартов за скользящее окно. Долгий ответ не
// блокирует следующие запросы, а действия пользователя опережают фоновый опрос.
function requestQueue({ requests, seconds }) {
  const starts = [], pending = [];
  let timer;
  function flush() {
    timer = undefined;
    while (pending.length) {
      const now = Date.now();
      while (starts.length && starts[0] <= now - seconds * 1000) starts.shift();
      if (starts.length === requests) {
        timer = setTimeout(flush, starts[0] + seconds * 1000 - now + 1);
        return;
      }
      const index = pending.findIndex((job) => !job.priority.background);
      const [job] = pending.splice(index < 0 ? 0 : index, 1);
      job.priority.queued = false;
      job.priority.started = true;
      job.signal?.removeEventListener('abort', job.cancel);
      starts.push(now);
      job.resolve(Promise.resolve().then(job.send));
    }
  }
  return (send, { signal, background, priority = { background } } = {}) => new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const job = { send, resolve, signal, priority };
    job.cancel = () => {
      const index = pending.indexOf(job);
      if (index < 0) return;
      pending.splice(index, 1);
      priority.queued = false;
      reject(signal.reason);
      if (!pending.length) {
        clearTimeout(timer);
        timer = undefined;
      }
    };
    signal?.addEventListener('abort', job.cancel, { once: true });
    priority.queued = true;
    pending.push(job);
    if (timer === undefined) flush();
  });
}

// При 429 смена экрана отменяет и паузу до следующей попытки.
function requestDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

// Один экземпляр на текущего пользователя. В памяти храним только ответы
// справочников и списков. Трейд-ссылки, инвентари и команды сюда не попадают.
function withReadCache(dispatch) {
  const seconds = {
    getProfile: 300, getSaleTerms: 60, listPrices: 60, getWithdrawalMethods: 300,
    getWallet: 10, listDeals: 15, listWithdrawals: 15,
    getDeal: 0, getWithdrawal: 0, getIntegrationStats: 0, getIntegrationUserStats: 0,
    getIntegrationRewards: 0, listIntegrationUsers: 0,
  };
  const writes = {
    createDeal: ['getWallet', 'listDeals', 'getDeal', 'getProfile'],
    finishDeal: ['getWallet', 'listDeals', 'getDeal', 'getProfile'],
    createWithdrawal: ['getWallet', 'listWithdrawals', 'getWithdrawal', 'getProfile'],
    cancelWithdrawal: ['getWallet', 'listWithdrawals', 'getWithdrawal', 'getProfile'],
    blockUser: ['getProfile'], activateUser: ['getProfile'],
  };
  const cache = new Map(), pending = new Map();
  const generations = new Map();
  const shared = new Set(['getProfile', 'getSaleTerms', 'listPrices', 'getWithdrawalMethods', 'getWallet']);
  const changes = new EventTarget();
  function keyOf(id, { params = {}, query = {}, headers = {} } = {}) {
    return JSON.stringify([id, params, query, headers], (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
        : value);
  }

  function invalidate(ids) {
    for (const id of ids) generations.set(id, (generations.get(id) || 0) + 1);
    for (const [key, entry] of cache) if (ids.includes(entry.id)) cache.delete(key);
    // Уже начатый GET не должен вернуть на экран состояние до записи.
    for (const [key, flight] of pending) {
      if (!ids.includes(flight.id)) continue;
      if (flight.priority.queued) flight.generation = generations.get(flight.id);
      else pending.delete(key);
    }
    for (const id of ids) changes.dispatchEvent(new Event(id));
  }

  // Общие данные после отправки дочитываем в кэш даже между экранами.
  // Ушедший подписчик получает AbortError и больше не обновляет свой интерфейс.
  // Неначатое чтение и обязательная проверка перед подтверждением отменяются.
  function observe(flight, signal) {
    flight.readers++;
    let active = true;
    function release() {
      if (!active) return;
      active = false;
      flight.readers--;
    }
    if (!signal) {
      flight.promise.then(release, release);
      return flight.promise;
    }
    return new Promise((resolve, reject) => {
      function cancel() {
        if (!active) return;
        release();
        reject(signal.reason);
        if (!flight.readers && (!flight.keepAlive || flight.priority.queued)) flight.controller.abort();
      }
      if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, { once: true });
      flight.promise.then(value => {
        if (active) resolve(value);
        release();
        signal.removeEventListener('abort', cancel);
      }, issue => {
        if (active) reject(issue);
        release();
        signal.removeEventListener('abort', cancel);
      });
    });
  }

  function api(id, options = {}) {
    if (!Object.hasOwn(seconds, id)) {
      if (!Object.hasOwn(writes, id)) return dispatch(id, options);
      // Даже при потере ответа сервер мог принять команду. Её нельзя отменять
      // при переходе между экранами или объединять с другой отправкой.
      return dispatch(id, { ...options, signal: undefined }).finally(() => invalidate(writes[id]));
    }
    const { signal, background = false, fresh = false } = options;
    if (signal?.aborted) return Promise.reject(signal.reason);
    const key = keyOf(id, options);
    const existing = pending.get(key);
    // fresh должен прочитать состояние после клика. Старый запрос можно
    // подхватить только пока очередь ещё не отправила его на сервер.
    if (existing && !existing.controller.signal.aborted && (!fresh || existing.priority.queued)) {
      if (!background) existing.priority.background = false;
      if (fresh) existing.keepAlive = false;
      return observe(existing, signal);
    }
    const saved = cache.get(key);
    if (!fresh && saved && saved.until > Date.now()) return Promise.resolve(saved.value);

    const controller = new AbortController();
    const priority = { background };
    const flight = { id, controller, priority, readers: 0,
      keepAlive: shared.has(id) && !fresh, generation: generations.get(id) || 0 };
    if (existing) existing.replacement = flight;
    pending.set(key, flight);
    const request = { ...options, signal: controller.signal, priority };
    function receive(value, failed = false) {
      controller.signal.throwIfAborted();
      if (flight.generation !== (generations.get(id) || 0)) {
        // Если все ушли, просто отбрасываем ответ до записи. Новое чтение
        // нужно только оставшимся подписчикам, а не для прогрева пустого экрана.
        if (!flight.readers) return value;
        return api(id, { ...options, signal: undefined, fresh: false });
      }
      // Старый ответ не попадает ни в кэш, ни в подписчика после нового чтения.
      if (flight.replacement) return flight.replacement.promise;
      if (failed) throw value;
      if (seconds[id]) {
        cache.delete(key);
        cache.set(key, { id, value, until: Date.now() + seconds[id] * 1000 });
        // Ограничиваем память при долгой прокрутке страниц истории.
        if (cache.size > 32) cache.delete(cache.keys().next().value);
      }
      return value;
    }
    flight.promise = dispatch(id, request).then(receive, issue => receive(issue, true)).finally(() => {
      if (pending.get(key) === flight) pending.delete(key);
    });
    return observe(flight, signal);
  }
  // Для мгновенной отрисовки берём и устаревшие данные. Обычный вызов api()
  // проверяет срок, а fresh нужен для проверки перед подтверждением операции.
  api.peek = (id, options) => cache.get(keyOf(id, options))?.value;
  api.remaining = (id, options) => Math.max(0, (cache.get(keyOf(id, options))?.until ?? 0) - Date.now());
  api.onInvalidate = (id, signal, refresh) => changes.addEventListener(id, refresh, { signal });
  return api;
}

// Браузер передаёт серверу имя операции и данные формы. Ключ интеграции
// и ID пользователя остаются на сервере. Трейд-ссылки не попадают в URL браузера.
async function sendRequest(id, request, signal, onEvent) {
  const response = await fetch('/api/' + id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...request.headers },
    body: JSON.stringify({ params: request.params, query: request.query, body: request.body }),
    signal,
  });
  const status = response.status;
  if (id === 'getInventory' && status === 200) {
    await readInventoryStream(response.body, request.query.trade_link, onEvent);
    return { status, body: null };
  }
  return { status, body: await response.json() };
}

// Обработчик onEvent получает аккаунты по мере загрузки. У обычных методов
// результатом будет готовый объект. Ошибки и предупреждения обрабатывает экран.
function createApi() {
  const enqueue = requestQueue(userRateLimit);
  return withReadCache(async (id, { headers = {}, params, query, body, signal, onEvent, background, priority = { background } } = {}) => {
    const request = structuredClone({ headers, params, query, body });
    const reply = await sendWithRetry(
      (command) => enqueue(() => sendRequest(id, command, signal, onEvent), { signal, priority }),
      request,
      (ms) => requestDelay(ms, signal),
    );
    if (reply.status >= 400) throw reply.body;
    return reply.body;
  });
}
