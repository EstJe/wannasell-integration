import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from './server/operations.mjs';

const settings = fileURLToPath(new URL('./.env', import.meta.url));
if (existsSync(settings)) process.loadEnvFile(settings);

const key = process.env.WANNASELL_API_KEY?.trim();
const userId = process.env.WANNASELL_USER_ID?.trim();
const api = createClient({
  baseUrl: process.env.WANNASELL_API_URL || 'https://wannasell.ru/api/v1',
  key,
  userId,
  displayName: process.env.WANNASELL_DISPLAY_NAME,
});
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

function error(res, status, code, message) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: { code, message } }));
}

// Для вставки в Excel браузеру нужны пиксели изображения с того же домена.
// Принимаем только идентификатор предмета. Адрес CDN и размер заданы здесь,
// ключ интеграции, заголовки и cookie клиента на CDN не передаются.
async function steamThumbnail(res, id) {
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const response = await fetch('https://community.akamai.steamstatic.com/economy/image/' + id + '/120fx72f', {
    redirect: 'error',
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
  });
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!response.ok || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) {
    await response.body?.cancel();
    return error(res, 404, 'image_unavailable', 'Image unavailable.');
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'private, max-age=86400',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  await pipeline(Readable.fromWeb(response.body), res);
}

// Публикуем только файлы интерфейса. Файл .env и код сервера не раздаются.
async function serveFile(req, res) {
  const path = req.url === '/' ? '/index.html' : req.url;
  const thumbnail = /^\/assets\/steam\/([\w-]{1,2048})$/.exec(path);
  if (thumbnail && req.headers['sec-fetch-site'] !== 'cross-site') return steamThumbnail(res, thumbnail[1]);
  if (path !== '/index.html' && !/^\/(js|styles|assets)\/[\w-]+\.\w+$/.test(path)) {
    return error(res, 404, 'not_found', 'Not found.');
  }
  const type = types[extname(path)];
  const data = type && (await readFile(new URL('./public' + path, import.meta.url)).catch(() => null));
  if (!data) return error(res, 404, 'not_found', 'Not found.');
  res.writeHead(200, { 'Content-Type': type });
  res.end(data);
}

async function forward(req, res, operation) {
  if (!key || !userId) return error(res, 503, 'configuration_required', 'Configure the API key and user ID.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) return error(res, 413, 'body_too_large', 'Request too large.');
    chunks.push(chunk);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!input || typeof input !== 'object') throw new RangeError();
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
  const upstream =
    operation === 'registerUser'
      ? await api.registerUser(signal)
      : await api.userRequest(operation, {
          body: input.body,
          query: input.query,
          params: input.params,
          idempotencyKey: req.headers['idempotency-key'],
          signal,
        });

  // При ошибке API возвращает JSON даже для метода оценки. При успехе
  // сразу передаём каждую порцию NDJSON, без ожидания остальных аккаунтов.
  const mime = operation === 'getInventory' && upstream.ok ? 'application/x-ndjson' : 'application/json';
  if (!upstream.body || upstream.headers.get('content-type')?.split(';')[0].trim() !== mime) {
    await upstream.body?.cancel();
    return error(res, 502, 'invalid_response', 'Check the API endpoint.');
  }
  if (mime === 'application/x-ndjson') res.setHeader('X-Accel-Buffering', 'no');
  res.writeHead(upstream.status, { 'Content-Type': mime + '; charset=utf-8' });
  await pipeline(Readable.fromWeb(upstream.body), res);
}

const server = createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) res.sendDate = false;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.steamstatic.com https://*.steamusercontent.com https://steamcdn-a.akamaihd.net https://steamcommunity-a.akamaihd.net https://steamuserimages-a.akamaihd.net https://raw.githubusercontent.com/ByMykel/counter-strike-image-tracker/main/static/panorama/images/econ/",
  );
  const host = '127.0.0.1:' + server.address().port;
  if (req.headers.host !== host) return error(res, 403, 'forbidden', 'Access denied.');
  try {
    if (req.method === 'GET') return await serveFile(req, res);
    const match = /^\/api\/([a-zA-Z]+)$/.exec(req.url);
    if (
      !match ||
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    ) {
      return error(res, 403, 'forbidden', 'Access denied.');
    }
    await forward(req, res, match[1]);
  } catch (issue) {
    if (res.headersSent || res.destroyed) return res.destroy();
    if (issue instanceof RangeError || issue instanceof SyntaxError) {
      return error(res, 400, 'invalid_request', 'Invalid request.');
    }
    error(res, 502, 'service_unavailable', 'Could not reach the API.');
  }
});

// Локальный запуск рассчитан на одного владельца компьютера.
server.listen(Number(process.env.PORT || 4179), '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port),
);
