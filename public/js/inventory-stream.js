// В ссылке Steam указан 32-битный номер аккаунта. Складывайте числа как
// BigInt, иначе обычный Number может округлить 64-битный идентификатор.
function steamIdFromLink(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const partners = url.searchParams.getAll('partner');
  if (
    url.origin !== 'https://steamcommunity.com' ||
    url.pathname !== '/tradeoffer/new/' ||
    partners.length !== 1 ||
    !/^[1-9]\d{0,9}$/.test(partners[0]) ||
    Number(partners[0]) > 4294967295
  )
    return null;
  return String(76561197960265728n + BigInt(partners[0]));
}

// Передайте response.body из fetch, массив отправленных ссылок и обработчик
// одной строки. Второй аргумент обработчика — номер ссылки в исходном массиве.
// После обрыва оставьте готовые аккаунты на экране и повторите только пропущенные.
async function readInventoryStream(body, tradeLinks, onEvent) {
  const interrupted = () =>
    Object.assign(new Error('Inventory stream interrupted.'), { code: 'inventory_stream_interrupted' });
  const invalid = () =>
    Object.assign(new Error('Invalid inventory stream.'), { code: 'invalid_inventory_stream' });
  if (!body) throw interrupted();
  if (!Array.isArray(tradeLinks) || !tradeLinks.length) throw invalid();
  const pending = new Map(tradeLinks.map((link, index) => [steamIdFromLink(link), index]));
  if (pending.has(null) || pending.size !== tradeLinks.length) throw invalid();

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let rest = '';
  let completed = false;
  let ended = false;

  async function processLine(line) {
    if (!line.trim()) return;
    if (completed) throw invalid();
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      throw invalid();
    }

    // У каждой входной ссылки ровно один результат, даже если аккаунт
    // недоступен. Из полученного ID определяем позицию ссылки в этом запросе.
    const { type, account, inventory, error } = event ?? {};
    if (type === 'completed') {
      if (account !== null || inventory !== null || error !== null) throw invalid();
      if (pending.size) throw interrupted();
      completed = true;
      return onEvent(event);
    }
    const index = pending.get(account?.steam_id);
    if (index === undefined) throw invalid();
    if (type === 'inventory') {
      if (!Array.isArray(inventory?.items) || error !== null) throw invalid();
    } else if (type === 'failed') {
      if (inventory !== null || typeof error?.code !== 'string' || typeof error.message !== 'string')
        throw invalid();
    } else {
      throw invalid();
    }
    pending.delete(account.steam_id);
    await onEvent(event, index);
  }

  try {
    while (!ended) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        throw interrupted();
      }
      ended = chunk.done;
      // Граница сетевого пакета может пройти даже посередине буквы.
      // Декодер сохраняет неполные символы, rest — последнюю неполную строку.
      try {
        rest += decoder.decode(chunk.value, { stream: !ended });
      } catch {
        throw ended ? interrupted() : invalid();
      }
      const lines = rest.split('\n');
      rest = ended ? '' : lines.pop();
      for (const line of lines) await processLine(line);
    }
    if (!completed) throw interrupted();
  } finally {
    if (!ended) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
