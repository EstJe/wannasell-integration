const createItemSearch = (() => {
const ruLetters = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";
const latinLetters = "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya".split(" ");
const transliterations = new Map([...ruLetters].map((c, i) => [c, latinLetters[i] === "_" ? "" : latinLetters[i]]));
const enKeys = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const ruKeys = "ёйцукенгшщзхъфывапролджэячсмитьбю";
const otherKey = new Map();
for (let i = 0; i < enKeys.length; i++) {
  otherKey.set(enKeys[i], ruKeys[i]);
  otherKey.set(ruKeys[i], enKeys[i]);
}

// These complement Steam's translated names with terms commonly typed by players.
const nicknames = [
  [/\bak[ -]?47\b/, "калаш калашников ак47"],
  [/\bawp\b/, "авп авик авапа"],
  [/\bdesert eagle\b/, "deagle дигл дезерт игл"],
  [/\bm4a1[ -]s\b/, "эмка мка эмка с глушителем м4а1с"],
  [/\bm4a4\b/, "эмка мка м4а4"],
  [/\busp[ -]s\b/, "юсп юспс"],
  [/\bglock[ -]?18\b/, "глок глок18"],
  [/\bssg[ -]?08\b/, "скаут муха"],
  [/\bbutterfly knife\b/, "бабочка балисонг"],
  [/\bstattrak\b/, "статтрек статтрак статтрэк стт"],
  [/^(?:★\s*)?souvenir\s.+ \| /, "sv сувенир сувенирный"],
  [/\bfactory new\b/, "fn фн"],
  [/\bminimal wear\b/, "mw мв"],
  [/\bfield[ -]tested\b/, "ft фт"],
  [/\bwell[ -]worn\b/, "ww вв"],
  [/\bbattle[ -]scarred\b/, "bs бс"],
  [/\bcase$/, "кейс кейсы контейнер"],
  [/\bterminal$/, "терминал терминалы контейнер"],
  [/^sticker\b/, "наклейка наклейки стикер стикеры"]
];

function normalize(text) {
  // NFKD folds é and ё. Preserve й before dropping combining accents.
  return text.toLowerCase().replace(/™|®/gu, "").normalize("NFKD")
    .replace(/и\u0306/gu, "й").replace(/\p{M}/gu, "");
}
function words(text) {
  return text.match(/[\p{L}\p{N}]+|★/gu) || [];
}
function latin(text) {
  return text.replace(/[а-яё]/gu, c => transliterations.get(c));
}
function indexName(name, aliases) {
  const title = normalize(name);
  const variants = [title, normalize(aliases)];
  for (const [pattern, extra] of nicknames) if (pattern.test(title)) variants.push(extra);
  const index = new Set();
  for (const value of variants) {
    const tokens = words(value);
    // Keep both separate words and common compact spellings (AK47, USPS, SSG08).
    for (const compound of value.match(/[\p{L}\p{N}]+(?:[-‑–][\p{L}\p{N}]+)+/gu) || []) {
      tokens.push(compound.replace(/[-‑–]/gu, ""));
    }
    for (const pair of value.match(/\b[a-z]{1,5} \d{1,4}\b/g) || []) tokens.push(pair.replace(" ", ""));
    for (const token of tokens) { index.add(token); index.add(latin(token)); }
  }
  return [...index];
}

function compileQuery(raw) {
  const text = normalize(raw);
  const tokens = words(text);
  if (!tokens.length) return [];
  const variants = [tokens];
  if (tokens.some(t => t.length >= 3) || (/\d/u.test(text) && /\p{L}/u.test(text))) {
    // Translate before tokenising: punctuation keys can be Russian letters ([ = х).
    const switched = [...raw.toLowerCase()].map(c => otherKey.get(c) ?? c).join("");
    const alternate = words(normalize(switched));
    if (alternate.length && alternate.join(" ") !== tokens.join(" ")) variants.push(alternate);
  }
  return variants.map(tokens => tokens.map(token => [...new Set([token, latin(token)])].filter(Boolean)));
}

// A single substitution, dropped/extra character or adjacent transposition.
// Four-letter words only allow a swap; numbers and very short inputs stay literal.
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1 || /\d/u.test(b)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length && a[i] === b[i + 1] && a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2)) return true;
  if (a.length === 4) return false;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1);
}
function matchesToken(variants, index, fuzzy) {
  for (const needle of variants) {
    if (index.some(t => needle.length < 3 ? t.startsWith(needle) : t.includes(needle))) return true;
  }
  if (!fuzzy) return false;
  return variants.some(needle => needle.length >= 4 && !/\d/u.test(needle) &&
    index.some(t => oneEdit(needle, t)));
}

function createItemSearch() {
  const cache = new Map();
  let query = "", variants = [];
  return {
    setQuery(text) {
      const next = text.trim();
      if (next === query) return;
      query = next;
      variants = compileQuery(query);
    },
    matches(name, aliases = "") {
      if (!query) return true;
      if (!variants.length) return false;
      const alternate = Array.isArray(aliases) ? aliases.join(" ") : (aliases || "");
      let item = cache.get(name);
      if (!item || item.alternate !== alternate) {
        item = {alternate, index:indexName(name, alternate)};
        cache.set(name, item);
      }
      if (item.variants !== variants) {
        item.matches = variants.some((tokens, i) => tokens.every(t => matchesToken(t, item.index, i === 0)));
        item.variants = variants;
      }
      return item.matches;
    },
    clearCache() { cache.clear(); }
  };
}

return createItemSearch;
})();
