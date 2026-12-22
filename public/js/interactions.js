// При вставке нескольких ссылок сохраняем порядок аккаунтов и последний токен.
// Канонический URL одинаков для ручного ввода, вставки и повторной загрузки.
function parseTradeLinks(text) {
  const links = new Map();
  const invalid = () => Object.assign(new Error('Некорректная трейд-ссылка Steam'), {
    code: 'invalid_trade_link',
  });
  for (const value of String(text).trim().split(/\s+/).filter(Boolean)) {
    let url;
    try { url = new URL(value); } catch { throw invalid(); }
    const partner = url.searchParams.get('partner');
    const token = url.searchParams.get('token');
    if (
      url.protocol !== 'https:' || url.host !== 'steamcommunity.com' ||
      url.username || url.password || !/^\/tradeoffer\/new\/?$/.test(url.pathname) ||
      !/^[1-9]\d{0,9}$/.test(partner || '') || Number(partner) > 4294967295 ||
      !/^[\w-]{1,32}$/.test(token || '')
    ) throw invalid();
    links.set(partner, 'https://steamcommunity.com/tradeoffer/new/?partner=' + partner +
      '&token=' + encodeURIComponent(token));
  }
  return [...links.values()];
}

// Вставка применяется сразу. При ручном наборе ждём Enter или ухода из поля,
// чтобы не отправить корректный по форме, но ещё недописанный token.
function bindTradeEntry(input, {
  signal, onSubmit, onError = () => {}, onClear = () => {}, canSubmit = () => true,
  commitOnBlur = () => true,
}) {
  let timer, disposed = false, submitting = false, composing = false, declined = '';
  const bindings = [];
  function bind(target, event, handler) {
    if (!target) return;
    target.addEventListener(event, handler);
    bindings.push([target, event, handler]);
  }
  function dispose() {
    disposed = true;
    clearTimeout(timer);
    for (const [target, event, handler] of bindings) target.removeEventListener(event, handler);
    bindings.length = 0;
    signal?.removeEventListener('abort', dispose);
  }
  async function submit(explicit = true) {
    clearTimeout(timer);
    const raw = input.value.trim();
    if (disposed || composing || submitting || !raw || !canSubmit() || (!explicit && raw === declined)) return false;
    let links;
    try { links = parseTradeLinks(raw); }
    catch (error) {
      if (explicit) onError(error, raw);
      return false;
    }
    submitting = true;
    try {
      const accepted = await onSubmit(links, raw);
      if (disposed) return accepted !== false;
      if (accepted === false) {
        declined = raw;
        return false;
      }
      // Не стираем новую ссылку, введённую во время асинхронного добавления.
      if (input.value.trim() === raw) {
        input.value = '';
        input.rows = 1;
        declined = '';
        onClear();
      }
      return true;
    } catch (error) {
      if (!disposed) onError(error, raw);
      return false;
    } finally {
      submitting = false;
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { void submit(true); }, 0);
  }
  if (signal?.aborted) {
    disposed = true;
    return { submit, dispose };
  }
  bind(input, 'paste', schedule);
  bind(input, 'input', event => {
    declined = '';
    onClear();
    input.rows = Math.min(3, input.value.split('\n').length);
    if (event.isComposing || composing) return;
    if (event.inputType === 'insertFromPaste' || event.inputType === 'insertReplacementText' ||
      !event.inputType || event.data?.startsWith('https://steamcommunity.com/')) schedule();
  });
  bind(input, 'blur', (event) => { if (commitOnBlur(event)) void submit(false); });
  bind(input, 'keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || composing) return;
    event.preventDefault();
    void submit(true);
  });
  bind(input, 'compositionstart', () => { composing = true; clearTimeout(timer); });
  bind(input, 'compositionend', () => { composing = false; });
  bind(input.form, 'submit', event => { event.preventDefault(); void submit(true); });
  signal?.addEventListener('abort', dispose, { once: true });
  return { submit, dispose };
}

// Выбор по умолчанию относится ко всему инвентарю или конкретному владельцу.
// Храним только исключения: новый ответ потока не сбрасывает ручной выбор.
function createInventorySelection({ keyOf, ownerOf }) {
  const defaults = new Map(), choices = new Map(), ownersByKey = new Map();
  let globallySelected = true;
  const defaultPick = item => defaults.get(ownerOf(item)) ?? globallySelected;
  const picked = item => choices.get(keyOf(item)) ?? defaultPick(item);
  function choose(item, value) {
    const key = keyOf(item);
    if (Boolean(value) !== defaultPick(item)) {
      choices.set(key, Boolean(value));
      ownersByKey.set(key, ownerOf(item));
    } else {
      choices.delete(key);
      ownersByKey.delete(key);
    }
  }
  function clearChoices(owner) {
    for (const [key, id] of ownersByKey) {
      if (id !== owner) continue;
      choices.delete(key);
      ownersByKey.delete(key);
    }
  }
  return {
    picked,
    choose,
    chosen: items => items.filter(picked),
    quantity(items, value) {
      const target = Math.min(items.length, Math.max(0, Math.trunc(Number(value)) || 0));
      let count = items.reduce((total, item) => total + Number(picked(item)), 0);
      const add = target > count, step = add ? 1 : -1;
      // Уменьшая количество, убираем последние копии. Оставшиеся asset ID
      // принадлежат тем же владельцам, что и до изменения счётчика.
      for (let i = add ? 0 : items.length - 1; count !== target && i >= 0 && i < items.length; i += step) {
        if (picked(items[i]) === add) continue;
        choose(items[i], add);
        count += step;
      }
    },
    selectAll(items, selected, { owners = [], searching = false } = {}) {
      const value = Boolean(selected);
      if (!searching) {
        if (owners.length) {
          for (const owner of owners) { defaults.set(owner, value); clearChoices(owner); }
        } else {
          globallySelected = value;
          defaults.clear(); choices.clear(); ownersByKey.clear();
        }
      }
      for (const item of items) choose(item, value);
    },
    preserve(owner, items) {
      defaults.set(owner, false);
      clearChoices(owner);
      for (const item of items) if (ownerOf(item) === owner) choose(item, true);
    },
    forget(owner) {
      defaults.delete(owner);
      clearChoices(owner);
    },
    reset() {
      defaults.clear(); choices.clear(); ownersByKey.clear(); globallySelected = true;
    },
  };
}
