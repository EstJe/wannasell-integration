// Вкладки «Вывести» и «Кабинет». Оформление и подписи повторяют мини-ап.
// Все операции с деньгами проходят через api(). Браузер показывает результат,
// пересчитывает подсказки для формы и обновляет данные после действия.
function createWallet({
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
  getModalSignal,
  auxiliaryDialog,
  closeModal,
  showWarn,
  icons,
  document,
  window,
}) {
  // Выбор валюты и сети поддерживает мышь, сенсорный ввод и клавиатуру.
  const usdtIcon =
    '<svg aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#21876d"/><path fill="#fff" fill-rule="evenodd" d="M18 15.4v-3.6h6V8.6H8v3.2h6v3.6c-4.9.2-8.6 1.1-8.6 2.2 0 1.2 3.7 2.1 8.6 2.3v6h4v-6c4.9-.2 8.6-1.1 8.6-2.3 0-1.1-3.7-2-8.6-2.2Zm0 .7c4.1.2 7.1.8 7.1 1.4 0 .8-4.1 1.4-9.1 1.4s-9.1-.6-9.1-1.4c0-.6 3-1.2 7.1-1.4v2h4v-2Z"/></svg>';
  const tronIcon =
    '<svg aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#cc3549"/><path d="m6.6 6 16.3 3.1 3.5 3.9-12.1 13.9L6.6 6Zm0 0 10.1 9.5 6.2-6.4m-6.2 6.4L14.3 27m2.4-11.5 9.7-2.5" fill="none" stroke="#fff" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const bnbIcon =
    '<svg aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#f3ba2f"/><path fill="#30230b" d="m16 5 6 6-2.5 2.5L16 10l-3.5 3.5L10 11zm-8 8 3 3-3 3-3-3zm16 0 3 3-3 3-3-3zm-8-1 4 4-4 4-4-4zm-6 9 2.5-2.5L16 22l3.5-3.5L22 21l-6 6z"/></svg>';
  const usdt = { symbol: 'USDT', name: 'Tether', icon: usdtIcon };

  function currencyField(id, label, options, selected = options[0]) {
    const identity = (opt) =>
      `${opt.icon}<span class="currency-identity"><b>${opt.symbol}</b><small>${opt.name}</small></span>`;
    return `<div class="currency-field"><label class="field-label" id="${id}-label" for="${id}">${label}</label>
      <button class="currency-trigger" type="button" id="${id}" aria-label="${label}: ${selected.symbol}, ${selected.name}" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-list">${identity(selected)}</button>
      <div class="currency-menu" id="${id}-list" role="listbox" aria-labelledby="${id}-label" hidden>
        ${options.map((opt) => `<button type="button" class="currency-option" role="option" value="${opt.name}" aria-selected="${opt === selected}" tabindex="-1">${identity(opt)}</button>`).join('')}
      </div></div>`;
  }

  function bindCurrencyFields(container, signal, onSelect) {
    for (const field of container.querySelectorAll('.currency-field')) {
      const trigger = field.querySelector('.currency-trigger'),
        menu = field.querySelector('.currency-menu');
      const options = [...menu.querySelectorAll('.currency-option')];
      function open() {
        if (!options.length || trigger.disabled) return;
        trigger.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
        (menu.querySelector('[aria-selected="true"]') || options[0]).focus({ preventScroll: true });
      }
      function close() {
        trigger.setAttribute('aria-expanded', 'false');
        menu.hidden = true;
      }
      trigger.addEventListener(
        'click',
        () => {
          if (menu.hidden) open();
          else close();
        },
        { signal },
      );
      for (const option of options) {
        option.addEventListener(
          'click',
          () => {
            for (const other of options) other.setAttribute('aria-selected', String(other === option));
            trigger.innerHTML = option.innerHTML;
            trigger.setAttribute(
              'aria-label',
              `${field.querySelector('label').textContent}: ${option.querySelector('b').textContent}, ${option.value}`,
            );
            onSelect(trigger.id, option.value);
            close();
            trigger.focus({ preventScroll: true });
          },
          { signal },
        );
      }
      field.addEventListener(
        'keydown',
        (event) => {
          if (event.key === 'Escape' && !menu.hidden) {
            event.preventDefault();
            close();
            trigger.focus({ preventScroll: true });
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!options.length || trigger.disabled) return;
            if (menu.hidden) open();
            else {
              const index = options.indexOf(field.ownerDocument.activeElement);
              const step = event.key === 'ArrowDown' ? 1 : -1;
              options[(index + step + options.length) % options.length].focus({ preventScroll: true });
            }
          }
        },
        { signal },
      );
      // В WebKit кнопка при нажатии может потерять фокус до click без relatedTarget.
      function dismissOutside({ target }) {
        if (menu.hidden || trigger.contains(target) || target === field.querySelector('label')) return;
        if (!options.some((option) => option.contains(target))) close();
      }
      field.ownerDocument.addEventListener('pointerdown', dismissOutside, { capture: true, signal });
      field.ownerDocument.addEventListener('focusin', dismissOutside, { signal });
      signal.addEventListener('abort', close, { once: true });
    }
  }

  function mountBalanceTicket(funds, signal) {
    const edge = funds.querySelector('.mini-stub path');
    const observer = new window.ResizeObserver(() => {
      const { offsetWidth: w, offsetHeight: h } = funds;
      if (!w || !h) return;
      const count = Math.max(1, Math.round((w - 20) / 15));
      const step = (w - 20) / count;
      let path = `M1 20a19 19 0 0 1 19-19H${w - 20}a19 19 0 0 1 19 19V${h - 10}a9 9 0 0 0-9 9`;
      for (let i = 0; i < count; i++) {
        path += `H${w - 10 - step * (i + 0.5) + 3.1}a3.1 3.1 0 0 0-6.2 0`;
      }
      edge.setAttribute('d', path + 'H10a9 9 0 0 0-9-9Z');
    });
    observer.observe(funds);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }

  const networkInfo = {
    BEP20: {
      symbol: 'BNB Smart Chain',
      icon: bnbIcon,
      pattern: /^0x(?!0{40}$)[a-fA-F0-9]{40}$/,
    },
    TRC20: {
      symbol: 'TRON',
      icon: tronIcon,
      pattern: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
    },
  };
  const labels = {
    processing: ['wait', 'В обработке'],
    canceled: ['bad', 'Отменена'],
    paid: ['good', 'Выплачено'],
  };
  const money = (n, currency = usdt.symbol, key = '') =>
    `<span data-balance="${key}"${Number.isSafeInteger(n) ? '' : ' class="wallet-skeleton" aria-label="Загрузка суммы"'}>${Number.isSafeInteger(n) ? fmt(n) : '—'}</span> <small>${esc(currency)}</small>`;
  const network = (code) => esc(code.replace(/20$/, '-20'));
  const historyIcon = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/></svg>';
  const minimum = (value) => String(value / 1000).replace('.', ',');
  let historyOrigin = 'withdraw';
  // В мини-аппе переход в историю или кабинет не уничтожает заполненную форму.
  const draft = { network: null, address: '', amount: '', addressHint: '', useAll: false, warning: null, editVersion: 0 };
  const balanceViews = new Set(), workingViews = new Set();
  const screens = new Map();
  let withdrawalWorking = false;

  function setText(element, value) {
    const text = String(value ?? '');
    if (element.textContent !== text) element.textContent = text;
  }

  function setAttribute(element, name, value) {
    const text = String(value);
    if (element.getAttribute(name) !== text) element.setAttribute(name, text);
  }

  function setValue(input, value) {
    if (input.value !== value) input.value = value;
  }

  function updateMoney(element, value) {
    const ready = Number.isSafeInteger(value);
    setText(element, ready ? fmt(value) : '—');
    if (ready && element.classList.contains('wallet-skeleton')) element.classList.remove('wallet-skeleton');
    if (ready && element.hasAttribute('aria-label')) element.removeAttribute('aria-label');
  }

  function updateSummary(container, wallet) {
    const card = container.querySelector('.mini-wallet-summary');
    for (const key of ['available', 'hold', 'processing']) {
      updateMoney(card.querySelector(`[data-balance="${key}"]`), wallet?.[key]);
    }
    setText(card.querySelector('[data-pending-count]'), wallet?.processing_count || '');
    setAttribute(card, 'aria-busy', !wallet);
    const amount = card.querySelector('.mini-wallet-available');
    const digits = String(wallet ? String(wallet.available).length : 6);
    if (amount.style.getPropertyValue('--amount-digits') !== digits) amount.style.setProperty('--amount-digits', digits);
  }

  const modalSignal = (fallback) => getModalSignal?.() || fallback;

  function showReadError(element, lastUpdated) {
    setText(element.querySelector('[data-last-updated]'), lastUpdated == null ? ''
      : ` Последнее успешное обновление: ${stamp(new Date(lastUpdated).toISOString())} МСК.`);
    element.hidden = false;
  }

  function subscribe(set, callback, signal) {
    if (signal.aborted) return;
    set.add(callback);
    signal.addEventListener('abort', () => set.delete(callback), { once: true });
  }

  function refreshBalances(created = false, invalidated = false) {
    const skipRead = invalidated && typeof api.onInvalidate === 'function';
    for (const refresh of balanceViews) void refresh({ fresh: true, background: false, created, skipRead });
  }

  function subscribeBalance(refresh, signal) {
    subscribe(balanceViews, refresh, signal);
    api.onInvalidate?.('getWallet', signal, () => refresh({ fresh: true, background: false }));
  }

  function setWithdrawalWorking(value) {
    withdrawalWorking = value;
    for (const update of workingViews) update();
  }

  // Очередь и TTL находятся в api; версия защищает экран от старого чтения,
  // которое завершилось уже после обязательного свежего запроса.
  function reader(operation, signal, render, failed) {
    let revision = 0;
    const refresh = async ({ created, skipRead, ...options } = {}) => {
      if (skipRead) return;
      const turn = ++revision;
      try {
        const value = await api(operation, { signal, ...options });
        if (!signal.aborted && turn === revision) render(value);
        return value;
      } catch (error) {
        if (!signal.aborted && turn === revision && error.name !== 'AbortError') failed?.(error);
      }
    };
    refresh.accept = (value) => {
      revision++;
      if (!signal.aborted) render(value);
    };
    return refresh;
  }

  function withdrawalMethods(result) {
    const currency = result?.methods?.find((method) => method.currency === usdt.symbol);
    return (currency?.networks || []).filter((method) => Object.hasOwn(networkInfo, method.network))
      .map((method) => ({ ...networkInfo[method.network], ...method, currency: currency.currency, name: method.network }));
  }

  function periodically(signal, alive, refresh) {
    let timer, pending = false;
    // В демо код работает в родительской странице: sandbox iframe запрещает
    // собственные таймеры. В отдельном проекте глобальные таймеры те же.
    const schedule = () => {
      clearTimeout(timer);
      if (!signal.aborted && alive()) timer = setTimeout(tick, 15000);
    };
    async function tick() {
      if (signal.aborted || !alive()) return;
      if (!pending && !document.hidden) {
        pending = true;
        try { await refresh(); } finally { pending = false; }
      }
      schedule();
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void tick();
    }, { signal });
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    schedule();
  }

  function summary(wallet) {
    return `<section class="mini-wallet-summary" aria-busy="${!wallet}">
      <div class="mini-wallet-available" style="--amount-digits:${wallet ? String(wallet.available).length : 6}">
        <div><h2>Доступно к выводу</h2><strong>${money(wallet?.available, usdt.symbol, 'available')}</strong></div>
        <div class="mini-wallet-art"><img src="/assets/mini-wallet.webp" alt=""><span class="mini-glint" aria-hidden="true">✦</span></div>
      </div>
      <dl>
        <div><dt>В холде</dt><dd>${money(wallet?.hold, usdt.symbol, 'hold')}</dd></div>
        <div><dt>В обработке <span data-pending-count>${wallet?.processing_count || ''}</span></dt><dd>${money(wallet?.processing, usdt.symbol, 'processing')}</dd></div>
      </dl>
    </section>`;
  }

  function link(element, route, signal) {
    element.addEventListener('click', (event) => {
      event.preventDefault();
      go(route);
    }, { signal });
  }

  async function profile(section, signal, state) {
    const user = api.peek?.('getProfile') || state.user, wallet = api.peek?.('getWallet') || state.wallet;
    if (!state.initialized) section.innerHTML = `<h1 id="mini-profile-title">Кабинет</h1>
      <div class="mini-person">
        <span class="mini-portrait" aria-hidden="true"></span>
        <div><h2 id="mini-name"${user ? '' : ' class="wallet-skeleton"'}>${user ? esc(user.display_name || user.user_id) : 'Загружаем профиль'}</h2><p id="mini-id">${user ? 'ID · ' + esc(user.user_id) : '—'}</p></div>
      </div>
      <div class="mini-profile-error mini-balance-error" role="status" hidden>Не удалось загрузить профиль.<span data-last-updated></span> <button type="button">Повторить</button></div>
      <div class="mini-funds">
        <svg class="mini-stub" aria-hidden="true"><path/></svg>
        <a class="mini-funds-link" href="#withdraw" aria-label="Перейти к выводу"></a>
        ${summary(wallet)}
      </div>
      <div class="mini-balance-error" role="status" hidden>Не удалось загрузить баланс.<span data-last-updated></span> <button type="button">Повторить</button></div>
      <div class="mini-profile-links">
        <a href="#sell-history"><span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 9 2.5-4h13L21 9v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0h18m-11 0v3h4V9M9 5V3h6v2"/></svg></span>История продаж</a>
        <a href="#withdraw-history"><span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 7H5a2 2 0 0 1 0-4h12v4M3 5v13a2 2 0 0 0 2 2h15v-4m0-5V7m1 4h-4a2.5 2.5 0 0 0 0 5h4Zm-3.5 2.5h.2"/></svg></span>История выводов</a>
      </div>`;
    state.initialized = true;
    updateSummary(section, wallet);
    const funds = section.querySelector('.mini-funds'), error = section.querySelector('.mini-balance-error:not(.mini-profile-error)');
    const userError = section.querySelector('.mini-profile-error');
    mountBalanceTicket(funds, signal);
    for (const anchor of section.querySelectorAll('a')) link(anchor, anchor.hash.slice(1), signal);
    const refreshUser = reader('getProfile', signal, (current) => {
      const name = section.querySelector('#mini-name');
      state.user = current;
      state.userUpdated = now();
      setText(name, current.display_name || current.user_id);
      if (name.classList.contains('wallet-skeleton')) name.classList.remove('wallet-skeleton');
      setText(section.querySelector('#mini-id'), 'ID · ' + current.user_id);
      userError.hidden = true;
    }, () => showReadError(userError, state.userUpdated));
    const refresh = reader('getWallet', signal, (current) => {
      state.wallet = current;
      state.walletUpdated = now();
      updateSummary(section, current);
      error.hidden = true;
    }, () => showReadError(error, state.walletUpdated));
    userError.querySelector('button').onclick = () => refreshUser({ fresh: true });
    error.querySelector('button').onclick = () => refresh({ fresh: true });
    subscribeBalance(refresh, signal);
    api.onInvalidate?.('getProfile', signal, () => refreshUser({ fresh: true, background: false }));
    periodically(signal, () => section.isConnected, () => refresh({ background: true }));
    await Promise.all([refreshUser({ background: !!user }), refresh({ background: !!wallet })]);
  }

  function costs(fee, total, label, currency) {
    return `<dl class="withdrawal-costs wide">
      <div><dt>Комиссия сети</dt><dd><span data-network-fee>${fmt(fee)}</span> <small>${esc(currency)}</small></dd></div>
      <div><dt>${label}</dt><dd><span data-withdrawal-total>${total == null ? '—' : fmt(total)}</span> <small>${esc(currency)}</small></dd></div>
    </dl>`;
  }

  function status(payout) {
    const [tone, title] = labels[payout.status];
    const path = payout.status === 'paid' ? 'm8 12 3 3 5-6' : 'm9 9 6 6m0-6-6 6';
    const icon = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="${payout.status === 'processing' ? 'M12 7v5l3 2' : path}"/></svg>`;
    return {
      icon: `<span class="mini-record-icon ${tone}" aria-hidden="true">${icon}</span>`,
      badge: `<span class="status ${tone}">${title}</span>`,
    };
  }

  const locked = new Set();
  const canceling = new Set();
  const revisions = new Map();

  // Опрашиваем только открытое окно, а не каждую строку истории.
  // Ответ, отправленный до отмены, не может восстановить старый статус.
  function watchPayout(payout, content, signal, update) {
    if (payout.status !== 'processing') return;
    const id = payout.withdrawal_id;
    periodically(signal, () => content.isConnected && !!content.closest('dialog')?.open, async () => {
      if (canceling.has(id)) return;
      const revision = revisions.get(id);
      try {
        const current = await api('getWithdrawal', { params: { withdrawal_id: id }, signal, background: true });
        if (signal.aborted || !content.isConnected || !content.closest('dialog')?.open ||
            canceling.has(id) || revision !== revisions.get(id)) return;
        if (JSON.stringify(current) !== JSON.stringify(payout)) {
          update(current);
          if (current.status !== payout.status) refreshBalances();
        }
      } catch { /* Следующая проверка обновит статус, не закрывая квитанцию. */ }
    });
  }

  function canCancel(payout) {
    return (
      payout.status === 'processing' &&
      !locked.has(payout.withdrawal_id) &&
      Date.parse(payout.cancel_until) > now()
    );
  }

  function cancelButton(payout, compact = false) {
    if (!canCancel(payout)) return '';
    const clock = '<span data-countdown></span>';
    return `<div class="payout-cancel${compact ? ' compact' : ''}" data-cancel-id="${esc(payout.withdrawal_id)}">
      ${compact ? `<span>На отмену осталось ${clock}</span>` : ''}
      <button type="button" data-cancel-withdrawal>${compact ? 'Отменить' : 'Отменить заявку ' + clock}</button>
      <p class="notice error" role="alert" hidden></p>
    </div>`;
  }

  // Кнопки в истории, деталях и квитанции относятся к одной заявке.
  // Не запускаем вторую отмену, пока не получили результат первой.
  function bindCancel(scope, payout, signal, update, readCurrent = () => payout) {
    const block = scope.querySelector('[data-cancel-id]');
    if (!block) return;
    const id = payout.withdrawal_id;
    const button = block.querySelector('button');
    const notice = block.querySelector('.notice');
    const live = () => block.isConnected && !signal.aborted;
    const pad = (number) => String(number).padStart(2, '0');
    let timer;

    function tick() {
      if (!live()) return;
      const current = readCurrent();
      button.disabled = canceling.has(id);
      if (!canCancel(current) && !button.disabled) {
        update(current, true);
        return;
      }
      const left = Math.max(0, Math.ceil((Date.parse(current.cancel_until) - now()) / 1000));
      setText(block.querySelector('[data-countdown]'), pad(Math.floor(left / 60)) + ':' + pad(left % 60));
      timer = setTimeout(tick, 1000);
    }
    signal.addEventListener('abort', () => { clearTimeout(timer); button.onclick = null; }, { once: true });
    tick();

    button.onclick = async () => {
      if (canceling.has(id) || signal.aborted) return;
      const currentPayout = readCurrent();
      if (!canCancel(currentPayout)) return update(currentPayout, true);
      const params = { withdrawal_id: id };
      canceling.add(id);
      revisions.set(id, (revisions.get(id) || 0) + 1);
      button.disabled = true;
      notice.hidden = true;
      try {
        const canceled = await api('cancelWithdrawal', { params });
        if (!signal.aborted) update(canceled, live());
      } catch (problem) {
        if (signal.aborted) return;
        const code = problem.warn?.code || problem.error?.code;
        // Пять минут отсчитывает сервер. При отказе сразу скрываем кнопку,
        // затем запрашиваем актуальный статус, чтобы не показать ложный возврат.
        if (['cancellation_expired', 'withdrawal_not_cancelable'].includes(code)) {
          locked.add(id);
          let current = currentPayout;
          try {
            current = await api('getWithdrawal', { params, signal, fresh: true });
          } catch {
            // Срок отмены уже истёк, даже если сеть оборвалась при обновлении.
          }
          if (!signal.aborted) update(current, live(), issueText(problem.warn || problem.error));
        } else if (live()) {
          notice.textContent = problem.error
            ? issueText(problem.error)
            : 'Не удалось подтвердить отмену. Проверьте статус заявки.';
          notice.hidden = false;
        }
      } finally {
        canceling.delete(id);
        refreshBalances(false, true);
        if (live()) button.disabled = false;
      }
    };
  }

  // В истории лежит та же сущность, что и в ответе метода статуса.
  // Показываем её сразу, не открывая промежуточного окна загрузки.
  function details(payout, signal, refresh, warning = '', preserve = false) {
    const { badge, icon } = status(payout);
    const totalLabel = { processing: 'В резерве', canceled: 'Возвращено', paid: 'Списано с баланса' }[
      payout.status
    ];
    const chain = network(payout.network);
    let note = '';
    if (canCancel(payout)) {
      note = `<p class="payout-note">Отменить можно до <strong>${time(payout.cancel_until)} МСК</strong>. На баланс вернётся вся сумма вместе с комиссией.</p>`;
    } else if (payout.status === 'canceled') {
      note = `<p class="payout-refund"><strong>${fmt(payout.total)} ${esc(payout.currency)} вернулись на баланс.</strong><br>Комиссия не удержана.</p>`;
    } else if (payout.status === 'processing') {
      note =
        '<p class="payout-note locked">Срок отмены истёк. После перевода здесь появится идентификатор транзакции.</p>';
    }
    const box = auxiliaryDialog('mini-withdrawal-details');
    box.classList.add('mini-details');
    const dialog = showDialog(
      box,
      `<header class="dialog-top">
      <h2 id="mini-withdrawal-details-title">Детали вывода</h2>
      <button class="icon-btn" data-close aria-label="Закрыть окно">×</button></header>
      <div class="record-content">
        <div class="mini-detail-summary">${icon}<div>
          <strong>${money(payout.amount, payout.currency)}</strong>
          <p>${esc(payout.currency)} · ${chain}</p></div>${badge}</div>
        <time class="mini-detail-date">${stamp(payout.created_at)} МСК</time>
        ${costs(payout.fee, payout.total, totalLabel, payout.currency)}
        <dl class="payout-details">
          <div><dt>ID вывода</dt><dd class="wallet-address payout-id">${esc(payout.withdrawal_id)}</dd></div>
          <div><dt>Адрес кошелька · ${chain}</dt><dd class="wallet-address">${esc(payout.address)}</dd></div>
          ${payout.paid_at ? `<div><dt>Выплачено</dt><dd>${stamp(payout.paid_at)} МСК</dd></div>` : ''}
          ${payout.txid ? `<div><dt>TXID</dt><dd class="wallet-address">${esc(payout.txid)}</dd></div>` : ''}
          ${payout.canceled_at ? `<div><dt>Отменено</dt><dd>${stamp(payout.canceled_at)} МСК</dd></div>` : ''}
        </dl>
        ${warning ? `<p class="payout-note locked" role="alert">${esc(warning)}</p>` : note}
        ${cancelButton(payout)}
      </div>`,
      undefined, preserve,
    );
    const reads = modalSignal(signal);
    bindCancel(dialog, payout, reads, (updated, visible, message) => {
      refresh(updated);
      if (visible) details(updated, signal, refresh, message, true);
    });
    const content = dialog.querySelector('.record-content');
    watchPayout(payout, content, reads, (updated) => {
      refresh(updated);
      details(updated, signal, refresh, '', true);
    });
    return content;
  }

  // Квитанция сохраняет шаги обработки и позволяет отменить только ту
  // заявку, которую сервер только что вернул после создания или повтора.
  function receipt(payout, signal, refresh, warning = '', preserve = false) {
    const canceled = payout.status === 'canceled';
    const paid = payout.status === 'paid';
    const reserve = fmt(payout.total) + ' ' + esc(payout.currency);
    const short = payout.address.slice(0, 4) + '…' + payout.address.slice(-4);
    const cancel = cancelButton(payout);
    const dialog = showDialog(
      auxiliaryDialog('payout-dialog'),
      `<section class="payout-panel payout-receipt">
      <div class="dialog-inner">
        <div class="dialog-top"><h2 id="payout-dialog-title" tabindex="-1">${canceled ? 'Заявка отменена' : 'Заявка на вывод принята'}</h2>
          <button class="icon-btn" aria-label="Закрыть окно" data-close>×</button></div>
        <p class="payout-receipt-summary"><strong>${fmt(payout.amount)} ${esc(payout.currency)} (${network(payout.network)})</strong>
          <span class="wallet-address">${esc(short)}</span></p>
        ${
          canceled
            ? `<p class="payout-refund">${reserve} вернулись на баланс. Комиссия не удержана.</p>`
            : `<ol class="payout-steps">
            <li><span class="payout-marker done" aria-hidden="true">✓</span><strong>Зарезервировано ${reserve}</strong></li>
            <li${paid ? '' : ' aria-current="step"'}><span class="payout-marker ${paid ? 'done' : 'current'}" aria-hidden="true">${paid ? '✓' : ''}</span>
              <div><strong>${paid ? 'Заявка обработана' : 'Заявка в обработке'}</strong>
              ${paid ? '' : cancel ? '<p>При отмене вернём всю сумму, включая комиссию.</p>' : '<p>Готовим перевод на ваш кошелёк.</p>'}</div></li>
            <li><span class="payout-marker ${paid ? 'done' : 'later'}" aria-hidden="true">${paid ? '✓' : ''}</span>
              <div><strong>${paid ? 'Выплачено' : 'Выплата'}</strong><p>${paid ? 'TXID перевода доступен в истории.' : 'После перевода в истории появится TXID.'}</p></div></li>
          </ol>${cancel}`
        }
        ${warning ? `<p class="payout-note locked" role="alert">${esc(warning)}</p>` : ''}
      </div>
      <footer><button class="btn" type="button" data-view-history>К истории выводов <span aria-hidden="true">→</span></button>
        <button class="btn primary" type="button" data-close>Готово</button></footer>
    </section>`,
      undefined, preserve,
    );
    dialog.querySelector('[data-view-history]').onclick = () => go('withdraw-history');
    if (!preserve) dialog.querySelector('h2').focus({ preventScroll: true });
    const reads = modalSignal(signal);
    bindCancel(dialog, payout, reads, (updated, visible, message) => {
      if (visible) receipt(updated, signal, refresh, message, true);
    });
    watchPayout(payout, dialog.querySelector('.payout-panel'), reads, (updated) => {
      receipt(updated, signal, refresh, '', true);
    });
  }

  async function history(section, signal, state) {
    const wallet = api.peek?.('getWallet') || state.wallet;
    if (!state.initialized) section.innerHTML = `<section id="withdrawal-history" class="mini-history" aria-label="История выводов">
      <header class="mini-history-head">
        <a href="#${historyOrigin}" data-mini-back aria-label="Назад">${icons.back}</a>
        <h1>История выводов</h1>
      </header>
      <div class="mini-wallet-paid">Выведено за всё время <strong data-paid-total>${money(wallet?.paid)}</strong></div>
      <p class="notice" data-paid-error role="status" hidden>Не удалось обновить итог выводов.<span data-last-updated></span> <button type="button" class="demo-reload">Повторить</button></p>
      <div class="mini-record-list" data-withdrawals></div>
      <button class="btn" type="button" data-load-more hidden>Показать ещё</button>
    </section>`;
    state.initialized = true;
    const back = section.querySelector('[data-mini-back]');
    setAttribute(back, 'href', '#' + historyOrigin);
    link(back, historyOrigin, signal);
    bindHistory({
      section,
      signal,
      operation: 'listWithdrawals',
      signature: withdrawalRowSignature,
      createdAt: (payout) => payout.created_at,
      empty: 'Здесь появятся ваши заявки на вывод и их статусы.',
      display,
    });
    const error = section.querySelector('[data-paid-error]');
    const refresh = reader('getWallet', signal, (current) => {
      state.wallet = current;
      state.walletUpdated = now();
      updateMoney(section.querySelector('[data-paid-total] [data-balance]'), current.paid);
      error.hidden = true;
    }, () => showReadError(error, state.walletUpdated));
    error.querySelector('button').onclick = () => refresh({ fresh: true });
    subscribeBalance(refresh, signal);
    periodically(signal, () => section.isConnected, () => refresh({ background: true }));
    await refresh({ background: !!wallet });

    function display(record, payout, scope = signal, readCurrent = () => payout, reuse = false) {
      state.rows ||= new WeakMap();
      const previous = state.rows.get(record);
      previous?.binding?.abort();
      let source = readCurrent() || payout, current = payout;
      const rowState = { binding: null, signature: previous?.signature };
      state.rows.set(record, rowState);
      function latest() {
        const value = readCurrent();
        if (value && value !== source) { source = value; current = value; }
        return current;
      }
      function refresh(updated) {
        if (!record.isConnected || signal.aborted || scope.aborted) return;
        current = updated;
        paint(updated, rowState.signature === withdrawalRowSignature(updated));
      }
      function paint(value, keep) {
        rowState.binding?.abort();
        const binding = new window.AbortController();
        rowState.binding = binding;
        scope.addEventListener('abort', () => binding.abort(), { once: true, signal: binding.signal });
        if (record.dataset.withdrawal !== value.withdrawal_id) record.dataset.withdrawal = value.withdrawal_id;
        const signature = withdrawalRowSignature(value);
        if (!keep || rowState.signature !== signature) {
          const { badge, icon } = status(value);
          const short = value.address.slice(0, 5) + '…' + value.address.slice(-4);
          record.innerHTML = `<div class="mini-record-card">
            <button type="button" class="mini-record-open" aria-haspopup="dialog" aria-controls="mini-withdrawal-details">
              ${icon}<span class="mini-record-title">${esc(value.currency)} · ${network(value.network)}</span>
              <time class="mini-record-sub" title="${stamp(value.created_at)} МСК">${time(value.created_at)} · ${esc(short)}</time>
              <span class="mini-record-money">${money(value.amount, value.currency)}</span>${badge}
            </button>${cancelButton(value, true)}
          </div>`;
        }
        rowState.signature = signature;
        bindCancel(record, value, binding.signal, (updated, visible, warning) => {
          refresh(updated);
          if (warning && visible) {
            const note = document.createElement('p');
            note.className = 'payout-note locked';
            note.role = 'alert';
            note.textContent = warning;
            record.append(note);
          }
        }, latest);
        const open = record.querySelector('.mini-record-open');
        binding.signal.addEventListener('abort', () => { open.onclick = null; }, { once: true });
        open.onclick = async () => {
          const payout = latest();
          if (scope.aborted || canceling.has(payout.withdrawal_id)) return;
          const content = details(payout, signal, refresh);
          const reads = modalSignal(signal), revision = revisions.get(payout.withdrawal_id);
          try {
            const updated = await api('getWithdrawal', { params: { withdrawal_id: payout.withdrawal_id }, signal: reads, fresh: true });
            if (reads.aborted || signal.aborted || !content.isConnected || canceling.has(payout.withdrawal_id) ||
                revision !== revisions.get(payout.withdrawal_id)) return;
            if (JSON.stringify(payout) !== JSON.stringify(updated)) {
              refresh(updated);
              details(updated, signal, refresh, '', true);
            }
          } catch (error) {
            if (content.isConnected && !reads.aborted && !signal.aborted) showWarn(error);
          }
        };
      }
      paint(payout, reuse);
    }
  }

  function withdrawalRowSignature(payout) {
    return JSON.stringify([
      payout.withdrawal_id, payout.status, payout.created_at, payout.currency, payout.network,
      payout.amount, payout.address.slice(0, 5), payout.address.slice(-4), canCancel(payout) ? payout.cancel_until : null,
    ]);
  }

  function readAmount(value) {
    const parts = /^(\d+)(?:[.,](\d{0,3}))?$/.exec(value.trim());
    if (!parts) return null;
    const number = Number(parts[1] + (parts[2] || '').padEnd(3, '0'));
    return Number.isSafeInteger(number) ? number : null;
  }

  // При потере ответа повторяем ту же команду с тем же ключом. Новый ключ
  // нужен при изменении суммы, сети, валюты или адреса кошелька.
  const submitWithdrawal = createIdempotentAction(async (operation, request) => {
    const payout = await api(operation, request);
    const body = request.body;
    if (!payout?.withdrawal_id || payout.amount !== body.amount || payout.address !== body.address ||
        payout.currency !== body.currency || payout.network !== body.network ||
        !['processing', 'paid', 'canceled'].includes(payout.status)) {
      throw new Error('Missing withdrawal receipt');
    }
    return payout;
  }, 'createWithdrawal', [], api.attempts);

  async function checkUncertainWithdrawal(body, signal, notice) {
    setText(notice, 'Проверяем статус отправленной заявки…');
    notice.hidden = false;
    let message;
    try {
      const history = await api('listWithdrawals', { query: { limit: 25 }, signal, fresh: true, background: false });
      if (signal.aborted) return;
      const matching = (history.items || []).filter((payout) =>
        payout.currency === body.currency && payout.network === body.network &&
        payout.address === body.address && payout.amount === body.amount);
      message = matching.length
        ? 'В истории есть заявка с такими же реквизитами. Проверьте её перед повтором: совпадение не подтверждает результат именно этой отправки.'
        : 'В последних заявках подходящего вывода нет. Это не подтверждает отказ: результат отправки пока неизвестен.';
    } catch (error) {
      if (signal.aborted || error.name === 'AbortError') return;
      message = 'Не удалось проверить историю. Результат отправки пока неизвестен.';
    }
    notice.innerHTML = `${esc(message)}<br>При осознанном повторе этой заявки используем прежний ключ.
      <button type="button" class="demo-reload" data-uncertain-history>Открыть историю выводов</button>`;
    notice.querySelector('[data-uncertain-history]').onclick = () => go('withdraw-history');
  }

  function review(body, method, available, signal, context, warning = '') {
    const { currency, network: chain, fee } = method;
    const total = withdrawalTotal(body.amount, fee);
    const dialog = showDialog(
      auxiliaryDialog('payout-dialog'),
      `<section class="payout-panel"><div class="dialog-inner">
      <div class="dialog-top"><h2 id="payout-dialog-title">Проверить вывод</h2>
        <button class="icon-btn" data-close aria-label="Закрыть окно">×</button></div>
      <div class="timer"><span>Вы получите</span><b>${fmt(body.amount)} ${esc(currency)}</b></div>
      ${costs(fee, total, 'Спишется с баланса', currency)}
      <span class="field-label">${esc(currency)} (${network(chain)})</span><p class="wallet-address">${esc(body.address)}</p>
      <p class="dialog-lead">Заявку можно отменить в течение <strong>5 минут</strong>. Вся сумма вместе с комиссией вернётся на баланс.</p>
      <p class="notice error" role="alert"${warning ? '' : ' hidden'}>${esc(warning)}</p>
      </div><footer><button class="btn" data-close>Назад</button>
        <button class="btn primary" data-send>Подтвердить вывод</button></footer></section>`,
    );
    const send = dialog.querySelector('[data-send]'), alert = dialog.querySelector('.notice');
    const reads = modalSignal(signal);
    send.onclick = async () => {
      if (send.disabled || withdrawalWorking || signal.aborted || reads.aborted) return;
      setWithdrawalWorking(true);
      // Закрытие отменяет чтения проверки; уже отправленная команда живёт
      // независимо от окна и не отправится второй раз через ту же форму.
      send.disabled = true;
      dialog.setAttribute('aria-busy', 'true');
      send.textContent = 'Проверяем…';
      alert.hidden = true;
      let sent = false, created = false, uncertain = false;
      try {
        // Эти чтения обходят TTL. Уход со страницы отменяет проверку, но
        // уже отправленная заявка продолжает выполняться с прежним ключом.
        const [wallet, methods] = await Promise.all([
          api('getWallet', { signal: reads, fresh: true, background: false }),
          api('getWithdrawalMethods', { signal: reads, fresh: true, background: false }),
        ]);
        if (signal.aborted || reads.aborted || !send.isConnected) return;
        const current = withdrawalMethods(methods).find((option) => option.currency === body.currency && option.network === body.network);
        context.applyConditions(wallet, methods);
        let problem;
        if (!current) problem = { code: 'invalid_network' };
        else if (body.amount < current.min_amount) problem = { code: 'below_minimum', details: { minimum: current.min_amount, network: current.network } };
        else if (withdrawalTotal(body.amount, current.fee) > wallet.available) problem = {
          code: 'insufficient_balance', details: { required: withdrawalTotal(body.amount, current.fee), available: wallet.available },
        };
        if (problem) {
          closeModal();
          context.reject(problem);
          return;
        }
        if (!Number.isSafeInteger(wallet.available) || withdrawalTotal(body.amount, current.fee) === null ||
            !Number.isSafeInteger(current.min_amount)) throw new Error('Invalid withdrawal conditions');
        if (wallet.available !== available || current.fee !== method.fee || current.min_amount !== method.min_amount) {
          review(body, current, wallet.available, signal, context,
            `Баланс или условия изменились. Доступно ${fmt(wallet.available)} ${currency}. Проверьте сумму и подтвердите вывод ещё раз.`);
          return;
        }
        const submittedVersion = draft.editVersion;
        send.textContent = 'Отправляем…';
        sent = true;
        const payout = await submitWithdrawal(body);
        created = true;
        if (draft.editVersion === submittedVersion) {
          draft.amount = '';
          draft.useAll = false;
          draft.warning = null;
        }
        if (!signal.aborted && !reads.aborted && send.isConnected) receipt(payout, signal, () => refreshBalances());
      } catch (problem) {
        if (signal.aborted || reads.aborted || !send.isConnected || problem.name === 'AbortError') return;
        if (problem.warn) {
          closeModal();
          context.reject(problem.warn);
          return;
        }
        if (sent && (problem.uncertain || (!problem.warn && !problem.error))) {
          uncertain = true;
          send.textContent = 'Проверяем статус…';
          await checkUncertainWithdrawal(body, reads, alert);
          return;
        }
        alert.textContent = problem.error ? issueText(problem.error) : sent
          ? 'Не удалось получить ответ. Проверьте историю выводов.'
          : 'Не удалось проверить баланс и условия. Попробуйте ещё раз.';
        alert.hidden = false;
      } finally {
        setWithdrawalWorking(false);
        if (sent) refreshBalances(created, true);
        dialog.removeAttribute('aria-busy');
        if (send.isConnected) {
          send.textContent = uncertain ? 'Повторить с тем же ключом' : 'Подтвердить вывод';
          send.disabled = false;
        }
      }
    };
  }

  function requestSkeleton() {
    return `<div class="section-head"><h2>Новая заявка</h2></div>
      <div class="wallet-form wallet-loading" role="status" aria-label="Загружаем способы вывода">
        <div><span class="field-label">Валюта</span><span class="wallet-skeleton wallet-skeleton-field"></span></div>
        <div><span class="field-label">Сеть</span><span class="wallet-skeleton wallet-skeleton-field"></span></div>
        <div class="wide"><span class="field-label">Адрес кошелька</span><span class="wallet-skeleton wallet-skeleton-field"></span></div>
        <div class="wide"><span class="field-label">К получению в USDT</span><span class="wallet-skeleton wallet-skeleton-field"></span></div>
        <div class="wide wallet-action"><button class="btn primary" type="button" disabled>Вывести</button></div>
      </div>`;
  }

  async function withdraw(section, signal, state) {
    let wallet = api.peek?.('getWallet') || state.wallet, methods = api.peek?.('getWithdrawalMethods') || state.methods;
    let walletFailed = !!state.walletFailed, methodsFailed = !!state.methodsFailed, view, formScope, pickerScope;
    let formUpdateQueued = false;
    if (!state.initialized) section.innerHTML = `<div class="mini-wallet-main">
      <header class="mini-wallet-top"><h1>Вывести</h1>
        <a class="mini-history-link" href="#withdraw-history" aria-label="История выводов">${historyIcon}История</a>
      </header>
      <div class="mini-wallet-ticket">
        ${summary(wallet)}
        <section class="surface wallet-request" aria-busy="${!methods}">${requestSkeleton()}</section>
      </div>
      <p class="notice" data-balance-error role="status" hidden>Не удалось обновить баланс.<span data-last-updated></span> <button class="demo-reload" type="button">Повторить</button></p>
      <p class="notice" data-methods-error role="status" hidden>Не удалось обновить способы вывода.<span data-last-updated></span> <button class="demo-reload" type="button">Повторить</button></p>
    </div>`;
    state.initialized = true;
    updateSummary(section, wallet);
    link(section.querySelector('.mini-history-link'), 'withdraw-history', signal);
    const request = section.querySelector('.wallet-request');
    const balanceError = section.querySelector('[data-balance-error]');
    const methodsError = section.querySelector('[data-methods-error]');

    function scheduleFormUpdate() {
      if (!view || formUpdateQueued) return;
      formUpdateQueued = true;
      Promise.resolve().then(() => {
        if (!signal.aborted) flushFormUpdate();
      });
    }
    function flushFormUpdate() {
      if (!formUpdateQueued) return;
      formUpdateQueued = false;
      view?.update();
    }

    function applyWallet(current) {
      wallet = state.wallet = current;
      state.walletUpdated = now();
      walletFailed = state.walletFailed = false;
      balanceError.hidden = true;
      updateSummary(section, current);
      scheduleFormUpdate();
    }
    function applyMethods(current) {
      methods = state.methods = current;
      state.methodsUpdated = now();
      methodsFailed = state.methodsFailed = false;
      methodsError.hidden = true;
      setAttribute(request, 'aria-busy', 'false');
      if (!view) mountForm(withdrawalMethods(current));
      else { view.setMethods(withdrawalMethods(current)); scheduleFormUpdate(); }
    }
    const refreshWallet = reader('getWallet', signal, applyWallet, () => {
      walletFailed = state.walletFailed = true;
      showReadError(balanceError, state.walletUpdated);
      view?.updateButtons();
    });
    const refreshMethods = reader('getWithdrawalMethods', signal, applyMethods, () => {
      methodsFailed = state.methodsFailed = true;
      showReadError(methodsError, state.methodsUpdated);
      request.setAttribute('aria-busy', 'false');
      view?.updateButtons();
    });
    function refresh({ created = false, skipRead = false, ...options } = {}) {
      if (created) view?.syncDraft();
      if (skipRead) return;
      return Promise.all([refreshWallet(options), refreshMethods(options)]).then(flushFormUpdate);
    }
    const context = {
      applyConditions(currentWallet, currentMethods) {
        refreshWallet.accept(currentWallet);
        refreshMethods.accept(currentMethods);
        flushFormUpdate();
      },
      reject(problem) { view?.reject(problem); },
    };
    balanceError.querySelector('button').onclick = () => refreshWallet({ fresh: true });
    methodsError.querySelector('button').onclick = () => refreshMethods({ fresh: true });
    subscribeBalance(refresh, signal);
    signal.addEventListener('abort', () => { formUpdateQueued = false; formScope?.abort(); }, { once: true });
    periodically(signal, () => section.isConnected, () => refresh({ background: true }));
    if (methods) applyMethods(methods);
    await Promise.all([
      refreshWallet({ background: !!wallet }),
      refreshMethods({ background: !!methods }),
    ]);
    flushFormUpdate();

    function mountForm(options) {
      formScope?.abort();
      view = undefined;
      if (!options.length && !state.formBuilt) {
        const empty = '<div class="section-head"><h2>Новая заявка</h2></div><p class="mini-history-empty">Сейчас нет доступных сетей для вывода.</p>';
        if (request.innerHTML !== empty) request.innerHTML = empty;
        return;
      }
      formScope = new window.AbortController();
      const formSignal = formScope.signal;
      let selected = options.find((option) => option.network === draft.network) || state.selected || options[0];
      let useAll = draft.useAll, warning = draft.warning?.code === 'invalid_network' ? null : draft.warning;
      if (!state.formBuilt) request.innerHTML = `<div class="section-head"><h2>Новая заявка</h2></div>
          <form class="wallet-form" novalidate>
            ${currencyField('payout-currency', 'Валюта', [usdt])}
            ${currencyField('payout-network', 'Сеть', options, selected)}
            <div class="wide">
              <div class="demo-address-line">
                <label class="field-label" for="payout-address">Адрес кошелька</label>
                ${addressAction ? `<button type="button" data-address-action>${esc(addressAction.label)}</button>` : ''}
              </div>
              <input id="payout-address" name="address" spellcheck="false" autocomplete="off" autocapitalize="none" autocorrect="off" maxlength="64" required aria-describedby="payout-address-hint">
              <p id="payout-address-hint" class="wallet-field-hint" aria-live="polite"></p>
            </div>
            <div class="wide">
              <label class="field-label" for="payout-amount">К получению в ${esc(selected.currency)}</label>
              <div class="amount-row">
                <input id="payout-amount" name="amount" inputmode="decimal" autocomplete="off" required aria-describedby="payout-amount-hint">
                <button type="button" class="btn" data-all>Всё</button>
              </div>
              <p id="payout-amount-hint" class="wallet-field-hint" aria-live="polite"></p>
            </div>
            ${costs(selected.fee, null, 'Спишется с баланса', selected.currency)}
            <div class="wide wallet-action"><p class="help" data-request-status role="status"></p><button class="btn primary" type="submit" disabled>Вывести</button></div>
          </form>`;
      state.formBuilt = true;
      const form = request.querySelector('form');
      const address = form.elements.address, amount = form.elements.amount;
      const all = form.querySelector('[data-all]'), submit = form.querySelector('[type=submit]');
      const addressHint = form.querySelector('#payout-address-hint'), amountHint = form.querySelector('#payout-amount-hint');
      const feedback = form.querySelector('[data-request-status]');
      const max = () => Math.max(0, (wallet?.available || 0) - selected.fee);
      setValue(address, draft.address);
      setValue(amount, draft.amount);
      setText(addressHint, draft.addressHint);
      setAttribute(address, 'aria-invalid', !!draft.addressHint);

      function saveDraft(edited = false) {
        if (edited) draft.editVersion++;
        Object.assign(draft, {
          network: selected.network, address: address.value, amount: amount.value,
          addressHint: addressHint.textContent, useAll, warning,
        });
      }
      function validateAddress(required = false) {
        const target = address.value.trim();
        setText(addressHint, (target || required) && !selected.pattern.test(target)
          ? `Введите полный адрес ${selected.network}.`
          : warning?.code === 'invalid_address' ? `Проверьте адрес ${selected.network}.` : '');
        setAttribute(address, 'aria-invalid', !!addressHint.textContent);
        return !addressHint.textContent;
      }
      function validateAmount(required = false) {
        const value = readAmount(amount.value);
        let message = value == null
          ? amount.value.trim() ? 'Точность суммы — до 0,001 USDT.' : required ? 'Введите сумму вывода.' : ''
          : value < selected.min_amount ? `Минимальная сумма — ${minimum(selected.min_amount)} ${selected.currency}.`
            : wallet && value > max() ? 'Недостаточно средств.' : '';
        if (['below_minimum', 'insufficient_balance'].includes(warning?.code)) {
          message = issueText(warning) || (warning.code === 'below_minimum'
            ? `Минимальная сумма — ${minimum(selected.min_amount)} ${selected.currency}.` : 'Недостаточно средств.');
        }
        setText(amountHint, message);
        const total = withdrawalTotal(value, selected.fee);
        setText(form.querySelector('[data-withdrawal-total]'), total === null ? '—' : fmt(total));
        setAttribute(amount, 'aria-invalid', !!amountHint.textContent);
        return !amountHint.textContent;
      }
      function updateButtons() {
        const blocked = withdrawalWorking || !wallet || walletFailed || methodsFailed || !options.length;
        all.disabled = blocked || wallet.available <= selected.fee || warning?.code === 'invalid_network';
        submit.disabled = blocked || max() < selected.min_amount || warning?.code === 'invalid_network';
      }
      function update() {
        setAttribute(address, 'placeholder', `Ваш кошелёк ${selected.symbol}`);
        setAttribute(amount, 'placeholder', `от ${minimum(selected.min_amount)} ${selected.currency}`);
        setText(form.querySelector('[data-network-fee]'), fmt(selected.fee));
        if (useAll && wallet) setValue(amount, fmt(max()).replace(/\s/g, ''));
        state.selected = selected;
        if (warning?.code === 'invalid_network') {
          if (!feedback.querySelector('[data-refresh-networks]')) {
            feedback.innerHTML = 'Выбранная сеть недоступна. Выберите другую сеть или <button type="button" class="demo-reload" data-refresh-networks>обновите список</button>.';
            feedback.querySelector('[data-refresh-networks]').onclick = () => refreshMethods({ fresh: true });
          }
        } else if (feedback.textContent) setText(feedback, '');
        validateAmount();
        updateButtons();
        saveDraft();
      }
      const chooseNetwork = (id, name) => {
        if (id !== 'payout-network' || selected.name === name) return;
        const next = options.find((option) => option.name === name);
        if (!next) return;
        selected = next;
        warning = null;
        validateAddress();
        update();
        saveDraft(true);
      };
      function bindPickers() {
        pickerScope?.abort();
        pickerScope = new window.AbortController();
        const scope = pickerScope;
        formSignal.addEventListener('abort', () => scope.abort(), { once: true, signal: scope.signal });
        bindCurrencyFields(form, scope.signal, chooseNetwork);
      }
      function setMethods(current) {
        options = current;
        const next = options.find((option) => option.network === selected.network);
        if (next) {
          selected = next;
          if (warning?.code === 'invalid_network') warning = null;
        } else warning = { code: 'invalid_network' };
        const identity = (option) => `${option.icon}<span class="currency-identity"><b>${option.symbol}</b><small>${option.name}</small></span>`;
        const menu = form.querySelector('#payout-network-list'), trigger = form.querySelector('#payout-network');
        const key = options.map((option) => option.network).join('|');
        if (state.networkKey !== key) {
          menu.innerHTML = options.map((option) => `<button type="button" class="currency-option" role="option" value="${option.name}" aria-selected="${option.network === selected.network}" tabindex="-1">${identity(option)}</button>`).join('');
          state.networkKey = key;
          bindPickers();
        }
        const label = identity(selected);
        if (trigger.innerHTML !== label) trigger.innerHTML = label;
        setAttribute(trigger, 'aria-label', `Сеть: ${selected.symbol}, ${selected.name}`);
        trigger.disabled = !options.length;
      }
      bindPickers();
      setMethods(options);
      if (addressAction) form.querySelector('[data-address-action]').onclick = () => {
        address.value = addressAction.run(selected.network);
        if (warning?.code === 'invalid_address') warning = null;
        validateAddress();
        saveDraft(true);
      };
      all.onclick = () => {
        if (all.disabled) return;
        if (['below_minimum', 'insufficient_balance'].includes(warning?.code)) warning = null;
        useAll = true;
        update();
        saveDraft(true);
        amount.focus();
      };
      form.oninput = (event) => {
        if (event.target === amount) {
          if (['below_minimum', 'insufficient_balance'].includes(warning?.code)) warning = null;
          useAll = false;
          validateAmount();
        } else if (event.target === address) {
          if (warning?.code === 'invalid_address') warning = null;
          if (addressHint.textContent) validateAddress();
        }
        saveDraft(true);
      };
      address.onblur = () => { validateAddress(); saveDraft(); };
      function reject(problem) {
        warning = problem;
        if (problem.code === 'invalid_network') {
          update();
          form.querySelector('#payout-network').focus();
        } else {
          if (problem.code === 'below_minimum' && Number.isSafeInteger(problem.details?.minimum)) selected.min_amount = problem.details.minimum;
          if (problem.code === 'insufficient_balance') useAll = false;
          (problem.code === 'invalid_address' ? address : amount).focus();
        }
        validateAddress();
        validateAmount();
        updateButtons();
        saveDraft();
      }
      function showReview(event) {
        event.preventDefault();
        flushFormUpdate();
        updateButtons();
        if (submit.disabled) return;
        const addressValid = validateAddress(true), amountValid = validateAmount(true);
        saveDraft();
        if (!addressValid || !amountValid) { (addressValid ? amount : address).focus(); return; }
        review(withdrawalRequest(selected, address.value, readAmount(amount.value)), { ...selected }, wallet.available, signal, context);
      }
      form.onsubmit = showReview;
      submit.onclick = showReview;
      view = { update, updateButtons, reject, setMethods, syncDraft() {
        formUpdateQueued = false;
        setValue(amount, draft.amount);
        useAll = draft.useAll;
        warning = draft.warning;
        update();
      } };
      subscribe(workingViews, updateButtons, formSignal);
      update();
      if (warning?.code === 'invalid_address') validateAddress();
    }
  }

  return async function renderWallet(route, root, signal) {
    const profileView = route === 'profile';
    const historyView = route === 'withdraw-history';
    let saved = screens.get(route);
    if (!saved) {
      const section = document.createElement('section');
      section.id = profileView ? 'mini-profile' : 'withdraw-page';
      if (historyView) section.setAttribute('data-mini-history', '');
      if (!profileView) section.innerHTML = '<div id="wallet"></div>';
      saved = { section, state: {} };
      screens.set(route, saved);
    }
    const { section, state } = saved;
    if (!historyView) historyOrigin = route;
    root.replaceChildren(section);

    if (profileView) return profile(section, signal, state);
    return (historyView ? history : withdraw)(section.firstElementChild, signal, state);
  };
}
