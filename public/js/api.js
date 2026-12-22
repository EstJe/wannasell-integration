const userRateLimit = {"requests":5,"seconds":1};

// Отдельная очередь на пользователя. Ограничиваем число стартов запросов,
// долгий ответ не блокирует остальные запросы в пределах лимита.
function requestQueue({ requests, seconds }) {
  const starts = [],
    pending = [];
  function flush() {
    while (pending.length) {
      const now = Date.now();
      while (starts.length && starts[0] <= now - seconds * 1000) starts.shift();
      if (starts.length === requests) {
        setTimeout(flush, starts[0] + seconds * 1000 - now + 1);
        return;
      }
      const { send, resolve } = pending.shift();
      resolve(Promise.resolve().then(send));
      starts.push(Date.now());
    }
  }
  return (send) =>
    new Promise((resolve) => {
      pending.push({ send, resolve });
      if (pending.length === 1) flush();
    });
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
  return async function api(id, { headers = {}, params, query, body, signal, onEvent } = {}) {
    const request = structuredClone({ headers, params, query, body });
    const reply = await sendWithRetry(
      (command) => enqueue(() => sendRequest(id, command, signal, onEvent)),
      request,
    );
    if (reply.status >= 400) throw reply.body;
    return reply.body;
  };
}
