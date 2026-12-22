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
function startMiniApp(document, homeTemplate, api, options = {}) {
  const { linkAction, addressAction, tradeAction, now = Date.now, pageSize = 25 } = options;
  const window = document.defaultView;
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
  const rate = (n) => `−${n.toLocaleString('ru-RU')}%`;
  // Группируем продажи и выводы по одному московскому дню. Переиспользуем
  // форматтеры для всех строк истории, в том числе при загрузке новой страницы.
  const timeZone = 'Europe/Moscow';
  const dateFormat = new Intl.DateTimeFormat('ru-RU', { timeZone, dateStyle: 'long' });
  const timeFormat = new Intl.DateTimeFormat('ru-RU', { timeZone, timeStyle: 'short' });
  const holdFormat = new Intl.DateTimeFormat('ru-RU', { timeZone });
  const day = (iso) => dateFormat.format(new Date(iso));
  const time = (iso) => timeFormat.format(new Date(iso));
  const stamp = (iso) => `${day(iso)} · ${time(iso)}`;
  const drawings = {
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
  let back = 'sell',
    filter = '',
    search = '',
    submitting = false;
  let page = new window.AbortController();
  let dialogId = 0,
    dismiss,
    poll;
  let allocated = [],
    rows = [];
  const inventories = new Map();
  const prices = new Map();
  const selection = new Set();
  const wallet = createWallet({
    api,
    now,
    historyPage,
    bindHistory,
    time,
    stamp,
    addressAction,
    go,
    esc,
    fmt,
    showDialog,
    auxiliaryDialog,
    closeModal,
    showWarn,
    icons,
    document,
    window,
  });

  // Если внешняя картинка недоступна, оставляем букву или значок.
  function hideBrokenImage(event) {
    if (event.target.tagName === 'IMG') event.target.remove();
  }
  document.addEventListener('error', hideBrokenImage, true);

  function itemPicture(item, fallback = '') {
    const url = drawings[item.market_hash_name] || item.icon_url;
    return url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : fallback;
  }

  function image(item) {
    return `<span class="mini-case-art">${icons.box}${itemPicture(item)}</span>`;
  }

  function portrait(account) {
    const letter = Array.from(account.display_name || 'S')[0];
    const picture = account.avatar_url
      ? `<img src="${esc(account.avatar_url)}" referrerpolicy="no-referrer" alt="">`
      : '';
    return `<span class="avatar">${esc(letter)}${picture}</span>`;
  }

  function closeModal() {
    clearTimeout(poll);
    dialogId++;
    dialog.close();
    dialog.replaceChildren();
    const callback = dismiss;
    dismiss = undefined;
    callback?.();
  }

  // Для всех окон одинаково обрабатываем закрытие и переход между шагами.
  const closeButton = '<button aria-label="Закрыть окно" class="icon-btn" data-close>×</button>';
  function showDialog(target, html, onDismiss) {
    clearTimeout(poll);
    dialogId++;
    dismiss = onDismiss;
    if (dialog !== target) {
      dialog.close();
      dialog.replaceChildren();
      dialog = target;
    }
    dialog.oncancel = (event) => {
      event.preventDefault();
      closeModal();
    };
    // При изменении статуса переиспользуем уже загруженные аватарки.
    const images = new Map();
    for (const img of dialog.querySelectorAll('.avatar img')) {
      if (!images.has(img.src)) images.set(img.src, []);
      images.get(img.src).push(img);
    }
    const next = document.createElement('div');
    next.innerHTML = html;
    for (const img of next.querySelectorAll('.avatar img')) {
      const previous = images.get(img.src)?.shift();
      if (previous) img.replaceWith(previous);
    }
    dialog.replaceChildren(...next.childNodes);
    for (const button of dialog.querySelectorAll('[data-close]')) button.onclick = closeModal;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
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
    modal(
      title,
      `<p>${esc(text)}</p><div class="demo-actions">
      <button class="btn primary" data-close>Понятно</button></div>`,
    );
  }

  // Поля API на английском. Локализация зависит от кода и данных предупреждения.
  function showWarn(err) {
    if (stopped || err.name === 'AbortError') return;
    const issue = err.warn || err.error;
    if (!issue) {
      message('Не удалось выполнить запрос', 'Проверьте соединение и повторите попытку.');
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
    active = deal?.status === 'active' ? deal : null;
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
    if (!left && !dialog.open) return renderBanner(null);
    const label = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    banner.querySelector('.open-deal-clock').textContent = label;
    const timer = dialog.querySelector('[data-deadline]');
    if (timer) timer.textContent = label;
  }

  // При смене вкладки снимаем её обработчики и игнорируем запоздалые ответы.
  // Загрузка инвентарей и отправленные команды живут независимо от вкладки.
  async function go(next) {
    page.abort();
    page = new window.AbortController();
    const { signal } = page;
    if (next === 'sell-history' && route !== 'sell-history') back = route === 'profile' ? 'profile' : 'sell';
    closeModal();
    route = next;
    for (const link of nav.querySelectorAll('a')) {
      if (next.startsWith(link.dataset.tab)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    try {
      if (next === 'home') await home(signal);
      else if (next === 'sell') sell();
      else if (next === 'sell-history') await history(signal);
      else await wallet(next, root, signal);
    } catch (err) {
      if (!signal.aborted) showWarn(err);
    }
  }

  nav.onclick = (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    go(link.dataset.tab);
  };

  function entry() {
    const linkControl = linkAction
      ? `<button class="trade-privacy-link" data-link-action>${esc(linkAction.label)} ${icons.arrow}</button>`
      : `<a class="trade-privacy-link" target="_blank" rel="noopener noreferrer" href="https://steamcommunity.com/my/tradeoffers/privacy">Моя трейд-ссылка ${icons.arrow}</a>`;
    return `<div class="link-form">
      <span class="link-instructions">До ${terms.max_accounts} ссылок · Одна на строку</span>
      ${linkControl}
      <label class="trade-field">${icons.link}<textarea rows="1" autocomplete="off"
        placeholder="Трейд-ссылка Steam" aria-label="Трейд-ссылка Steam"></textarea></label>
      <button class="btn primary demo-submit" hidden>Оценить</button></div>`;
  }

  function bindEntry(element) {
    const input = element.querySelector('textarea');
    const button = element.querySelector('.demo-submit');
    input.oninput = () => {
      button.hidden = !input.value.trim();
      input.rows = Math.min(3, input.value.split('\n').length);
    };
    if (linkAction) {
      element.querySelector('[data-link-action]').onclick = () => loadLinks(linkAction.run());
    }
    button.onclick = () =>
      loadLinks(
        input.value
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean),
      );
  }

  function priceRows(items) {
    return items
      .map(
        (item) => `<div class="mini-case">${image(item)}
      <span>${esc(item.market_hash_name)}</span>
      <strong>${money(item.price)}</strong></div>`,
      )
      .join('');
  }

  // Прайс-лист приходит целиком. Поиск и порционная отрисовка не требуют повторного GET.
  function allPrices(items) {
    const box = modal(
      'Все цены',
      `<input type="search" class="demo-search" placeholder="Поиск по названию"
      aria-label="Поиск по названию"><div data-price-rows></div>
      <button class="btn" data-more hidden>Показать ещё</button>`,
    );
    const input = box.querySelector('input');
    const list = box.querySelector('[data-price-rows]');
    const more = box.querySelector('[data-more]');
    let matches, offset;
    function append() {
      const part = matches.slice(offset, offset + 40);
      list.insertAdjacentHTML('beforeend', priceRows(part) || '<p>Ничего не найдено</p>');
      offset += part.length;
      more.hidden = offset >= matches.length;
    }
    input.oninput = () => {
      const query = input.value.toLowerCase().trim();
      matches = items.filter((item) => item.market_hash_name.toLowerCase().includes(query));
      offset = 0;
      list.replaceChildren();
      append();
    };
    more.onclick = append;
    input.oninput();
  }

  function slogans() {
    root.querySelector('#mini-slogans')?.classList.toggle('demo-next');
  }

  async function home(signal) {
    root.innerHTML = homeTemplate;
    root.querySelector('#rate').textContent = rate(terms.steam_price_discount_percent);
    const sale = root.querySelector('#sale');
    sale.innerHTML = `<div class="link-ticket"><div class="link-intro">
      <h2>Оценить инвентарь</h2></div>${entry()}</div>`;
    bindEntry(sale);
    root.querySelector('.mini-promises').onclick = slogans;
    const link = root.querySelector('[data-prices]');
    link.removeAttribute('title');
    link.onclick = (event) => event.preventDefault();
    const data = await api('listPrices');
    if (signal.aborted) return;
    const list = root.querySelector('#containers');
    // Как в мини-апе, на главной показываем пять популярных контейнеров.
    // Список «Все цены» ниже получает весь ответ в исходном порядке.
    const names = Object.keys(drawings);
    const popular = new Map();
    for (const item of data.items) {
      const name = item.market_hash_name;
      if (Object.hasOwn(drawings, name) && !popular.has(name)) popular.set(name, item);
      if (popular.size === names.length) break;
    }
    const featured = names.map((name) => popular.get(name)).filter(Boolean);
    // Если одного из популярных предметов сейчас нет в прайсе, заполняем
    // свободную строку следующей доступной позицией из ответа сервера.
    for (const item of data.items) {
      if (featured.length >= names.length) break;
      if (!featured.includes(item)) featured.push(item);
    }
    list.innerHTML = priceRows(featured) || '<p class="meta">Сейчас нет цен для показа.</p>';
    list.setAttribute('aria-busy', 'false');
    link.onclick = (event) => {
      event.preventDefault();
      allPrices(data.items);
    };
  }

  function add() {
    const box = auxiliaryDialog('account-picker');
    // В API нет списка недавних аккаунтов, поэтому достаточно поля со ссылками.
    bindEntry(
      showDialog(
        box,
        `<div class="dialog-inner">
      <div class="dialog-top"><h2 id="account-picker-title">Добавить аккаунты Steam</h2>${closeButton}</div>
      ${entry()}</div>`,
      ),
    );
  }

  // Отправляем новые ссылки одним запросом. Сервер загружает аккаунты
  // параллельно, а их порядок в интерфейсе задан порядком добавления в Map.
  function loadLinks(links) {
    // В потоке нет самих ссылок. Сопоставляем ответы по Steam ID, поэтому
    // при нескольких токенах одного владельца используем последнюю ссылку.
    const pending = new Map(links.map((link) => [steamIdFromLink(link) || link, link]));
    const all = new Set([...inventories.keys()].map((link) => steamIdFromLink(link) || link));
    for (const id of pending.keys()) all.add(id);
    if (all.size > terms.max_accounts) return showAccountLimit(terms.max_accounts, all.size);

    const incoming = [...pending.values()].filter((link) => {
      const state = inventories.get(link);
      return !state || state.error;
    });
    // Замена токена не должна передвигать аккаунт в конец очереди.
    const previous = [...inventories];
    inventories.clear();
    for (const [link, state] of previous) {
      inventories.set(pending.get(steamIdFromLink(link)) || link, state);
    }

    if (incoming.some((link) => !inventories.has(link))) {
      // Новый аккаунт должен быть виден сразу, даже если до этого был выбран другой.
      search = filter = '';
      const input = root.querySelector('[data-search]');
      if (input) input.value = '';
    }
    void loadBatch(incoming);
    if (route === 'sell') {
      closeModal();
      updateList();
    } else {
      go('sell');
    }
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
      updateList();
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
      updateList();
    }
  }

  function sell() {
    root.innerHTML = `<div id="sell-page" data-selection><div class="mini-home-ticket">
      <section id="sale" class="sale-active">
        <div class="selection-title"><h1>Ваш инвентарь</h1>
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
            <div class="ticket-count"><span>Процент скупки</span><b id="payout-rate">${rate(terms.steam_price_discount_percent)}</b></div>
          </div>
          <div class="ticket-perforation" aria-hidden="true"></div>
          <div class="ticket-action"><button type="button" class="sell-action" data-sell>Продать<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></button><p class="meta" role="status" data-sale-feedback hidden></p>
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
    root.querySelector('[data-history]').onclick = () => go('sell-history');
    root.querySelector('[data-add]').onclick = add;
    root.querySelector('[data-sell]').onclick = confirmSale;
    root.querySelector('[data-all-owners]').onclick = () => filterOwner('');
    root.querySelector('[data-search]').oninput = (event) => {
      search = event.target.value;
      updateItems();
    };
    root.querySelector('[data-choose]').onclick = (event) => {
      for (const row of rows) setQuantity(row, event.currentTarget.checked ? row.keys.length : 0);
      updateAmounts();
    };
    bindItemControls(root.querySelector('.demo-items'));
    updateList();
  }

  // Смена видимого аккаунта не меняет ни общий лимит, ни выбор других аккаунтов.
  function filterOwner(link) {
    filter = link;
    root.querySelector('[data-all-owners]').setAttribute('aria-pressed', String(!filter));
    for (const chip of root.querySelector('.demo-accounts').children) {
      chip.querySelector('[data-filter]').setAttribute('aria-pressed', String(chip.link === filter));
    }
    updateItems();
  }

  // Уникальность копии определяется аккаунтом и Steam asset_id.
  const keyOf = (row) => row.account.steam_id + ':' + row.asset_id;

  function updateList() {
    if (route !== 'sell') return;
    if (!inventories.has(filter)) filter = '';
    root.querySelector('[data-all-owners]').setAttribute('aria-pressed', String(!filter));

    // Сначала распределяем общий лимит на все аккаунты. Поиск и фильтрация
    // не должны «освобождать» лимит предметов, которые сейчас не видны.
    const entries = [];
    for (const [trade_link, { inventory }] of inventories) {
      if (inventory) entries.push({ trade_link, inventory });
    }
    allocated = allocateInventory(entries);
    prices.clear();
    for (const row of allocated) if (row.available) prices.set(keyOf(row), row.price);
    for (const key of selection) if (!prices.has(key)) selection.delete(key);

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
        chip.querySelector('[data-filter]').setAttribute('aria-pressed', String(link === filter));
        continue;
      }
      chip.dataset.mode = mode;
      chip.position = position;
      const person = state.inventory?.account || state.account;
      const label = person?.display_name || person?.steam_id || `Аккаунт ${position}`;
      const avatar = person ? portrait(person) : '<span class="avatar" aria-hidden="true">S</span>';
      const title = state.error ? state.error + ' · Повторить загрузку' : label;
      chip.innerHTML = `<button class="chip-account" data-state="${mode}" data-filter title="${esc(title)}"
          aria-pressed="${link === filter}" aria-busy="${!!state.loading}" ${state.loading ? 'disabled' : ''}>
        ${avatar}<span class="chip-details" data-chip-label="${esc(label)}">
          <span class="chip-name">${esc(label)}</span></span></button>
        <button data-retry-inventory aria-label="Повторить загрузку" title="${esc(title)}"
          ${state.error ? '' : 'hidden'}><span aria-hidden="true">↻</span></button>
        <button aria-label="Убрать аккаунт" data-remove>×</button>`;
      chip.querySelector('[data-retry-inventory]').onclick = () => loadOne(link);
      chip.querySelector('[data-filter]').onclick = () => {
        if (state.error) return loadOne(link);
        filterOwner(filter === link ? '' : link);
      };
      chip.querySelector('[data-remove]').onclick = () => {
        removeAccount(link);
        updateList();
      };
    }
    updateItems();
  }

  // В одной карточке объединяем только копии с одинаковой ценой и доступностью.
  // Контейнеры идут первыми. Внутри категории сортируем по сумме группы.
  function groupItems() {
    const groups = new Map();
    const query = search.toLowerCase().trim();
    for (const asset of allocated) {
      if (filter && asset.trade_link !== filter) continue;
      if (!asset.market_hash_name.toLowerCase().includes(query)) continue;
      const key = JSON.stringify([asset.market_hash_name, asset.price, asset.available]);
      if (!groups.has(key)) groups.set(key, { ...asset, count: 0, keys: [], owners: new Set() });
      const group = groups.get(key);
      group.count++;
      group.owners.add(asset.account.display_name || asset.account.steam_id);
      if (asset.available) group.keys.push(keyOf(asset));
    }
    return [...groups.values()].sort(
      (a, b) =>
        Number(b.available) - Number(a.available) ||
        Number(b.category === 'container') - Number(a.category === 'container') ||
        b.price * b.count - a.price * a.count ||
        a.market_hash_name.localeCompare(b.market_hash_name, 'en'),
    );
  }

  const quantity = (row) => row.keys.reduce((count, key) => count + Number(selection.has(key)), 0);

  function setQuantity(row, target) {
    if (target <= 0 || target >= row.keys.length) {
      for (const key of row.keys) {
        if (target <= 0) selection.delete(key);
        else selection.add(key);
      }
      return;
    }
    // При изменении количества уже выбранные копии остаются у прежних владельцев.
    const count = quantity(row);
    if (target > count) {
      const extra = row.keys.filter((key) => !selection.has(key)).slice(0, target - count);
      for (const key of extra) selection.add(key);
    } else if (target < count) {
      const remove = row.keys.filter((key) => selection.has(key)).slice(Math.max(0, target));
      for (const key of remove) selection.delete(key);
    }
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
    const type = { stattrak: 'ST™', souvenir: 'SV' }[variant] || '';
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
      <div class="asset-data"><span class="asset-family">${type} ${esc(family)}</span>
        <h4 class="asset-name" title="${name}">${esc(finish)}</h4>
        <div class="asset-owners">${esc([...item.owners].join(', '))}</div>
        ${item.available ? controls : ''}</div>
    </article>`;
  }

  function updateItems() {
    rows = groupItems();
    const box = root.querySelector('.demo-items');
    root.querySelector('.inventory-toolbar').hidden = !inventories.size;
    root.querySelector('.inventory-actions').hidden = !inventories.size;
    const ready = [],
      other = [];
    rows.forEach((row, i) => (row.available ? ready : other).push(itemRow(row, i)));
    box.innerHTML = `<section data-list="yes" ${ready.length ? '' : 'hidden'}>
        <div id="ready-results" class="asset-grid">${ready.join('')}</div></section>
      <section data-list="no" ${other.length ? '' : 'hidden'}>
        <h3 class="unavailable-heading">${svg('M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3')}Недоступны для продажи</h3>
        <div class="asset-grid">${other.join('')}</div></section>`;
    if (!rows.length) {
      const loading = [...inventories.values()].some((state) => state.loading);
      const empty = loading
        ? 'Загружаем инвентарь…'
        : search
          ? 'Ничего не найдено'
          : 'Нет предметов для продажи';
      box.innerHTML = inventories.size
        ? `<p class="inventory-empty">${empty}</p>`
        : `<button class="inventory-empty" data-no-accounts data-add-account data-add>${svg('M5 12h14M12 5v14')}
          <strong>Добавьте аккаунт Steam</strong></button>`;
    }
    updateAmounts();
  }

  // Контейнер остаётся на экране при поиске и догрузке инвентарей.
  // Его обработчики устанавливаются один раз, независимо от количества строк.
  function bindItemControls(box) {
    box.onclick = (event) => {
      if (event.target.closest('[data-add]')) return add();
      const element = event.target.closest('[data-row]');
      const button = event.target.closest('button');
      if (!element || !button) return;
      const row = rows[element.dataset.row];
      if (button.hasAttribute('data-sub')) setQuantity(row, quantity(row) - 1);
      if (button.hasAttribute('data-plus')) setQuantity(row, quantity(row) + 1);
      updateAmounts();
    };
    box.oninput = (event) => {
      const input = event.target;
      const row = rows[input.closest('[data-row]').dataset.row];
      if (input.matches('[data-pick]')) setQuantity(row, input.checked ? row.count : 0);
      if (input.matches('[data-qty]') && /^\d*$/.test(input.value)) setQuantity(row, Number(input.value));
      updateAmounts();
    };
    box.onfocusout = (event) => {
      if (event.target.matches('[data-qty]') && !event.target.value) event.target.value = '0';
    };
    box.onkeydown = (event) => {
      if (!event.target.matches('[data-qty]') || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const row = rows[event.target.closest('[data-row]').dataset.row];
      setQuantity(row, quantity(row) + (event.key === 'ArrowUp' ? 1 : -1));
      updateAmounts();
    };
  }

  function updateAmounts() {
    // В билете учитываем весь выбор. В счётчике списка — только видимые строки.
    let total = 0;
    for (const key of selection) total += prices.get(key);
    root.querySelector('[data-total]').textContent = fmt(total);
    root.querySelector('[data-count]').textContent = selection.size;
    const loading = [...inventories.values()].some((state) => state.loading);
    root.querySelector('[data-sell]').disabled = !selection.size || submitting || loading;
    let visible = 0, chosen = 0;
    for (const element of root.querySelectorAll('[data-row]')) {
      const row = rows[element.dataset.row];
      if (!row.available) continue;
      const count = quantity(row);
      visible += row.keys.length;
      chosen += count;
      element.querySelector('[data-pick]').checked = count > 0;
      const input = element.querySelector('[data-qty]');
      if (document.activeElement !== input || input.value || count) input.value = count;
      input.setAttribute('aria-valuenow', count);
      element.querySelector('[data-subtotal]').textContent = fmt(count * row.price);
      element.querySelector('[data-sub]').disabled = !count;
      element.querySelector('[data-plus]').disabled = count === row.keys.length;
    }
    const choose = root.querySelector('[data-choose]');
    choose.disabled = !visible;
    choose.checked = visible > 0 && chosen === visible;
    root.querySelector('[data-all-label]').textContent = choose.checked ? 'Снять выбор' : 'Выбрать всё';
    root.querySelector('[data-ratio]').textContent = `Выбрано ${chosen} из ${visible}`;
  }

  function confirmSale() {
    const selected = allocated.filter((row) => row.available && selection.has(keyOf(row)));
    create(buildSaleRequest(selected));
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

  // Сервер ещё раз проверяет выбранные копии, общий лимит и цену.
  // Если ответ потерялся, повторяем тот же запрос с прежним ключом. При
  // изменении выбора или явном отказе сервера нужен новый ключ.
  const submitSale = createIdempotentAction(api, 'createDeal', ['forbidden', 'invalid_request', 'not_found']);
  async function create(body) {
    if (submitting) return;
    submitting = true;
    root.querySelector('[data-sell]').disabled = true;
    if (!active) showCreation(body);
    const turn = dialogId;
    try {
      const deal = await submitSale(body);
      if (stopped) return;
      if (turn === dialogId) await openDeal(deal.deal_id, deal);
      else renderBanner(deal);
    } catch (err) {
      if (turn !== dialogId) return;
      if (err.warn?.code === 'quote_changed') showQuoteReview(body, err.warn.details);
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
      <details class="quote-details"><summary>Сравнить предметы</summary>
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
    return `<li class="deal-offer">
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
    return `<li class="deal-route"><div class="deal-route-owner">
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

  // Используем запись из ответа создания или истории, когда она уже полная.
  // Обновление статуса выполняем только для открытой, незавершённой продажи.
  async function openDeal(deal_id, record, receipt = false) {
    clearTimeout(poll);
    const turn = ++dialogId;
    try {
      const deal = record || (await api('getDeal', { params: { deal_id } }));
      if (stopped || turn !== dialogId) return;
      const live = deal.status === 'active';
      if (live || active?.deal_id === deal_id) renderBanner(deal);
      if (receipt && !live && showReceipt(deal)) return;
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
        <ul class="deal-routes" aria-label="Трейды по аккаунтам Steam">${cards}</ul>
        <div class="modal-actions" data-trade-actions>${controls}</div></div>`,
      );
      tick();
      for (const button of dialog.querySelectorAll('[data-trade]')) {
        button.onclick = async () => {
          const current = dialogId;
          button.disabled = true;
          try {
            await tradeAction.run(button.dataset.trade);
            if (!stopped && current === dialogId) await openDeal(deal_id);
          } catch (err) {
            if (!stopped && current === dialogId) showWarn(err);
          }
        };
      }
      for (const button of dialog.querySelectorAll('[data-finish]')) {
        button.onclick = () => finish(deal_id, button.dataset.finish);
      }
      if (live || deal.status === 'in_progress') watchDeal(deal);
    } catch (err) {
      if (turn === dialogId) showWarn(err);
    }
  }

  function watchDeal(deal) {
    const turn = dialogId;
    poll = setTimeout(async () => {
      if (turn !== dialogId || stopped) return;
      if (document.hidden) return watchDeal(deal);
      try {
        const updated = await api('getDeal', { params: { deal_id: deal.deal_id }, background: true });
        if (turn !== dialogId) return;
        // Не перерисовываем неизменившиеся карточки и раскрытые списки.
        if (JSON.stringify(updated) === JSON.stringify(deal)) watchDeal(deal);
        else openDeal(updated.deal_id, updated);
      } catch (err) {
        if (turn === dialogId) showWarn(err);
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
      selection.clear();
      prices.clear();
      for (const link of inventories.keys()) removeAccount(link);
      allocated = [];
      search = filter = '';
      if (turn !== dialogId) {
        if (route === 'sell') updateList();
        return;
      }
      await go(route);
      if (stopped || dialogId !== turn + 1) return;
      await openDeal(deal_id, deal.status === 'in_progress' ? undefined : deal, true);
    } catch (err) {
      if (turn !== dialogId) return;
      if (['trades_pending', 'trades_accepted'].includes(err.warn?.code)) {
        showFinishWarning(deal_id, action, err.warn);
      } else {
        showSaleError(err);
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
    dialog.querySelector('.notice')?.remove();
    for (const button of dialog.querySelectorAll('button')) button.disabled = false;
    actions.insertAdjacentHTML(
      'beforebegin',
      `<div class="notice info" role="alert">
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

  function historyTrade(trade, failedItems) {
    const items = trade?.items || failedItems;
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    const value = items.reduce((sum, item) => sum + item.purchase_total_value, 0);
    const badge = trade
      ? `<span class="status ${tone(trade.status)}">${tradeStatuses[trade.status]}</span>`
      : '<span class="status not-sent">Не удалось создать трейд</span>';
    const owner = trade ? identity(trade.buyer_account) : '<strong>Отправитель —</strong>';
    const date = (trade && tradeCredit(trade)) || '<span class="record-date">—</span>';
    const rows = items
      .map(
        (item) => `<tr><th scope="row">
      <span class="trade-item">${image(item)}${esc(item.market_hash_name)}</span></th>
      <td>${item.quantity}</td><td>${fmt(item.purchase_total_value / item.quantity)}</td>
      <td><strong>${fmt(item.purchase_total_value)}</strong></td></tr>`,
      )
      .join('');
    return `<details class="trade-record">
      <summary><span class="record-label"><span class="history-offer-label">${owner}</span></span>
        ${date}<span class="trade-status-action">${badge}</span>
        <span class="record-amount">${fmt(value)} USDT</span></summary>
      <div class="record-content"><p class="meta id-text">ID трейда: ${esc(trade?.trade_id || '—')}</p>
        <h4 class="trade-assets-title">Предметы · ${count}</h4>
        <div data-trade-assets><table class="trade-items"><caption class="sr-only">Предметы и стоимость в USDT</caption>
          <thead><tr><th>Предмет</th><th>Шт.</th><th>За шт., USDT</th><th>Сумма, USDT</th></tr></thead>
          <tbody>${rows}</tbody></table></div>
      </div></details>`;
  }

  function historyGroup(group) {
    const trades = group.trades.map((trade) => historyTrade(trade)).join('');
    const failed = hasUnsentItems(group) ? historyTrade(null, group.unoffered_items) : '';
    return `<li class="recipient-record">
      <div class="recipient-heading">${identity(group.seller_account)}</div>
      ${groupCount(group.totals)}
      <div class="trade-list">${trades}${failed}</div>
    </li>`;
  }

  // Полная сущность уже есть в истории. Для незавершённых записей открываем
  // окно сразу и обновляем его, только если результат действительно изменился.
  async function showDetails(deal, refresh = true) {
    if (deal.status === 'active') return openDeal(deal.deal_id);
    const { count, value } = saleSummary(deal);
    const total = deal.trade_groups.reduce((sum, group) => sum + group.trades.length, 0);
    showDialog(
      detailsDialog,
      `<header class="dialog-top">
      <h2 id="mini-sale-title">Детали продажи</h2>${closeButton}</header>
      <div class="record-content">
        <div class="mini-detail-summary">${statusIcon(deal.status)}
          <div><strong>${money(value)}</strong><p>${countLabel(count)}</p></div>
          <span class="status ${tone(deal.status)}">${statuses[deal.status]}</span>
        </div>
        <time class="mini-detail-date">${stamp(deal.timestamps.created_at)}</time>
        <div class="summary-line"><div><p class="meta id-text">ID продажи: ${esc(deal.deal_id)}</p>
          <h4 class="trade-assets-title">Трейды · ${total}</h4></div></div>
        <ul class="deal-recipients">${deal.trade_groups.map(historyGroup).join('')}</ul>
      </div>`,
    );
    if (!refresh || !['in_progress', 'on_hold'].includes(deal.status)) return;
    const turn = dialogId;
    try {
      const current = await api('getDeal', { params: { deal_id: deal.deal_id } });
      if (turn === dialogId && JSON.stringify(deal) !== JSON.stringify(current)) showDetails(current, false);
    } catch (err) {
      if (turn === dialogId) showWarn(err);
    }
  }

  function historyPage(operation, cursor) {
    return api(operation, { query: { limit: pageSize, ...(cursor ? { cursor } : {}) } });
  }

  // Курсор и последний показанный день относятся к конкретному списку.
  // При ошибке оставляем курсор на месте, чтобы повтор не продублировал записи.
  function bindHistory({ section, signal, operation, first, createdAt, display, empty }) {
    const list = section.querySelector('.mini-record-list');
    const more = section.querySelector('[data-more], [data-load-more]');
    let lastDay, cursor;

    function append(data) {
      for (const item of data.items) {
        const date = day(createdAt(item));
        const record = document.createElement('div');
        record.className = 'mini-record';
        if (lastDay !== date) record.dataset.day = lastDay = date;
        list.append(record);
        display(record, item);
      }
      cursor = data.next_cursor;
      more.hidden = !cursor;
      if (!list.childElementCount) list.innerHTML = `<p class="mini-history-empty">${empty}</p>`;
    }

    more.onclick = async () => {
      if (more.disabled || !cursor || signal.aborted) return;
      more.disabled = true;
      try {
        const next = await historyPage(operation, cursor);
        if (!signal.aborted) append(next);
      } catch (error) {
        if (!signal.aborted) showWarn(error);
      } finally {
        more.disabled = false;
      }
    };
    append(first);
  }

  async function history(signal) {
    root.innerHTML = `<section id="history" class="mini-history">
      <header class="mini-history-head"><button data-mini-back aria-label="Назад">${icons.back}</button>
        <h1>История продаж</h1></header>
      <div class="mini-record-list"></div><button class="btn" data-more hidden>Показать ещё</button></section>`;
    root.querySelector('[data-mini-back]').onclick = () => go(back);
    const first = await historyPage('listDeals');
    if (signal.aborted) return;
    bindHistory({
      section: root,
      signal,
      operation: 'listDeals',
      first,
      createdAt: (deal) => deal.timestamps.created_at,
      empty: 'Здесь появятся ваши продажи.',
      display(record, deal) {
        const { count, value } = saleSummary(deal);
        record.innerHTML = `<div class="mini-record-card"><button class="mini-record-open">
          ${statusIcon(deal.status)}
          <span class="mini-record-title">${countLabel(count)}</span>
          <time class="mini-record-sub">${time(deal.timestamps.created_at)} · №${esc(deal.deal_id.slice(0, 8))}</time>
          <span class="mini-record-money">${money(value)}</span>
          <span class="status ${tone(deal.status)}">${statuses[deal.status]}</span></button></div>`;
        record.querySelector('button').onclick = () => showDetails(deal);
      },
    });
  }

  async function start() {
    const { signal } = page;
    try {
      nav.hidden = true;
      const [sales, conditions] = await Promise.all([
        api('listDeals', { query: { status: 'active' } }),
        api('getSaleTerms'),
      ]);
      if (signal.aborted) return;
      terms = conditions;
      nav.hidden = false;
      renderBanner(sales.items[0]);
      await go('home');
    } catch (err) {
      if (signal.aborted) return;
      root.innerHTML =
        '<div class="surface"><p>Не удалось загрузить данные.</p>' +
        '<button class="btn primary" data-retry>Повторить</button></div>';
      root.querySelector('[data-retry]').onclick = (event) => {
        event.currentTarget.disabled = true;
        start();
      };
      showWarn(err);
    }
  }

  start();
  const clock = setInterval(tick, 1000);
  const rotate = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? null
    : setInterval(slogans, 5000);
  return {
    stop() {
      stopped = true;
      nav.onclick = null;
      document.removeEventListener('error', hideBrokenImage, true);
      for (const link of inventories.keys()) removeAccount(link);
      page.abort();
      clearInterval(clock);
      clearInterval(rotate);
      root.replaceChildren();
      dismiss = undefined;
      closeModal();
    },
  };
}
