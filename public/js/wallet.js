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
        trigger.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
        menu.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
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
  const money = (n, currency = usdt.symbol) =>
    `<span data-balance${Number.isSafeInteger(n) ? '' : ' class="wallet-skeleton" aria-label="Загрузка суммы"'}>${Number.isSafeInteger(n) ? fmt(n) : '—'}</span> <small>${esc(currency)}</small>`;
  const network = (code) => esc(code.replace(/20$/, '-20'));
  const historyIcon = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/></svg>';
  const minimum = (value) => String(value / 1000).replace('.', ',');
  let historyOrigin = 'withdraw';
  // В мини-аппе переход в историю или кабинет не уничтожает заполненную форму.
  const draft = { network: null, address: '', amount: '', addressHint: '', useAll: false, warning: null, editVersion: 0 };
  const balanceViews = new Set(), workingViews = new Set();
  let withdrawalWorking = false;

  function subscribe(set, callback, signal) {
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
        <div><h2>Доступно к выводу</h2><strong>${money(wallet?.available)}</strong></div>
        <div class="mini-wallet-art"><img src="/assets/mini-wallet.webp" alt=""><span class="mini-glint" aria-hidden="true">✦</span></div>
      </div>
      <dl>
        <div><dt>В холде</dt><dd>${money(wallet?.hold)}</dd></div>
        <div><dt>В обработке <span data-pending-count>${wallet?.processing_count || ''}</span></dt><dd>${money(wallet?.processing)}</dd></div>
      </dl>
    </section>`;
  }

  function link(element, route) {
    element.addEventListener('click', (event) => {
      event.preventDefault();
      go(route);
    });
  }

  async function profile(section, signal) {
    const user = api.peek?.('getProfile'), wallet = api.peek?.('getWallet');
    section.innerHTML = `<h1 id="mini-profile-title">Кабинет</h1>
      <div class="mini-person">
        <span class="mini-portrait" aria-hidden="true"></span>
        <div><h2 id="mini-name"${user ? '' : ' class="wallet-skeleton"'}>${user ? esc(user.display_name || user.user_id) : 'Загружаем профиль'}</h2><p id="mini-id">${user ? 'ID · ' + esc(user.user_id) : '—'}</p></div>
      </div>
      <div class="mini-profile-error mini-balance-error" role="status" hidden>Не удалось загрузить профиль. <button type="button">Повторить</button></div>
      <div class="mini-funds">
        <svg class="mini-stub" aria-hidden="true"><path/></svg>
        <a class="mini-funds-link" href="#withdraw" aria-label="Перейти к выводу"></a>
        ${summary(wallet)}
      </div>
      <div class="mini-balance-error" role="status" hidden>Не удалось загрузить баланс. <button type="button">Повторить</button></div>
      <div class="mini-profile-links">
        <a href="#sell-history"><span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 9 2.5-4h13L21 9v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0h18m-11 0v3h4V9M9 5V3h6v2"/></svg></span>История продаж</a>
        <a href="#withdraw-history"><span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 7H5a2 2 0 0 1 0-4h12v4M3 5v13a2 2 0 0 0 2 2h15v-4m0-5V7m1 4h-4a2.5 2.5 0 0 0 0 5h4Zm-3.5 2.5h.2"/></svg></span>История выводов</a>
      </div>`;
    const funds = section.querySelector('.mini-funds'), error = section.querySelector('.mini-balance-error:not(.mini-profile-error)');
    const userError = section.querySelector('.mini-profile-error');
    mountBalanceTicket(funds, signal);
    for (const anchor of section.querySelectorAll('a')) link(anchor, anchor.hash.slice(1));
    const refreshUser = reader('getProfile', signal, (current) => {
      const name = section.querySelector('#mini-name');
      name.textContent = current.display_name || current.user_id;
      name.classList.remove('wallet-skeleton');
      section.querySelector('#mini-id').textContent = 'ID · ' + current.user_id;
      userError.hidden = true;
    }, () => { userError.hidden = false; });
    const refresh = reader('getWallet', signal, (current) => {
      section.querySelector('.mini-wallet-summary').outerHTML = summary(current);
      error.hidden = true;
    }, () => { error.hidden = false; });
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
  function bindCancel(scope, payout, signal, update) {
    const block = scope.querySelector('[data-cancel-id]');
    if (!block) return;
    const id = payout.withdrawal_id;
    const button = block.querySelector('button');
    const notice = block.querySelector('.notice');
    const live = () => block.isConnected && !signal.aborted;
    const pad = (number) => String(number).padStart(2, '0');

    function tick() {
      if (!live()) return;
      button.disabled = canceling.has(id);
      if (!canCancel(payout) && !button.disabled) {
        update(payout, true);
        return;
      }
      const left = Math.max(0, Math.ceil((Date.parse(payout.cancel_until) - now()) / 1000));
      block.querySelector('[data-countdown]').textContent = pad(Math.floor(left / 60)) + ':' + pad(left % 60);
      setTimeout(tick, 1000);
    }
    tick();

    button.onclick = async () => {
      if (canceling.has(id)) return;
      if (!canCancel(payout)) return update(payout, true);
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
          let current = payout;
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
    bindCancel(dialog, payout, signal, (updated, visible, message) => {
      refresh(updated);
      if (visible) details(updated, signal, refresh, message, true);
    });
    const content = dialog.querySelector('.record-content');
    watchPayout(payout, content, signal, (updated) => {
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
    bindCancel(dialog, payout, signal, (updated, visible, message) => {
      if (visible) receipt(updated, signal, refresh, message, true);
    });
    watchPayout(payout, dialog.querySelector('.payout-panel'), signal, (updated) => {
      receipt(updated, signal, refresh, '', true);
    });
  }

  async function history(section, signal) {
    const wallet = api.peek?.('getWallet');
    section.innerHTML = `<section id="withdrawal-history" class="mini-history" aria-label="История выводов">
      <header class="mini-history-head">
        <a href="#${historyOrigin}" data-mini-back aria-label="Назад">${icons.back}</a>
        <h1>История выводов</h1>
      </header>
      <div class="mini-wallet-paid">Выведено за всё время <strong data-paid-total>${money(wallet?.paid)}</strong></div>
      <p class="notice" data-paid-error role="status" hidden>Не удалось обновить итог выводов. <button type="button" class="demo-reload">Повторить</button></p>
      <div class="mini-record-list" data-withdrawals></div>
      <button class="btn" type="button" data-load-more hidden>Показать ещё</button>
    </section>`;
    link(section.querySelector('[data-mini-back]'), historyOrigin);
    bindHistory({
      section,
      signal,
      operation: 'listWithdrawals',
      createdAt: (payout) => payout.created_at,
      empty: 'Здесь появятся ваши заявки на вывод и их статусы.',
      display,
    });
    const error = section.querySelector('[data-paid-error]');
    const refresh = reader('getWallet', signal, (current) => {
      section.querySelector('[data-paid-total]').innerHTML = money(current.paid);
      error.hidden = true;
    }, () => { error.hidden = false; });
    error.querySelector('button').onclick = () => refresh({ fresh: true });
    subscribeBalance(refresh, signal);
    periodically(signal, () => section.isConnected, () => refresh({ background: true }));
    await refresh({ background: !!wallet });

    function display(record, payout) {
      record.dataset.withdrawal = payout.withdrawal_id;
      const { badge, icon } = status(payout);
      const short = payout.address.slice(0, 5) + '…' + payout.address.slice(-4);
      record.innerHTML = `<div class="mini-record-card">
        <button type="button" class="mini-record-open" aria-haspopup="dialog" aria-controls="mini-withdrawal-details">
          ${icon}<span class="mini-record-title">${esc(payout.currency)} · ${network(payout.network)}</span>
          <time class="mini-record-sub" title="${stamp(payout.created_at)} МСК">${time(payout.created_at)} · ${esc(short)}</time>
          <span class="mini-record-money">${money(payout.amount, payout.currency)}</span>${badge}
        </button>${cancelButton(payout, true)}
      </div>`;
      const refresh = (updated) => {
        if (record.isConnected && !signal.aborted) display(record, updated);
      };
      bindCancel(record, payout, signal, (updated, visible, warning) => {
        refresh(updated);
        if (warning && visible) {
          const note = document.createElement('p');
          note.className = 'payout-note locked';
          note.role = 'alert';
          note.textContent = warning;
          record.append(note);
        }
      });
      record.querySelector('.mini-record-open').onclick = async () => {
        if (canceling.has(payout.withdrawal_id)) return;
        const content = details(payout, signal, refresh);
        const revision = revisions.get(payout.withdrawal_id);
        try {
          const updated = await api('getWithdrawal', { params: { withdrawal_id: payout.withdrawal_id }, signal, fresh: true });
          // Запоздалый GET не должен заново открыть закрытое окно или
          // перезаписать результат отмены, которую уже подтвердил сервер.
          if (signal.aborted || !content.isConnected || canceling.has(payout.withdrawal_id) ||
              revision !== revisions.get(payout.withdrawal_id)) return;
          if (JSON.stringify(payout) !== JSON.stringify(updated)) {
            refresh(updated);
            details(updated, signal, refresh);
          }
        } catch (error) {
          if (content.isConnected && !signal.aborted) showWarn(error);
        }
      };
    }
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
  }, 'createWithdrawal');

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
    send.onclick = async () => {
      if (send.disabled || withdrawalWorking || signal.aborted) return;
      setWithdrawalWorking(true);
      const controls = dialog.querySelectorAll('button');
      for (const button of controls) button.disabled = true;
      const dismiss = dialog.oncancel;
      dialog.oncancel = (event) => event.preventDefault();
      dialog.setAttribute('aria-busy', 'true');
      send.textContent = 'Проверяем…';
      alert.hidden = true;
      let sent = false, created = false;
      try {
        // Эти чтения обходят TTL. Уход со страницы отменяет проверку, но
        // уже отправленная заявка продолжает выполняться с прежним ключом.
        const [wallet, methods] = await Promise.all([
          api('getWallet', { signal, fresh: true, background: false }),
          api('getWithdrawalMethods', { signal, fresh: true, background: false }),
        ]);
        if (signal.aborted || !send.isConnected) return;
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
        if (!signal.aborted && send.isConnected) receipt(payout, signal, () => refreshBalances());
      } catch (problem) {
        if (signal.aborted || !send.isConnected || problem.name === 'AbortError') return;
        if (problem.warn) {
          closeModal();
          context.reject(problem.warn);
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
          dialog.oncancel = dismiss;
          send.textContent = 'Подтвердить вывод';
          for (const button of controls) button.disabled = false;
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

  async function withdraw(section, signal) {
    let wallet = api.peek?.('getWallet'), methods = api.peek?.('getWithdrawalMethods');
    let walletFailed = false, methodsFailed = false, methodSignature, view, formScope;
    section.innerHTML = `<div class="mini-wallet-main">
      <header class="mini-wallet-top"><h1>Вывести</h1>
        <a class="mini-history-link" href="#withdraw-history" aria-label="История выводов">${historyIcon}История</a>
      </header>
      <div class="mini-wallet-ticket">
        ${summary(wallet)}
        <section class="surface wallet-request" aria-busy="${!methods}">${requestSkeleton()}</section>
      </div>
      <p class="notice" data-balance-error role="status" hidden>Не удалось обновить баланс. <button class="demo-reload" type="button">Повторить</button></p>
      <p class="notice" data-methods-error role="status" hidden>Не удалось обновить способы вывода. <button class="demo-reload" type="button">Повторить</button></p>
    </div>`;
    link(section.querySelector('.mini-history-link'), 'withdraw-history');
    const request = section.querySelector('.wallet-request');
    const balanceError = section.querySelector('[data-balance-error]');
    const methodsError = section.querySelector('[data-methods-error]');

    function applyWallet(current) {
      wallet = current;
      walletFailed = false;
      balanceError.hidden = true;
      section.querySelector('.mini-wallet-summary').outerHTML = summary(current);
      view?.update();
    }
    function applyMethods(current) {
      methods = current;
      methodsFailed = false;
      methodsError.hidden = true;
      request.setAttribute('aria-busy', 'false');
      const signature = JSON.stringify(current);
      if (signature !== methodSignature) {
        methodSignature = signature;
        mountForm(withdrawalMethods(current));
      } else view?.update();
    }
    const refreshWallet = reader('getWallet', signal, applyWallet, () => {
      walletFailed = true;
      balanceError.hidden = false;
      view?.updateButtons();
    });
    const refreshMethods = reader('getWithdrawalMethods', signal, applyMethods, () => {
      methodsFailed = true;
      methodsError.hidden = false;
      request.setAttribute('aria-busy', 'false');
      view?.updateButtons();
    });
    function refresh({ created = false, skipRead = false, ...options } = {}) {
      if (created) view?.syncDraft();
      if (skipRead) return;
      return Promise.all([refreshWallet(options), refreshMethods(options)]);
    }
    const context = {
      applyConditions(currentWallet, currentMethods) {
        refreshWallet.accept(currentWallet);
        refreshMethods.accept(currentMethods);
      },
      reject(problem) { view?.reject(problem); },
    };
    balanceError.querySelector('button').onclick = () => refreshWallet({ fresh: true });
    methodsError.querySelector('button').onclick = () => refreshMethods({ fresh: true });
    subscribeBalance(refresh, signal);
    signal.addEventListener('abort', () => formScope?.abort(), { once: true });
    periodically(signal, () => section.isConnected, () => refresh({ background: true }));
    if (methods) applyMethods(methods);
    await Promise.all([
      refreshWallet({ background: !!wallet }),
      refreshMethods({ background: !!methods }),
    ]);

    function mountForm(options) {
      formScope?.abort();
      view = undefined;
      if (!options.length) {
        request.innerHTML = '<div class="section-head"><h2>Новая заявка</h2></div><p class="mini-history-empty">Сейчас нет доступных сетей для вывода.</p>';
        return;
      }
      formScope = new window.AbortController();
      const formSignal = formScope.signal;
      let selected = options.find((option) => option.network === draft.network) || options[0];
      let useAll = draft.useAll, warning = draft.warning?.code === 'invalid_network' ? null : draft.warning;
      request.innerHTML = `<div class="section-head"><h2>Новая заявка</h2></div>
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
      const form = request.querySelector('form');
      const address = form.elements.address, amount = form.elements.amount;
      const all = form.querySelector('[data-all]'), submit = form.querySelector('[type=submit]');
      const addressHint = form.querySelector('#payout-address-hint'), amountHint = form.querySelector('#payout-amount-hint');
      const feedback = form.querySelector('[data-request-status]');
      const max = () => Math.max(0, (wallet?.available || 0) - selected.fee);
      address.value = draft.address;
      amount.value = draft.amount;
      addressHint.textContent = draft.addressHint;
      address.ariaInvalid = String(!!draft.addressHint);

      function saveDraft(edited = false) {
        if (edited) draft.editVersion++;
        Object.assign(draft, {
          network: selected.network, address: address.value, amount: amount.value,
          addressHint: addressHint.textContent, useAll, warning,
        });
      }
      function validateAddress(required = false) {
        const target = address.value.trim();
        addressHint.textContent = (target || required) && !selected.pattern.test(target)
          ? `Введите полный адрес ${selected.network}.`
          : warning?.code === 'invalid_address' ? `Проверьте адрес ${selected.network}.` : '';
        address.ariaInvalid = String(!!addressHint.textContent);
        return !addressHint.textContent;
      }
      function validateAmount(required = false) {
        const value = readAmount(amount.value);
        amountHint.textContent = value == null
          ? amount.value.trim() ? 'Точность суммы — до 0,001 USDT.' : required ? 'Введите сумму вывода.' : ''
          : value < selected.min_amount ? `Минимальная сумма — ${minimum(selected.min_amount)} ${selected.currency}.`
            : wallet && value > max() ? 'Недостаточно средств.' : '';
        if (['below_minimum', 'insufficient_balance'].includes(warning?.code)) {
          amountHint.textContent = issueText(warning) || (warning.code === 'below_minimum'
            ? `Минимальная сумма — ${minimum(selected.min_amount)} ${selected.currency}.` : 'Недостаточно средств.');
        }
        const total = withdrawalTotal(value, selected.fee);
        form.querySelector('[data-withdrawal-total]').textContent = total === null ? '—' : fmt(total);
        amount.ariaInvalid = String(!!amountHint.textContent);
        return !amountHint.textContent;
      }
      function updateButtons() {
        const blocked = withdrawalWorking || !wallet || walletFailed || methodsFailed;
        all.disabled = blocked || wallet.available <= selected.fee;
        submit.disabled = blocked || max() < selected.min_amount || warning?.code === 'invalid_network';
      }
      function update() {
        address.placeholder = `Ваш кошелёк ${selected.symbol}`;
        amount.placeholder = `от ${minimum(selected.min_amount)} ${selected.currency}`;
        form.querySelector('[data-network-fee]').textContent = fmt(selected.fee);
        if (useAll && wallet) amount.value = fmt(max()).replace(/\s/g, '');
        validateAmount();
        updateButtons();
        saveDraft();
      }
      bindCurrencyFields(form, formSignal, (id, name) => {
        if (id !== 'payout-network' || selected.name === name) return;
        selected = options.find((option) => option.name === name);
        warning = null;
        validateAddress();
        update();
        saveDraft(true);
      });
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
          methodSignature = null;
          feedback.innerHTML = 'Сеть недоступна. <button type="button" class="demo-reload">Обновить сети</button>';
          feedback.querySelector('button').onclick = () => refreshMethods({ fresh: true });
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
        updateButtons();
        if (submit.disabled) return;
        const addressValid = validateAddress(true), amountValid = validateAmount(true);
        saveDraft();
        if (!addressValid || !amountValid) { (addressValid ? amount : address).focus(); return; }
        review(withdrawalRequest(selected, address.value, readAmount(amount.value)), { ...selected }, wallet.available, signal, context);
      }
      form.onsubmit = showReview;
      submit.onclick = showReview;
      view = { update, updateButtons, reject, syncDraft() {
        amount.value = draft.amount;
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
    const section = document.createElement('section');
    const profileView = route === 'profile';
    const historyView = route === 'withdraw-history';
    section.id = profileView ? 'mini-profile' : 'withdraw-page';
    if (historyView) section.setAttribute('data-mini-history', '');
    else historyOrigin = route;
    if (!profileView) section.innerHTML = '<div id="wallet"></div>';
    root.replaceChildren(section);

    if (profileView) return profile(section, signal);
    return (historyView ? history : withdraw)(section.firstElementChild, signal);
  };
}
