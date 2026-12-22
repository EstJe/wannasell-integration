// Готовые функции для интерфейса интеграции. Работают и без браузерного хранилища,
// ключа API или библиотек. Запросы к wannasell отправляет сервер интеграции.

// Передайте загруженные инвентари в порядке добавления аккаунтов.
// Передавайте только аккаунты, участвующие в продаже, сохраняя порядок
// добавления. Поиск по предметам не меняет лимит или состав аккаунтов.
function allocateInventory(entries) {
  const limits = new Map();
  const accounts = new Map();
  for (const entry of entries) {
    const { inventory } = entry;
    if (!inventory || accounts.has(inventory.account.steam_id)) continue;
    accounts.set(inventory.account.steam_id, entry);
    for (const item of inventory.items) {
      // Если ответы пришли до и после изменения лимита, берём меньший.
      // Актуальные условия сервис ещё раз проверит перед созданием продажи.
      const key = item.market_hash_name;
      limits.set(key, Math.min(limits.get(key) ?? Infinity, item.purchase_limit_count));
    }
  }

  const rows = [];
  for (const { trade_link, inventory } of accounts.values()) {
    const { account } = inventory;
    const seen = new Set();
    for (const { assets, purchase_limit_count, ...item } of inventory.items) {
      const key = item.market_hash_name;
      for (const group of ['ineligible', 'eligible']) {
        for (const asset_id of assets[group]) {
          if (seen.has(asset_id)) continue;
          seen.add(asset_id);
          const remaining = limits.get(key);
          const available = group === 'eligible' && item.price > 0 && remaining > 0;
          if (available) limits.set(key, remaining - 1);
          rows.push({ trade_link, account, ...item, asset_id, available });
        }
      }
    }
  }
  return rows;
}

// Передаём одну строку на копию. Согласованная цена нужна серверу,
// чтобы предупредить пользователя, если оценка с тех пор изменилась.
function buildSaleRequest(selectedRows) {
  const owners = new Map();
  for (const { available, account, trade_link, asset_id, price } of selectedRows) {
    if (!available) continue;
    if (!owners.has(account.steam_id)) owners.set(account.steam_id, { trade_link, items: new Map() });
    const { items } = owners.get(account.steam_id);
    if (!items.has(asset_id)) items.set(asset_id, { asset_id, price });
  }
  return {
    accounts: Array.from(owners.values(), ({ trade_link, items }) => ({
      trade_link,
      items: [...items.values()],
    })),
  };
}

// Сервер присылает согласованный набор в warn.details.selection без секретных
// трейд-ссылок. Берём ссылки из исходного запроса. Для каждой копии проверяем,
// что она была выбрана на этом аккаунте и встречается только один раз.
function applyQuoteChanges(body, details) {
  const owners = new Map(body.accounts.map((account) => [steamIdFromLink(account.trade_link), account]));
  const accounts = [];
  let quantity = 0,
    value = 0;
  for (const { steam_id, items } of details.selection) {
    const owner = owners.get(steam_id);
    if (!owner) throw new Error('Unexpected seller account');
    owners.delete(steam_id);
    const original = new Set(owner.items.map(({ asset_id }) => asset_id));
    const selected = [];
    for (const { price, asset_ids } of items) {
      if (!Number.isSafeInteger(price) || price <= 0) throw new Error('Invalid price');
      for (const asset_id of asset_ids) {
        if (!original.delete(asset_id)) throw new Error('Unexpected asset');
        selected.push({ asset_id, price });
        quantity++;
        value += price;
      }
    }
    if (selected.length) accounts.push({ trade_link: owner.trade_link, items: selected });
  }
  if (
    !Number.isSafeInteger(value) ||
    quantity !== details.after.quantity ||
    value !== details.after.purchase_total_value
  ) {
    throw new Error('Inconsistent quote totals');
  }
  // Перед отправкой проверьте минимум и получите согласие на новую сумму.
  return { accounts };
}

// Все суммы целые. Комиссия прибавляется сверху, для кнопки «Всё»
// из доступного баланса сначала вычитается комиссия выбранной сети.
function withdrawalTotal(amount, fee) {
  const total = amount + fee;
  return Number.isSafeInteger(amount) &&
    amount > 0 &&
    Number.isSafeInteger(fee) &&
    fee >= 0 &&
    Number.isSafeInteger(total)
    ? total
    : null;
}

function withdrawalRequest({ currency, network }, address, amount) {
  return { currency, network, address: address.trim(), amount };
}

