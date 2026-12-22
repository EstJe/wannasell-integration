// Готовые функции для интерфейса интеграции. Не требуют браузерного хранилища,
// ключа API или библиотек. Запросы к wannasell отправляет сервер интеграции.

// Передайте загруженные инвентари в порядке добавления аккаунтов.
// Вызывайте после каждого ответа, удаления или повтора. Ни фильтр на экране,
// ни скорость загрузки отдельных аккаунтов не должны менять приоритет.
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

// У продажи и вывода независимые ключи. Если связь оборвалась, повтор
// с теми же данными продолжает прежнюю операцию даже после закрытия окна.
// После успеха, предупреждения или окончательного отказа начинаем новую.
function createIdempotentAction(api, operation, finalErrors = []) {
  let pending;
  return async function submit(body) {
    const signature = JSON.stringify(body);
    if (pending?.signature !== signature) pending = { signature, key: crypto.randomUUID() };
    const attempt = pending;
    const headers = { 'Idempotency-Key': attempt.key };
    try {
      const result = await api(operation, { headers, body });
      // Поздний ответ не должен сбросить ключ уже изменённой заявки.
      if (pending === attempt) pending = undefined;
      return result;
    } catch (issue) {
      if (pending === attempt && (issue.warn || finalErrors.includes(issue.error?.code))) pending = undefined;
      throw issue;
    }
  };
}

// Ключ создаётся один раз на действие до первой отправки. Любой повтор
// проходит через ту же очередь и отправляет тот же запрос с тем же ключом.
// Не повторяем предупреждения, отказ доступа и конфликт разных данных.
// Если попытки закончились, сохраните исходный запрос для ручной проверки.
async function sendWithRetry(
  send,
  request,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  const key = request.headers['Idempotency-Key'];
  for (let attempt = 0; ; attempt++) {
    let reply;
    try {
      reply = await send(request);
    } catch (error) {
      // В браузере fetch сообщает о потере соединения через TypeError.
      if (!key || !(error instanceof TypeError) || attempt >= 2) throw error;
      await wait(500 * (attempt + 1));
      continue;
    }
    const busy = reply.status === 409 && reply.body.error?.code === 'request_in_progress';
    const limited = reply.status === 429;
    if (attempt >= 2 || !(limited || (key && busy))) return reply;
    await wait(limited ? 1000 : 500 * (attempt + 1));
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
