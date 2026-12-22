import { readFileSync } from 'node:fs';

// Таблица собрана из того же OpenAPI, что и документация. Путь и метод
// определяются на сервере. Браузер не может указать произвольный адрес.
const routes = JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'));

function segment(id) {
  if (typeof id !== 'string' || !id || id === '.' || id === '..') throw new RangeError();
  return encodeURIComponent(id);
}

export function createClient({ baseUrl, key, userId, displayName }) {
  const base = new URL(baseUrl);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
  if (
    (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    throw new Error('Проверьте WANNASELL_API_URL. Для удалённого API требуется HTTPS.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  function call(id, { params = {}, query = {}, body, idempotencyKey, signal } = {}) {
    const route = routes[id];
    const path = route.path
      .slice(1)
      .replace(/\{(\w+)\}/g, (_, name) => segment(name === 'user_id' ? userId : params[name]));
    const url = new URL(path, base);
    // В потоке инвентаря каждую ссылку передаём отдельным параметром
    // одного GET. Сервер может вернуть аккаунты в любом порядке.
    for (const name of route.query) {
      if (!Object.hasOwn(query, name)) continue;
      for (const value of [query[name]].flat()) url.searchParams.append(name, value);
    }
    const headers = { Authorization: 'Bearer ' + key };
    if (route.idempotent) {
      if (!idempotencyKey) throw new RangeError();
      headers['Idempotency-Key'] = idempotencyKey;
    }
    if (route.body) headers['Content-Type'] = 'application/json';
    return fetch(url, {
      method: route.method,
      headers,
      signal,
      redirect: 'error',
      body: route.body ? JSON.stringify(body) : undefined,
    });
  }

  // Идентификатор берём из настроек локального пользователя. В сервисе
  // с несколькими аккаунтами здесь должен быть ID из проверенной сессии.
  function registerUser(signal) {
    const body = { user_id: userId };
    if (displayName) body.display_name = displayName;
    return call('registerUser', { body, signal });
  }

  function userRequest(id, options) {
    if (!Object.hasOwn(routes, id) || !routes[id].user) throw new RangeError();
    return call(id, options);
  }

  // Административные методы доступны только серверному коду.
  // Они возвращают обычный Response, включая код статуса и тело ошибки.
  function blockUser() {
    return call('blockUser');
  }
  function activateUser() {
    return call('activateUser');
  }
  function listIntegrationUsers(hasSales) {
    const query = hasSales === undefined ? {} : { has_sales: hasSales };
    return call('listIntegrationUsers', { query });
  }
  function getIntegrationStats(query = {}) {
    return call('getIntegrationStats', { query });
  }
  function getIntegrationUserStats(query = {}) {
    return call('getIntegrationUserStats', { query });
  }
  function getIntegrationRewards(query = {}) {
    return call('getIntegrationRewards', { query });
  }
  return {
    registerUser,
    userRequest,
    blockUser,
    activateUser,
    listIntegrationUsers,
    getIntegrationStats,
    getIntegrationUserStats,
    getIntegrationRewards,
  };
}
