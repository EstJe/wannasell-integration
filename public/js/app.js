const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const miniWordmark = `<span class="inline-brand"><img class="brand-star" src="/assets/brand-star.svg" alt="" width="18" height="18"><span>wannasell</span></span>`;

// Интерфейс работает и в отдельном окне, и внутри приложения.
// Данные приходят через api(). Хост может добавить действия для своих
// аккаунтов и кошельков, например выбор из адресной книги.
function startMiniApp(document, homeTemplate, request, options = {}) {
  const { linkAction, addressAction, tradeAction, now = Date.now, pageSize = 25, offlineImages } = options;
  async function api(id, config) {
    if (options.ready) await options.ready;
    config?.signal?.throwIfAborted();
    return request(id, config);
  }
  api.peek = request.peek;
  api.remaining = request.remaining;
  api.onInvalidate = request.onInvalidate;
  let userId;
  options.ready?.then((user) => { userId = user?.user_id; }, () => {});
  api.attempts = { userId: () => userId, storage: offlineImages ? null : undefined };
  const window = document.defaultView;
  const setText = (node, value) => {
    if (String(node.textContent ?? '') !== String(value)) node.textContent = value;
  };
  const setAttribute = (node, name, value) => {
    if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
  };
  const setProperty = (node, name, value) => {
    if (node[name] !== value) node[name] = value;
  };
  const root = document.querySelector('#demo-screen');
  const banner = document.querySelector('#open-deals');
  const standardDialog = document.querySelector('#demo-dialog');
  const saleDialog = document.querySelector('#deal-dialog');
  const detailsDialog = document.querySelector('#mini-sale-details');
  detailsDialog.classList.add('mini-details');
  let dialog = standardDialog;
  const nav = document.querySelector('.mini-nav');
  const svg = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="${path}"/></svg>`;
  const icons = {
    clock: svg('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'),
    back: svg('M20 12H4m7-7-7 7 7 7'),
    right: svg('m9 6 6 6-6 6'),
    arrow: svg('M5 19 19 5M6 5h13v13'),
    wallet: nav.querySelector('[data-tab=withdraw] svg').outerHTML,
    box: nav.querySelector('[data-tab=sell] svg').outerHTML,
    link: svg('m9 15 6-6m-4-2 2-2a4 4 0 0 1 6 6l-3 3m-8-4-3 3a4 4 0 0 0 6 6l2-2'),
  };

  // Все вычисления идут в целых числах. Форматируем только на границе с UI.
  const amount = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const fmt = (n) => amount.format(n / 1000);
  const money = (n) => `${fmt(n)} <small>USDT</small>`;
  const rate = (n) => n == null ? '—' : `−${n.toLocaleString('ru-RU')}%`;
  // Группируем продажи и выводы по одному московскому дню. Переиспользуем
  // форматтеры для всех строк истории, в том числе при загрузке новой страницы.
  const timeZone = 'Europe/Moscow';
  const dateFormat = new Intl.DateTimeFormat('ru-RU', { timeZone, dateStyle: 'long' });
  const timeFormat = new Intl.DateTimeFormat('ru-RU', { timeZone, timeStyle: 'short' });
  const holdFormat = new Intl.DateTimeFormat('ru-RU', { timeZone });
  const day = (iso) => dateFormat.format(new Date(iso));
  const time = (iso) => timeFormat.format(new Date(iso));
  const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const stamp = (iso) => dateTimeFormat.format(new Date(iso));
  const drawings = window.devicePixelRatio > 2 ? {
    'Dreams & Nightmares Case': '/assets/dreams-3x.webp',
    'Revolution Case': '/assets/revolution-3x.webp',
    'Kilowatt Case': '/assets/kilowatt-3x.webp',
    'Sealed Genesis Terminal': '/assets/genesis-3x.webp',
    'Sealed Dead Hand Terminal': '/assets/dead-hand-3x.webp',
  } : {
    'Dreams & Nightmares Case': '/assets/dreams.webp',
    'Revolution Case': '/assets/revolution.webp',
    'Kilowatt Case': '/assets/kilowatt.webp',
    'Sealed Genesis Terminal': '/assets/genesis.webp',
    'Sealed Dead Hand Terminal': '/assets/dead-hand.webp',
  };
  const statuses = {
    active: 'Активна',
    on_hold: 'В холде',
    in_progress: 'В процессе',
    completed: 'Завершена',
    canceled: 'Отменена',
  };
  const tradeStatuses = {
    active: 'Ожидает принятия',
    unknown: 'Уточняем статус',
    on_hold: 'Принят · в холде',
    completed: 'Получен',
    canceled: 'Отменён',
    invalid: 'Недействителен',
  };
  const tone = (status) =>
    ({ active: 'live', canceled: 'bad', invalid: 'bad', completed: 'good' })[status] || 'wait';

  let route,
    terms,
    active,
    stopped = false;
  let historySource = 'sell';
  let back = 'sell',
    search = '',
    submitting = false;
  const filter = new Set();
  const itemSearch = createItemSearch();
  const lifetime = new window.AbortController();
  const viewport = window.visualViewport;
  if (viewport) {
    const fit = () => {
      document.documentElement.style.setProperty('--mini-visual-height', viewport.height + 'px');
      document.documentElement.style.setProperty('--mini-visual-top', viewport.offsetTop + 'px');
    };
    viewport.addEventListener('resize', fit, { signal: lifetime.signal });
    viewport.addEventListener('scroll', fit, { signal: lifetime.signal });
    fit();
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') document.documentElement.dataset.keyboard = '';
  }, { signal: lifetime.signal });
  document.addEventListener('pointerdown', () => delete document.documentElement.dataset.keyboard, { signal: lifetime.signal });
  let page = new window.AbortController();
  let modalReads = new window.AbortController();
  const scrollPositions = new Map(), historyLists = new WeakMap();
  let homeScreen, salesScreen, onHistoryResume;
  let dialogId = 0,
    dismiss,
    poll,
    displayedDeal;
  let allocated = [],
    rows = [];
  const inventories = new Map();
  const selection = createInventorySelection({
    keyOf: (item) => item.account.steam_id + ':' + item.asset_id,
    ownerOf: (item) => item.account.steam_id,
  });
  const itemNodes = new Map();
  const listLimits = { yes: 48, no: 48 };
  const wallet = createWallet({
    api,
    now,
    bindHistory,
    time,
    stamp,
    addressAction,
    go,
    esc,
    fmt,
    showDialog,
    getModalSignal: () => modalReads.signal,
    auxiliaryDialog,
    closeModal,
    showWarn,
    icons,
    document,
    window,
  });

  // Если внешняя картинка недоступна, оставляем букву или значок.
  const replacingImages = new WeakMap();
  function hideBrokenImage({ target }) {
    if (target.tagName !== 'IMG') return;
    const container = target.parentElement;
    if (container) {
      container.dataset.imageFailed = 'true';
      delete container.dataset.imageReady;
    }
    target.remove();
  }
  function pictureReady({ target }) {
    if (target.tagName === 'IMG' && target.parentElement?.classList.contains('mini-case-art')) {
      target.parentElement.dataset.imageReady = 'true';
    }
  }
  document.addEventListener('error', hideBrokenImage, true);
  document.addEventListener('load', pictureReady, true);

  // Старый рисунок остаётся видимым до декодирования новой версии.
  // Запоздалый результат не может перезаписать более позднюю смену URL.
  async function syncPicture(container, url, { eager = false } = {}) {
    const current = container.querySelector('img');
    if (url && replacingImages.get(container)?.url === url) return;
    replacingImages.delete(container);
    if (!url) {
      current?.remove();
      delete container.dataset.imageReady;
      delete container.dataset.imageFailed;
      return;
    }
    if (current?.getAttribute('src') === url && !container.dataset.imageFailed) return;
    const picture = document.createElement('img');
    picture.alt = '';
    picture.referrerPolicy = 'no-referrer';
    const pending = { url };
    replacingImages.set(container, pending);
    try {
      picture.src = url;
      await picture.decode();
      if (replacingImages.get(container) !== pending) return;
      picture.loading = eager ? 'eager' : 'lazy';
      if (current) current.replaceWith(picture);
      else {
        if (container.classList.contains('asset-image')) container.textContent = '';
        container.append(picture);
      }
      delete container.dataset.imageFailed;
      pictureReady({ target: picture });
    } catch {
      if (replacingImages.get(container) !== pending) return;
      current?.remove();
      container.dataset.imageFailed = 'true';
      delete container.dataset.imageReady;
    } finally {
      if (replacingImages.get(container) === pending) replacingImages.delete(container);
    }
  }

  // Встроенное демо берёт изображения только из локального набора.
  // В рабочем проекте используем оригинальные URL из ответов API.
  function imageURL(url) {
    return offlineImages ? offlineImages[url] : url;
  }

  function itemPicture(item, fallback = '', artwork, eager = false) {
    const url = artwork || imageURL(item.icon_url);
    return url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="${eager ? 'eager' : 'lazy'}">` : fallback;
  }

  function image(item, artwork, eager) {
    return `<span class="mini-case-art">${icons.box}${itemPicture(item, '', artwork, eager)}</span>`;
  }

  function portrait(account) {
    const letter = Array.from(account.display_name || 'S')[0];
    const url = imageURL(account.avatar_url);
    const picture = url
      ? `<img src="${esc(url)}" referrerpolicy="no-referrer" alt="">`
      : '';
    return `<span class="avatar">${esc(letter)}${picture}</span>`;
  }

  function closeModal() {
    const wasOpen = dialog.open;
    clearTimeout(poll);
    modalReads.abort();
    modalReads = new window.AbortController();
    dialogId++;
    dialog.close();
    dialog.replaceChildren();
    dialog.onclick = dialog.oncancel = null;
    document.body.classList.remove('dialog-open');
    const callback = dismiss;
    dismiss = undefined;
    callback?.();
    if (wasOpen && !page.signal.aborted) onHistoryResume?.();
  }

  // В двух окнах продажи статус может меняться при чтении. Сверяем
  // разметку по ключам аккаунта и трейда, не трогая открытые таблицы.
  function patchSaleContent(parent, template) {
    const keyed = new Map();
    for (const child of parent.children) if (child.dataset.key) keyed.set(child.dataset.key, child);
    let cursor = parent.firstChild;
    for (const next of [...template.childNodes]) {
      const key = next.dataset?.key;
      const current = key ? keyed.get(key) : cursor;
      if (!current || current.nodeName !== next.nodeName || current.dataset?.key !== key) {
        parent.insertBefore(next, cursor);
        continue;
      }
      if (current !== cursor) parent.insertBefore(current, cursor);
      if (current.nodeType === 3) {
        if (current.data !== next.data) current.data = next.data;
      } else if (current.nodeType === 1) {
        for (const { name } of [...current.attributes]) {
          if (name !== 'open' && !next.hasAttribute(name)) current.removeAttribute(name);
        }
        for (const { name, value } of next.attributes) setAttribute(current, name, value);
        if (!current.hasAttribute('data-trade-assets') && !current.hasAttribute('data-deadline')) {
          patchSaleContent(current, next);
        }
      }
      cursor = current.nextSibling;
    }
    while (cursor) {
      const after = cursor.nextSibling;
      cursor.remove();
      cursor = after;
    }
  }

  // Для всех окон одинаково обрабатываем закрытие и переход между шагами.
  const closeButton = '<button aria-label="Закрыть окно" class="icon-btn" data-close>×</button>';
  function showDialog(target, html, onDismiss, preserve = false) {
    const same = preserve && target === dialog && dialog.open;
    const scroll = same ? dialog.scrollTop : 0;
    const focused = same && dialog.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused && [...focused.attributes].find((attr) => attr.name.startsWith('data-'));
    const patch = same && (target === saleDialog || target === detailsDialog);
    const innerScroll = same && !patch ? [...dialog.querySelectorAll('.quote-items-scroll')].map((node) => node.scrollTop) : [];
    clearTimeout(poll);
    modalReads.abort();
    modalReads = new window.AbortController();
    dialogId++;
    dismiss = onDismiss;
    if (dialog !== target) {
      dialog.close();
      dialog.replaceChildren();
      dialog.onclick = dialog.oncancel = null;
      dialog = target;
    }
    dialog.oncancel = (event) => {
      event.preventDefault();
      if (dialog.getAttribute('aria-busy') !== 'true') closeModal();
    };
    dialog.onclick = (event) => {
      if (event.target !== dialog || dialog.getAttribute('aria-busy') === 'true') return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeModal();
    };
    if (patch) {
      const next = document.createElement('template');
      next.innerHTML = html;
      patchSaleContent(dialog, next.content);
    } else {
      const next = document.createElement('div');
      next.innerHTML = html;
      dialog.replaceChildren(...next.childNodes);
    }
    for (const button of dialog.querySelectorAll('[data-close]')) button.onclick = closeModal;
    document.body.classList.add('dialog-open');
    if (!dialog.open) dialog.showModal();
    if (same) {
      if (!patch) [...dialog.querySelectorAll('.quote-items-scroll')].forEach((node, index) => { node.scrollTop = innerScroll[index] || 0; });
      if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
      else if (!focused?.isConnected && focusKey) [...dialog.querySelectorAll('[' + focusKey.name + ']')]
        .find((node) => node.getAttribute(focusKey.name) === focusKey.value)?.focus({ preventScroll: true });
    }
    dialog.scrollTop = scroll;
    return dialog;
  }

  function modal(title, html) {
    return showDialog(
      standardDialog,
      `<header><h2 id="dialog-title">${esc(title)}</h2>${closeButton}</header>${html}`,
    );
  }

  function auxiliaryDialog(id) {
    let element = document.getElementById(id);
    if (!element) {
      element = document.createElement('dialog');
      element.id = id;
      element.setAttribute('aria-labelledby', id + '-title');
      document.body.append(element);
    }
    return element;
  }

  function message(title, text) {
    showDialog(
      auxiliaryDialog('mini-error'),
      `<div class="mini-message"><img src="/assets/sale-failed.webp" width="100" height="90" alt="">
      <h2 id="mini-error-title">${esc(title)}</h2><p id="mini-error-detail">${esc(text)}</p>
      <button class="btn primary" data-close>Понятно</button></div>`,
    );
  }

  // Поля API на английском. Локализация зависит от кода и данных предупреждения.
  function showWarn(err) {
    if (stopped || err.name === 'AbortError') return;
    const issue = err.warn || err.error;
    if (!issue) {
      message('Упс, что-то пошло не так', 'Попробуйте ещё раз');
      return;
    }
    if (issue.code === 'open_deal_exists') {
      const arrow = svg('M5 12h14m-7-7 7 7-7 7');
      showDialog(
        saleDialog,
        `<section class="active-sale-prompt">
        <header><h2 id="deal-dialog-title">У вас уже есть активная продажа</h2>${closeButton}
          <p>Завершите её или отмените, чтобы начать новую.</p></header>
        <footer><button class="btn" data-close>${arrow}Назад</button>
          <button class="btn primary" data-open>Перейти в продажу${arrow}</button></footer></section>`,
      );
      dialog.querySelector('[data-open]').onclick = () => openDeal(issue.details.deal_id);
      return;
    }
    message(err.warn ? 'Проверьте данные' : 'Не удалось выполнить запрос', issueText(issue));
  }

  function showSaleError(err) {
    if (stopped || err.name === 'AbortError') return;
    if (err.warn?.code === 'deal_unavailable' || (submitting && err.error?.code === 'service_unavailable')) {
      showDialog(
        saleDialog,
        `<div class="creation-panel is-failed">
        ${closeButton}<div class="creation-scene"><div><h2 id="deal-dialog-title">Не удалось создать продажу</h2>
          <p class="creation-note" role="alert">Попробуйте позже.</p></div>
          <div class="creation-art" aria-hidden="true"><img src="/assets/sale-failed.webp" alt=""></div>
        </div><div class="creation-actions"><button class="btn primary" data-close>← К выбору предметов</button></div>
      </div>`,
      );
    } else if (err.error?.code === 'forbidden') {
      message(
        'Продажи недоступны',
        'Сейчас нельзя создавать, завершать или отменять продажи. История и вывод средств доступны.',
      );
    } else if (err.warn?.code === 'min_deal_amount') {
      const { minimum, actual } = err.warn.details;
      showDialog(
        auxiliaryDialog('mini-minimum'),
        `<div class="mini-message">
        <h2 id="mini-minimum-title">Продажа от ${minimum / 1000} USDT</h2>
        <div class="mini-minimum-quote">
          <p>Выбрано <strong>${fmt(actual)} USDT</strong></p>
          <progress aria-label="Выбрано до минимальной суммы" max="${minimum}" value="${actual}"></progress>
          <p>Осталось добавить <strong>${fmt(minimum - actual)} USDT</strong></p>
        </div><button class="btn primary" data-close>К выбору предметов</button></div>`,
      );
    } else if (err.warn?.code === 'too_many_accounts') {
      showAccountLimit(err.warn.details.maximum, err.warn.details.actual);
    } else {
      showWarn(err);
    }
  }

  function showAccountLimit(maximum, actual) {
    const box = auxiliaryDialog('sale-limit-dialog');
    box.classList.add('account-limit');
    showDialog(
      box,
      `<div class="dialog-inner">
      <div class="dialog-top"><h2 id="sale-limit-dialog-title">До ${maximum} аккаунтов для продажи</h2></div>
      <div class="limit-close">${closeButton}</div>
      <div class="limit-counts"><div><strong>${actual}</strong> выбрано</div>
        <span aria-hidden="true">→</span><div><strong>${maximum}</strong> максимум</div></div>
      <p class="dialog-lead">Уберите лишние аккаунты или ссылки.</p>
      <div class="modal-actions"><button class="btn primary" data-close>Вернуться к выбору</button></div>
    </div>`,
    );
  }

  function renderBanner(deal) {
    const previous = active;
    active = deal?.status === 'active' ? deal : null;
    if (previous?.deal_id === active?.deal_id &&
        previous?.totals.selected_total_value === active?.totals.selected_total_value &&
        previous?.timestamps.acceptance_deadline === active?.timestamps.acceptance_deadline) return;
    banner.hidden = !active;
    banner.replaceChildren();
    if (!active) return;
    banner.innerHTML = `<div class="open-deal">
      <span>Активная продажа · <b>${money(active.totals.selected_total_value)}</b></span>
      <span class="open-deal-clock" role="timer"></span>
      <button class="deal-resume" aria-label="Перейти к активной продаже"></button></div>`;
    banner.querySelector('button').onclick = () => openDeal(active.deal_id);
    tick();
  }

  function tick() {
    if (!active || stopped || !active.timestamps.acceptance_deadline) return;
    const left = Math.max(0, Math.ceil((Date.parse(active.timestamps.acceptance_deadline) - now()) / 1000));
    // При расхождении часов статус берём только с сервера. Открытое окно
    // и так обновляет watchDeal, второй запрос на каждом тике не нужен.
    const label = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    setText(banner.querySelector('.open-deal-clock'), label);
    const timer = dialog.querySelector('[data-deadline]');
    if (timer) setText(timer, label);
  }

  // При смене вкладки снимаем её обработчики и игнорируем запоздалые ответы.
  // Загрузка инвентарей и отправленные команды живут независимо от вкладки.
  async function go(next) {
    if (route) scrollPositions.set(route, window.scrollY || 0);
    page.abort();
    page = new window.AbortController();
    const { signal } = page;
    if (next === 'sell-history' && route !== 'sell-history') back = route === 'profile' ? 'profile' : 'sell';
    if (next.endsWith('-history') && next !== route) historySource = route === 'profile' ? 'profile' : next.split('-')[0];
    closeModal();
    route = next;
    const currentTab = next.endsWith('-history') ? historySource : next;
    for (const link of nav.querySelectorAll('a')) {
      if (currentTab === link.dataset.tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    try {
      let rendered;
      if (next === 'home') home(signal);
      else if (next === 'sell') {
        sell();
        void refreshTerms(signal);
      }
      else if (next === 'sell-history') history(signal);
      else rendered = wallet(next, root, signal);
      window.scrollTo(0, scrollPositions.get(next) || 0);
      await rendered;
    } catch (err) {
      if (!signal.aborted) showWarn(err);
    }
  }

  nav.onclick = (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    if (link.dataset.tab === route) {
      window.scrollTo(0, 0);
      return;
    }
    go(link.dataset.tab);
  };

  function linkActionButton() {
    return linkAction
      ? `<button type="button" class="btn primary" data-link-action>${icons.link}${esc(linkAction.label)}</button>`
      : '';
  }

  function entry() {
    const linkControl = linkAction
      ? ''
      : `<a class="trade-privacy-link" target="_blank" rel="noopener noreferrer" href="https://steamcommunity.com/my/tradeoffers/privacy#trade_offer_access_url">Моя трейд-ссылка <span aria-hidden="true">↗</span></a>`;
    return `<form class="link-form">
      <div class="link-instructions"><label for="trade-links" id="account-limit">${linkInstructions()}</label>
        <span class="help-wrap"><button type="button" class="help-trigger" aria-label="Как добавить несколько аккаунтов" aria-expanded="false" aria-controls="paste-guide">?</button>
          <span class="help-popover" id="paste-guide" role="region" aria-label="Как добавить несколько аккаунтов" tabindex="0" hidden>
            <strong>Как добавить несколько аккаунтов</strong>
            <span>Скопируйте ссылки по одной на строку и вставьте весь список на сайт.</span>
            <img src="/assets/paste-copy.png" width="460" height="103" alt="Скопируйте трейд-ссылки, по одной на строку.">
            <img src="/assets/paste-insert.png" width="460" height="115" alt="Вставьте список трейд-ссылок."></span></span></div>
      <div class="link-field-notes"><span id="links-tip" class="sr-only">Инвентарь загрузится автоматически.</span>${linkControl}</div>
      <div class="trade-field">${icons.link}<textarea id="trade-links" rows="1" autocomplete="off"
        autocorrect="off" autocapitalize="off" spellcheck="false" aria-describedby="account-limit links-tip"
        placeholder="Трейд-ссылка Steam" aria-label="Трейд-ссылка Steam"></textarea></div>
      <p class="notice" data-entry-notice role="status" hidden></p>${linkActionButton()}</form>`;
  }

  function bindEntry(element, signal = page.signal) {
    const input = element.querySelector('textarea');
    const notice = element.querySelector('[data-entry-notice]');
    const entry = bindTradeEntry(input, {
      signal,
      canSubmit: () => !submitting && input.isConnected && !stopped,
      commitOnBlur: (event) => !input.closest('dialog') && !event.relatedTarget?.matches('[data-link-action]'),
      async onSubmit(links, raw) {
        const accepted = await loadLinks(links);
        // Переход на вкладку продажи уже снял обработчики сохранённой формы.
        // Не оставляем в ней применённую ссылку при возврате на главную.
        if (accepted !== false && signal.aborted && input.value.trim() === raw) {
          input.value = '';
          input.rows = 1;
          notice.hidden = true;
          notice.textContent = '';
        }
        return accepted;
      },
      onClear() { notice.hidden = true; notice.textContent = ''; },
      onError(error, raw) {
        notice.className = 'notice error';
        notice.hidden = false;
        notice.innerHTML = '<strong>Некорректная трейд-ссылка Steam</strong>' +
          (raw.includes('\n') || /https?:\/\/.+https?:\/\//i.test(raw)
            ? '<br>В списке укажите каждую ссылку с новой строки.' : '');
      },
    });
    if (linkAction) {
      const button = element.querySelector('[data-link-action]');
      // Нажатие на пример не должно сначала применить текст, оставшийся в поле.
      button.onmousedown = (event) => event.preventDefault();
      button.onclick = () => {
        input.value = linkAction.run().join('\n');
        void entry.submit();
      };
    }
    const help = element.querySelector('.help-trigger');
    const guide = element.querySelector('#paste-guide');
    const closeHelp = () => { guide.hidden = true; help.setAttribute('aria-expanded', 'false'); };
    signal.addEventListener('abort', closeHelp, { once: true });
    help.onclick = () => {
      guide.hidden = !guide.hidden;
      help.setAttribute('aria-expanded', String(!guide.hidden));
    };
    document.addEventListener('pointerdown', (event) => {
      if (!guide.hidden && !help.parentElement.contains(event.target)) closeHelp();
    }, { signal });
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !guide.hidden) {
        event.preventDefault(); event.stopPropagation(); closeHelp(); help.focus();
      }
    }, { signal });
  }

  function priceRows(items, featured = false) {
    return items.map((item) => {
      const name = item.market_hash_name;
      const artwork = featured && Object.hasOwn(drawings, name) ? drawings[name] : null;
      const content = `${image(item, artwork, featured)}<span lang="en">${esc(name)}</span><strong>${money(item.price)}</strong>`;
      if (offlineImages) return `<div class="mini-case">${content}</div>`;
      return `<a class="mini-case" href="https://steamcommunity.com/market/listings/730/${encodeURIComponent(name)}" target="_blank" rel="noopener noreferrer">${content}</a>`;
    }).join('');
  }

  // При перестановке строк удерживаем первый видимый элемент по его ключу.
  function rememberPosition(nodes, scrollBox) {
    const top = scrollBox ? scrollBox.getBoundingClientRect().top : 0;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom <= top) continue;
      return () => {
        if (!node.isConnected) return;
        const delta = node.getBoundingClientRect().top - rect.top;
        if (delta && scrollBox) scrollBox.scrollTop += delta;
        else if (delta) window.scrollBy(0, delta);
      };
    }
  }

  const priceStates = new WeakMap();
  function drawPrices(list, items, featured, scrollBox) {
    const previous = priceStates.get(list);
    const next = new Map();
    for (const item of items) {
      const name = item.market_hash_name;
      const url = featured && Object.hasOwn(drawings, name) ? drawings[name] : imageURL(item.icon_url);
      next.set(name, { item, url, node: previous?.get(name)?.node });
    }
    if (!previous || !previous.size || !next.size) {
      if (previous?.size === 0 && !next.size) return;
      list.innerHTML = priceRows([...next.values()].map(({ item }) => item), featured) ||
        (featured ? '<p class="meta">Сейчас нет цен для показа.</p>' : '<p>Ничего не найдено</p>');
      let index = 0;
      for (const row of next.values()) row.node = list.children[index++];
    } else {
      const keys = [...previous.keys()];
      const reordered = [...next.keys()].some((key, index) => keys[index] !== key) || keys.length !== next.size;
      const restore = reordered && scrollBox && rememberPosition(
        keys.filter((key) => next.has(key)).map((key) => previous.get(key).node), scrollBox);
      for (const [key, row] of previous) if (!next.has(key)) row.node.remove();
      let cursor = list.firstElementChild;
      for (const [key, row] of next) {
        const old = previous.get(key);
        if (!old) {
          const holder = document.createElement('div');
          holder.innerHTML = priceRows([row.item], featured);
          row.node = holder.firstElementChild;
        } else {
          if (old.item.price !== row.item.price) row.node.querySelector('strong').firstChild.nodeValue = fmt(row.item.price) + ' ';
          const art = row.node.querySelector('.mini-case-art');
          if (old.url !== row.url || art.dataset.imageFailed) void syncPicture(art, row.url, { eager: featured });
          else if (featured && !art.dataset.imageReady) {
            // Загрузка могла завершиться, пока главная была отсоединена от документа.
            const img = art.querySelector('img');
            if (img?.complete && img.naturalWidth) pictureReady({ target: img });
            else if (img?.complete && !img.naturalWidth) hideBrokenImage({ target: img });
          }
        }
        if (row.node !== cursor) list.insertBefore(row.node, cursor);
        cursor = row.node.nextElementSibling;
      }
      if (restore) restore();
    }
    priceStates.set(list, next);
  }

  function staleNotice(node, timestamp, retry) {
    if (timestamp == null) {
      if (!node.hidden) node.hidden = true;
      if (node.firstElementChild) node.querySelector('button').onclick = null;
      return;
    }
    if (!node.firstElementChild) node.innerHTML = '<span></span> <button class="small-link" type="button">Повторить</button>';
    setText(node.querySelector('span'), 'Не удалось обновить. Данные на ' + time(timestamp) + ' МСК.');
    node.querySelector('button').onclick = () => retry();
    node.hidden = false;
  }

  // Полный прайс приходит одним ответом. Поиск и следующие порции работают локально.
  function allPrices(items, stale, retry) {
    const box = modal(
      'Все цены',
      `<input type="search" class="demo-search" placeholder="Поиск по названию"
      aria-label="Поиск по названию"><p class="meta" role="status" data-stale hidden></p>
      <div data-price-rows></div><button class="btn" data-more hidden>Показать ещё</button>`,
    );
    const input = box.querySelector('input');
    const list = box.querySelector('[data-price-rows]');
    const more = box.querySelector('[data-more]');
    let query, names, matches, limit = 40;
    function paint(keepPosition) {
      drawPrices(list, matches.slice(0, limit), false, keepPosition ? box : null);
      setProperty(more, 'hidden', limit >= matches.length);
    }
    function filterPrices(changed) {
      const text = input.value.toLowerCase().trim();
      if (!changed && query === text) return;
      if (query !== text) limit = 40;
      query = text;
      if (query && !names) names = items.map((item) => item.market_hash_name.toLowerCase());
      matches = query ? items.filter((_, index) => names[index].includes(query)) : items;
      paint(changed);
    }
    more.onclick = () => { limit += 40; paint(false); };
    input.oninput = () => filterPrices(false);
    filterPrices(false);
    const notice = box.querySelector('[data-stale]');
    staleNotice(notice, stale, retry);
    return (updated, failedAt) => {
      staleNotice(notice, failedAt, retry);
      if (items === updated) return;
      items = updated;
      names = undefined;
      filterPrices(true);
    };
  }