// В хранилище нет формы: только отпечаток, UUID, тип операции и время.
// Ключи API не имеют TTL: сервер хранит связь с операцией, в том числе после
// отмены вывода. Незавершённую попытку нельзя забывать только из-за её возраста.
const idempotentActionMemory = new WeakMap();
function createIdempotentAction(api, operation, finalErrors = [], options = {}) {
  let storage = options.storage;
  if (storage === undefined) {
    try { storage = sessionStorage; } catch { storage = null; }
  }
  const owner = storage || options;
  if (!idempotentActionMemory.has(owner)) idempotentActionMemory.set(owner, new Map());
  const attempts = idempotentActionMemory.get(owner);
  const anonymous = new Map();

  return async function submit(body) {
    // Снимок и ID фиксируются до первого await: изменение формы или пользователя
    // во время вычисления отпечатка не меняет уже подтверждённое действие.
    const snapshot = JSON.parse(JSON.stringify(body));
    const userId = typeof options.userId === 'function' ? options.userId() : options.userId;
    const signature = JSON.stringify(snapshot, (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature));
    const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const scoped = typeof userId === 'string' && userId.length > 0;
    const storageKey = scoped ? 'wannasell-attempt:' + encodeURIComponent(userId) + ':' + operation + ':' + fingerprint : fingerprint;
    const records = scoped ? attempts : anonymous;
    let attempt = records.get(storageKey);
    if (!records.has(storageKey) && scoped && storage) {
      try {
        const saved = JSON.parse(storage.getItem(storageKey));
        if (saved?.fingerprint === fingerprint && saved.operation === operation &&
            /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(saved.key) &&
            Number.isFinite(saved.createdAt) && saved.createdAt >= 0) {
          attempt = { fingerprint, key: saved.key, operation, createdAt: saved.createdAt };
        }
      } catch { /* Отказ доступа к storage не мешает повторам в текущей странице. */ }
    }
    if (!attempt) attempt = { fingerprint, key: crypto.randomUUID(), operation, createdAt: Date.now() };
    records.set(storageKey, attempt);
    if (scoped && storage) {
      try { storage.setItem(storageKey, JSON.stringify(attempt)); } catch {}
    }
    function complete() {
      // Поздний результат A не удаляет ни B, ни новую попытку с тем же телом.
      if (records.get(storageKey)?.key !== attempt.key) return;
      // null не даёт перечитать старый ключ, если storage отказал в удалении.
      records.set(storageKey, null);
      if (scoped && storage) {
        try {
          if (JSON.parse(storage.getItem(storageKey))?.key === attempt.key) storage.removeItem(storageKey);
          records.delete(storageKey);
        } catch {}
      } else records.delete(storageKey);
    }
    const headers = { 'Idempotency-Key': attempt.key };
    try {
      const result = await api(operation, { headers, body: snapshot });
      complete();
      return result;
    } catch (issue) {
      if (issue?.warn || finalErrors.includes(issue?.error?.code)) complete();
      else if (issue?.error?.code !== 'rate_limited') {
        // История с похожими суммой/адресом не доказывает результат этой команды.
        // Только явный повтор пользователя отправляет прежний ключ ещё раз.
        if (!issue || (typeof issue !== 'object' && typeof issue !== 'function')) issue = new Error(String(issue));
        else if (!Object.isExtensible(issue)) issue = Object.assign(new Error(issue.message || 'Operation result is unknown'), issue);
        issue.uncertain = true;
        issue.attempt = { ...attempt };
      }
      throw issue;
    }
  };
}

// Ключ создаётся один раз на действие до первой отправки. Любой повтор
// проходит через ту же очередь и отправляет тот же запрос с тем же ключом.
// Не повторяем неизвестный результат записи автоматически: потерянный ответ
// или request_in_progress требуют проверки статуса и решения пользователя.
// 429 явно сообщает, что лимит не позволил обработать запрос, поэтому для него
// допускаются два повтора с теми же данными и ключом.
async function sendWithRetry(
  send,
  request,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  for (let attempt = 0; ; attempt++) {
    const reply = await send(request);
    const limited = reply.status === 429;
    if (attempt >= 2 || !limited) return reply;
    await wait(1000);
  }
}

// В API message всегда на английском. Локализацию интерфейс выбирает по code.
function issueText({ code, message, details }) {
  const money = (n) => (n / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' USDT';
  if (code === 'below_minimum' && details)
    return 'Минимум для ' + details.network + ' — ' + money(details.minimum) + '.';
  if (code === 'min_deal_amount' && details)
    return 'Продажа от ' + money(details.minimum) + '. Выбрано на ' + money(details.actual) + '.';
  if (code === 'insufficient_balance' && details)
    return (
      'С учётом комиссии нужно ' + money(details.required) + '. Доступно ' + money(details.available) + '.'
    );
  if (code === 'too_many_accounts' && details) return 'Выберите до ' + details.maximum + ' аккаунтов.';
  return (
    {
      invalid_trade_link: 'Некорректная трейд-ссылка Steam',
      inventory_unavailable: 'Не удалось загрузить инвентарь. Проверьте доступ и повторите попытку.',
      own_trade_account: 'С этого аккаунта Steam нельзя продавать предметы.',
      inventory_timeout: 'Steam не ответил вовремя. Повторите загрузку аккаунта.',
      deal_unavailable: 'Не удалось создать продажу. Попробуйте позже.',
      open_deal_exists: 'У вас уже есть активная продажа.',
      quote_changed: 'Оценка изменилась. Проверьте сумму и состав продажи.',
      trades_pending: 'Не все трейды подтверждены.',
      trades_accepted: 'Принятые трейды будут учтены.',
      invalid_network: 'Выберите доступную валюту и сеть.',
      invalid_address: 'Проверьте адрес кошелька для выбранной сети.',
      cancellation_expired: 'Прошло пять минут. Отменить заявку уже нельзя.',
      withdrawal_not_cancelable: 'Вывод уже выполнен. Отменить его нельзя.',
      invalid_request: 'Проверьте параметры запроса.',
      forbidden: 'Нет доступа к операции.',
      not_found: 'Запись не найдена.',
      rate_limited: 'Слишком много запросов. Повторите через секунду.',
      service_unavailable: 'Сервис временно недоступен. Попробуйте позже.',
      request_in_progress: 'Запрос ещё выполняется. Проверьте историю операций.',
      idempotency_conflict: 'Ключ уже использован для другого запроса.',
    }[code] || message
  );
}
