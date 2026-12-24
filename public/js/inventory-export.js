// Берём группы после распределения лимитов между выбранными аккаунтами.
// У доступных предметов учитываем выбранное количество, у остальных — все копии.
function inventoryExportRows(groups, countPicked) {
  const rows = [];
  for (const group of groups) {
    const quantity = group.available ? countPicked(group) : group.count;
    if (!quantity) continue;
    rows.push({
      name: group.market_hash_name,
      category: group.category,
      icon_url: group.icon_url,
      quantity,
      usdt_millis: group.available ? group.price : 0,
    });
  }
  // После частичного выбора порядок по сумме может отличаться от порядка карточек.
  return rows.sort((a, b) =>
    Number(b.category === 'container') - Number(a.category === 'container') ||
    b.quantity * b.usdt_millis - a.quantity * a.usdt_millis ||
    a.name.localeCompare(b.name, 'ru'));
}

// Кнопка не запускает повторную оценку и не блокирует продажу.
// Ожидаем результаты по аккаунтам, чтобы в файле были окончательные цены и лимиты.
function mountInventoryExport({ button, feedback, signal, readRows, imageURL, flush }) {
  let state = { empty: true }, pending;
  const render = () => {
    button.disabled = state.empty || state.loading || !!pending;
    button.setAttribute('aria-busy', String(state.loading || !!pending));
    button.title = state.loading ? 'Ждём загрузки всех инвентарей' : pending ? 'Готовим файл' : 'Скачать таблицу Excel';
  };
  feedback.hidden = true;
  signal.addEventListener('abort', () => pending?.controller.abort(), { once: true });

  button.onclick = async () => {
    flush();
    if (signal.aborted || button.disabled) return;
    const rows = readRows();
    const request = { controller: new AbortController(), snapshot: JSON.stringify(rows) };
    const task = request.controller.signal;
    pending = request;
    feedback.hidden = true;
    render();
    try {
      const pictures = await inventoryPictures(rows, imageURL, task);
      const file = await createInventoryWorkbook(rows, state.failed, pictures, task);
      task.throwIfAborted();
      // Встроенную витрину отображает iframe. Файл скачивает сама страница,
      // поэтому разрешения на выполнение кода внутри iframe не требуются.
      const link = document.createElement('a');
      link.download = 'wannasell-inventory.xlsx';
      link.href = URL.createObjectURL(file);
      try { link.click(); }
      finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000); }
    } catch {
      if (!task.aborted) feedback.hidden = false;
    } finally {
      if (pending === request) {
        pending = undefined;
        if (!signal.aborted) render();
      }
    }
  };

  return function update(next) {
    // Новые цены или изменение количества отменяют устаревшую выгрузку.
    // Открытие окна продажи и ввод в строку поиска её не прерывают.
    if (pending && (next.loading || next.empty || next.failed !== state.failed ||
        pending.snapshot !== JSON.stringify(readRows()))) {
      pending.controller.abort();
      pending = undefined;
    }
    state = next;
    if (next.empty || next.loading) feedback.hidden = true;
    render();
  };
}

// Один рисунок на название даже для предметов, попавших в оба раздела.
// Ограничиваем общее ожидание картинок. Без них все строки и суммы сохраняются.
async function inventoryPictures(rows, imageURL, signal) {
  const sources = new Map(), pictures = new Map();
  for (const row of rows) {
    const url = row.icon_url && imageURL(row.icon_url);
    if (url) sources.set(row.name, url);
  }
  if (!sources.size) return pictures;
  const queue = sources.entries();
  const stop = new AbortController();
  const cancel = () => stop.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const deadline = setTimeout(cancel, 4000);
  async function worker() {
    for (const [name, url] of queue) {
      if (stop.signal.aborted) return;
      try {
        const png = await inventoryThumbnail(url, stop.signal);
        pictures.set(name, png);
      } catch {
        // Недоступное изображение не должно мешать сохранению файла.
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(6, sources.size) }, worker));
    signal.throwIfAborted();
    return pictures;
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener('abort', cancel);
  }
}

async function inventoryThumbnail(url, signal) {
  // Steam разрешает показ картинки, но запрещает чтение пикселей с другого
  // домена. Запрашиваем миниатюру по идентификатору через свой сервер.
  const steam = /^https:\/\/community\.(?:akamai|fastly)\.steamstatic\.com\/economy\/image\/([\w-]{1,2048})(?:\/\w+)?$/.exec(url);
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  const cancel = () => image.removeAttribute('src');
  signal.addEventListener('abort', cancel, { once: true });
  try {
    image.src = steam ? '/assets/steam/' + steam[1] : url;
    await image.decode();
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