function mountMiniPromises(button, signal) {
  const track = button.querySelector(".promises");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false, timer, slide;

  function schedule() {
    clearTimeout(timer);
    if (!visible || slide || reduced.matches || document.hidden || signal.aborted) return;
    if (button.matches(":focus-visible") || (window.matchMedia("(hover: hover)").matches && button.matches(":hover"))) return;
    timer = setTimeout(advance, 2350);
  }
  function swap() {
    // Keep the last frame until the same pair is at the top in the DOM.
    slide?.cancel();
    slide = null;
    track.append(track.firstElementChild);
    track.firstElementChild.removeAttribute("aria-hidden");
    track.lastElementChild.setAttribute("aria-hidden", "true");
    schedule();
  }
  function advance() {
    if (slide) return;
    clearTimeout(timer);
    if (reduced.matches || !track.animate) return swap();
    slide = track.animate([{transform:"translateY(0)"}, {transform:"translateY(-100%)"}],
      {duration:1320, easing:"cubic-bezier(.4,0,.37,1)", fill:"forwards"});
    slide.onfinish = swap;
  }

  const observer = new window.IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer.observe(button);
  button.addEventListener("click", advance, {signal});
  for (const event of ["pointerenter", "pointerleave", "focus", "blur"]) button.addEventListener(event, schedule, {signal});
  document.addEventListener("visibilitychange", schedule, {signal});
  reduced.addEventListener("change", () => {
    if (reduced.matches) slide?.finish();
    schedule();
  }, {signal});
  signal.addEventListener("abort", () => {
    observer.disconnect();
    clearTimeout(timer);
    slide?.cancel();
  }, {once:true});
}

  function linkInstructions() {
    return terms ? `До ${terms.max_accounts} ссылок · Одна на строку` : 'По одной ссылке на строку';
  }

  function displayTerms(current) {
    terms = current;
    const label = root.querySelector('#account-limit');
    if (label) setText(label, linkInstructions());
    const value = root.querySelector(route === 'home' ? '#rate' : '#payout-rate');
    if (value) {
      setText(value, rate(terms?.steam_price_discount_percent));
      setAttribute(value, 'aria-busy', !terms);
    }
  }

  async function refreshTerms(signal, background = true) {
    try {
      const current = await api('getSaleTerms', { signal, background });
      if (!signal.aborted) displayTerms(current);
      return current;
    } catch (error) {
      if (!signal.aborted && !terms) {
        const value = root.querySelector(route === 'home' ? '#rate' : '#payout-rate');
        value?.removeAttribute('aria-busy');
        if (!background) showWarn(error);
      }
    }
  }

  // Полный прайс остаётся в исходном порядке для поиска и окна «Все цены».
  function featuredPrices(items) {
    const names = Object.keys(drawings);
    const popular = new Map();
    for (const item of items) {
      const name = item.market_hash_name;
      if (Object.hasOwn(drawings, name) && !popular.has(name)) popular.set(name, item);
      if (popular.size === names.length) break;
    }
    const featured = names.map((name) => popular.get(name)).filter(Boolean);
    for (const item of items) {
      if (featured.length >= names.length) break;
      if (!featured.includes(item)) featured.push(item);
    }
    return featured;
  }

  let prices, pricesUpdated, pricesStale;
  function home(signal) {
    if (!homeScreen) {
      root.innerHTML = homeTemplate;
      homeScreen = root.querySelector('#sell-page');
      root.querySelector('#sale').innerHTML = `<div class="link-ticket"><div class="link-intro">
        <h2>Оценить инвентарь</h2></div>${entry()}</div>`;
      const notice = document.createElement('p');
      notice.className = 'meta';
      notice.hidden = true;
      notice.setAttribute('role', 'status');
      notice.dataset.priceNotice = '';
      homeScreen.querySelector('.mini-market').append(notice);
    } else root.replaceChildren(homeScreen);
    bindEntry(root.querySelector('#sale'), signal);
    displayTerms(api.peek?.('getSaleTerms') ?? terms);
    mountMiniPromises(root.querySelector('.mini-promises'), signal);
    const link = root.querySelector('[data-prices]');
    const list = root.querySelector('#containers');
    const notice = root.querySelector('[data-price-notice]');
    let timer, updatePrices, loading = false;
    link.removeAttribute('title');
    link.onclick = (event) => {
      event.preventDefault();
      if (prices) {
        updatePrices = allPrices(prices.items, pricesStale, refresh);
        modalReads.signal.addEventListener('abort', () => { updatePrices = undefined; }, { once: true });
      } else if (!loading) void refresh();
    };
    function draw(data) {
      drawPrices(list, featuredPrices(data.items), true);
      if (prices !== data) pricesUpdated = now();
      prices = data;
      pricesStale = undefined;
      staleNotice(notice, null);
      updatePrices?.(data.items);
      setAttribute(list, 'aria-busy', false);
      setText(link, 'Все цены');
      setAttribute(link, 'aria-label', 'Все цены');
      link.removeAttribute('aria-disabled');
      link.removeAttribute('aria-busy');
    }

    async function refresh() {
      if (signal.aborted || loading || document.hidden) return;
      clearTimeout(timer);
      loading = true;
      if (!prices) {
        link.textContent = 'Загрузка…';
        link.setAttribute('aria-label', 'Загружаем все цены');
        link.setAttribute('aria-disabled', 'true');
        link.setAttribute('aria-busy', 'true');
        list.setAttribute('aria-busy', 'true');
        list.innerHTML = '<div class="price-placeholder" role="status" aria-label="Загружаем цены">' +
          '<span aria-hidden="true"></span>'.repeat(5) + '</div>';
      }
      try {
        void refreshTerms(signal);
        const data = await api('listPrices', { signal, background: true });
        if (!signal.aborted && (prices !== data || pricesStale)) draw(data);
      } catch {
        if (signal.aborted) return;
        if (prices) {
          pricesStale = pricesUpdated;
          staleNotice(notice, pricesStale, refresh);
          updatePrices?.(prices.items, pricesStale);
          return;
        }
        list.innerHTML = '<p class="quiet" role="status">Не удалось загрузить цены.</p>';
        list.removeAttribute('aria-busy');
        link.removeAttribute('aria-disabled');
        link.removeAttribute('aria-busy');
        link.setAttribute('aria-label', 'Повторить загрузку цен');
        link.textContent = 'Повторить';
      } finally {
        loading = false;
        if (!signal.aborted) timer = setTimeout(refresh, api.remaining?.('listPrices') || 60000);
      }
    }
    const saved = api.peek?.('listPrices');
    if (saved && saved !== prices) draw(saved);
    else if (prices) {
      drawPrices(list, featuredPrices(prices.items), true);
      staleNotice(notice, pricesStale, refresh);
    }
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); }, { signal });
    void refresh();
  }

  async function loadLinks(links) {
    const { signal } = page;
    const turn = dialogId;
    if (!terms) {
      const conditions = await refreshTerms(signal, false);
      if (!conditions || signal.aborted || turn !== dialogId) return false;
    }
    return applyLinks(links);
  }

  function add() {
    const box = auxiliaryDialog('account-picker');
    root.querySelector('#sale').append(box);
    box.setAttribute('tabindex', '-1');
    // В API нет списка недавних аккаунтов, поэтому достаточно поля со ссылками.
    bindEntry(
      showDialog(
        box,
        `<div class="dialog-inner">
      <div class="dialog-top"><h2 id="account-picker-title">Добавить аккаунты Steam</h2>${closeButton}</div>
      ${entry()}</div>`,
      ),
      modalReads.signal,
    );
    box.focus({ preventScroll: true });
  }

  // Поиск и прокрутка используют прежнюю группировку до изменения
  // инвентарей или набора участвующих аккаунтов.
  let allocationParts = [], groupedInventory, allGroups = [], groupedQuery, queriedGroups = [];
  let searchTimer, pendingSearch;
  let saleView, inventoryFrame, inventoryDirty = false, imageVisit = 0;
  let inventoryTotals, updateExport;
  const cachedItemNodes = new Map(), cachedItemLimit = 96;
  let groupsByKey = new Map();
  const inventoryLists = new Map();
  const virtualThreshold = 160, virtualOverscan = 6;
  // Во встроенном примере анимацию планирует родительская страница.
  const frame = (callback) => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(callback) : setTimeout(callback, 16);
  const cancelFrame = (id) => typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id);
  const inventorySearchKey = (value) => value.trim().toLowerCase().replace(/\s+/g, ' ');

  lifetime.signal.addEventListener('abort', () => {
    clearTimeout(searchTimer);
    if (inventoryFrame !== undefined) cancelFrame(inventoryFrame);
    for (const state of inventoryLists.values()) state.dispose();
    inventoryLists.clear();
    cachedItemNodes.clear();
    itemNodes.clear();
    groupsByKey.clear();
    saleView = inventoryTotals = groupedInventory = undefined;
    allocationParts = allGroups = queriedGroups = [];
  }, { once: true });

  // Ответы одного кадра сразу попадают в состояние, но распределение лимитов
  // и DOM пересчитываем один раз. Действие пользователя не ждёт этого кадра.
  function scheduleInventoryUpdate() {
    inventoryDirty = true;
    if (route !== 'sell' || page.signal.aborted || inventoryFrame !== undefined) return;
    inventoryFrame = frame(() => {
      inventoryFrame = undefined;
      if (route === 'sell' && !page.signal.aborted) updateList();
    });
  }

  function flushInventoryChanges() {
    const changed = commitInventorySearch();
    if (inventoryDirty) updateList();
    else if (changed) updateItems();
  }

  // Финальная проверка использует весь выбор, включая строки вне окна.
  function flushInventoryUpdates() {
    flushInventoryChanges();
    updateAmounts();
  }

  // Отправляем новые ссылки одним запросом. Сервер загружает аккаунты
  // параллельно, а их порядок в интерфейсе задан порядком добавления в Map.
  function applyLinks(links) {
    if (route === 'sell') flushInventoryChanges();
    // В потоке нет самих ссылок. Сопоставляем ответы по Steam ID, поэтому
    // при нескольких токенах одного владельца используем последнюю ссылку.
    const pending = new Map(links.map((link) => [steamIdFromLink(link) || link, link]));
    const all = new Set([...inventories.keys()].map((link) => steamIdFromLink(link) || link));
    for (const id of pending.keys()) all.add(id);
    if (all.size > terms.max_accounts) { showAccountLimit(terms.max_accounts, all.size); return false; }

    const incoming = [...pending.values()].filter((link) => {
      const state = inventories.get(link);
      return !state || state.error;
    });
    // Замена токена не должна передвигать аккаунт в конец очереди.
    const previous = [...inventories];
    inventories.clear();
    for (const [link, state] of previous) {
      const next = pending.get(steamIdFromLink(link)) || link;
      inventories.set(next, state);
      if (filter.delete(link)) filter.add(next);
    }
    void loadBatch(incoming);
    if (route === 'sell') {
      closeModal();
      updateList();
    } else {
      go('sell');
    }
    const heading = root.querySelector('.selection-title h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }

  // Для повтора нужен только проблемный аккаунт. Лимиты пересчитаются
  // вместе с уже загруженными инвентарями после каждого нового результата.
  function loadOne(link) {
    void loadBatch([link]);
    updateList();
  }

  function removeAccount(link) {
    const previous = inventories.get(link);
    inventories.delete(link);
    filter.delete(link);
    selection.forget(steamIdFromLink(link));
    cancelIfUnused(previous?.controller);
  }

  function cancelIfUnused(controller) {
    if (!controller) return;
    for (const state of inventories.values()) {
      if (state.controller === controller && state.loading) return;
    }
    controller.abort();
  }

  async function loadBatch(requested) {
    if (!requested.length || stopped) return;
    const controller = new AbortController();
    const links = [];
    const slots = [];
    for (const link of requested) {
      const previous = inventories.get(link);
      if (!steamIdFromLink(link)) {
        // Без корректного partner нельзя сопоставить ссылку с сообщением
        // сервера. Остальные ссылки всё равно попадут в общий запрос.
        inventories.set(link, { error: issueText({ code: 'invalid_trade_link' }) });
      } else {
        const state = {
          loading: true,
          controller,
          inventory: previous?.inventory,
          account: previous?.account,
        };
        inventories.set(link, state);
        links.push(link);
        slots.push(state);
      }
      cancelIfUnused(previous?.controller);
    }
    if (!links.length) return;

    // Индекс вычисляет readInventoryStream по Steam ID. Пользователь мог удалить
    // аккаунт или повторно добавить его, пока предыдущий ответ был в пути.
    function current(index) {
      return !stopped && slots[index]?.loading && inventories.get(links[index]) === slots[index];
    }

    function onEvent({ type, account, inventory, error }, index) {
      if (type === 'completed' || !current(index)) return;
      const state = slots[index];
      state.loading = false;
      state.controller = null;
      state.account = account;
      if (type === 'failed') {
        state.inventory = null;
        state.error = issueText(error);
      } else {
        state.inventory = { account, items: inventory.items };
      }
      scheduleInventoryUpdate();
    }

    try {
      await api('getInventory', { query: { trade_link: links }, onEvent, signal: controller.signal });
    } catch (err) {
      if (stopped || controller.signal.aborted) return;
      // При обрыве потока не сбрасываем успешные ответы. Повторить можно
      // каждую оставшуюся загрузку, не запрашивая остальные аккаунты.
      for (const [index, state] of slots.entries()) {
        if (!current(index)) continue;
        state.loading = false;
        state.inventory = null;
        state.controller = null;
        state.error =
          err.warn || err.error
            ? issueText(err.warn || err.error)
            : 'Загрузка прервалась. Повторите попытку.';
      }
      scheduleInventoryUpdate();
    }
  }

  function sell() {
    if (saleView) root.replaceChildren(saleView);
    else {
      root.innerHTML = `<div id="sell-page" data-selection><div class="mini-home-ticket">
      <section id="sale" class="surface sale-active">
        <div class="selection-title"><h1><span class="inventory-name">Ваш инвентарь</span></h1>
          <button class="mini-history-link" data-history>${icons.clock}История</button></div>
        <aside class="payout-ticket" aria-labelledby="payout-heading">
          <div class="payout-art" aria-hidden="true"><img src="/assets/mascot.webp" alt="" decoding="async">
            <svg class="ticket-star first" viewBox="0 0 32 42"><path d="M17 2c1 10 4 15 13 17-9 4-13 9-15 21-1-12-5-16-13-19 9-4 12-8 15-19Z"/></svg>
            <svg class="ticket-speed" viewBox="0 0 38 32"><path d="M3 20Q16 10 26 7M7 25Q21 19 34 18"/></svg>
            <svg class="ticket-star last" viewBox="0 0 32 42"><path d="M17 2c1 10 4 15 13 17-9 4-13 9-15 21-1-12-5-16-13-19 9-4 12-8 15-19Z"/></svg>
          </div>
          <div class="ticket-info"><h2 id="payout-heading">К выплате</h2>
            <div class="ticket-sum"><strong data-total>0,000</strong> <span>USDT</span></div>
            <div class="ticket-count"><span>Выбрано предметов</span><b data-count>0</b></div>
            <div class="ticket-count"><span>Процент скупки</span><b id="payout-rate">${rate(terms?.steam_price_discount_percent)}</b></div>
          </div>
          <div class="ticket-perforation" aria-hidden="true"></div>
          <div class="ticket-action"><button type="button" class="sell-action" data-sell>Продать<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></button><p class="meta" role="status" data-sale-feedback hidden></p>
            <button type="button" class="inventory-export" data-inventory-export disabled>Скачать цены</button>
            <p class="export-error" role="status" data-export-error hidden>Не удалось скачать цены. Попробуйте ещё раз.</p>
          </div>
        </aside>
        <div class="selection-accounts"><div class="accounts-heading"><h2>Аккаунты Steam</h2>
          <button class="owner-all" data-all-owners aria-pressed="true">Все</button>
          <button class="link-toggle" data-add-account data-add>＋ Добавить</button>
        </div><div class="chips demo-accounts" data-accounts></div>
          <p class="notice" data-inventory-error role="status" hidden></p>
        </div>
        <section class="inventory-list">
          <div class="inventory-toolbar"><label class="inventory-search">
            ${svg('M18.5 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l5 5')}
            <input data-search type="search" placeholder="Поиск по названию"
              aria-label="Поиск по названию" value="${esc(search)}">
          </label></div>
          <div class="inventory-actions"><span data-ratio aria-live="polite"></span>
            <label class="check-all"><input type="checkbox" data-choose><span data-all-label>Выбрать всё</span></label>
          </div>
          <div class="demo-items"></div>
        </section>
      </section></div></div>`;
      saleView = root.querySelector('#sell-page');
    }
    imageVisit++;
    root.querySelector('[data-history]').onclick = () => go('sell-history');
    root.querySelector('[data-add]').onclick = () => { flushInventoryChanges(); add(); };
    root.querySelector('[data-sell]').onclick = confirmSale;
    updateExport = mountInventoryExport({
      button: root.querySelector('[data-inventory-export]'),
      feedback: root.querySelector('[data-export-error]'),
      signal: page.signal,
      imageURL,
      flush: flushInventoryChanges,
      // Поиск и прокрутка меняют только видимые карточки. В файле нужен весь выбор.
      readRows: () => inventoryExportRows(allGroups, countPicked),
    });
    root.querySelector('[data-all-owners]').onclick = () => filterOwner('');
    const searchInput = root.querySelector('[data-search]'), searchSignal = page.signal;
    searchInput.oninput = (event) => {
      pendingSearch = event.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (!searchSignal.aborted) flushInventorySearch();
      }, 200);
    };
    searchSignal.addEventListener('abort', () => {
      commitInventorySearch();
      if (inventoryFrame !== undefined) cancelFrame(inventoryFrame);
      inventoryFrame = undefined;
    }, { once: true });
    root.querySelector('[data-choose]').onclick = (event) => {
      const checked = event.currentTarget.checked;
      flushInventoryChanges();
      selection.selectAll(rows.flatMap((row) => row.items), checked, {
        owners: [...filter].map(steamIdFromLink), searching: !!search.trim(),
      });
      updateAmounts();
    };
    bindItemControls(root.querySelector('.demo-items'));
    updateList();
  }

  // Выбранные аккаунты задают состав оценки и продажи, как в мини-аппе.
  function filterOwner(link) {
    flushInventoryChanges();
    if (!link) filter.clear();
    else if (!filter.delete(link)) filter.add(link);
    resetItemLists();
    updateList();
  }

  const keyOf = (row) => row.account.steam_id + ':' + row.asset_id;

  function updateList() {
    if (route !== 'sell') return;
    if (inventoryFrame !== undefined) cancelFrame(inventoryFrame);
    inventoryFrame = undefined;
    inventoryDirty = false;
    for (const link of filter) if (!inventories.has(link)) filter.delete(link);
    const allOwners = root.querySelector('[data-all-owners]');
    allOwners.setAttribute('aria-pressed', String(!filter.size));
    allOwners.hidden = !inventories.size;
    const entries = [];
    for (const [trade_link, { inventory }] of inventories) {
      if (inventory && (!filter.size || filter.has(trade_link))) entries.push({ trade_link, inventory });
    }
    if (entries.length !== allocationParts.length || entries.some((entry, index) =>
      entry.trade_link !== allocationParts[index].trade_link || entry.inventory !== allocationParts[index].inventory)) {
      allocated = allocateInventory(entries);
      allocationParts = entries;
    }

    // Обновляем только изменившиеся карточки. Остальные фото остаются в DOM.
    const box = root.querySelector('.demo-accounts');
    for (const node of [...box.children]) {
      if (inventories.get(node.link) !== node.state) node.remove();
    }
    const failures = [...inventories.values()].map((item) => item.error).filter(Boolean);
    const notice = root.querySelector('[data-inventory-error]');
    notice.hidden = !failures.length;
    notice.textContent = [...new Set(failures)].join(' ');
    let position = 0;
    for (const [link, state] of inventories) {
      let chip = box.children[position++];
      if (!chip || chip.link !== link) {
        const node = document.createElement('span');
        node.className = 'account-chip active';
        node.link = link;
        node.state = state;
        box.insertBefore(node, chip || null);
        chip = node;
      }
      const mode = state.loading ? 'loading' : state.error ? 'error' : 'ready';
      if (chip.dataset.mode === mode && (mode === 'ready' || chip.position === position)) {
        chip.querySelector('[data-filter]').setAttribute('aria-pressed', String(filter.has(link)));
        continue;
      }
      chip.dataset.mode = mode;
      chip.position = position;
      const person = state.inventory?.account || state.account;
      const label = person?.display_name || person?.steam_id || `Аккаунт ${position}`;
      const avatar = person ? portrait(person) : '<span class="avatar" aria-hidden="true">S</span>';
      const title = state.error ? state.error + ' · Повторить загрузку' : label;
      chip.innerHTML = `<button class="chip-account" data-state="${mode}" data-owner="${esc(steamIdFromLink(link) || link)}" data-filter title="${esc(title)}"
          aria-pressed="${filter.has(link)}" aria-busy="${!!state.loading}" ${state.loading ? 'disabled' : ''}>
        ${avatar}<span class="chip-details" data-chip-label="${esc(label)}">
          <span class="chip-name">${esc(label)}</span></span></button>
        <button data-retry-inventory aria-label="Повторить загрузку" title="${esc(title)}"
          ${state.error ? '' : 'hidden'}><span aria-hidden="true">↻</span></button>
        <button aria-label="Убрать аккаунт" data-remove>×</button>`;
      chip.querySelector('[data-retry-inventory]').onclick = () => loadOne(link);
      chip.querySelector('[data-filter]').onclick = () => {
        if (state.error) return loadOne(link);
        filterOwner(link);
      };
      chip.querySelector('[data-remove]').onclick = () => {
        flushInventoryChanges();
        removeAccount(link);
        updateList();
      };
    }
    updateItems();
  }

  // В одной карточке объединяем только копии с одинаковой ценой и доступностью.
  // Контейнеры идут первыми. Внутри категории сортируем по сумме группы.
  function groupItems() {
    if (groupedInventory !== allocated) {
      const groups = new Map();
      for (const asset of allocated) {
        const key = JSON.stringify([asset.market_hash_name, asset.price, asset.available]);
        if (!groups.has(key)) groups.set(key, { ...asset, key, count: 0, items: [], owners: new Set() });
        const group = groups.get(key);
        group.count++;
        group.owners.add(asset.account.display_name || asset.account.steam_id);
        if (asset.available) group.items.push(asset);
      }
      allGroups = [...groups.values()].sort(
        (a, b) => Number(b.available) - Number(a.available) ||
          Number(b.category === 'container') - Number(a.category === 'container') ||
          b.price * b.count - a.price * a.count || a.market_hash_name.localeCompare(b.market_hash_name, 'en'),
      );
      groupsByKey = new Map(allGroups.map((row) => [row.key, row]));
      for (const [key, node] of cachedItemNodes) {
        if (!groupsByKey.has(key)) cachedItemNodes.delete(key);
        else node.inventoryRow = undefined;
      }
      for (const state of inventoryLists.values()) {
        for (const key of state.heights.keys()) if (!groupsByKey.has(key)) state.heights.delete(key);
      }
      groupedInventory = allocated;
      groupedQuery = undefined;
    }
    const query = inventorySearchKey(search);
    if (groupedQuery !== query) {
      itemSearch.setQuery(query);
      queriedGroups = query ? allGroups.filter((group) => itemSearch.matches(group.market_hash_name)) : allGroups;
      groupedQuery = query;
    }
    return queriedGroups;
  }

  const countPicked = (row) => row.items.reduce((count, item) => count + Number(selection.picked(item)), 0);
  const quantity = (row) => row.selectedCount ?? (row.selectedCount = countPicked(row));
  function setQuantity(row, target) {
    const previous = quantity(row);
    selection.quantity(row.items, Math.max(0, Math.min(row.items.length, target)));
    updateAmounts(row, previous);
  }

  function splitAssetTitle(name) {
    const separator = name.indexOf(' | ');
    const type = separator < 0 ? name : name.slice(0, separator);
    const prefix = type.match(/^(★\s*)?(StatTrak™?|Souvenir)\s+(?=\S)/iu);
    // Префикс StatTrak™ у скина отделяем, в названии самого инструмента — сохраняем.
    const marked = prefix && (separator >= 0 || prefix[1]);
    const variant = marked ? prefix[2].toLowerCase().replace('™', '') : '';
    const base = marked ? (prefix[1] || '') + type.slice(prefix[0].length) : type;
    if (separator >= 0) return { variant, family: base, finish: name.slice(separator + 3) };
    const container = base.match(/^(.+) (Case|Terminal)$/);
    if (container)
      return { variant, family: container[2] === 'Case' ? 'Контейнер' : 'Терминал', finish: container[1] };
    return { variant, family: '', finish: base };
  }

  function itemRow(item, index) {
    const { variant, family, finish } = splitAssetTitle(item.market_hash_name);
    const type = {
      stattrak: '<abbr class="asset-variant stattrak" title="StatTrak™">ST<sup>™</sup></abbr>',
      souvenir: '<abbr class="asset-variant souvenir" title="Souvenir">SV</abbr>',
    }[variant] || '';
    const name = esc(item.market_hash_name);
    const picture = itemPicture(item, '◇');
    const art = item.available ? 'label' : 'div';
    const pick = `<input type="checkbox" data-pick aria-label="Выбрать ${name}">`;
    const controls = `<div class="asset-unit"><b>${fmt(item.price)}</b> USDT / шт.</div>
      <div class="asset-controls"><div class="stepper">
        <button data-sub aria-label="Уменьшить количество ${name}">−</button>
        <input type="text" inputmode="numeric" role="spinbutton" aria-valuemin="0"
          aria-valuemax="${item.count}" aria-label="Количество ${name}" data-qty autocomplete="off">
        <button data-plus aria-label="Увеличить количество ${name}">+</button></div>
        <strong class="asset-total"><span data-subtotal></span> <small>USDT</small></strong></div>`;
    const colour = /^[\da-f]{6}$/i.test(item.rarity_color)
      ? ' style="--rarity-color:#' + item.rarity_color + '"'
      : '';
    return `<article class="asset${item.available ? '' : ' unavailable'}" data-row="${index}"${colour}>
      <${art} class="asset-art">${item.available ? pick : ''}<span class="asset-stock">×${item.count}</span>
        <span class="asset-image">${picture}</span></${art}>
      <div class="asset-data">${family || type ? `<span class="asset-family">${type} ${esc(family)}</span>` : ''}
        <h4 class="asset-name" title="${name}">${esc(finish)}</h4>
        <div class="asset-owners">${esc([...item.owners].join(', '))}</div>
        ${item.available ? controls : ''}</div>
    </article>`;
  }

  function resetItemLists() {
    listLimits.yes = listLimits.no = 48;
    for (const grid of root.querySelectorAll('.asset-grid')) grid.scrollTop = 0;
    for (const state of inventoryLists.values()) {
      state.grid.scrollTop = 0;
      state.resetAnchor = true;
    }
  }

  function commitInventorySearch() {
    clearTimeout(searchTimer);
    const input = root.querySelector('[data-search]');
    const query = pendingSearch ?? input?.value;
    pendingSearch = undefined;
    if (query === undefined) return false;
    const changed = inventorySearchKey(query) !== inventorySearchKey(search);
    search = query;
    if (changed) resetItemLists();
    return changed;
  }

  function flushInventorySearch() {
    flushInventoryChanges();
  }

  function rebuildOffsets(state) {
    const offsets = [0];
    for (const { row } of state.groups) offsets.push(offsets.at(-1) + (state.heights.get(row.key) || state.estimate));
    state.offsets = offsets;
  }

  function rowAtOffset(state, offset) {
    let low = 0, high = state.groups.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (state.offsets[middle + 1] <= offset) low = middle + 1;
      else high = middle;
    }
    return Math.min(low, Math.max(0, state.groups.length - 1));
  }

  function scheduleInventoryWindow(state) {
    if (state.frame !== undefined) return;
    state.frame = frame(() => {
      state.frame = undefined;
      if (!state.signal.aborted && state.grid.isConnected) renderInventoryWindow(state);
    });
  }

  function inventoryList(section) {
    const kind = section.dataset.list, grid = section.querySelector('.asset-grid');
    let state = inventoryLists.get(kind);
    if (state?.grid === grid && state.signal === page.signal) return state;
    if (state?.grid !== grid) {
      state?.dispose();
      state = { kind, grid, section, groups: [], positions: new Map(),
        heights: new Map(), offsets: [0], pads: [], estimate: kind === 'yes' ? 90 : 64 };
    }
    state.signal = page.signal;
    state.dispose = () => {
      state.scroll = grid.scrollTop;
      if (state.frame !== undefined) cancelFrame(state.frame);
      state.frame = undefined;
      state.observer?.disconnect();
      state.observer = undefined;
    };
    inventoryLists.set(kind, state);
    if (state.scroll !== undefined) grid.scrollTop = state.scroll;
    grid.addEventListener('scroll', () => {
      if (state.virtual) return scheduleInventoryWindow(state);
      if (grid.scrollTop + grid.clientHeight < grid.scrollHeight - grid.clientHeight / 2 ||
        listLimits[kind] >= state.groups.length) return;
      listLimits[kind] += 48;
      scheduleInventoryWindow(state);
    }, { passive: true, signal: state.signal });
    // При переходе клавишей Tab заранее показываем следующую строку.
    grid.addEventListener('keydown', (event) => {
      if (!state.virtual || event.key !== 'Tab') return;
      const row = event.target.closest('[data-row]');
      if (!row) return;
      const controls = [...row.querySelectorAll('input, button')].filter((control) => !control.disabled);
      if (event.target !== controls[event.shiftKey ? 0 : controls.length - 1]) return;
      const next = state.positions.get(row.inventoryKey) + (event.shiftKey ? -1 : 1);
      const target = state.groups[next];
      if (!target || itemNodes.has(target.row.key)) return;
      event.preventDefault();
      grid.scrollTop = state.offsets[next];
      renderInventoryWindow(state);
      const nextControls = [...itemNodes.get(target.row.key).querySelectorAll('input, button')].filter((control) => !control.disabled);
      nextControls[event.shiftKey ? nextControls.length - 1 : 0]?.focus({ preventScroll: true });
    }, { signal: state.signal });
    if (window.ResizeObserver) {
      state.observer = new window.ResizeObserver(([entry]) => {
        if (state.width === entry.contentRect.width && state.height === entry.contentRect.height) return;
        state.width = entry.contentRect.width;
        state.height = entry.contentRect.height;
        // До новой разметки используем последние измеренные высоты.
        scheduleInventoryWindow(state);
      });
      state.observer.observe(grid);
    }
    state.signal.addEventListener('abort', state.dispose, { once: true });
    return state;
  }

  function updateRowAmount(element, row) {
    if (!row.available) return;
    const count = quantity(row), pick = element.querySelector('[data-pick]');
    setProperty(pick, 'checked', count > 0);
    setProperty(pick, 'disabled', submitting);
    const input = element.querySelector('[data-qty]');
    if ((document.activeElement !== input || input.value || count) && input.value !== String(count)) input.value = count;
    setProperty(input, 'disabled', submitting);
    setAttribute(input, 'aria-valuenow', count);
    setText(element.querySelector('[data-subtotal]'), fmt(count * row.price));
    setProperty(element.querySelector('[data-sub]'), 'disabled', submitting || !count);
    setProperty(element.querySelector('[data-plus]'), 'disabled', submitting || count === row.items.length);
  }

  // У больших списков в DOM остаются видимые строки и небольшой запас.
  // Учитываем реальную высоту длинных названий и списка владельцев.
  function renderInventoryWindow(state, measure = true) {
    const { grid, groups, offsets } = state, total = groups.length;
    const focused = grid.contains(document.activeElement) ? document.activeElement : null;
    const caret = focused?.matches('[data-qty]') ? [focused.selectionStart, focused.selectionEnd] : null;
    const anchor = rowAtOffset(state, grid.scrollTop), within = grid.scrollTop - (offsets[anchor] || 0);
    const visibleEnd = rowAtOffset(state, grid.scrollTop + (grid.clientHeight || 600));
    const from = state.virtual ? Math.max(0, anchor - virtualOverscan) : 0;
    const to = state.virtual ? Math.min(total, visibleEnd + virtualOverscan + 1)
      : Math.min(total, listLimits[state.kind]);
    const indices = Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
    const pinned = focused?.closest('[data-row]')?.inventoryKey;
    const pinnedIndex = state.positions.get(pinned);
    if (pinnedIndex !== undefined && (pinnedIndex < from || pinnedIndex >= to)) {
      indices.push(pinnedIndex); indices.sort((a, b) => a - b);
    }
    const desired = [], mounted = [];
    let previous = 0, padCount = 0;
    function gap(end) {
      if (!state.virtual || end <= previous) return;
      let pad = state.pads[padCount++];
      if (!pad) {
        pad = document.createElement('div'); pad.className = 'inventory-spacer';
        pad.setAttribute('aria-hidden', 'true'); state.pads.push(pad);
      }
      pad.style.height = Math.max(0, offsets[end] - offsets[previous]) + 'px';
      desired.push(pad);
    }
    for (const position of indices) {
      gap(position);
      const { row, index } = groups[position];
      let node = itemNodes.get(row.key);
      let returning = false;
      if (!node && cachedItemNodes.has(row.key)) {
        node = cachedItemNodes.get(row.key);
        cachedItemNodes.delete(row.key);
        itemNodes.set(row.key, node);
        returning = true;
      }
      if (!node) {
        const holder = document.createElement('div'); holder.innerHTML = itemRow(row, index);
        node = holder.firstElementChild; node.inventoryKey = row.key;
        node.inventoryImageURL = imageURL(row.icon_url) || '';
        node.inventoryImageVisit = imageVisit;
        itemNodes.set(row.key, node);
      }
      if (node.dataset.row !== String(index)) node.dataset.row = index;
      if (node.inventoryRow !== row) {
        setText(node.querySelector('.asset-stock'), '×' + row.count);
        const owners = node.querySelector('.asset-owners');
        setText(owners, [...row.owners].join(', '));
        owners.title = 'Аккаунты Steam · ' + owners.textContent;
        if (row.available) setAttribute(node.querySelector('[data-qty]'), 'aria-valuemax', row.items.length);
        node.inventoryRow = row;
      }
      const picture = node.querySelector('.asset-image'), url = imageURL(row.icon_url) || '';
      const eager = position >= anchor && position <= visibleEnd;
      if (node.inventoryImageURL !== url || (picture.dataset.imageFailed &&
        (returning || node.inventoryImageVisit !== imageVisit))) {
        syncPicture(picture, url, { eager });
        node.inventoryImageURL = url;
      }
      node.inventoryImageVisit = imageVisit;
      const img = picture.querySelector('img');
      if (img && eager && img.loading !== 'eager') img.loading = 'eager';
      updateRowAmount(node, row);
      desired.push(node); mounted.push({ node, row }); previous = position + 1;
    }
    gap(total);
    const keep = new Set(desired);
    let cursor = grid.firstElementChild;
    for (const node of desired) {
      if (node !== cursor) grid.insertBefore(node, cursor);
      cursor = node.nextElementSibling;
    }
    for (const node of [...grid.children]) if (!keep.has(node)) {
      node.remove();
      if (node.inventoryKey) {
        itemNodes.delete(node.inventoryKey);
        if (groupsByKey.has(node.inventoryKey)) {
          cachedItemNodes.delete(node.inventoryKey);
          cachedItemNodes.set(node.inventoryKey, node);
          while (cachedItemNodes.size > cachedItemLimit) cachedItemNodes.delete(cachedItemNodes.keys().next().value);
        }
      }
    }
    if (state.virtual && measure) {
      let changed = false;
      for (const { node, row } of mounted) {
        const height = node.getBoundingClientRect().height;
        if (height > 0 && Math.abs(height - (state.heights.get(row.key) || state.estimate)) > 0.5) {
          state.heights.set(row.key, height); changed = true;
        }
      }
      if (changed) {
        rebuildOffsets(state);
        grid.scrollTop = Math.max(0, state.offsets[anchor] + within);
        renderInventoryWindow(state, false);
        scheduleInventoryWindow(state);
      }
    }
    if (focused?.isConnected && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
      if (caret) focused.setSelectionRange(...caret);
    }
  }

  function updateItems() {
    rows = groupItems();
    recalculateInventoryTotals();
    const box = root.querySelector('.demo-items');
    root.querySelector('.inventory-toolbar').hidden = !inventories.size;
    root.querySelector('.inventory-actions').hidden = !inventories.size;
    if (!box.querySelector('[data-list]')) {
      itemNodes.clear();
      box.innerHTML = `<section data-list="yes"><h3 class="sr-only" id="ready-items">Готовы купить</h3>
          <div id="ready-results" class="asset-grid" tabindex="0" role="region" aria-labelledby="ready-items"></div></section>
        <section data-list="no"><h3 class="unavailable-heading" id="unavailable-items">${svg('M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3')}Недоступны для продажи</h3>
          <div class="asset-grid" tabindex="0" role="region" aria-labelledby="unavailable-items"></div></section>
        <button class="inventory-empty" data-no-accounts data-add-account data-add>${svg('M5 12h14M12 5v14')}
          <strong>Добавьте аккаунт Steam</strong></button>${linkActionButton()}
        <p class="inventory-empty" role="status" data-empty hidden></p>`;
    }
    for (const section of box.querySelectorAll('[data-list]')) {
      const state = inventoryList(section), { grid, kind } = state;
      if (state.source !== rows) {
        const anchor = rowAtOffset(state, grid.scrollTop), oldKey = state.groups[anchor]?.row.key;
        const within = grid.scrollTop - (state.offsets[anchor] || 0);
        state.source = rows;
        state.groups = rows.map((row, index) => ({ row, index })).filter(({ row }) => row.available === (kind === 'yes'));
        state.positions = new Map(state.groups.map(({ row }, index) => [row.key, index]));
        state.virtual = state.groups.length > virtualThreshold;
        rebuildOffsets(state);
        grid.scrollTop = state.resetAnchor ? 0 : Math.max(0, (state.offsets[state.positions.get(oldKey)] || 0) + within);
        state.resetAnchor = false;
      }
      section.hidden = !state.groups.length;
      grid.classList.toggle('scrollable', state.groups.length > (kind === 'yes' ? 10 : 4));
      grid.classList.toggle('virtualized', state.virtual);
      renderInventoryWindow(state);
    }
    box.querySelector('[data-no-accounts]').hidden = !!inventories.size;
    if (linkAction) box.querySelector('[data-link-action]').hidden = !!inventories.size;
    const empty = box.querySelector('[data-empty]');
    empty.hidden = !inventories.size || rows.length > 0;
    const states = [...inventories].filter(([link]) => !filter.size || filter.has(link)).map(([, state]) => state);
    empty.textContent = states.length && states.every((state) => state.error)
      ? 'Не удалось загрузить инвентарь. Повторите загрузку в списке аккаунтов.'
      : states.some((state) => state.loading) ? 'Загружаем инвентарь…'
        : search.trim() ? 'По этому названию ничего не найдено.' : 'Предметов нет.';
    paintInventoryTotals();
  }

  // Контейнер остаётся на экране при поиске и догрузке инвентарей.
  // Его обработчики устанавливаются один раз, независимо от количества строк.
  function bindItemControls(box) {
    box.onclick = (event) => {
      if (submitting) return;
      if (event.target.closest('[data-add]')) { flushInventoryChanges(); return add(); }
      if (linkAction && event.target.closest('[data-link-action]')) return loadLinks(linkAction.run());
      const element = event.target.closest('[data-row]');
      const button = event.target.closest('button');
      if (!element || !button) return;
      flushInventoryChanges();
      const row = rows[element.dataset.row];
      if (!row || row.key !== element.inventoryKey) return;
      if (button.hasAttribute('data-sub')) setQuantity(row, quantity(row) - 1);
      if (button.hasAttribute('data-plus')) setQuantity(row, quantity(row) + 1);
    };
    box.oninput = (event) => {
      if (submitting) return;
      const input = event.target;
      const value = input.value, checked = input.checked;
      const element = input.closest('[data-row]');
      if (!element) return;
      flushInventoryChanges();
      const row = rows[element.dataset.row];
      if (!row || row.key !== element.inventoryKey) return;
      if (input.matches('[data-pick]')) setQuantity(row, checked ? row.count : 0);
      if (input.matches('[data-qty]')) {
        if (/^\d*$/.test(value)) {
          input.value = value;
          setQuantity(row, Number(value));
        }
        else updateRowAmount(element, row);
      }
    };
    box.onfocusout = (event) => {
      if (event.target.matches('[data-qty]') && !event.target.value) event.target.value = '0';
    };
    box.onkeydown = (event) => {
      if (submitting || !event.target.matches('[data-qty]') || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const element = event.target.closest('[data-row]');
      flushInventoryChanges();
      const row = rows[element.dataset.row];
      if (!row || row.key !== element.inventoryKey) return;
      setQuantity(row, quantity(row) + (event.key === 'ArrowUp' ? 1 : -1));
    };
  }

  function recalculateInventoryTotals() {
    let count = 0, total = 0, available = 0, visible = 0, visibleChosen = 0;
    for (const row of allGroups) {
      row.selectedCount = countPicked(row);
      count += row.selectedCount;
      total += row.selectedCount * row.price;
      available += row.items.length;
    }
    for (const row of rows) {
      visible += row.items.length;
      visibleChosen += row.selectedCount;
    }
    inventoryTotals = { allocated, rows, count, total, available, visible, visibleChosen };
  }

  function paintInventoryTotals() {
    const { count, total, available, visible, visibleChosen } = inventoryTotals;
    setText(root.querySelector('[data-total]'), fmt(total));
    setText(root.querySelector('[data-count]'), count);
    const loading = [...inventories.values()].some((state) => state.loading);
    setProperty(root.querySelector('[data-sell]'), 'disabled', !count || submitting || loading);
    const participants = [...inventories].filter(([link]) => !filter.size || filter.has(link));
    updateExport({
      loading, empty: !participants.length,
      failed: participants.filter(([, state]) => state.error).length,
    });
    for (const control of root.querySelectorAll('[data-add], [data-remove], [data-filter], [data-retry-inventory], [data-all-owners]')) {
      setProperty(control, 'disabled', submitting || control.dataset.state === 'loading');
    }
    const choose = root.querySelector('[data-choose]');
    setProperty(choose, 'disabled', submitting || !visible);
    setProperty(choose, 'checked', visible > 0 && visibleChosen === visible);
    setProperty(choose, 'indeterminate', visibleChosen > 0 && visibleChosen < visible);
    setText(root.querySelector('[data-all-label]'), choose.checked ? 'Снять выбор' : 'Выбрать всё');
    setText(root.querySelector('[data-ratio]'), `Выбрано ${count} из ${available}`);
  }

  function updateAmounts(changedRow, previous) {
    // Одиночный счётчик меняет только свою строку и разницу в итогах.
    // Состав, массовый выбор и проверка продажи всегда пересчитываются целиком.
    if (changedRow && inventoryTotals?.allocated === allocated && inventoryTotals.rows === rows) {
      changedRow.selectedCount = countPicked(changedRow);
      const delta = changedRow.selectedCount - previous;
      inventoryTotals.count += delta;
      inventoryTotals.total += delta * changedRow.price;
      inventoryTotals.visibleChosen += delta;
      const element = itemNodes.get(changedRow.key);
      if (element) updateRowAmount(element, changedRow);
    } else {
      recalculateInventoryTotals();
      for (const element of itemNodes.values()) {
        const row = groupsByKey.get(element.inventoryKey);
        if (row) updateRowAmount(element, row);
      }
    }
    paintInventoryTotals();
  }

  function confirmSale() {
    if (submitting) return;
    flushInventoryUpdates();
    if (active) {
      showWarn({ warn: { code: 'open_deal_exists', details: { deal_id: active.deal_id } } });
      return;
    }
    const selected = selection.chosen(allocated.filter((row) => row.available));
    if (!selected.length) return;
    create(buildSaleRequest(selected));
  }

  function resetSale() {
    selection.reset();
    itemSearch.clearCache();
    for (const link of inventories.keys()) removeAccount(link);
    allocated = [];
    allocationParts = [];
    clearTimeout(searchTimer);
    pendingSearch = undefined;
    search = '';
    filter.clear();
    resetItemLists();
    if (route === 'sell') {
      root.querySelector('[data-search]').value = '';
      updateList();
    }
  }

  function saleTotals(count, value) {
    return `<dl class="deal-summary">
      <div><dt>Предметов</dt><dd>${count}</dd></div>
      <div><dt>Оценка предметов</dt><dd>${fmt(value)} <span>USDT</span></dd></div></dl>`;
  }

  function showCreation(body) {
    const items = body.accounts.flatMap((account) => account.items);
    const count = items.length;
    const value = items.reduce((sum, item) => sum + item.price, 0);
    showDialog(
      saleDialog,
      `<div class="creation-panel is-waiting">
      ${closeButton}<div class="creation-scene"><div><h2 id="deal-dialog-title">Создаём продажу</h2>
      <p class="creation-wait" role="status"><img src="/assets/brand-star.svg" alt="" width="34" height="34">
      <span>Пожалуйста,<br>подождите</span></p></div>
      <div class="creation-art" aria-hidden="true"><img src="/assets/sale-waiting.webp" alt=""></div>
      </div>${saleTotals(count, value)}</div>`,
    );
  }

  // Не очищаем ключ, если команда могла дойти до сервера, но клиент не
  // получил пригодную для отображения квитанцию.
  const submitSale = createIdempotentAction(async (operation, config) => {
    const deal = await api(operation, config);
    if (!deal?.deal_id || !Object.hasOwn(statuses, deal.status) || !deal.timestamps ||
        !deal.totals || !Array.isArray(deal.trade_groups)) throw new Error('Missing sale receipt');
    return deal;
  }, 'createDeal', ['forbidden', 'invalid_request', 'not_found'], api.attempts);

  async function checkUncertainSale(body) {
    const box = modal('Проверяем статус продажи', `<p role="status" data-check>Запрашиваем историю продаж…</p>
      <button type="button" class="btn" data-view-sales>Открыть историю продаж</button>`);
    const signal = modalReads.signal;
    box.querySelector('[data-view-sales]').onclick = () => go('sell-history');
    const notice = box.querySelector('[data-check]');
    let result;
    try {
      const sales = await api('listDeals', { query: { limit: pageSize }, signal, fresh: true });
      if (signal.aborted) return;
      const items = body.accounts.flatMap((account) => account.items);
      const total = items.reduce((sum, item) => sum + item.price, 0);
      const match = sales.items.some(({ totals }) => totals.selected_items_count === items.length &&
        totals.selected_total_value === total);
      const current = sales.items.find((deal) => deal.status === 'active');
      if (current) renderBanner(current);
      result = match ? 'В истории есть продажа на ту же сумму с тем же количеством предметов. Проверьте её перед повтором.' :
        'Среди последних продаж совпадений пока нет. Продажа всё ещё может появиться в истории.';
    } catch {
      if (signal.aborted) return;
      result = 'Не удалось загрузить историю продаж.';
    }
    // История не содержит ключей идемпотентности. Совпадение не доказывает успех.
    box.querySelector('#dialog-title').textContent = 'Результат продажи неизвестен';
    notice.textContent = result + ' При повторной отправке тех же предметов на тех же условиях используем прежний ключ.';
  }

  async function create(body) {
    if (submitting) return;
    submitting = true;
    updateAmounts();
    if (!active) showCreation(body);
    const turn = dialogId;
    try {
      // Проверку можно прервать закрытием окна. Уже отправленная продажа
      // выполняется независимо от экрана и сохраняет ключ идемпотентности.
      const previous = terms;
      const current = await api('getSaleTerms', { fresh: true, signal: modalReads.signal });
      if (stopped || turn !== dialogId) return;
      displayTerms(current);
      if (body.accounts.length > current.max_accounts) return showAccountLimit(current.max_accounts, body.accounts.length);
      const actual = body.accounts.flatMap((account) => account.items).reduce((sum, item) => sum + item.price, 0);
      if (actual < current.min_deal) {
        return showSaleError({ warn: { code: 'min_deal_amount', details: { minimum: current.min_deal, actual } } });
      }
      if (current.steam_price_discount_percent !== previous.steam_price_discount_percent) {
        message('Условия продажи изменились', 'Обновляем оценку инвентаря. Проверьте сумму перед продажей.');
        void loadBatch(body.accounts.map((account) => account.trade_link));
        return;
      }
      const deal = await submitSale(body);
      if (stopped) return;
      resetSale();
      if (turn === dialogId) await openDeal(deal.deal_id, deal);
      else renderBanner(deal);
    } catch (err) {
      if (turn !== dialogId) return;
      if (err.uncertain) await checkUncertainSale(body);
      else if (err.warn?.code === 'quote_changed') showQuoteReview(body, err.warn.details);
      else showSaleError(err);
    } finally {
      submitting = false;
      if (!stopped && route === 'sell') updateAmounts();
    }
  }

  function quoteCell(side, label) {
    const units = side.units
      .map((unit) => `<small>${unit.quantity} шт. × ${fmt(unit.price)} USDT</small>`)
      .join('');
    return `<td><span class="quote-mobile-label">${label}</span>
      <strong>${fmt(side.purchase_total_value)} USDT</strong>${units || '<small>0 шт.</small>'}</td>`;
  }

  // Итоги охватывают весь выбор, включая неизменившиеся позиции. В раскрываемом
  // списке нужны только отличия, включая исчезнувшие копии и изменение цены.
  function showQuoteReview(body, details) {
    const { before, after, items, minimum } = details;
    const changes = items
      .map(
        (item) => `<tr><th scope="row">
      <span class="quote-item">${image(item)}<span lang="en">${esc(item.market_hash_name)}</span></span></th>
      ${quoteCell(item.before, 'Было')}${quoteCell(item.after, 'Стало')}</tr>`,
      )
      .join('');
    const canSell = after.quantity > 0 && after.purchase_total_value >= minimum;
    const hint = after.quantity
      ? `Для продажи выберите предметы на сумму от ${fmt(minimum)} USDT.`
      : 'В обновлённом выборе нет доступных предметов.';
    const confirm = `<button class="btn primary" data-create>Продать за ${fmt(after.purchase_total_value)} USDT</button>`;

    showDialog(
      saleDialog,
      `<div class="dialog-inner quote-review">
      <div class="dialog-top"><h2 id="deal-dialog-title">Оценка изменилась</h2>${closeButton}</div>
      <table class="quote-totals" aria-label="Сравнение оценки">
        <thead><tr><td></td><th>Было</th><th>Стало</th></tr></thead>
        <tbody>
          <tr><th scope="row">Сумма</th><td>${money(before.purchase_total_value)}</td>
            <td>${money(after.purchase_total_value)}</td></tr>
          <tr><th scope="row">Предметов</th><td>${before.quantity}</td><td>${after.quantity}</td></tr>
        </tbody>
      </table>
      <details class="quote-details" open><summary>Сравнить предметы</summary>
        <div class="quote-items-scroll"><table class="quote-items" aria-label="Изменения по предметам">
          <thead><tr><th>Предмет</th><th>Было</th><th>Стало</th></tr></thead>
          <tbody>${changes}</tbody></table></div>
      </details>
      ${canSell ? '' : `<p>${hint}</p>`}
      <div class="modal-actions"><button class="btn" data-close>К выбору предметов</button>
        ${canSell ? confirm : ''}</div>
    </div>`,
      () => {
        // Пользователь вернулся к выбору. Обновляем только участвовавшие аккаунты.
        // Новые копии после переоценки не добавляются к прежнему выбору молча.
        for (const account of body.accounts) {
          const steam_id = steamIdFromLink(account.trade_link);
          selection.preserve(steam_id, account.items.map((item) => ({ ...item, account: { steam_id } })));
        }
        void loadBatch(body.accounts.map((account) => account.trade_link));
        updateList();
      },
    );

    if (canSell) {
      // Не принимаем новую цену молча. Обновлённый запрос содержит только
      // одобренные пользователем копии и ни одного случайного нового предмета.
      dialog.querySelector('[data-create]').onclick = () => {
        let revised;
        try {
          revised = applyQuoteChanges(body, details);
        } catch {
          closeModal();
          message('Не удалось сверить оценку', 'Дождитесь обновления инвентаря и выберите предметы ещё раз.');
          return;
        }
        create(revised);
      };
    }
  }

  function identity(person) {
    if (!person) return '<span class="deal-account-identity"><strong>—</strong></span>';
    return `<span class="deal-account-identity">${portrait(person)}
      <strong>${esc(person.display_name || person.steam_id)}</strong></span>`;
  }

  function tradeCredit(trade) {
    if (trade.status === 'completed') return '<small class="record-credit">✓ Зачислено на баланс</small>';
    if (trade.status !== 'on_hold') return '';
    const until = trade.timestamps.hold_until
      ? 'с ' + holdFormat.format(new Date(trade.timestamps.hold_until))
      : 'после холда';
    return `<small class="record-credit hold">${icons.clock} Зачисление ${until}</small>`;
  }

  function tradeLink(trade) {
    if (tradeAction) {
      return `<button type="button" class="small-link" data-trade="${esc(trade.trade_id)}">${esc(tradeAction.label)} ↗</button>`;
    }
    // Предложение открываем только на сайте Steam. Статус принятия
    // узнаём по ответу сервера, а не по самому переходу по ссылке.
    if (!/^https:\/\/steamcommunity\.com\/tradeoffer\/[1-9]\d*\/?$/.test(trade.offer_url)) return '';
    return `<a class="small-link" href="${esc(trade.offer_url)}" target="_blank" rel="noopener noreferrer">Открыть в Steam ↗</a>`;
  }

  function tradeCard(trade, live) {
    const link = live && trade.status === 'active' ? tradeLink(trade) : '';
    const action = link ? `<span class="deal-offer-reference">${link}</span>` : '';
    return `<li class="deal-offer" data-key="trade-${esc(trade.trade_id)}">
      <span class="deal-offer-heading">${identity(trade.buyer_account)}
        <span class="status ${tone(trade.status)}">${tradeStatuses[trade.status]}</span></span>
      <span class="deal-offer-terms">${action || tradeCredit(trade)}
        <span class="deal-offer-amount">${fmt(trade.totals.offered_total_value)} USDT</span></span></li>`;
  }

  function groupCount({ selected_items_count, offered_items_count }) {
    return `<p class="meta">В трейдах: ${offered_items_count} из ${selected_items_count} шт.</p>`;
  }

  // Пока отправка идёт, unoffered_items — очередь. Только после её
  // завершения там останутся предметы, для которых не удалось создать трейд.
  function hasUnsentItems(group) {
    return group.status !== 'preparing' && group.unoffered_items.length > 0;
  }

  function groupCard(group, live) {
    const { seller_account, status, trades } = group;
    const preparing = status === 'preparing' ? '<span class="status live">Готовим предложение</span>' : '';
    const failed =
      status === 'failed' || hasUnsentItems(group)
        ? '<span class="status not-sent">Не удалось создать трейд</span>'
        : '';
    const offers = trades.map((trade) => tradeCard(trade, live)).join('');
    return `<li class="deal-route" data-key="owner-${esc(seller_account.steam_id)}"><div class="deal-route-owner">
      <span class="deal-route-label"><span>Ваш аккаунт </span>Steam</span>
      ${identity(seller_account)}${groupCount(group.totals)}</div>
      <div class="deal-route-offers">
        <span class="deal-route-label">Трейды <span class="support-brand-phrase">от ${miniWordmark}</span></span>
        ${preparing}${failed}
        ${offers ? `<ul class="deal-offers">${offers}</ul>` : ''}</div></li>`;
  }

  function saleTitle(deal) {
    if (deal.status === 'canceled') return 'Продажа отменена';
    if (deal.status === 'in_progress') return 'Продажа в процессе';
    if (deal.status === 'on_hold') return 'Продажа в холде';
    if (deal.status === 'completed') return 'Продажа завершена';
    const groups = deal.trade_groups;
    const offers = groups.flatMap((group) => group.trades);
    if (groups.every((group) => group.status === 'failed')) return 'Трейды не отправлены';
    if (offers.some((trade) => trade.status === 'unknown')) return 'Уточняем статус трейдов';
    if (!offers.length) return 'Готовим трейды';
    if (groups.some((group) => group.status === 'preparing')) return 'Готовим остальные трейды';
    if (groups.some(hasUnsentItems)) return 'Отправлена часть трейдов';
    if (offers.some(accepted) && !offers.some((trade) => trade.status === 'active')) {
      return offers.every(accepted) ? 'Трейды приняты' : 'Принята часть трейдов';
    }
    return 'Примите трейды в Steam';
  }

  function accepted(trade) {
    return trade.status === 'on_hold' || trade.status === 'completed';
  }

  function showReceipt(deal) {
    const offers = deal.trade_groups
      .flatMap((group) => group.trades)
      .filter((trade) => ['active', 'canceled', 'on_hold', 'completed'].includes(trade.status));
    const received = offers.filter(accepted);
    if (!received.length) return false;
    const hold = received.filter((trade) => trade.status === 'on_hold');
    const step = (symbol, state, title, text) => `<li>
      <span class="receipt-marker ${state}">${symbol}</span>
      <div><strong>${title}</strong><p>${text}</p></div></li>`;
    const check = svg('m5 12 4 4L19 6');
    const checking = deal.trade_groups.some(
      (group) => group.status === 'preparing' || group.trades.some((trade) => trade.status === 'unknown'),
    );
    const word = plural.select(offers.length) === 'one' ? 'трейда' : 'трейдов';
    const info =
      `Вы приняли ${received.length} из ${offers.length} ${word} в Steam.` +
      (checking ? ' Остальные предложения ещё проверяются.' : '');
    const payout = hold.length
      ? 'Когда защита закончится, проверим обмены и зачислим деньги за полученные предметы.'
      : `На ваш баланс зачислено ${fmt(deal.totals.credited_total_value)} USDT.`;
    showDialog(
      saleDialog,
      `<section class="deal-receipt">
      <header><h2 id="deal-dialog-title">Приём завершён</h2>${closeButton}</header>
      <ol>${step(check, 'done', 'Трейды приняты', info)}
        ${
          hold.length
            ? step(
                icons.clock,
                'now',
                'Действует защита Steam',
                `В холде ${fmt(deal.totals.hold_total_value)} USDT за принятые предметы.`,
              )
            : step(check, 'done', 'Предметы получены', 'Steam подтвердил получение предметов.')
        }
        ${step(icons.wallet, hold.length ? 'later' : 'done', hold.length ? 'Зачисление на баланс' : 'Зачислено на баланс', payout)}
      </ol>
      <footer><button class="btn" data-view-sales>К истории продаж <span aria-hidden="true">→</span></button>
        <button class="btn primary" data-close>Готово</button></footer></section>`,
    );
    dialog.querySelector('[data-view-sales]').onclick = () => go('sell-history');
    return true;
  }

  // В завершённой продаже учитываем только принятые трейды. До решения
  // пользователя и при полной отмене показываем всю первоначальную оценку.
  function saleSummary(deal) {
    if (deal.status === 'on_hold' || deal.status === 'completed') {
      const received = deal.trade_groups.flatMap((group) => group.trades).filter(accepted);
      return {
        count: received.reduce((sum, trade) => sum + trade.totals.offered_items_count, 0),
        value: deal.totals.hold_total_value + deal.totals.credited_total_value,
      };
    }
    return { count: deal.totals.selected_items_count, value: deal.totals.selected_total_value };
  }

  // Сводка не зависит от сотен строк с предметами внутри каждого трейда.
  function dealState(deal) {
    return JSON.stringify([deal.status, deal.totals, deal.timestamps.acceptance_deadline,
      deal.trade_groups.map((group) => [group.seller_account, group.status, group.totals,
        group.unoffered_items.length, group.trades.map((trade) => [
          trade.trade_id, trade.buyer_account, trade.status, trade.totals, trade.offer_url, trade.timestamps.hold_until,
        ])])]);
  }

  // Используем запись из ответа создания или истории, когда она уже полная.
  // Обновление статуса выполняем только для открытой, незавершённой продажи.
  async function openDeal(deal_id, record, receipt = false, preserve = false) {
    clearTimeout(poll);
    if (!record && !preserve) {
      const cached = active?.deal_id === deal_id ? active : null;
      const summary = cached ? saleSummary(cached) : null;
      showDialog(saleDialog, `<div class="dialog-inner">
        <div class="dialog-top"><h2 id="deal-dialog-title">Продажа</h2>${closeButton}</div>
        ${summary ? saleTotals(summary.count, summary.value) : ''}
        <p class="dialog-lead" role="status">Обновляем статус трейдов…</p></div>`);
    }
    const turn = ++dialogId;
    try {
      const deal = record || (await api('getDeal', { params: { deal_id }, signal: modalReads.signal, fresh: true }));
      if (stopped || turn !== dialogId) return;
      displayedDeal = deal;
      const live = deal.status === 'active';
      if (live || active?.deal_id === deal_id) renderBanner(deal);
      if (receipt && !live && deal.status !== 'in_progress' && showReceipt(deal)) return;
      const cards = deal.trade_groups.map((group) => groupCard(group, live)).join('');
      const { count, value } = saleSummary(deal);
      const nothingSent = deal.trade_groups.every((group) => group.status === 'failed');
      const showTimer = live && !nothingSent && deal.timestamps.acceptance_deadline;
      let lead = 'Нажмите «Подтвердить», чтобы завершить приём.';
      let controls = `<button class="btn danger" data-finish="cancel">Отмена</button>
        <button class="btn primary" data-finish="confirm">Подтвердить</button>`;
      if (!live) {
        lead = deal.status === 'canceled' ? 'Обмен не состоялся.' : 'Статус каждого трейда виден в истории.';
        controls = '<button class="btn primary" data-close>Готово</button>';
      } else if (nothingSent) {
        lead = 'Не удалось создать трейд для этой продажи.';
        controls = '<button class="btn primary" data-finish="cancel">Закрыть продажу</button>';
      }
      showDialog(
        saleDialog,
        `<div class="dialog-inner">
        <div class="dialog-top"><div><h2 id="deal-dialog-title">${saleTitle(deal)}</h2>
          <p class="meta id-text">Продажа ${esc(deal_id)}</p></div>${closeButton}</div>
        ${saleTotals(count, value)}
        ${showTimer ? '<div class="timer"><span>Время на принятие</span><strong data-deadline></strong></div>' : ''}
        <p class="dialog-lead">${lead}</p>
        <ul class="deal-routes" data-key="routes" aria-label="Трейды по аккаунтам Steam">${cards}</ul>
        <p class="notice error" data-deal-error role="status" hidden></p>
        <div class="modal-actions" data-trade-actions>${controls}</div></div>`,
        undefined, preserve,
      );
      tick();
      for (const button of dialog.querySelectorAll('[data-trade]')) {
        button.onclick = async () => {
          const current = dialogId;
          button.disabled = true;
          try {
            await tradeAction.run(button.dataset.trade);
            if (!stopped && current === dialogId) await openDeal(deal_id, undefined, receipt, true);
          } catch (err) {
            if (!stopped && current === dialogId) showWarn(err);
          }
        };
      }
      for (const button of dialog.querySelectorAll('[data-finish]')) {
        button.onclick = () => finish(deal_id, button.dataset.finish);
      }
      if (live || deal.status === 'in_progress') watchDeal(deal, receipt);
    } catch (err) {
      if (turn === dialogId) showWarn(err);
    }
  }

  function watchDeal(deal, receipt = false) {
    const turn = dialogId;
    poll = setTimeout(async () => {
      if (turn !== dialogId || stopped) return;
      if (document.hidden) return watchDeal(deal, receipt);
      try {
        const updated = await api('getDeal', { params: { deal_id: deal.deal_id }, background: true, signal: modalReads.signal });
        if (turn !== dialogId) return;
        // Не перерисовываем неизменившиеся карточки и раскрытые списки.
        const notice = dialog.querySelector('[data-deal-error]');
        if (notice && !notice.hidden) notice.hidden = true;
        if (dealState(updated) === dealState(deal)) watchDeal(updated, receipt);
        else openDeal(updated.deal_id, updated, receipt, true);
      } catch (err) {
        if (turn !== dialogId || stopped) return;
        const notice = dialog.querySelector('[data-deal-error]');
        if (notice) { notice.hidden = false; notice.textContent = 'Не удалось обновить продажу. Попробуем ещё раз.'; }
        watchDeal(deal, receipt);
      }
    }, 1000);
  }

  async function finish(deal_id, action, force = false) {
    clearTimeout(poll);
    const turn = ++dialogId;
    for (const button of dialog.querySelectorAll('button')) button.disabled = true;
    try {
      const body = force ? { action, force } : { action };
      const deal = await api('finishDeal', { params: { deal_id }, body });
      if (stopped) return;
      renderBanner(null);
      if (turn !== dialogId) {
        if (route === 'sell') updateList();
        return;
      }
      await go(route);
      if (stopped || dialogId !== turn + 1) return;
      await openDeal(deal_id, deal, true);
    } catch (err) {
      if (turn !== dialogId) return;
      if (['trades_pending', 'trades_accepted'].includes(err.warn?.code)) {
        showFinishWarning(deal_id, action, err.warn);
      } else {
        for (const button of dialog.querySelectorAll('button')) button.disabled = false;
        const notice = dialog.querySelector('[data-deal-error]');
        if (notice) { notice.hidden = false; notice.textContent = err.error || err.warn ? issueText(err.error || err.warn) : 'Не удалось выполнить действие. Повторите попытку.'; }
        // Запрос мог дойти до сервера: продолжаем узнавать его результат,
        // не повторяя финансовую команду без действия пользователя.
        if (displayedDeal?.deal_id === deal_id) watchDeal(displayedDeal, true);
      }
    }
  }

  // При подтверждении могут оставаться активные трейды, при отмене — уже
  // принятые. Повтор с force разрешён только после явного решения пользователя.
  function showFinishWarning(deal_id, action, warn) {
    const details = warn.details;
    let title, text, label;
    if (warn.code === 'trades_accepted') {
      title = `Вы уже приняли ${details.accepted_count} из ${details.offered_count} в Steam`;
      text = 'Если отменить приём, принятые трейды будут учтены.';
      if (details.accepted_count < details.offered_count) text += ' Оставшиеся предложения будут закрыты.';
      label = 'Отменить приём';
    } else {
      title = details.trade_ids.length
        ? 'Приняты не все трейды'
        : details.sending
          ? 'Трейды ещё отправляются'
          : 'Уточняем статус трейдов';
      text = 'Можно вернуться к трейдам или завершить приём. Все принятые предложения будут учтены.';
      label = 'Завершить приём';
    }
    // Как в мини-апе, предупреждение находится прямо под списком трейдов.
    const actions = dialog.querySelector('[data-trade-actions]');
    dialog.querySelector('.dialog-lead')?.remove();
    dialog.querySelector('[data-finish-warning]')?.remove();
    const error = dialog.querySelector('[data-deal-error]');
    if (error) error.hidden = true;
    for (const button of dialog.querySelectorAll('button')) button.disabled = false;
    actions.insertAdjacentHTML(
      'beforebegin',
      `<div class="notice info" role="alert" data-finish-warning>
      <strong>${esc(title)}</strong><p>${esc(text)}</p></div>`,
    );
    actions.innerHTML = `<button class="btn" data-return>Вернуться к трейдам</button>
      <button class="btn ${action === 'cancel' ? 'danger' : 'primary'}" data-force>${label}</button>`;
    dialog.querySelector('[data-return]').onclick = () => openDeal(deal_id);
    dialog.querySelector('[data-force]').onclick = () => finish(deal_id, action, true);
  }

  const statusIcons = {
    active: ['live', '<path d="M13 2 4.5 13h6L10 22l9.5-12h-7z"/>'],
    in_progress: [
      'live',
      '<path d="M4.5 10a8 8 0 0 1 13-4L20 9m0-5v5h-5m4.5 5a8 8 0 0 1-13 4L4 15m0 5v-5h5"/>',
    ],
    on_hold: [
      'wait',
      '<rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    ],
    completed: ['good', '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'],
    canceled: ['bad', '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>'],
  };

  function statusIcon(phase) {
    const [tone, paths] = Object.hasOwn(statusIcons, phase) ? statusIcons[phase] : statusIcons.in_progress;
    return `<span class="mini-record-icon ${tone}" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg></span>`;
  }

  const plural = new Intl.PluralRules('ru-RU');
  function countLabel(count) {
    const unit = { one: 'предмет', few: 'предмета', many: 'предметов' };
    return `${count} ${unit[plural.select(count)]}`;
  }

  const shownAssets = new WeakMap();
  function bindTradeTables(itemsByTrade) {
    for (const section of dialog.querySelectorAll('details[data-key]')) {
      const items = itemsByTrade.get(section.dataset.key);
      const content = section.querySelector('[data-trade-assets]');
      let state = shownAssets.get(content);
      if (state && !sameAssetRows(state.items, items, state.limit)) {
        const limit = state.limit;
        content.replaceChildren();
        shownAssets.delete(content);
        state = undefined;
        if (section.open) reveal(limit);
      }
      function reveal(count = 50) {
        if (!state) {
          content.innerHTML = `<table class="trade-items"><caption class="sr-only">Предметы и стоимость в USDT</caption>
            <thead><tr><th>Предмет</th><th>Шт.</th><th>За шт., USDT</th><th>Сумма, USDT</th></tr></thead>
            <tbody></tbody></table><button class="btn" type="button" data-more-items>Показать ещё</button>`;
          state = { items, limit: 0 };
          shownAssets.set(content, state);
        }
        const rows = items.slice(state.limit, state.limit + count);
        if (rows.length) {
          content.querySelector('tbody').insertAdjacentHTML('beforeend', rows.map((item) => `<tr><th scope="row">
            <span class="trade-item">${image(item)}${esc(item.market_hash_name)}</span></th>
            <td>${item.quantity}</td><td>${fmt(item.purchase_total_value / item.quantity)}</td>
            <td><strong>${fmt(item.purchase_total_value)}</strong></td></tr>`).join(''));
          state.limit += rows.length;
        }
        const more = content.querySelector('[data-more-items]');
        setProperty(more, 'hidden', state.limit >= items.length);
        more.onclick = () => reveal();
      }
      if (state) {
        state.items = items;
        reveal(0);
      } else if (section.open) reveal();
      section.ontoggle = () => { if (section.open && !state) reveal(); };
      modalReads.signal.addEventListener('abort', () => {
        section.ontoggle = null;
        const more = content.querySelector('[data-more-items]');
        if (more) more.onclick = null;
      }, { once: true });
    }
  }

  function sameAssetRows(previous, items, limit) {
    if (items.length < limit) return false;
    for (let index = 0; index < limit; index++) {
      const old = previous[index], item = items[index];
      if (old.market_hash_name !== item.market_hash_name || old.quantity !== item.quantity ||
          old.purchase_total_value !== item.purchase_total_value || old.icon_url !== item.icon_url) return false;
    }
    return true;
  }

  function historyTrade(key, trade, items, tables) {
    tables.set(key, items);
    const count = trade?.totals.offered_items_count ?? items.reduce((sum, item) => sum + item.quantity, 0);
    const value = trade?.totals.offered_total_value ?? items.reduce((sum, item) => sum + item.purchase_total_value, 0);
    const badge = trade
      ? `<span class="status ${tone(trade.status)}">${tradeStatuses[trade.status]}</span>`
      : '<span class="status not-sent">Не удалось создать трейд</span>';
    const owner = trade ? identity(trade.buyer_account) : '<strong>Отправитель —</strong>';
    const date = (trade && tradeCredit(trade)) || '<span class="record-date">—</span>';
    return `<details class="trade-record" data-key="${esc(key)}">
      <summary><span class="record-label"><span class="history-offer-label">${owner}</span></span>
        ${date}<span class="trade-status-action">${badge}</span>
        <span class="record-amount">${fmt(value)} USDT</span></summary>
      <div class="record-content"><p class="meta id-text">ID трейда: ${esc(trade?.trade_id || '—')}</p>
        <h4 class="trade-assets-title">Предметы · ${count}</h4>
        <div data-trade-assets></div>
      </div></details>`;
  }

  function historyGroup(group, tables) {
    const seller = group.seller_account.steam_id;
    const trades = group.trades.map((trade) => historyTrade('trade-' + trade.trade_id, trade, trade.items, tables)).join('');
    const failed = hasUnsentItems(group) ? historyTrade('failed-' + seller, null, group.unoffered_items, tables) : '';
    return `<li class="recipient-record" data-key="owner-${esc(seller)}">
      <div class="recipient-heading">${identity(group.seller_account)}</div>
      ${groupCount(group.totals)}
      <div class="trade-list">${trades}${failed}</div>
    </li>`;
  }

  // Полная сущность уже есть в истории. Для активной продажи показываем
  // известные суммы сразу, а действия — после подтверждения её статуса.
  function showDetails(deal, preserve = false) {
    if (deal.status === 'active') {
      renderBanner(deal);
      return openDeal(deal.deal_id);
    }
    const { count, value } = saleSummary(deal);
    const total = deal.trade_groups.reduce((sum, group) => sum + group.trades.length, 0);
    const tables = new Map();
    showDialog(
      detailsDialog,
      `<header class="dialog-top">
      <h2 id="mini-sale-title">Детали продажи</h2>${closeButton}</header>
      <div class="record-content">
        <div class="mini-detail-summary">${statusIcon(deal.status)}
          <div><strong>${money(value)}</strong><p>${countLabel(count)}</p></div>
          <span class="status ${tone(deal.status)}">${statuses[deal.status]}</span>
        </div>
        <time class="mini-detail-date">${stamp(deal.timestamps.created_at)} МСК</time>
        <div class="summary-line"><div><p class="meta id-text">ID продажи: ${esc(deal.deal_id)}</p>
          <h4 class="trade-assets-title">Трейды · ${total}</h4></div></div>
        <ul class="deal-recipients">${deal.trade_groups.map((group) => historyGroup(group, tables)).join('')}</ul>
      </div>`,
      undefined, preserve,
    );
    bindTradeTables(tables);
    if (!['in_progress', 'on_hold'].includes(deal.status)) return;
    function refresh() {
      const turn = dialogId;
      poll = setTimeout(async () => {
        if (turn !== dialogId || stopped) return;
        if (document.hidden) return refresh();
        try {
          const current = await api('getDeal', { params: { deal_id: deal.deal_id }, background: true, signal: modalReads.signal });
          if (turn !== dialogId || stopped) return;
          if (dealState(deal) !== dealState(current)) return showDetails(current, true);
        } catch { /* Сохраняем детали и повторяем обновление после временной ошибки. */ }
        if (turn === dialogId && !stopped) refresh();
      }, 15000);
    }
    refresh();
  }

  // Догрузка и фоновое обновление используют одну карту записей: повтор
  // первой страницы не дублирует строки и не сбрасывает уже открытые страницы.
  function bindHistory({ section, signal, operation, createdAt, signature, display, empty }) {
    const list = section.querySelector('.mini-record-list');
    const more = section.querySelector('[data-more], [data-load-more]');
    const query = { limit: pageSize };
    const idOf = (item) => item.deal_id || item.withdrawal_id;
    let state = historyLists.get(list);
    if (!state) {
      const notice = document.createElement('p');
      notice.className = 'meta';
      notice.hidden = true;
      notice.setAttribute('role', 'status');
      list.before(notice);
      state = { records: new Map(), notice, interval: 15000 };
      historyLists.set(list, state);
    }
    const { records, notice } = state;
    let timer, loading = false, pendingRefresh = false;
    function bind(record, reuse) {
      record.controller?.abort();
      record.controller = new window.AbortController();
      display(record.node, record.item, record.controller.signal, () => record.item, reuse);
    }
    function draw(data, firstPage) {
      const replacing = firstPage && !state.expanded;
      const incoming = new Set(data.items.map(idOf));
      const structural = (replacing && incoming.size !== records.size) || data.items.some((item) => {
        const previous = records.get(idOf(item));
        return !previous || previous.date !== createdAt(item);
      });
      const restore = structural && window.scrollY > 0 && rememberPosition(
        [...list.children].filter((node) => !replacing || incoming.has(node.dataset.recordId)));
      if (replacing) {
        for (const [id, record] of records) {
          if (incoming.has(id)) continue;
          record.controller?.abort();
          record.node.remove();
          records.delete(id);
        }
      }
      const changedRecords = [];
      let changed = structural;
      if (!records.size && data.items.length) list.replaceChildren();
      for (const item of data.items) {
        const id = idOf(item);
        let record = records.get(id);
        if (!record) {
          const node = document.createElement('div');
          node.className = 'mini-record';
          node.dataset.recordId = id;
          records.set(id, record = { node });
        }
        // Даже при прежнем тексте строки в деталях нужны свежие данные.
        const key = signature(item);
        record.item = item;
        if (record.key === key) continue;
        changed = true;
        record.key = key;
        record.date = createdAt(item);
        changedRecords.push(record);
      }
      if (structural) {
        let lastDay, next = list.firstElementChild;
        const order = [...records.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
        for (const { node, date } of order) {
          const label = day(date);
          if (lastDay !== label) setAttribute(node, 'data-day', label);
          else if (node.dataset.day) delete node.dataset.day;
          lastDay = label;
          if (node !== next) list.insertBefore(node, next);
          next = node.nextElementSibling;
        }
      }
      // К моменту привязки строка уже в документе. Первый тик обратного
      // отсчёта отмены вывода проверяет isConnected.
      for (const record of changedRecords) bind(record, false);
      if (!records.size && (!state.first || changed)) list.innerHTML = `<p class="mini-history-empty" role="status">${empty}</p>`;
      if (!state.first) list.removeAttribute('aria-busy');
      if (!firstPage || !state.expanded) state.cursor = data.next_cursor;
      setProperty(more, 'hidden', !state.cursor);
      if (firstPage) {
        state.interval = changed || !state.first ? 15000 : Math.min(60000, state.interval * 2);
        state.first = data;
        state.updated = now();
      }
      state.live = [...records.values()].some(({ item }) => ['active', 'in_progress', 'on_hold', 'processing'].includes(item.status));
      if (state.live) state.interval = 15000;
      if (restore) restore();
    }
    function schedule() {
      clearTimeout(timer);
      if (signal.aborted || document.hidden) return;
      if (pendingRefresh) {
        pendingRefresh = false;
        void refresh();
      } else {
        const ttl = api.remaining?.(operation, { query });
        timer = setTimeout(refresh, state.interval > 15000 ? state.interval : ttl || 15000);
      }
    }
    async function read(append = false, force = false) {
      if (signal.aborted || document.hidden) return;
      if (loading) {
        if (!append) pendingRefresh = true;
        return;
      }
      if (!force && !append && dialog.open && state.first && !state.live) return;
      clearTimeout(timer);
      loading = true;
      if (!more.hidden) more.disabled = true;
      try {
        const next = await api(operation, {
          query: append ? { ...query, cursor: state.cursor } : query,
          signal, background: !append && !force && !!state.first, fresh: force,
        });
        if (signal.aborted) return;
        if (append) state.expanded = true;
        if (append || next !== state.first) draw(next, !append);
        if (!append) {
          state.stale = false;
          staleNotice(notice, null);
        }
      } catch (issue) {
        if (signal.aborted) return;
        if (append) showWarn(issue);
        else if (state.first) {
          state.stale = true;
          staleNotice(notice, state.updated, () => read(false, true));
        } else {
          list.removeAttribute('aria-busy');
          list.innerHTML = '<p class="mini-history-empty" role="status">Не удалось загрузить историю.</p>' +
            '<button type="button" class="btn" data-retry>Повторить</button>';
          list.querySelector('[data-retry]').onclick = () => read(false, true);
        }
      } finally {
        loading = false;
        if (!signal.aborted) {
          if (more.disabled) more.disabled = false;
          schedule();
        }
      }
    }
    function refresh() { return read(); }
    function resume() {
      if (!signal.aborted && !document.hidden && !loading) void refresh();
    }
    onHistoryResume = resume;
    more.onclick = () => { if (state.cursor) void read(true); };
    document.addEventListener('visibilitychange', resume, { signal });
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      if (onHistoryResume === resume) onHistoryResume = undefined;
      for (const record of records.values()) record.controller.abort();
      more.onclick = null;
      more.disabled = false;
    }, { once: true });
    api.onInvalidate?.(operation, signal, () => {
      state.interval = 15000;
      if (loading) pendingRefresh = true;
      else void read(false, true);
    });
    for (const record of records.values()) bind(record, true);
    const saved = api.peek?.(operation, { query });
    if (saved && saved !== state.first) draw(saved, true);
    if (state.stale) staleNotice(notice, state.updated, () => read(false, true));
    if (!state.first) {
      list.setAttribute('aria-busy', 'true');
      list.innerHTML = '<div class="history-placeholder" role="status" aria-label="Загружаем историю">' +
        '<span aria-hidden="true"></span>'.repeat(3) + '</div>';
    }
    void refresh();
  }

  function history(signal) {
    if (!salesScreen) {
      root.innerHTML = `<section id="history" class="mini-history">
        <header class="mini-history-head"><button data-mini-back aria-label="Назад">${icons.back}</button>
          <h1>История продаж</h1></header>
        <div class="mini-record-list"></div><button class="btn" data-more hidden>Показать ещё</button></section>`;
      salesScreen = root.querySelector('#history');
      salesScreen.querySelector('[data-mini-back]').onclick = () => go(back);
    } else root.replaceChildren(salesScreen);
    bindHistory({
      section: salesScreen,
      signal,
      operation: 'listDeals',
      createdAt: (deal) => deal.timestamps.created_at,
      empty: 'Здесь появятся ваши продажи.',
      signature(deal) {
        const { count, value } = saleSummary(deal);
        return [deal.status, deal.timestamps.created_at, count, value].join('|');
      },
      display(record, deal, scope, readCurrent, reuse) {
        if (reuse) return;
        const { count, value } = saleSummary(deal);
        if (record.firstElementChild) {
          const badge = record.querySelector('.status');
          if (badge.textContent !== statuses[deal.status]) {
            record.querySelector('.mini-record-icon').outerHTML = statusIcon(deal.status);
            badge.className = 'status ' + tone(deal.status);
            setText(badge, statuses[deal.status]);
          }
          setText(record.querySelector('.mini-record-title'), countLabel(count));
          setText(record.querySelector('time'), time(deal.timestamps.created_at) + ' · №' + deal.deal_id.slice(0, 8));
          const price = record.querySelector('.mini-record-money').firstChild;
          if (price.nodeValue !== fmt(value) + ' ') price.nodeValue = fmt(value) + ' ';
          return;
        }
        record.innerHTML = `<div class="mini-record-card"><button class="mini-record-open">
          ${statusIcon(deal.status)}
          <span class="mini-record-title">${countLabel(count)}</span>
          <time class="mini-record-sub">${time(deal.timestamps.created_at)} · №${esc(deal.deal_id.slice(0, 8))}</time>
          <span class="mini-record-money">${money(value)}</span>
          <span class="status ${tone(deal.status)}">${statuses[deal.status]}</span></button></div>`;
        record.querySelector('button').onclick = () => showDetails(readCurrent());
      },
    });
  }

  let activeTimer;
  async function refreshActive() {
    if (stopped) return;
    try {
      if (!document.hidden && !dialog.open && !submitting) {
        const sales = await api('listDeals', { query: { status: 'active' }, signal: lifetime.signal, background: true });
        if (!stopped && !dialog.open && !submitting) renderBanner(sales.items[0]);
      }
    } catch { /* Баннер остаётся на месте до следующей успешной проверки. */ }
    if (!stopped) activeTimer = setTimeout(refreshActive, 15000);
  }
  nav.hidden = false;
  void go('home');
  void refreshActive();
  const clock = setInterval(tick, 1000);
  return {
    stop() {
      stopped = true;
      lifetime.abort();
      nav.onclick = null;
      document.removeEventListener('error', hideBrokenImage, true);
      document.removeEventListener('load', pictureReady, true);
      for (const link of inventories.keys()) removeAccount(link);
      page.abort();
      clearInterval(clock);
      clearTimeout(activeTimer);
      root.replaceChildren();
      dismiss = undefined;
      closeModal();
    },
  };
}
