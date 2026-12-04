// app.js — Sen Tracker's logic: sign-in, talking to the script, every screen.
//
// Big picture:
//   1. Google Sign-In gives us an "ID token" (a signed text that says who the
//      user is). We keep it and send it with every request.
//   2. callApi() POSTs {action, session or idToken, ...} to the Apps Script URL. In demo
//      mode it answers from sample data in memory instead (demoApi).
//   3. Entries are encrypted on this phone (crypto.js) before they're sent,
//      so the server only stores scrambled text. After signing in, the user
//      unlocks them with their passphrase (or a key remembered on this
//      device); passphrase.js draws those screens.
//   4. The decrypted entries live in state.expenses. The encrypted copies are
//      cached in localStorage, so screens draw instantly, even offline; the
//      server is refreshed in the background. Every screen is drawn from
//      state by a render function.
//   5. New entries appear at once and save in the background. Deletes wait
//      until the "Undo" message is closed before they reach the server.
//
// Sections (search for the numbers):
//   1. Settings and state      9. Pop-ups for Home: details, filter, period
//   2. Icons and tiny helpers  10. New and Edit Expense (+ date and time)
//   3. Start-up and demo       11. Choosing several expenses
//   4. Sign-in and session     12. Receipts
//   5. Talking to the script   13. Settings
//   6. Entries, encryption     14. PDF statement
//      and the cache           15. Toast, sheets and dialogs
//   7. Dates and money
//   8. Navigation and Home

'use strict';

// ===========================================================================
// 1. Settings and state
// ===========================================================================

// The built-in categories' ids (what expenses have always stored). The user's
// own list, with names, icons, colours and order, is in categories.js.
const CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Entertainment', 'Other'];
// The server can't read entries any more, so these checks happen here only.
const MAX_AMOUNT = 1000000;
const MAX_NOTE_LENGTH = 200;

const TOKEN_KEY = 'sen.session';               // where the sign-in is kept
const CACHE_PREFIX = 'sen.expenses.';          // + email: one cache per user (encrypted)
const PENDING_DELETE_PREFIX = 'sen.pendingDelete.'; // + email: deletes not sent yet
const NAME_PREFIX = 'sen.name.';               // + email: the name chosen in Settings
const THEME_KEY = 'sen.theme';                 // Settings → Theme: 'light', 'dark' or 'auto'
const CURRENCY_KEY = 'sen.currency';           // Settings → Currency: the symbol shown
const EXPIRY_MARGIN_MS = 60 * 1000;            // treat tokens as expired 1 min early
const REFRESH_BEFORE_MS = 5 * 60 * 1000;       // try to renew the sign-in 5 min before it ends
const PHOTO_MAX_SIZE = 1280;                   // longest side of a receipt photo, in pixels
const PHOTO_QUALITY = 0.75;                    // JPEG quality: text stays readable, files ~150 KB

// Settings → Currency. Only the symbol changes; amounts are not converted.
const CURRENCIES = [['RM', 'Malaysian Ringgit'], ['S$', 'Singapore Dollar'], ['US$', 'US Dollar'], ['€', 'Euro'], ['£', 'British Pound']];

// Everything the app currently knows, in one place.
const state = {
  idToken: null,        // the raw Google ID token, sent to the script
  session: null,        // the script's long-lived session key: kept until sign-out
  user: null,           // {email, name, exp} read from the token, for display only
  demo: false,          // true in demo mode: sample data in memory, nothing saved
  demoStore: null,      // demo mode's pretend server: {rows, photos}

  // Encryption (see crypto.js and passphrase.js)
  keys: undefined,      // the user's key box (text); null = no passphrase yet; undefined = not known yet
  vault: null,          // the unlocked data key: {key, keyId, raw?}. raw only right after typing
  storedRows: null,     // encrypted rows waiting for the user to unlock
  legacyRows: null,     // rows from before encryption, waiting for the first setup
  remember: true,       // "Remember on This Device" (on by default)

  // The user's entries, decrypted. Each is
  // {id, date, time, amount, category, note, hasReceipt, createdAt, data,
  //  legacy?, status?, error?, errorCode?, receiptData?}
  // data is the encrypted copy (what the server stores). status is only set
  // on entries not yet on the server: 'saving' or 'failed'; receiptData is
  // their encrypted photo waiting to be uploaded. legacy marks entries saved
  // before encryption, until they're encrypted (passphrase.js, "Securing").
  expenses: [],
  hasLoaded: false,     // true once the server (or the cache) has answered
  offline: false,       // true when the last refresh couldn't reach the server
  lastSync: null,       // when entries last came from the server (ms)
  deleting: new Set(),  // ids being deleted right now (a refresh won't bring them back)
  pendingDelete: null,  // {entries, serverIds} hidden but not deleted yet (Undo possible)
  recentlyEdited: new Set(), // ids edited this session ("Edited just now")
  categories: [],       // the user's categories, in their order (categories.js)
  catRow: null,         // the encrypted row that stores them: {id, data, createdAt, known, pending, value}
  receiptCache: new Map(),   // id → image already loaded, so opening it twice is instant

  screen: 'home',       // 'home' | 'settings' | 'form'
  previousScreen: 'home', // where Back on the form returns to
  period: null,         // Home's period: {type: 'day'|'month'|'year', value}
  // Home's Filter and Sort, and search: week 'all' or 0–4 (of the month),
  // category 'All' or a category id, sort 'new'|'old'|'high'|'low'.
  view: { week: 'all', category: 'All', sort: 'new', searchOn: false, query: '' },
  selecting: false,     // choosing several expenses (to delete)
  selected: new Set(),  // ids chosen
  form: null,           // New/Edit Expense: {mode, id?, original?, photo, saving, failed, date, time}
  theme: 'light',       // Settings → Theme
  currency: 'RM',       // Settings → Currency

  sessionStarting: null, // the startSession request while it is on its way
  refreshTimer: null,   // renews the sign-in shortly before it expires
  expiryTimer: null,    // asks the user to sign in again if renewing didn't work
  toast: null,          // the message showing now: {onClose}
  focusKey: null,       // after a redraw, put keyboard focus back on [data-key="..."]
  sheetBack: null,      // where ×, Escape and Back go from the open pop-up (null: close it)
};

// ===========================================================================
// 2. Icons and tiny helpers
// ===========================================================================

// Icon outlines from the design (24 × 24 grid, drawn with round lines).
const ICONS = {
  home: 'M3 10.5L12 3l9 7.5M5 9v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9',
  settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  plusCircle: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8v8M8 12h8',
  plus: 'M12 5v14M5 12h14',
  search: 'M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M20 20l-4.3-4.3',
  filter: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  checkAll: 'M2 12.5l4 4L15 7M9.5 15.5l1 1L22 7',
  calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
  next: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  alert: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v6M12 16.5v.5',
  warn: 'M12 4L2.5 20h19zM12 10v4M12 17v.5',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 8v5M12 16h.01',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  offline: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M3 3l18 18',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  key: 'M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 7.6C3.8 9.3 2 12 2 12s3.5 6 10 6c1.6 0 3-.3 4.3-.9M9.9 10a3 3 0 0 0 4.1 4.1',
  hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
  user: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  checkCircle: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12.5l2.7 2.7L16 9.8',
  xCircle: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 9l6 6M15 9l-6 6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
// One glyph per category, from the design.
const CATEGORY_ICONS = {
  Food: 'M5 3v8a3 3 0 0 0 6 0V3M8 3v18M17 3c-2 2-2.5 4.5-2.5 7H19c0-3-.5-5-2-7zM17 10v11',
  Transport: 'M5 16V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8zM5 12h14M8 19v-3M16 19v-3M8.5 14.5h.01M15.5 14.5h.01',
  Bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  Shopping: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  Health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  Entertainment: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
  Other: 'M5 12h.01M12 12h.01M19 12h.01',
};

// The logo: a red flower (five petals and a yellow stamen) on a dark tile.
const FLOWER_PETALS = 'M12 12C7.4 8.85 7.4 1.5 12 1.5C16.6 1.5 16.6 8.85 12 12zM12 12C13.57 6.65 20.56 4.38 21.99 8.76C23.41 13.13 16.42 15.4 12 12zM12 12C17.57 11.84 21.89 17.79 18.17 20.49C14.45 23.2 10.13 17.25 12 12zM12 12C13.87 17.25 9.55 23.2 5.83 20.49C2.11 17.79 6.43 11.84 12 12zM12 12C7.58 15.4 0.59 13.13 2.01 8.76C3.44 4.38 10.43 6.65 12 12z';
const FLOWER_STAMEN = 'M10.1 12a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0zM12.61 12.44L17.02 6.37L15.8 5.49L11.39 11.56zM14.81 5.93a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z';

// Shortcut for document.getElementById.
const $ = (id) => document.getElementById(id);

/**
 * Makes an SVG icon. Icons are decoration (the text next to them says what
 * they mean), so screen readers skip them (aria-hidden).
 */
function icon(name, size = 20, strokeWidth = 2) {
  return pathIcon(ICONS[name] || CATEGORY_ICONS[name], size, strokeWidth);
}

/** Like icon(), from an outline (SVG path data) instead of a name. */
function pathIcon(d, size = 20, strokeWidth = 2) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('stroke-width', strokeWidth);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/**
 * Builds an element in one line, e.g.
 *   h('button', {class: 'btn', onclick: save}, icon('check'), 'Save')
 * Props: class, on<event> handlers, anything else becomes an attribute
 * (true → present, false/null → left out). Children: elements or text.
 * Text always goes in as text, never as HTML, so a note like "<script>" is
 * shown as typed and never runs.
 */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/**
 * Replaces an element's content. Like el.replaceChildren(), but skips empty
 * parts (null, undefined, false), so optional pieces can be written inline
 * as  condition ? part : null  without the word "null" appearing on screen.
 */
function setChildren(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
}

/**
 * Redrawing replaces the buttons, which would drop keyboard and screen-reader
 * focus. Before a redraw we note the tapped button's data-key (keepFocus);
 * afterwards restoreFocus() puts focus back on the new button with that key.
 */
function keepFocus(key) {
  state.focusKey = key;
}
function restoreFocus(container) {
  if (!state.focusKey) return;
  const el = container.querySelector('[data-key="' + CSS.escape(state.focusKey) + '"]');
  state.focusKey = null;
  if (el) el.focus();
}

/** The coloured icon tile used in lists and sheets, for a category id. */
function categoryTile(category) {
  const cat = resolveCat(category);
  return h('span', { class: 'tile', 'data-cat': cat.id, style: catVars(cat), 'aria-hidden': 'true' }, catIcon(cat.icon, 20));
}

/** The flower, as an SVG (decoration: a label goes with it). */
function flowerSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const petals = document.createElementNS(ns, 'path');
  petals.setAttribute('d', FLOWER_PETALS);
  petals.setAttribute('fill', '#e3172f');
  const stamen = document.createElementNS(ns, 'path');
  stamen.setAttribute('d', FLOWER_STAMEN);
  stamen.setAttribute('class', 'hi');
  svg.append(petals, stamen);
  return svg;
}

/**
 * The logo. kind: 'word' (flower tile + "sen"), 'big' (larger, Sign In),
 * or 'mark' (the tile only).
 */
function logo(kind = 'word') {
  const mark = h('span', { class: 'logo-mark' }, flowerSvg());
  if (kind === 'mark') {
    return h('span', { class: 'logo', role: 'img', 'aria-label': 'Sen Tracker' }, mark);
  }
  return h('span', { class: 'logo' + (kind === 'big' ? ' big' : ''), role: 'img', 'aria-label': 'Sen Tracker' }, mark, h('span', { class: 'logo-word', 'aria-hidden': 'true' }, 'sen'));
}

/** plural(1, 'entry', 'entries') → "1 entry"; plural(3, ...) → "3 entries". */
function plural(count, one, many) {
  return count + ' ' + (count === 1 ? one : many);
}

/**
 * A random, unique id for a new entry. crypto.randomUUID() only exists on
 * secure pages (https or localhost); the fallback is just as unique.
 */
function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ===========================================================================
// 3. Start-up and demo
// ===========================================================================

/**
 * Runs once when the page loads: wires up the fixed parts of the page, sets
 * up Google's sign-in, and restores a saved sign-in if it is still valid.
 */
function start() {
  registerServiceWorker();
  // Pop-ups can also close by Escape, their × or the phone's own Back.
  for (const id of ['sheet', 'receipt-viewer']) $(id).addEventListener('close', syncBackGuard);
  $('sheet').addEventListener('close', placeToast);
  moveOldStorage();
  resetCategories();

  state.period = { type: 'month', value: currentMonth() };
  try {
    state.theme = localStorage.getItem(THEME_KEY) || 'light';
    state.currency = localStorage.getItem(CURRENCY_KEY) || 'RM';
  } catch (err) { /* storage blocked: the defaults */ }
  applyTheme();
  // "Automatic": follow the phone when it switches between light and dark.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // Icons, logos and the flower in the fixed HTML.
  for (const slot of document.querySelectorAll('[data-icon]')) {
    const svg = icon(slot.dataset.icon, Number(slot.dataset.size) || 20, 2.2);
    // A slot with its own class (e.g. a sticker's tile) keeps it and holds the icon.
    if (slot.className) { slot.removeAttribute('data-icon'); slot.append(svg); } else slot.replaceWith(svg);
  }
  for (const slot of document.querySelectorAll('[data-logo]')) slot.replaceWith(logo(slot.dataset.logo));
  for (const slot of document.querySelectorAll('[data-flower]')) slot.append(flowerSvg());

  // Tab bar.
  for (const tab of document.querySelectorAll('[data-screen]')) {
    tab.addEventListener('click', () => (tab.dataset.screen === 'add' ? openAddForm() : showScreen(tab.dataset.screen)));
  }

  setUpForm();
  $('delete-selected').addEventListener('click', () => confirmDelete([...state.selected]));
  $('demo-button').addEventListener('click', enterDemo);
  $('signin-see').addEventListener('click', openDeveloperSheet);

  // Phones pause timers while the app is in the background, so when it comes
  // back we check the sign-in again. When it goes to the background, we send
  // any delete that was waiting for its Undo message to close.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') commitPendingDelete();
    if (document.visibilityState === 'visible' && state.idToken && !state.demo && !state.session) scheduleSessionTimers();
  });

  if (CLIENT_ID.startsWith('PASTE_') || SCRIPT_URL.startsWith('PASTE_')) {
    showSignIn('Setup needed: put your Client ID and Script URL in config.js. You can still try the demo.', 'error');
    return;
  }

  initGoogleSignIn();

  const saved = loadSession();
  if (saved) {
    state.idToken = saved.idToken || null;
    state.session = saved.session || null;
    state.user = saved.user;
    scheduleSessionTimers();
    showApp();
    if (!state.session) startLongSession();
  } else {
    showSignIn();
  }
}

/**
 * The app used to be called Budget Tracker and stored things under
 * "budget.…" names. This moves them to the "sen.…" names once, so nobody is
 * signed out after the rename.
 */
function moveOldStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('budget.')) continue;
      const newKey = 'sen.' + key.slice('budget.'.length);
      if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, localStorage.getItem(key));
      localStorage.removeItem(key);
    }
  } catch (err) {
    // storage blocked or full: nothing to move
  }
}

/**
 * Registers sw.js, which keeps a copy of the app's files so the app opens
 * even offline, and is one of the things that makes it installable.
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch((err) => {
    console.warn('Service worker not registered:', err);
  });
}

/**
 * "Try the Demo, No Sign-In": opens the app with about seven weeks of sample
 * spending, so the screens aren't empty. It uses real encryption with a
 * throwaway key, so it behaves exactly like the real thing. Everything stays
 * in memory: nothing is sent or stored, and leaving clears it.
 */
async function enterDemo() {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await SenVault.importDataKey(raw, false);
  const rows = await Promise.all(makeDemoEntries().map(async (e) =>
    ({ id: e.id, data: await SenVault.encryptEntry(key, e), hasReceipt: false, createdAt: e.createdAt })));
  state.demo = true;
  resetCategories();
  state.demoStore = { rows, photos: new Map() };
  state.vault = { key, keyId: 'demo' };
  state.keys = 'demo';
  state.idToken = 'demo';
  state.user = { email: '', name: 'Demo Visitor', exp: Date.now() / 1000 + 365 * 86400 };
  state.screen = 'home';
  showApp();
}

/**
 * Leaves the demo (Sign In, or Exit Demo): forgets all sample data and goes
 * to the sign-in screen.
 */
function exitDemo(message = 'You left the demo. Nothing from it was kept.') {
  clearUserData();
  showSignIn(message, 'info');
}

/**
 * The demo's sample spending: one to three entries a day from about seven
 * weeks ago to today, chosen by fixed rules (not random), so it looks the
 * same every time.
 */
function makeDemoEntries() {
  const items = {
    Food: [['Nasi lemak, teh tarik', 12.5], ['Roti canai', 6.5], ['Mamak dinner', 18.2], ["Groceries, Lotus's", 96.4], ['Kopitiam breakfast', 9.8], ['Mixed rice lunch', 11.5]],
    Transport: [['Grab to KLCC', 8.4], ['LRT top-up', 50], ['Petrol', 60], ['Touch n Go reload', 50]],
    Bills: [['TNB electricity', 142.8], ['Unifi internet', 129], ['Mobile plan', 68], ['Water bill', 17]],
    Shopping: [['Uniqlo socks', 25.4], ['Mr DIY', 117.9], ['Watsons', 24.9]],
    Health: [['Clinic visit', 33.5], ['Guardian, vitamins', 38.9]],
    Entertainment: [['GSC, 2 tickets', 22], ['Spotify', 17.9]],
    Other: [['Gift wrapping', 16.4], ['Laundry', 12]],
  };
  const nowTime = currentTime();
  const out = [];
  let n = 0;
  for (let day = addDays(today(), -50); day <= today(); day = addDays(day, 1)) {
    const count = [1, 2, 1, 0, 2, 1, 3][parseDate(day).getDay()];
    for (let k = 0; k < count; k++) {
      n++;
      const category = CATEGORIES[(n * 3 + k) % CATEGORIES.length];
      const [note, amount] = items[category][n % items[category].length];
      let time = pad2(8 + ((n * 5) % 13)) + ':' + pad2((n * 17) % 60);
      if (day === today() && time > nowTime) time = nowTime; // nothing in the future
      out.push({ id: 'demo' + String(n).padStart(6, '0'), date: day, time, amount, category, note, createdAt: day + 'T' + time });
    }
  }
  return out;
}

/**
 * The demo's pretend server: answers the same actions as Code.gs, from
 * memory, so every screen works exactly as it does when signed in. Like
 * the real server, it only ever holds encrypted entries and photos.
 */
async function demoApi(action, data) {
  const store = state.demoStore;
  const fail = (message, code) => { throw Object.assign(new Error(message), { code }); };
  if (action === 'list') return { expenses: store.rows.map((row) => ({ ...row })), keys: 'demo' };
  if (action === 'add') {
    const e = data.expense;
    let row = store.rows.find((r) => r.id === e.id);
    if (!row) {
      row = { id: e.id, data: e.data, hasReceipt: Boolean(e.receipt), createdAt: new Date().toISOString() };
      if (e.receipt) store.photos.set(e.id, e.receipt.data);
      store.rows.push(row);
    }
    return { expense: { ...row } };
  }
  if (action === 'update') {
    const e = data.expense;
    const row = store.rows.find((r) => r.id === e.id);
    if (!row) fail('That entry was not found.', 'NOT_FOUND');
    row.data = e.data;
    if (e.photo === 'remove') { row.hasReceipt = false; store.photos.delete(e.id); }
    else if (e.photo) { row.hasReceipt = true; store.photos.set(e.id, e.photo.data); }
    return { expense: { ...row } };
  }
  if (action === 'deleteMany') {
    const ids = new Set(data.ids);
    store.rows = store.rows.filter((r) => !ids.has(r.id));
    return { deleted: ids.size };
  }
  if (action === 'getReceipt') {
    if (!store.photos.has(data.id)) fail('No receipt for that entry.', 'NOT_FOUND');
    return { id: data.id, encrypted: true, data: store.photos.get(data.id) };
  }
  return fail('Sign in to use this. The demo keeps nothing.', 'DEMO');
}

/**
 * Sets up "Sign in with Google" and draws its button. Google draws the
 * button itself (we can't restyle it), so we pick its black pill version,
 * which sits well on the dark sign-in screen.
 */
function initGoogleSignIn() {
  if (typeof google === 'undefined' || !google.accounts) {
    showSignIn('Could not load Google Sign-In. Check your connection and reload.', 'error');
    return;
  }
  google.accounts.id.initialize({
    client_id: CLIENT_ID,
    callback: handleCredential,
    auto_select: true,
  });
  drawGoogleButton();
  window.addEventListener('resize', drawGoogleButton);
}

/**
 * Draws Google's button as wide as the Demo button below it. Google caps
 * its width at 400px and its height at 44px, so the Demo button on this
 * screen is 44px tall too (see .signin .btn in style.css). It can only be
 * measured while the sign-in screen is showing, so showSignIn() calls this.
 */
function drawGoogleButton() {
  if (typeof google === 'undefined' || !google.accounts || $('signin-screen').hidden) return;
  const width = Math.round(Math.min(400, Math.max(200, $('demo-button').getBoundingClientRect().width)));
  const box = $('google-button');
  if (Number(box.dataset.width) === width) return;
  box.dataset.width = width;
  box.replaceChildren();
  google.accounts.id.renderButton(box, {
    theme: 'filled_black',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
    width,
  });
}

// ===========================================================================
// 4. Sign-in and session
// ===========================================================================

/**
 * Called by Google after a successful sign-in. response.credential is the
 * ID token. We read the name, email and expiry from it for display; the real
 * check happens on the server, which asks Google if it is genuine.
 */
function handleCredential(response) {
  const payload = decodeJwtPayload(response.credential);
  if (state.demo) clearUserData(); // signing in ends the demo
  // A different person on this phone: forget the last one's unlocked key.
  if (state.user && state.user.email !== payload.email) clearUserData();
  // A quiet renewal (see renewSignIn) for the person already using the app:
  // just swap in the new token and leave the screen exactly as it is.
  const isRenewal = Boolean(state.user) && state.user.email === payload.email && $('signin-screen').hidden;
  state.idToken = response.credential;
  state.user = { email: payload.email, name: payload.name, exp: payload.exp };
  saveSession();
  scheduleSessionTimers();
  if (!isRenewal) showApp();
  if (!state.session) startLongSession();
}

/**
 * Swaps the hour-long Google token for a session key from the script, which
 * lasts until Sign Out. From then on the app opens signed in every day.
 * Requests wait for it (state.sessionStarting) so they use the key too.
 * An older script without this action answers BAD_REQUEST: the app then
 * just keeps using Google's token, as before.
 */
function startLongSession() {
  if (state.sessionStarting || state.demo || !isSessionValid(state.user)) return;
  const email = state.user.email;
  state.sessionStarting = postToScript({ action: 'startSession', idToken: state.idToken })
    .then((result) => {
      if (!result.ok || typeof result.session !== 'string' || !state.user || state.user.email !== email) return;
      state.session = result.session;
      saveSession();
      scheduleSessionTimers(); // clears the expiry timers: they no longer apply
    })
    .catch(() => { /* offline: tried again next time the app opens */ })
    .finally(() => { state.sessionStarting = null; });
}

/**
 * Reads the middle part of a JWT (header.payload.signature): base64url text
 * containing JSON. Decoded via bytes + TextDecoder so accented names work.
 * This does NOT check the signature: never trust it for security.
 */
function decodeJwtPayload(token) {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** True while the token has more than a minute left (Google tokens last ~1 hour). */
function isSessionValid(user) {
  return Boolean(user && user.exp * 1000 - EXPIRY_MARGIN_MS > Date.now());
}

/** True when requests can be sent: a session key, or a Google token still valid. */
function isSignedIn() {
  return Boolean(state.session && state.user) || isSessionValid(state.user);
}

/** Keeps the sign-in across reloads: the session key until sign-out, else the token until it expires. */
function saveSession() {
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ idToken: state.idToken, session: state.session, user: state.user }));
}

/** Returns the saved session if it is still valid, otherwise null. */
function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY));
    if (!saved || !saved.user) return null;
    return (typeof saved.session === 'string' && saved.session) || isSessionValid(saved.user) ? saved : null;
  } catch (err) {
    return null;
  }
}

/**
 * Sets two timers based on when the token expires:
 *   - 5 minutes before: try to renew the sign-in quietly (renewSignIn);
 *   - 1 minute before: if it still wasn't renewed, ask the user to sign in.
 */
function scheduleSessionTimers() {
  clearTimeout(state.refreshTimer);
  clearTimeout(state.expiryTimer);
  if (!state.user || state.demo || state.session) return;
  const msLeft = state.user.exp * 1000 - Date.now();
  if (msLeft <= EXPIRY_MARGIN_MS) {
    handleExpiredSession();
    return;
  }
  state.refreshTimer = setTimeout(renewSignIn, Math.max(0, msLeft - REFRESH_BEFORE_MS));
  state.expiryTimer = setTimeout(handleExpiredSession, msLeft - EXPIRY_MARGIN_MS);
}

/**
 * Asks Google for a fresh token without interrupting the user. With
 * auto_select, Google signs a returning user straight back in and calls
 * handleCredential. If Google skips it, the expiry timer takes over.
 */
function renewSignIn() {
  if (typeof google !== 'undefined' && google.accounts) google.accounts.id.prompt();
}

/**
 * Called when the token has expired (or the server says it is invalid).
 * Keeps the cached entries and the unlocked key in memory (they show again
 * after sign-in) and asks the user to sign in again.
 */
function handleExpiredSession() {
  clearTimeout(state.refreshTimer);
  clearTimeout(state.expiryTimer);
  state.idToken = null;
  state.session = null;
  localStorage.removeItem(TOKEN_KEY);
  showSignIn('Your sign-in has expired. Please sign in again. Your entries are safe.', 'warning');
  if (typeof google !== 'undefined' && google.accounts) google.accounts.id.prompt();
}

/**
 * Signs out: forgets the token AND this user's cached entries, so the next
 * person using this phone can't see them. A key remembered on this device
 * stays (so signing back in doesn't ask for the passphrase); Forget This
 * Device removes it.
 */
async function signOut() {
  const unsaved = state.expenses.filter((e) => e.status).length;
  if (unsaved && !confirm(plural(unsaved, 'entry is', 'entries are') + ' not saved yet and will be lost. Sign out anyway?')) {
    return;
  }
  await commitPendingDelete();
  clearUserData();
  showSignIn('You have signed out.', 'info');
}

/** Forgets everything about the current user (or the demo) on this device, except a remembered key. */
function clearUserData() {
  if (state.user && !state.demo) {
    // Tell the script this phone's session key is finished (best effort).
    if (state.session) postToScript({ action: 'endSession', session: state.session }, { keepalive: true }).catch(() => {});
    localStorage.removeItem(CACHE_PREFIX + state.user.email);
    localStorage.removeItem(PENDING_DELETE_PREFIX + state.user.email);
    localStorage.removeItem(TOKEN_KEY);
    if (typeof google !== 'undefined' && google.accounts) google.accounts.id.disableAutoSelect();
  }
  clearTimeout(state.refreshTimer);
  clearTimeout(state.expiryTimer);
  Object.assign(state, {
    idToken: null, session: null, user: null, demo: false, demoStore: null, expenses: [], hasLoaded: false, offline: false,
    lastSync: null, pendingDelete: null, selecting: false, form: null, screen: 'home',
    keys: undefined, vault: null, storedRows: null, legacyRows: null, flow: null,
    view: { week: 'all', category: 'All', sort: 'new', searchOn: false, query: '' },
    period: { type: 'month', value: currentMonth() },
  });
  state.selected.clear();
  state.recentlyEdited.clear();
  state.receiptCache.clear();
  resetCategories();
  renderCategoryGrid('');
}

// ===========================================================================
// 5. Talking to the script
// ===========================================================================

/**
 * Sends one request to the Apps Script backend and returns its JSON answer.
 * In demo mode the pretend server in memory answers instead.
 *
 * Why text/plain: a JSON content type would make the browser send a CORS
 * "preflight" request first, which Apps Script can't answer. text/plain is a
 * "simple" request, so it goes straight through. The body is still JSON.
 *
 * options.keepalive lets a request finish even if the page is closing (used
 * for deletes sent when the app goes to the background).
 * Throws an Error with .code: the server's code, or 'NETWORK'. A CONFLICT
 * error also carries .keys (the key box that already exists).
 */
async function callApi(action, data = {}, options = {}) {
  if (state.demo) return demoApi(action, data);
  // Wait for a session key on its way, but never more than 10 seconds.
  if (state.sessionStarting) await Promise.race([state.sessionStarting, new Promise((r) => setTimeout(r, 10000))]);
  if (!isSignedIn()) {
    handleExpiredSession();
    throw Object.assign(new Error('Please sign in again.'), { code: 'AUTH' });
  }

  const auth = state.session ? { session: state.session } : { idToken: state.idToken };
  const result = await postToScript({ ...data, action, ...auth }, options);
  if (!result.ok) {
    if (result.code === 'AUTH') handleExpiredSession();
    throw Object.assign(new Error(result.error), { code: result.code, keys: result.keys });
  }
  return result;
}

/** POSTs one JSON body to the script and returns its JSON answer. Throws NETWORK errors. */
async function postToScript(body, options = {}) {
  let response;
  try {
    response = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      keepalive: Boolean(options.keepalive),
    });
  } catch (err) {
    throw Object.assign(new Error('No internet connection.'), { code: 'NETWORK' });
  }
  if (!response.ok) {
    throw Object.assign(new Error('The server had a problem (' + response.status + ').'), { code: 'NETWORK' });
  }
  return response.json();
}

// ===========================================================================
// 6. Entries, encryption and the cache
// ===========================================================================

/** True when the user has a passphrase but hasn't unlocked on this phone yet. */
function isLocked() {
  return !state.demo && Boolean(state.keys) && !state.vault;
}

/**
 * Fetches the user's entries (and key box) from the script, then redraws.
 *   - No key box yet: the user must make a passphrase first (passphrase.js).
 *   - Not unlocked: the encrypted rows wait in state.storedRows.
 *   - Unlocked: the rows are decrypted into state.expenses.
 * Entries not on the server yet (saving or failed) are kept, and entries
 * being deleted (or waiting for Undo) are left out, so a refresh never
 * undoes the user's most recent actions.
 */
async function loadExpenses() {
  try {
    const result = await callApi('list');
    const hidden = new Set([...state.deleting, ...(state.pendingDelete ? state.pendingDelete.serverIds : [])]);
    const rows = result.expenses.filter((e) => !hidden.has(e.id));
    state.offline = false;
    state.lastSync = Date.now();
    state.keys = result.keys || null;
    if (!state.keys) {
      // First sign-in since encryption arrived (or a brand-new user).
      state.legacyRows = rows.filter((r) => r.legacy);
      state.hasLoaded = true;
      startSetup();
      return;
    }
    await useRememberedKey();
    if (!state.vault) {
      state.storedRows = rows.concat(state.expenses.filter((e) => e.status).map(toStoredRow));
      state.hasLoaded = true;
      saveCache();
      renderAll();
      return;
    }
    await applyRows(rows, true);
  } catch (err) {
    if (err.code === 'AUTH') return;
    state.offline = true;
    if (err.code !== 'NETWORK') showToast('Could not refresh: ' + err.message, { isError: true });
  }
  state.hasLoaded = true;
  renderAll();
}

/**
 * If this device remembers the user's key, and it still fits their key box,
 * unlock with it. (It may not fit if they started fresh on another phone.)
 */
async function useRememberedKey() {
  if (state.vault || !state.keys || state.demo || !state.user) return;
  const saved = await SenVault.recall(state.user.email);
  if (!saved) return;
  if (saved.keyId === SenVault.boxKeyId(state.keys)) state.vault = { key: saved.key, keyId: saved.keyId };
  else await SenVault.forget(state.user.email);
}

/**
 * Turns rows from the server (or the cache) into state.expenses: decrypts
 * each encrypted row (reusing ones already decrypted), keeps rows from
 * before encryption as they are, and keeps entries not on the server yet.
 * A row that can't be decrypted is left out and counted.
 */
async function applyRows(rows, fromServer = false) {
  await applyCategoryRows(rows.filter(isCategoryRow), fromServer);
  rows = rows.filter((r) => !isCategoryRow(r));
  const known = new Map(state.expenses.map((e) => [e.id, e]));
  const serverIds = new Set(rows.map((r) => r.id));
  const out = [];
  let broken = 0;
  for (const row of rows) {
    try {
      out.push(await rowToEntry(row, known.get(row.id)));
    } catch (err) {
      broken++;
      console.warn('Could not decrypt entry', row.id, err);
    }
  }
  const notOnServerYet = state.expenses.filter((e) => e.status && !serverIds.has(e.id));
  state.expenses = out.concat(notOnServerYet);
  sortExpenses();
  saveCache();
  if (broken) showToast(plural(broken, 'entry', 'entries') + " couldn't be opened and are hidden.", { isError: true });
}

/** One stored row → one entry. Rows from before encryption are already readable. */
async function rowToEntry(row, known) {
  if (row.legacy) return { ...row };
  if (known && known.data === row.data && !known.legacy) {
    return { ...known, hasReceipt: row.hasReceipt, createdAt: row.createdAt, status: row.status, error: row.error, errorCode: row.errorCode, receiptData: row.receiptData };
  }
  const fields = await SenVault.decryptEntry(state.vault.key, row.id, row.data);
  const entry = { id: row.id, ...fields, hasReceipt: Boolean(row.hasReceipt), createdAt: row.createdAt, data: row.data };
  for (const key of ['status', 'error', 'errorCode', 'receiptData']) if (row[key]) entry[key] = row[key];
  return entry;
}

/** The encrypted form of an entry, as cached (never the readable fields). */
function toStoredRow(e) {
  const row = { id: e.id, data: e.data, hasReceipt: e.hasReceipt, createdAt: e.createdAt };
  if (e.status) {
    // An entry cut off mid-save becomes "failed" for the user to retry.
    row.status = 'failed';
    row.error = e.status === 'saving' ? 'The app closed before it saved.' : e.error;
    row.errorCode = e.errorCode;
    if (e.receiptData) row.receiptData = e.receiptData;
  }
  return row;
}

/**
 * Saves this user's entries in localStorage, encrypted, with the key box, so
 * the app opens instantly and can be unlocked offline. Entries saved before
 * encryption aren't cached (they'd be readable). If storage is full we just
 * skip caching. The demo stores nothing.
 */
function saveCache() {
  if (state.demo || !state.user || !state.keys) return;
  const rows = state.storedRows || storedRowsNow();
  try {
    localStorage.setItem(CACHE_PREFIX + state.user.email, JSON.stringify({ v: 3, keys: state.keys, rows, lastSync: state.lastSync }));
  } catch (err) {
    console.warn('Could not cache entries:', err);
  }
}

/** The rows to keep encrypted: the expenses (not ones from before encryption) and the category list. */
function storedRowsNow() {
  const rows = state.expenses.filter((e) => !e.legacy && e.data).map(toStoredRow);
  const cats = categoryStoredRow();
  return cats ? rows.concat(cats) : rows;
}

/** This user's cache: {keys, rows, lastSync}. Caches from before encryption are ignored. */
function loadCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + state.user.email));
    if (cached && cached.v === 3 && cached.keys) return { keys: cached.keys, rows: cached.rows || [], lastSync: cached.lastSync || null };
  } catch (err) {
    // damaged: start from the server
  }
  return { keys: undefined, rows: [], lastSync: null };
}

/** Newest first: by date, then time of day, then when it was added. */
function sortExpenses() {
  state.expenses.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if ((a.time || '') !== (b.time || '')) return (a.time || '') < (b.time || '') ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

/** Finds an entry by id, or undefined. */
function findExpense(id) {
  return state.expenses.find((e) => e.id === id);
}

/** Entries saved on the server (not waiting or failed). */
function savedExpenses() {
  return state.expenses.filter((e) => !e.status);
}

/** Adds up amounts in whole sen (cents), avoiding 0.1 + 0.2 = 0.30000000000000004. */
function sumAmounts(entries) {
  return entries.reduce((sen, e) => sen + Math.round(e.amount * 100), 0) / 100;
}

/**
 * Sends one not-yet-saved entry to the server: its encrypted data and, if
 * it has one, its encrypted photo. On success the local copy takes the
 * server's details (no status). On failure it is marked "failed" with the
 * reason, and History shows "Try Again".
 */
async function saveExpense(id) {
  const expense = findExpense(id);
  if (!expense) return;
  expense.status = 'saving';
  delete expense.error;
  delete expense.errorCode;
  renderAll();

  try {
    const body = { id: expense.id, data: expense.data };
    if (expense.receiptData) body.receipt = { data: expense.receiptData };
    const result = await callApi('add', { expense: body });
    const current = findExpense(id);
    if (current) {
      Object.assign(current, { data: result.expense.data, hasReceipt: result.expense.hasReceipt, createdAt: result.expense.createdAt });
      for (const key of ['status', 'error', 'errorCode', 'receiptData']) delete current[key];
    }
  } catch (err) {
    const current = findExpense(id);
    if (current) {
      current.status = 'failed';
      current.error = err.message;
      current.errorCode = err.code;
    }
    if (err.code !== 'AUTH') showToast("Couldn't save: " + err.message, { isError: true });
  }
  sortExpenses();
  saveCache();
  renderAll();
}

/**
 * Hides entries straight away and shows "Deleted · Undo". The delete is only
 * sent to the server when that message goes away (closed, replaced, the
 * screen changes, or the app goes to the background), so Undo is instant
 * and needs no server. The message never times out (WCAG 2.2.1). The waiting
 * ids are also stored, so a delete is still sent if the app is closed.
 */
function deleteWithUndo(ids, message) {
  hideToast();           // closing the current message sends an older waiting delete
  commitPendingDelete(); // (and in case there was no message)
  const idSet = new Set(ids);
  const entries = state.expenses.filter((e) => idSet.has(e.id));
  if (!entries.length) return;
  state.expenses = state.expenses.filter((e) => !idSet.has(e.id));
  // Entries that never reached the server only need removing here.
  const serverIds = entries.filter((e) => !e.status).map((e) => e.id);
  state.pendingDelete = { entries, serverIds };
  storePendingDelete(serverIds);
  saveCache();
  renderAll();
  showToast(message, { undo: undoDelete, onClose: commitPendingDelete });
}

/** Undo: puts the hidden entries back. Nothing was sent, so nothing to reverse. */
function undoDelete() {
  const pending = state.pendingDelete;
  if (!pending) return;
  state.pendingDelete = null;
  storePendingDelete([]);
  state.expenses.push(...pending.entries);
  sortExpenses();
  saveCache();
  renderAll();
  hideToast();
}

/**
 * Sends the waiting delete to the server, if there is one. If it fails, the
 * entries come back and the user is told, so nothing disappears silently.
 */
async function commitPendingDelete() {
  const pending = state.pendingDelete;
  if (!pending) return;
  state.pendingDelete = null;
  if (!pending.serverIds.length) {
    storePendingDelete([]);
    return;
  }
  pending.serverIds.forEach((id) => state.deleting.add(id));
  try {
    await callApi('deleteMany', { ids: pending.serverIds }, { keepalive: true });
    storePendingDelete([]);
  } catch (err) {
    if (err.code === 'AUTH') return; // stays stored: sent after signing in again
    storePendingDelete([]);
    state.expenses.push(...pending.entries.filter((e) => !findExpense(e.id)));
    sortExpenses();
    saveCache();
    renderAll();
    showToast("Couldn't delete: " + err.message + ' Your entries are back.', { isError: true });
  } finally {
    pending.serverIds.forEach((id) => state.deleting.delete(id));
  }
}

/** Remembers (or forgets, with []) ids whose delete hasn't been sent yet. */
function storePendingDelete(ids) {
  if (!state.user || state.demo) return;
  const key = PENDING_DELETE_PREFIX + state.user.email;
  if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
  else localStorage.removeItem(key);
}

/**
 * After a restart: if the app was closed while a delete waited for Undo,
 * send it now (the user had not pressed Undo).
 */
function sendLeftoverDelete() {
  if (state.demo) return;
  let ids = [];
  try {
    ids = JSON.parse(localStorage.getItem(PENDING_DELETE_PREFIX + state.user.email)) || [];
  } catch (err) {
    ids = [];
  }
  if (!ids.length) return;
  const idSet = new Set(ids);
  const entries = state.expenses.filter((e) => idSet.has(e.id));
  state.expenses = state.expenses.filter((e) => !idSet.has(e.id));
  state.pendingDelete = { entries, serverIds: ids };
  commitPendingDelete();
}

// ===========================================================================
// 7. Dates and money
// ===========================================================================

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                'September', 'October', 'November', 'December'];
const numberFormat = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12.5 → "RM 12.50" (with the currency symbol chosen in Settings). */
function rm(amount) {
  return state.currency + ' ' + numberFormat.format(amount);
}

/** 12.5 → "12.50" (for the big amounts, where "RM" is styled separately). */
function amountNumber(amount) {
  return numberFormat.format(amount);
}

/** "5" → "05". */
function pad2(n) {
  return String(n).padStart(2, '0');
}

/** A Date → "2026-11-21", in the phone's own time zone. */
function toDateText(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** "2026-11-21" → a Date at local midnight (built from parts, so no time-zone shift). */
function parseDate(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}

/**
 * Today as yyyy-mm-dd in the phone's time zone. (new Date().toISOString()
 * would give UTC, which in Malaysia is the wrong day until 8 am.)
 */
function today() {
  return toDateText(new Date());
}

/** The time now as "hh:mm" (24-hour), in the phone's time zone. */
function currentTime() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** "09:41" → "9:41 AM"; "20:15" → "8:15 PM". */
function formatTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return ((hours + 11) % 12 + 1) + ':' + pad2(minutes) + (hours < 12 ? ' AM' : ' PM');
}

/** This month as yyyy-mm. */
function currentMonth() {
  return today().slice(0, 7);
}

/** Adds days to a yyyy-mm-dd date. */
function addDays(text, days) {
  const d = parseDate(text);
  d.setDate(d.getDate() + days);
  return toDateText(d);
}

/** Adds months to a yyyy-mm month (Date handles the year roll-over). */
function addMonths(month, delta) {
  const d = parseDate(month + '-01');
  d.setMonth(d.getMonth() + delta);
  return toDateText(d).slice(0, 7);
}

/** Number of days in a yyyy-mm month. */
function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** "2026-11-21" → "Sat, 21 Nov" (+ year when it isn't this year, or if asked). */
function formatDay(text, withYear) {
  const d = parseDate(text);
  const showYear = withYear || d.getFullYear() !== new Date().getFullYear();
  return WEEKDAYS[d.getDay()].slice(0, 3) + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) +
    (showYear ? ' ' + d.getFullYear() : '');
}

/** "2026-11-21" → "Saturday, 21 Nov". */
function formatDayLong(text) {
  const d = parseDate(text);
  return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
}

/** "2026-11" → "November 2026". */
function formatMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return MONTHS[m - 1] + ' ' + y;
}

/** "2026-11" → "November", or "August 2025" when it isn't this year. */
function formatMonthShort(month) {
  const [y, m] = month.split('-').map(Number);
  return y === new Date().getFullYear() ? MONTHS[m - 1] : MONTHS[m - 1] + ' ' + y;
}

/** "Today, 21 Nov", "Yesterday, 20 Nov" or "Fri, 13 Nov" (for the Date pill). */
function dayWords(date) {
  const d = parseDate(date);
  const short = d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
  if (date === today()) return 'Today, ' + short;
  if (date === addDays(today(), -1)) return 'Yesterday, ' + short;
  return formatDay(date);
}

/**
 * When an entry happened, in words: "Sat, 21 Nov 2026, 8:15 am" (with the
 * year if asked). Older entries have no time, so only the day shows.
 */
function whenLabel(date, time, withYear) {
  const day = formatDay(date, withYear);
  return time ? day + ', ' + formatTime(time) : day;
}

/** The words for a period: "November 2026", "Sat, 21 Nov 2026" or "2026". */
function periodLabel(period) {
  if (period.type === 'day') return formatDay(period.value, true);
  if (period.type === 'year') return period.value;
  return formatMonth(period.value);
}

/** Short words for a period, for the title: "November", "Sat, 21 Nov", "2026". */
function periodShort(period) {
  if (period.type === 'day') return formatDay(period.value);
  if (period.type === 'year') return period.value;
  return formatMonthShort(period.value);
}

/** True if a yyyy-mm-dd date falls inside the period. */
function inPeriod(dateText, period) {
  if (period.type === 'day') return dateText === period.value;
  return dateText.startsWith(period.value + '-');
}

/** The period just before: the previous day, month or year. */
function previousPeriod(period) {
  if (period.type === 'day') return { type: 'day', value: addDays(period.value, -1) };
  if (period.type === 'year') return { type: 'year', value: String(Number(period.value) - 1) };
  return { type: 'month', value: addMonths(period.value, -1) };
}

/** The period of this type that contains today. */
function currentPeriod(type) {
  if (type === 'day') return { type, value: today() };
  if (type === 'year') return { type, value: today().slice(0, 4) };
  return { type: 'month', value: currentMonth() };
}

/** True if the period contains today. */
function periodHasToday(period) {
  return inPeriod(today(), period);
}

// ===========================================================================
// 8. Navigation and Home
// ===========================================================================

/** Shows the sign-in screen with an optional message ('warning', 'error' or 'info'). */
function showSignIn(message = '', kind = 'info') {
  closeSheet();
  hideToast();
  $('app-screen').hidden = true;
  $('vault-screen').hidden = true;
  $('signin-screen').hidden = false;
  drawGoogleButton();
  const box = $('signin-message');
  setChildren(box);
  box.hidden = !message;
  if (message) {
    box.className = 'note-box' + (kind === 'info' ? ' ok' : '');
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    box.append(icon(kind === 'info' ? 'info' : 'alert', 20), h('span', { class: 'text' }, message));
  }
}

/**
 * Shows the app for the signed-in user (or the demo): draws the cached
 * entries at once (decrypted with a remembered key, if there is one), then
 * refreshes from the server in the background. If the entries are locked,
 * the Unlock screen shows instead (passphrase.js).
 */
async function showApp() {
  $('signin-screen').hidden = true;
  $('vault-screen').hidden = true;
  if (!state.demo) {
    const cached = loadCache();
    if (state.keys === undefined) state.keys = cached.keys;
    state.lastSync = state.lastSync || cached.lastSync;
    await useRememberedKey();
    if (state.vault && cached.rows.length && !state.expenses.length) await applyRows(cached.rows);
    else if (!state.vault && state.keys) state.storedRows = state.storedRows || cached.rows;
    state.hasLoaded = state.expenses.length > 0 || Boolean(state.storedRows && state.storedRows.length) || state.lastSync !== null;
    if (state.vault) sendLeftoverDelete();
  }
  if (isLocked()) startUnlock();
  else showScreen(state.screen === 'form' ? 'home' : state.screen);
  loadExpenses();
  // Entries that failed only because the sign-in had expired: retry them now.
  for (const e of state.expenses) {
    if (e.status === 'failed' && e.errorCode === 'AUTH') saveExpense(e.id);
  }
}

/**
 * Shows one screen ('home', 'settings' or 'form'), highlights its tab, and
 * closes any message from the screen before ("stays up until you leave the
 * screen").
 */
function showScreen(name) {
  if (name !== state.screen) hideToast();
  if (name !== 'home') stopSelecting();
  if (name !== 'form' && state.screen !== 'form') state.previousScreen = name;
  state.screen = name;
  $('app-screen').hidden = false;
  $('vault-screen').hidden = true;
  $('signin-screen').hidden = true;
  for (const section of document.querySelectorAll('#app-main > .screen')) {
    section.hidden = section.id !== 'screen-' + name;
  }
  updateNav();
  renderScreen(name);
  window.scrollTo(0, 0);
  syncBackGuard();
}

/**
 * Shows the right bottom bar: the tabs normally, the delete bar while
 * choosing expenses, and nothing on New or Edit Expense, so there is no
 * second Add button to tap by mistake (the ways out are Save or Back).
 */
function updateNav() {
  const onForm = state.screen === 'form';
  $('tabbar').hidden = onForm || state.selecting;
  $('selectbar').hidden = !state.selecting || onForm;
  $('app-main').classList.toggle('no-nav', onForm);
  $('toast').classList.toggle('no-nav', onForm);
  for (const tab of document.querySelectorAll('.tab')) {
    if (tab.dataset.screen === state.screen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

/** Redraws the screen showing now (cheap at this app's size). */
function renderAll() {
  if (isLocked()) {
    if ($('vault-screen').hidden || !state.flow) startUnlock();
    return;
  }
  if (!$('app-screen').hidden) {
    updateNav();
    renderScreen(state.screen);
  }
}

/** Draws one screen from state. */
function renderScreen(name) {
  if (name === 'home') renderHome();
  if (name === 'settings') renderSettings();
  if (name === 'form') setChildren($('form-demo-banner'), demoBanner());
}

/** The notice on top of every screen in the demo, with a way to sign in. */
function demoBanner() {
  if (!state.demo) return null;
  return h('div', { class: 'note-box screen-notice', role: 'status' },
    icon('info', 20),
    h('span', { class: 'text' }, h('b', null, 'Demo mode.'), ' Sample data, cleared when you leave.'),
    h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => exitDemo('') }, 'Sign In'));
}

/** "No internet. Showing saved data." with when it was last updated, and Try Again. */
function offlineBanner() {
  if (!state.offline) return null;
  let when = 'not yet';
  if (state.lastSync) {
    const d = new Date(state.lastSync);
    when = formatTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes())) + (toDateText(d) === today() ? ' today' : ', ' + formatDay(toDateText(d)));
  }
  return h('div', { class: 'note-box screen-notice', role: 'status' },
    icon('offline', 20),
    h('span', { class: 'text' }, h('b', null, 'No internet.'), ' Showing saved data from ' + when + '.'),
    h('button', { type: 'button', class: 'btn btn-outline btn-small', onclick: () => loadExpenses() }, 'Try Again'));
}

/** Expenses saved before encryption that are still readable on the server. */
function legacyBanner() {
  const count = state.expenses.filter((e) => e.legacy).length;
  if (!count || state.demo) return null;
  return h('div', { class: 'note-box screen-notice', role: 'status' },
    icon('lock', 20),
    h('span', { class: 'text' }, h('b', null, plural(count, 'expense isn’t', 'expenses aren’t') + ' encrypted yet.'), ' Finish so only you can read them.'),
    h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => startSecuring() }, 'Secure Now'));
}

// ---------------------------------------------------------------------------
// Home: the period's total, spending by category, and every expense
// ---------------------------------------------------------------------------

/** The weeks of a month for Filter and Sort: [first day, last day] pairs. */
function monthWeeks(month) {
  const end = daysInMonth(month);
  const weeks = [[1, 7], [8, 14], [15, 21], [22, 28]];
  if (end > 28) weeks.push([29, end]);
  return weeks;
}
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
const SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['high', 'Highest amount'], ['low', 'Lowest amount']];

/** How many filters differ from the defaults (shown as a badge on the filter button). */
function activeFilters() {
  const v = state.view;
  return (v.week !== 'all' ? 1 : 0) + (v.category !== 'All' ? 1 : 0) + (v.sort !== 'new' ? 1 : 0);
}

/** The expenses Home lists: the period, then week, category and search. */
function shownExpenses() {
  const v = state.view;
  const period = state.period;
  let list = state.expenses.filter((e) => inPeriod(e.date, period));
  if (v.week !== 'all' && period.type === 'month') {
    const [a, b] = monthWeeks(period.value)[v.week] || [1, 31];
    list = list.filter((e) => { const d = Number(e.date.slice(8)); return d >= a && d <= b; });
  }
  if (v.category !== 'All') list = list.filter((e) => resolveCat(e.category).id === v.category);
  const q = v.searchOn ? v.query.trim().toLowerCase() : '';
  if (q) list = list.filter((e) => (e.note || '').toLowerCase().includes(q) || catLabel(e.category).toLowerCase().includes(q));
  return list;
}

/** "in November", "in November 2025", "on 21 November 2026" or "in 2026". */
function periodWords(period) {
  if (period.type === 'day') { const d = parseDate(period.value); return 'on ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  if (period.type === 'year') return 'in ' + period.value;
  return 'in ' + formatMonthShort(period.value);
}

/** A big total's font size, so long amounts still fit on one line. */
function totalSize(text, big) {
  const n = text.length;
  return (n <= 9 ? big : n <= 12 ? Math.round(big * 0.78) : n <= 15 ? Math.round(big * 0.62) : Math.round(big * 0.5)) + 'px';
}

/**
 * Draws Home: the top bar (logo, Search, Filter and Sort; or the search box;
 * or the selection bar), the total for the period, a bar showing each
 * category's share, then the expenses grouped by day. Also the loading,
 * empty, offline and demo states.
 */
function renderHome(options = {}) {
  const screen = $('screen-home');
  const v = state.view;
  const all = state.expenses;
  const inPeriodList = all.filter((e) => inPeriod(e.date, state.period));
  const list = shownExpenses();

  // Top bar
  let top;
  if (state.selecting) {
    const choosable = list.filter((e) => !e.status);
    const allChosen = choosable.length > 0 && choosable.every((e) => state.selected.has(e.id));
    top = h('div', { class: 'select-top' },
      h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Cancel selection', onclick: stopSelecting }, icon('close', 18, 2.4)),
      h('span', { class: 'count', role: 'status' }, state.selected.size + ' Selected'),
      h('button', {
        type: 'button', class: 'round-btn', 'aria-label': allChosen ? 'Select none' : 'Select all', 'aria-pressed': String(allChosen),
        onclick: () => toggleSelectAll(choosable, allChosen),
      }, icon('checkAll', 22, 2.2)));
  } else if (v.searchOn) {
    const input = h('input', { id: 'search-input', type: 'search', inputmode: 'search', enterkeyhint: 'search', 'aria-label': 'Search expenses', placeholder: 'Search notes or categories', value: v.query });
    // While typing, only the results redraw: rebuilding the box itself would
    // move the cursor (some keyboards then type backwards) and break word suggestions.
    input.addEventListener('input', () => { v.query = input.value; renderHome({ keepTop: true }); });
    input.dataset.key = 'search';
    top = h('div', { class: 'search-box' }, icon('search', 20, 2.2), input,
      h('button', { type: 'button', class: 'round-btn small', 'aria-label': 'Close search', onclick: () => { v.searchOn = false; v.query = ''; renderHome(); } }, icon('close', 16, 2.6)));
  } else {
    const n = activeFilters();
    top = [logo(),
      h('span', { class: 'tools' },
        h('button', { type: 'button', 'aria-label': 'Search expenses', onclick: () => { v.searchOn = true; keepFocus('search'); renderHome(); } }, icon('search', 20, 2.2)),
        h('span', { class: 'sep', 'aria-hidden': 'true' }),
        h('button', { type: 'button', 'aria-haspopup': 'dialog', 'aria-label': 'Filter and sort' + (n ? ', ' + plural(n, 'filter', 'filters') + ' on' : ''), onclick: () => openFilterSheet() },
          icon('filter', 20, 2.2), n ? h('span', { class: 'badge', 'aria-hidden': 'true' }, n) : null))];
  }
  const head = h('div', { class: 'home-top' }, top);

  if (!state.hasLoaded) {
    setChildren(screen, head, demoBanner(),
      h('p', { class: 'visually-hidden', role: 'status' }, 'Loading your expenses'),
      h('div', { class: 'total' }, h('div', { class: 'skeleton', style: 'height:80px;margin:0', 'aria-hidden': 'true' })),
      h('div', { style: 'height:20px' }),
      h('div', { class: 'skeleton', style: 'height:60px', 'aria-hidden': 'true' }),
      h('div', { class: 'skeleton', style: 'height:220px', 'aria-hidden': 'true' }));
    return;
  }

  // The total and the share bar follow the period (and category filter),
  // not the search, so the numbers don't jump while typing.
  const totalList = v.category === 'All' ? inPeriodList : inPeriodList.filter((e) => resolveCat(e.category).id === v.category);
  const total = sumAmounts(totalList);
  const number = amountNumber(total);
  const totalBlock = h('div', { class: 'total' },
    h('h1', { id: 'home-title' }, 'Spent ' + periodWords(state.period) + (v.category !== 'All' ? ' on ' + catLabel(v.category) : '')),
    h('span', { class: 'amt' }, h('span', { class: 'cur' }, state.currency),
      h('span', { class: 'num', style: 'font-size:' + totalSize(number, 52) }, number)));

  // In the user's category order (they can reorder them in Settings).
  const shares = state.categories
    .map((cat) => ({ cat, amount: sumAmounts(totalList.filter((e) => resolveCat(e.category).id === cat.id)) }))
    .filter((s) => s.amount > 0);
  // The bar always shows: an empty track until something is spent.
  const shareBlock = h('div', { class: 'spend' },
    h('div', { class: 'spend-split', 'aria-hidden': 'true' }, h('div', { class: 'bars' },
      shares.length ? shares.map((s) => h('span', { 'data-cat': s.cat.id, style: catVars(s.cat) + ';flex:' + s.amount + ' 1 0px' }))
        : h('span', { class: 'empty' }))),
    shares.length ? h('ul', { class: 'legend', 'aria-label': 'Spending by category' },
      shares.map((s) => h('li', { 'data-cat': s.cat.id, style: catVars(s.cat) }, h('span', { class: 'sw', 'aria-hidden': 'true' }), s.cat.name,
        ' ', h('span', { class: 'p' }, Math.round((s.amount / total) * 100) + '%'))))
      : h('p', { class: 'legend-empty' }, 'Nothing spent yet. Each category’s share shows here.'));

  let body;
  if (!list.length) {
    const q = v.searchOn && v.query.trim();
    const filtered = v.week !== 'all' || v.category !== 'All';
    const title = q ? 'No Matches' : filtered ? 'Nothing Here' : !all.length ? 'No Expenses Yet' : 'No Expenses';
    const words = q ? 'No expenses match “' + v.query.trim() + '”.' :
      v.week !== 'all' ? 'Nothing spent in the ' + ORDINALS[v.week] + ' week.' :
      v.category !== 'All' ? 'No ' + catLabel(v.category) + ' expenses ' + periodWords(state.period) + '.' :
      !all.length ? 'Your first expense will show up here.' : 'Nothing was added ' + periodWords(state.period) + '.';
    body = h('div', { class: 'empty-card', style: 'margin-top:' + (shareBlock ? '24px' : '20px') },
      h('span', { class: 'ic', 'aria-hidden': 'true' }, icon('receipt', 24)),
      h('h2', null, title), h('p', null, words),
      !q && !filtered ? h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: openAddForm }, icon('plus', 18, 2.4), 'Add Expense') :
      filtered ? h('button', { type: 'button', class: 'btn btn-outline btn-small', onclick: () => { resetFilters(); renderHome(); } }, 'Show All Expenses') : null);
  } else {
    body = [h('div', { style: 'height:10px' }), groupsFor(list).map((g) => h('section', { 'aria-label': g.label },
      h('div', { class: 'day-head' },
        h('h2', null, g.isToday ? h('span', { class: 'today' }, 'Today') : null, g.label),
        h('span', { class: 'sum' }, rm(sumAmounts(g.items)))),
      h('ul', { class: 'rows' }, g.items.map((e) => h('li', null, expenseRow(e, g.withDay))))))];
  }

  const rest = [demoBanner(), offlineBanner(), legacyBanner(), totalBlock, shareBlock, body];
  const liveTop = options.keepTop && screen.querySelector('.home-top');
  if (liveTop) {
    while (liveTop.nextSibling) liveTop.nextSibling.remove();
    liveTop.after(...rest.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  } else {
    setChildren(screen, head, rest);
  }
  restoreFocus(screen);
}

/**
 * Groups the listed expenses for Home: by day (newest or oldest first), or
 * one group sorted by amount.
 */
function groupsFor(list) {
  const sort = state.view.sort;
  if (sort === 'high' || sort === 'low') {
    const items = list.slice().sort((a, b) => (sort === 'high' ? b.amount - a.amount : a.amount - b.amount));
    return [{ label: sort === 'high' ? 'Highest Amount First' : 'Lowest Amount First', items, withDay: true }];
  }
  const ordered = list.slice();
  if (sort === 'old') ordered.reverse();
  const days = [...new Set(ordered.map((e) => e.date))];
  return days.map((day) => ({ label: dayHeading(day), isToday: day === today(), items: ordered.filter((e) => e.date === day) }));
}

/** "Saturday, 21 Nov" (with the year if it isn't this year). */
function dayHeading(date) {
  const d = parseDate(date);
  return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
}

/**
 * One expense on Home. Tap it for its details; press and hold (or right-click)
 * to start choosing several. While saving it says so; if saving failed it
 * says "Couldn't save" and tapping it offers Try Again.
 */
function expenseRow(e, withDay) {
  const status = e.status;
  const when = withDay ? formatDay(e.date) : (e.time ? formatTime(e.time) : formatDay(e.date));
  const second = status === 'saving' ? h('span', { class: 'row-sub', role: 'status' }, 'Saving…') :
    status === 'failed' ? h('span', { class: 'row-sub is-failed', role: 'alert' }, 'Couldn’t save · Tap to try again') :
    h('span', { class: 'row-sub' }, when + (e.note ? ' · ' + e.note : ''));
  const on = state.selected.has(e.id);
  const button = h('button', {
    type: 'button', class: 'row', 'data-key': 'row-' + e.id,
    'aria-haspopup': state.selecting ? null : 'dialog',
    'aria-pressed': state.selecting ? String(on) : null,
    disabled: state.selecting && Boolean(status),
    'aria-label': catLabel(e.category) + ', ' + (e.note ? e.note + ', ' : '') + rm(e.amount) + ', ' + whenLabel(e.date, e.time) +
      (e.hasReceipt ? ', has receipt' : '') + (status === 'failed' ? ', not saved' : ''),
  },
  state.selecting ? h('span', { class: 'check', 'aria-hidden': 'true' }, on ? icon('check', 14, 3.4) : null) : null,
  categoryTile(e.category),
  h('span', { class: 'row-main' },
    h('span', { class: 'row-title' }, catLabel(e.category), e.hasReceipt ? icon('camera', 15) : null),
    second,
    state.recentlyEdited.has(e.id) ? h('span', { class: 'tag' }, 'Edited just now') : null),
  h('span', { class: 'row-amount' }, rm(e.amount)));
  wireLongPress(button, e);
  return button;
}

/**
 * Tap: details (or, while choosing, tick it). Press and hold for about half a
 * second, or right-click: start choosing several, with this one ticked.
 */
function wireLongPress(button, e) {
  let timer = null;
  let startY = null;
  let fired = false;
  const cancel = () => { clearTimeout(timer); startY = null; };
  button.addEventListener('pointerdown', (ev) => {
    if (state.selecting || e.status) return;
    fired = false;
    startY = ev.clientY;
    timer = setTimeout(() => { fired = true; try { navigator.vibrate && navigator.vibrate(12); } catch (x) { /* no vibration */ } startSelecting(e.id); }, 480);
  });
  button.addEventListener('pointermove', (ev) => { if (startY !== null && Math.abs(ev.clientY - startY) > 8) cancel(); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, cancel);
  button.addEventListener('contextmenu', (ev) => { ev.preventDefault(); if (!state.selecting && !e.status) { fired = true; startSelecting(e.id); } });
  button.addEventListener('click', () => {
    if (fired) { fired = false; return; }
    if (state.selecting) {
      if (state.selected.has(e.id)) state.selected.delete(e.id); else state.selected.add(e.id);
      keepFocus('row-' + e.id);
      renderHome();
      updateSelectBar();
    } else if (e.status === 'failed') {
      openFailedSheet(e);
    } else if (!e.status) {
      openDetailsSheet(e.id);
    }
  });
}

/** Puts Filter and Sort back to the defaults. */
function resetFilters() {
  Object.assign(state.view, { week: 'all', category: 'All', sort: 'new' });
}

/** Sets Home's period and redraws. A week filter only applies to a month. */
function setPeriod(period) {
  state.period = period;
  if (period.type !== 'month') state.view.week = 'all';
  renderHome();
}

// ===========================================================================
// 9. Pop-ups for Home: details, filter and sort, choose period
// ===========================================================================

/**
 * An expense's details: its note, date, amount, time, note and category,
 * the receipt if there is one, and Delete, Edit and Select Multiple.
 */
function openDetailsSheet(id) {
  const e = findExpense(id);
  if (!e) return;
  const d = parseDate(e.date);
  const longDate = WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  fillSheet({ kind: 'sheet' },
    h('div', { class: 'sheet-head' },
      h('div', { class: 't' }, categoryTile(e.category),
        h('div', { style: 'min-width:0' }, h('h2', { class: 'sheet-title', id: 'sheet-title' }, e.note || catLabel(e.category)),
          h('p', { class: 'field-help' }, longDate))),
      closeButton()),
    h('p', { class: 'detail-amt' }, h('span', { class: 'cur' }, state.currency), h('span', { class: 'num', style: 'font-size:' + totalSize(amountNumber(e.amount), 44) }, amountNumber(e.amount))),
    h('div', { class: 'kv-card' },
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Time'), h('span', { class: 'v' }, e.time ? formatTime(e.time) : '—')),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Note'), h('span', { class: 'v' }, e.note || '—')),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Category'), h('span', { class: 'v' }, catLabel(e.category))),
      e.hasReceipt ? h('div', { class: 'kv', style: 'align-items:center;padding:6px 0' }, h('span', { class: 'k' }, 'Receipt'),
        h('button', { type: 'button', class: 'link ink', onclick: () => viewReceipt(e.id) }, 'View Photo')) : null),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-danger-outline', onclick: () => confirmDelete([e.id]) }, 'Delete'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { closeSheet(); openEditForm(e.id); } }, 'Edit')),
    h('button', { type: 'button', class: 'link ink', style: 'align-self:center', onclick: () => { closeSheet(); startSelecting(e.id); } }, 'Select Multiple'));
  openSheet();
}

/** An expense that didn't save: why, and Try Again or Delete. */
function openFailedSheet(e) {
  fillSheet({ kind: 'dialog' },
    sheetHead('Couldn’t Save This Expense', e.error || 'It’s kept on this phone until it saves.'),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-danger-outline', onclick: () => { closeSheet(); deleteWithUndo([e.id], 'Expense deleted'); } }, 'Delete'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { closeSheet(); saveExpense(e.id); } }, 'Try Again')));
  openSheet();
}

/**
 * "Delete this expense?" (or "Delete 3 expenses?"). Deleting can be undone
 * from the message that follows, which stays until it's closed.
 */
function confirmDelete(ids) {
  const n = ids.length;
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead(n === 1 ? 'Delete This Expense?' : 'Delete ' + n + ' Expenses?',
      (n === 1 ? 'It will be removed from Home and your totals.' : 'They will be removed from Home and your totals.') + ' You can undo straight after.'),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'),
      h('button', {
        type: 'button', class: 'btn btn-danger',
        onclick: () => {
          closeSheet();
          stopSelecting();
          if (state.screen === 'form') { state.form = null; showScreen('home'); }
          deleteWithUndo(ids, n === 1 ? 'Expense deleted' : plural(n, 'expense', 'expenses') + ' deleted');
        },
      }, n === 1 ? 'Delete' : 'Delete ' + n)));
  openSheet();
}

/**
 * Filter and Sort: the period (Change opens Choose Period), the week of the
 * month, the category and the order. Changes apply when Show is pressed.
 */
function openFilterSheet(draft) {
  const v = state.view;
  const f = draft || { week: v.week, category: v.category, sort: v.sort, period: state.period };
  const count = () => {
    const saved = { ...state.view };
    const savedPeriod = state.period;
    Object.assign(state.view, { week: f.week, category: f.category, sort: f.sort, searchOn: false });
    state.period = f.period;
    const n = shownExpenses().length;
    Object.assign(state.view, saved);
    state.period = savedPeriod;
    return n;
  };
  const show = h('button', { type: 'button', class: 'btn btn-primary' });
  const updateShow = () => { const n = count(); show.textContent = n ? 'Show ' + plural(n, 'Expense', 'Expenses') : 'Nothing to Show'; };
  const select = (label, value, options, onchange) => {
    const sel = h('select', { 'aria-label': label }, options.map(([val, text]) => h('option', { value: val, selected: String(val) === String(value) }, text)));
    const shown = h('span', { class: 'v' });
    const sync = () => { setChildren(shown, sel.options[sel.selectedIndex].text, icon('down', 18)); };
    sel.addEventListener('change', () => { onchange(sel.value); sync(); updateShow(); });
    sync();
    return h('div', { class: 'select-row' }, h('span', { class: 'k', 'aria-hidden': 'true' }, label), shown, sel);
  };
  const monthPeriod = f.period.type === 'month';
  const weeks = monthPeriod ? monthWeeks(f.period.value) : [];
  const mon = monthPeriod ? MONTHS[Number(f.period.value.slice(5)) - 1].slice(0, 3) : '';
  show.addEventListener('click', () => {
    Object.assign(state.view, { week: f.week, category: f.category, sort: f.sort });
    state.period = f.period;
    closeSheet();
    renderHome();
  });
  updateShow();
  fillSheet({ kind: 'sheet' },
    sheetHead('Filter and Sort'),
    h('div', { class: 'period-line' }, icon('calendar', 20),
      h('span', { class: 'grow' }, h('span', { class: 'k' }, 'Period'), h('span', { class: 'v' }, periodLabel(f.period))),
      h('button', {
        type: 'button', class: 'link plain', 'aria-label': 'Change period, now ' + periodLabel(f.period),
        onclick: () => openPeriodSheet({ value: f.period, back: () => openFilterSheet(f), onChoose: (p) => { f.period = p; if (p.type !== 'month') f.week = 'all'; openFilterSheet(f); } }),
      }, 'Change')),
    h('div', { class: 'select-card' },
      monthPeriod ? select('Week', f.week, [['all', 'All weeks']].concat(weeks.map(([a, b], i) => [i, ORDINALS[i] + ' Week (' + a + '–' + b + ' ' + mon + ')'])),
        (val) => { f.week = val === 'all' ? 'all' : Number(val); }) : null,
      select('Category', f.category, [['All', 'All categories']].concat(state.categories.map((c) => [c.id, c.name])), (val) => { f.category = val; }),
      select('Order', f.sort, SORTS, (val) => { f.sort = val; })),
    h('div', { class: 'sheet-actions wide' },
      h('button', { type: 'button', class: 'btn btn-outline', onclick: () => { Object.assign(f, { week: 'all', category: 'All', sort: 'new', period: currentPeriod('month') }); openFilterSheet(f); } }, 'Reset'),
      show));
  openSheet();
}

/**
 * Choose Period: Day, Month or Year. Future dates are struck through and
 * can't be chosen; the button names exactly what will show.
 * options: {value, onChoose, back?, types?}
 */
function openPeriodSheet(options) {
  const types = options.types || ['day', 'month', 'year'];
  const picker = {
    ...options,
    types,
    type: types.includes(options.value.type) ? options.value.type : types[0],
    selection: { ...options.value },
    cursor: (options.value.value + '-01-01').slice(0, 10),
  };
  if (picker.selection.type !== picker.type) picker.selection = currentPeriod(picker.type);
  renderPeriodSheet(picker);
  openSheet();
}

/** Draws Choose Period for its current tab. */
function renderPeriodSheet(picker) {
  const redraw = () => renderPeriodSheet(picker);
  const nowYear = Number(today().slice(0, 4));
  const firstYear = Math.min(nowYear - 1, ...state.expenses.map((e) => Number(e.date.slice(0, 4))));
  const cursorYear = Number(picker.cursor.slice(0, 4));
  const cursorMonth = picker.cursor.slice(0, 7);
  let body;

  if (picker.type === 'month') {
    body = [
      monthNav(String(cursorYear), cursorYear > firstYear, cursorYear < nowYear, (delta) => { picker.cursor = (cursorYear + delta) + '-01-01'; redraw(); }, 'year'),
      h('div', { class: 'month-grid' }, MONTHS.map((name, i) => {
        const value = cursorYear + '-' + pad2(i + 1);
        return h('button', {
          type: 'button', 'aria-label': name + ' ' + cursorYear, 'data-key': value,
          'aria-pressed': String(picker.selection.value === value), disabled: value > currentMonth(),
          onclick: () => { picker.selection = { type: 'month', value }; keepFocus(value); redraw(); },
        }, name.slice(0, 3));
      })),
    ];
  } else if (picker.type === 'day') {
    body = calendar(cursorMonth, picker.selection.value, firstYear,
      (value) => { picker.selection = { type: 'day', value }; keepFocus(value); redraw(); },
      (delta) => { picker.cursor = addMonths(cursorMonth, delta) + '-01'; redraw(); });
  } else {
    const years = [];
    for (let y = firstYear; y <= nowYear; y++) years.push(String(y));
    body = [h('div', { class: 'month-grid' }, years.map((y) => h('button', {
      type: 'button', 'aria-pressed': String(picker.selection.value === y), 'data-key': y,
      onclick: () => { picker.selection = { type: 'year', value: y }; keepFocus(y); redraw(); },
    }, y)))];
  }

  const tabs = picker.types.length > 1 ? h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Period' },
    picker.types.map((type) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(picker.type === type), 'data-key': 'tab-' + type,
      onclick: () => {
        keepFocus('tab-' + type);
        picker.type = type;
        if (picker.selection.type !== type) {
          const base = picker.selection.value;
          picker.selection = type === 'year' ? { type, value: base.slice(0, 4) } :
            type === 'month' ? { type, value: base.length >= 7 ? base.slice(0, 7) : (base === today().slice(0, 4) ? currentMonth() : base + '-12') } :
            currentPeriod('day');
        }
        picker.cursor = (picker.selection.value + '-01-01').slice(0, 10);
        redraw();
      },
    }, type[0].toUpperCase() + type.slice(1)))) : null;

  fillSheet({ kind: 'sheet' },
    sheetHead('Choose Period', null, picker.back ? { back: picker.back } : {}),
    tabs, body,
    h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: () => { closeSheet(); picker.onChoose(picker.selection); } },
      'Show ' + periodLabel(picker.selection)));
  restoreFocus($('sheet'));
}

/** The "‹ November 2026 ›" row above a calendar or month grid. */
function monthNav(label, canBack, canForward, move, unit) {
  return h('div', { class: 'cal-head' },
    h('button', { type: 'button', class: 'round-btn small', 'aria-label': 'Previous ' + unit, disabled: !canBack, 'data-key': 'prev', onclick: () => { keepFocus('prev'); move(-1); } }, icon('back', 18, 2.4)),
    h('span', { class: 'm', 'aria-live': 'polite' }, label),
    h('button', { type: 'button', class: 'round-btn small', 'aria-label': 'Next ' + unit, disabled: !canForward, 'data-key': 'next', onclick: () => { keepFocus('next'); move(1); } }, icon('next', 18, 2.4)));
}

/** A month calendar, Monday first. Days after today are struck through. */
function calendar(month, selected, firstYear, choose, move) {
  const blanks = (parseDate(month + '-01').getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < blanks; i++) cells.push(h('span', { 'aria-hidden': 'true' }));
  for (let d = 1; d <= daysInMonth(month); d++) {
    const value = month + '-' + pad2(d);
    cells.push(h('button', {
      type: 'button', class: 'cal-day', 'data-key': value, 'aria-label': formatDayLong(value) + (value === today() ? ', today' : ''),
      'aria-pressed': String(selected === value), disabled: value > today(), onclick: () => choose(value),
    }, d));
  }
  return [
    monthNav(formatMonth(month), Number(month.slice(0, 4)) > firstYear || month.slice(5) !== '01', month < currentMonth(), move, 'month'),
    h('div', { class: 'cal-week', 'aria-hidden': 'true' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => h('span', null, w))),
    h('div', { class: 'cal-grid' }, cells),
  ];
}

// ===========================================================================
// 10. New and Edit Expense
// ===========================================================================
//
// Amount first, then category, date and time, a note, and an optional
// receipt photo. The amount card takes on the chosen category's colour. The
// tab bar is hidden here: the ways out are Save or Back.

/** Wires up the form's fixed parts once. */
function setUpForm() {
  renderCategoryGrid('');
  $('category-manage').addEventListener('click', () => openCategoriesSheet());
  $('amount').addEventListener('input', () => setAmountError(false));
  $('date-button').addEventListener('click', openDateSheet);
  $('time-button').addEventListener('click', openTimeSheet);
  $('photo-add').addEventListener('click', () => $('photo-input').click());
  $('photo-replace').addEventListener('click', () => $('photo-input').click());
  $('photo-remove').addEventListener('click', removeFormPhoto);
  $('photo-view').addEventListener('click', viewFormPhoto);
  $('photo-input').addEventListener('change', handlePhotoChosen);
  $('form-back').addEventListener('click', formBack);
  $('form-delete').addEventListener('click', () => confirmDelete([state.form.id]));
  $('expense-form').addEventListener('submit', (event) => {
    event.preventDefault(); // stop the browser reloading the page
    if (state.form.mode === 'edit') saveEdit();
    else saveNewExpense();
  });
}

/** Opens New Expense: empty, dated now, no category chosen yet. */
function openAddForm() {
  if (isLocked()) return;
  stopSelecting();
  state.form = { mode: 'add', photo: null, saving: false, failed: false, date: today(), time: currentTime() };
  fillForm({ amount: '', category: '', note: '' });
  $('form-title').textContent = 'New Expense';
  $('form-delete').hidden = true;
  showPhoto(null);
  showScreen('form');
  $('amount').focus();
}

/** Opens Edit Expense for a saved expense. */
function openEditForm(id) {
  const expense = findExpense(id);
  if (!expense || expense.status) return;
  state.form = { mode: 'edit', id, original: { ...expense }, photo: { state: 'keep' }, saving: false, failed: false, date: expense.date, time: expense.time || '' };
  fillForm({ amount: amountNumber(expense.amount).replace(/,/g, ''), category: expense.category, note: expense.note });
  $('form-title').textContent = 'Edit Expense';
  $('form-delete').hidden = false;
  showPhoto(null);
  if (expense.hasReceipt) {
    showPhoto('');
    getReceiptSrc(id).then((src) => {
      if (state.form && state.form.id === id && state.form.photo.state === 'keep') showPhoto(src);
    }).catch(() => { /* the thumbnail stays a placeholder */ });
  }
  showScreen('form');
}

/** Puts values into the form and resets messages. */
function fillForm(values) {
  $('amount').value = values.amount;
  $('note').value = values.note || '';
  $('amount-cur').textContent = state.currency;
  renderCategoryGrid(values.category ? resolveCat(values.category).id : '');
  setAmountError(false);
  $('form-banner').hidden = true;
  $('photo-input').value = '';
  $('save-button').disabled = false;
  updateWhenLabels();
  updateSaveLabel();
}

/** Chooses a category (or none): the option gets a tick and the amount card its colour. */
function selectCategory(name) {
  for (const option of $('category-grid').querySelectorAll('.cat-opt')) {
    const on = option.dataset.value === name;
    option.setAttribute('aria-pressed', String(on));
    setChildren(option.querySelector('.tick'), on ? icon('check', 18, 3.2) : null);
  }
  const cat = name ? findCat(name) : null;
  const card = $('amount-card');
  card.classList.toggle('has-cat', Boolean(cat));
  if (cat) { card.dataset.cat = cat.id; card.setAttribute('style', catVars(cat)); } else { delete card.dataset.cat; card.removeAttribute('style'); }
  $('amount-cat').textContent = cat ? cat.name : '';
}

/** The category chosen, or '' for none. */
function formCategory() {
  const option = $('category-grid').querySelector('[aria-pressed="true"]');
  return option ? option.dataset.value : '';
}

/**
 * Reads the amount box: accepts "8.4", "8.40" or "1,234.50". Returns the
 * amount rounded to sen, or null if it isn't a usable amount.
 */
function readAmount() {
  const text = $('amount').value.replace(/[,\s]/g, '').replace(/^(RM|S\$|US\$|€|£)/i, '');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(text)) return null;
  const amount = Math.round(Number(text) * 100) / 100;
  return amount > 0 && amount <= MAX_AMOUNT ? amount : null;
}

/** "Today, 21 Nov" and "9:41 AM" on the date and time buttons. */
function updateWhenLabels() {
  const f = state.form;
  if (!f) return;
  $('date-label').textContent = f.mode === 'edit' ? dayHeading(f.date) : dayWords(f.date);
  $('time-label').textContent = f.time ? formatTime(f.time) : 'No time';
  $('date-button').setAttribute('aria-label', 'Date: ' + formatDayLong(f.date) + '. Change');
  $('time-button').setAttribute('aria-label', 'Time: ' + (f.time ? formatTime(f.time) : 'none') + '. Change');
}

/** The Save button says what happens: Save Expense, Save Changes or Try Again. */
function updateSaveLabel() {
  const form = state.form;
  if (!form) return;
  $('save-button').textContent = form.saving ? 'Saving…' : form.mode === 'add' ? 'Save Expense' : form.failed ? 'Try Again' : 'Save Changes';
}

/** Shows or hides "Enter an amount to save this expense." */
function setAmountError(on, message) {
  $('amount').setAttribute('aria-invalid', String(on));
  $('amount-error').hidden = !on;
  if (message) $('amount-error-text').textContent = message;
}

/**
 * Checks the form. Returns the values, or null after showing what's wrong.
 * The server can't check them (it can't read them), so this is the only check.
 * With no category chosen, the expense goes under Other.
 */
function readForm() {
  const amount = readAmount();
  if (!amount) {
    const typed = $('amount').value.trim();
    setAmountError(true, !typed ? 'Enter an amount to save this expense.' :
      Number(typed.replace(/,/g, '')) > MAX_AMOUNT ? 'The amount can be at most 1,000,000.' : 'Type the amount in numbers, like 8.40.');
    $('amount').focus();
    return null;
  }
  const f = state.form;
  // On Edit, an unchanged date and time is always fine (e.g. after a time-zone change).
  const whenUnchanged = f.mode === 'edit' && f.date === f.original.date && f.time === (f.original.time || '');
  if (!whenUnchanged && (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date > today() || (f.date === today() && f.time > currentTime()) || f.date < '2000-01-01')) {
    showFormBanner('Choose a date and time that have already passed.');
    return null;
  }
  const note = $('note').value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, MAX_NOTE_LENGTH);
  return { amount, category: formCategory() || catchAllCat().id, date: f.date, time: f.time, note };
}

/** Shows a red message near the Save button. */
function showFormBanner(message) {
  const banner = $('form-banner');
  setChildren(banner, icon('alert', 20), h('span', { class: 'text' }, message));
  banner.hidden = false;
  banner.scrollIntoView({ block: 'center' });
}

/** True if anything was typed or chosen on New Expense. */
function addFormHasInput() {
  return Boolean($('amount').value.trim() || $('note').value.trim() || formCategory() || (state.form && state.form.photo));
}

/**
 * Back. With something typed on New Expense, asks first ("Leave Without
 * Saving?"); on Edit with changes, asks to discard them.
 */
function formBack() {
  if (state.form.mode === 'edit') {
    if (!editChanges().length) return leaveForm();
    return askLeave('Discard Changes?', 'Your changes to this expense will be lost.', 'Discard');
  }
  if (!addFormHasInput()) return leaveForm();
  askLeave('Leave Without Saving?', 'This expense hasn’t been saved yet.', 'Discard Expense');
}

/** The "are you sure?" before leaving the form with unsaved input. */
function askLeave(title, message, discardLabel) {
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead(title, message),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-danger-outline', onclick: () => { closeSheet(); leaveForm(); } }, discardLabel),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: closeSheet }, 'Keep Editing')));
  openSheet();
}

/** Leaves the form for the screen it was opened from. */
function leaveForm() {
  state.form = null;
  showScreen(state.previousScreen || 'home');
}

/**
 * Save Expense: the expense is encrypted here, shows on Home at once and
 * saves in the background (see saveExpense). The id is made here, so a
 * retry can't make a duplicate.
 */
async function saveNewExpense() {
  const form = state.form;
  if (form.preparingPhoto) return showFormBanner('Wait a moment, the photo is still being prepared.');
  if (form.saving) return;
  const values = readForm();
  if (!values) return;
  form.saving = true;
  const expense = { ...values, id: makeId(), hasReceipt: Boolean(form.photo), createdAt: new Date().toISOString(), status: 'saving' };
  try {
    expense.data = await SenVault.encryptEntry(state.vault.key, expense);
    if (form.photo) {
      expense.receiptData = await SenVault.encryptPhoto(state.vault.key, expense.id, form.photo.data);
      state.receiptCache.set(expense.id, 'data:image/jpeg;base64,' + form.photo.data);
    }
  } catch (err) {
    form.saving = false;
    return showFormBanner('Couldn’t encrypt this expense: ' + err.message);
  }
  state.expenses.push(expense);
  sortExpenses();
  saveCache();
  // Show it: go to the expense's month if Home was on another period.
  if (!inPeriod(expense.date, state.period)) state.period = { type: 'month', value: expense.date.slice(0, 7) };
  leaveForm();
  saveExpense(expense.id);
  showToast('Expense saved');
}

/** What changed on the edit form, as [field, before, now] rows. */
function editChanges() {
  const original = state.form.original;
  const f = state.form;
  const amount = readAmount();
  const note = $('note').value.trim();
  const changes = [];
  if (amount !== original.amount) changes.push('Amount');
  if ((formCategory() || catchAllCat().id) !== resolveCat(original.category).id) changes.push('Category');
  if (f.date !== original.date || f.time !== (original.time || '')) changes.push('Date');
  if (note !== (original.note || '')) changes.push('Note');
  if (f.photo.state !== 'keep') changes.push('Photo');
  return changes;
}

/**
 * Save Changes. Unlike adding, this waits for the server, so if it fails the
 * user stays on the form with their changes kept, and the button becomes
 * Try Again. Afterwards, "Expense updated · Undo" (Undo is offered when the
 * photo didn't change, since a replaced photo is already in the trash).
 */
async function saveEdit() {
  const form = state.form;
  if (form.saving) return;
  if (form.preparingPhoto) return showFormBanner('Wait a moment, the photo is still being prepared.');
  const values = readForm();
  if (!values) return;
  if (!editChanges().length) return leaveForm();

  form.saving = true;
  $('save-button').disabled = true;
  $('form-banner').hidden = true;
  updateSaveLabel();
  try {
    const data = await SenVault.encryptEntry(state.vault.key, { id: form.id, ...values });
    let photo;
    if (form.photo.state === 'new') photo = { data: await SenVault.encryptPhoto(state.vault.key, form.id, form.photo.data.data) };
    if (form.photo.state === 'remove') photo = 'remove';
    // An expense from before encryption: its photo is still a readable JPEG
    // on the server, so send it encrypted too (the readable one goes to the trash).
    if (form.original.legacy && form.original.hasReceipt && form.photo.state === 'keep') {
      const src = await getReceiptSrc(form.id);
      photo = { data: await SenVault.encryptPhoto(state.vault.key, form.id, src.split(',')[1]) };
    }
    const result = await callApi('update', { expense: { id: form.id, data, photo } });
    const current = findExpense(form.id);
    if (current) {
      Object.assign(current, values, { data: result.expense.data, hasReceipt: result.expense.hasReceipt });
      delete current.legacy;
    }
    if (form.photo.state === 'new') state.receiptCache.set(form.id, 'data:image/jpeg;base64,' + form.photo.data.data);
    if (form.photo.state === 'remove') state.receiptCache.delete(form.id);
    state.recentlyEdited.add(form.id);
    sortExpenses();
    saveCache();
    const original = form.original;
    if (!inPeriod(values.date, state.period)) state.period = { type: 'month', value: values.date.slice(0, 7) };
    state.form = null;
    showScreen('home');
    showToast('Expense updated', form.photo.state === 'keep' ? { undo: () => undoEdit(original) } : {});
  } catch (err) {
    form.saving = false;
    form.failed = true;
    $('save-button').disabled = false;
    updateSaveLabel();
    if (err.code === 'AUTH') return; // the sign-in screen is showing; the form is kept
    showFormBanner(err.code === 'NETWORK' ? 'Couldn’t save. Your changes are kept here.' : 'Couldn’t save: ' + err.message);
  }
}

/** Undo for an edit: encrypts the original values again and sends them back. */
async function undoEdit(original) {
  hideToast();
  try {
    const data = await SenVault.encryptEntry(state.vault.key, original);
    const result = await callApi('update', { expense: { id: original.id, data } });
    const current = findExpense(original.id);
    if (current) Object.assign(current, { date: original.date, time: original.time || '', amount: original.amount, category: original.category, note: original.note, data: result.expense.data });
    state.recentlyEdited.delete(original.id);
    sortExpenses();
    saveCache();
    renderAll();
    showToast('Changes undone');
  } catch (err) {
    if (err.code !== 'AUTH') showToast('Couldn’t undo: ' + err.message, { isError: true });
  }
}

/** Choose Date: a calendar; days after today can't be picked. */
function openDateSheet() {
  const f = state.form;
  let chosen = f.date;
  let month = chosen.slice(0, 7);
  const firstYear = Math.min(Number(today().slice(0, 4)) - 1, ...state.expenses.map((e) => Number(e.date.slice(0, 4))));
  const draw = () => {
    fillSheet({ kind: 'sheet' },
      sheetHead('Choose Date'),
      calendar(month, chosen, firstYear,
        (value) => { chosen = value; keepFocus(value); draw(); },
        (delta) => { month = addMonths(month, delta); draw(); }),
      h('p', { class: 'field-help' }, 'Future dates can’t be picked.'),
      h('button', {
        type: 'button', class: 'btn btn-primary btn-big',
        onclick: () => {
          f.date = chosen;
          if (f.date === today() && f.time > currentTime()) f.time = currentTime();
          closeSheet();
          updateWhenLabels();
          $('date-button').focus();
        },
      }, 'Use ' + dayWords(chosen)));
    restoreFocus($('sheet'));
  };
  draw();
  openSheet();
}

/** Choose Time: hour and minute with up and down buttons, AM or PM, and Now. */
function openTimeSheet() {
  const f = state.form;
  const [h24, m0] = (f.time || currentTime()).split(':').map(Number);
  let hour = ((h24 + 11) % 12) + 1;
  let minute = m0;
  let pm = h24 >= 12;
  const to24 = () => pad2((hour % 12) + (pm ? 12 : 0)) + ':' + pad2(minute);
  const draw = () => {
    const hourInput = h('input', { id: 'hour-input', type: 'text', inputmode: 'numeric', maxlength: '2', 'aria-label': 'Hour', value: String(hour) });
    const minuteInput = h('input', { id: 'minute-input', type: 'text', inputmode: 'numeric', maxlength: '2', 'aria-label': 'Minute', value: pad2(minute) });
    hourInput.addEventListener('change', () => { const n = Number(hourInput.value); if (n >= 1 && n <= 12) hour = n; draw(); });
    minuteInput.addEventListener('change', () => { const n = Number(minuteInput.value); if (n >= 0 && n <= 59) minute = n; draw(); });
    const spin = (label, input, up, down) => h('div', { class: 'spin' },
      h('span', { class: 'k', 'aria-hidden': 'true' }, label),
      h('button', { type: 'button', 'aria-label': 'More ' + label.toLowerCase(), 'data-key': label + '-up', onclick: () => { up(); keepFocus(label + '-up'); draw(); } }, icon('up', 20, 2.4)),
      input,
      h('button', { type: 'button', 'aria-label': 'Less ' + label.toLowerCase(), 'data-key': label + '-down', onclick: () => { down(); keepFocus(label + '-down'); draw(); } }, icon('down', 20, 2.4)));
    const future = f.date === today() && to24() > currentTime();
    fillSheet({ kind: 'sheet' },
      sheetHead('Choose Time'),
      h('div', { class: 'time-pick' },
        spin('Hour', hourInput, () => { hour = (hour % 12) + 1; }, () => { hour = ((hour + 10) % 12) + 1; }),
        h('span', { class: 'colon', 'aria-hidden': 'true' }, ':'),
        spin('Minute', minuteInput, () => { minute = (minute + 1) % 60; }, () => { minute = (minute + 59) % 60; }),
        h('div', { class: 'ampm', role: 'group', 'aria-label': 'AM or PM' },
          h('button', { type: 'button', 'aria-pressed': String(!pm), 'data-key': 'am', onclick: () => { pm = false; keepFocus('am'); draw(); } }, 'AM'),
          h('button', { type: 'button', 'aria-pressed': String(pm), 'data-key': 'pm', onclick: () => { pm = true; keepFocus('pm'); draw(); } }, 'PM'))),
      future ? h('p', { class: 'note-box', role: 'alert' }, icon('alert', 20), h('span', { class: 'text' }, 'That time hasn’t happened yet today.')) : null,
      h('div', { class: 'sheet-actions wide' },
        h('button', { type: 'button', class: 'btn btn-outline', onclick: () => { const [nh, nm] = currentTime().split(':').map(Number); hour = ((nh + 11) % 12) + 1; minute = nm; pm = nh >= 12; draw(); } }, 'Now'),
        h('button', {
          type: 'button', class: 'btn btn-primary', disabled: future,
          onclick: () => { f.time = to24(); closeSheet(); updateWhenLabels(); $('time-button').focus(); },
        }, 'Set ' + formatTime(to24()))));
    restoreFocus($('sheet'));
  };
  draw();
  openSheet();
}

// ===========================================================================
// 11. Choosing several expenses
// ===========================================================================

/** Starts choosing several expenses, optionally with one already ticked. */
function startSelecting(firstId) {
  hideToast();
  state.view.searchOn = false;
  state.selecting = true;
  state.selected.clear();
  if (firstId) state.selected.add(firstId);
  if (state.screen !== 'home') showScreen('home');
  updateNav();
  renderHome();
  updateSelectBar();
  syncBackGuard();
}

/** Stops choosing. */
function stopSelecting() {
  if (!state.selecting) return;
  state.selecting = false;
  state.selected.clear();
  updateNav();
  if (state.screen === 'home') renderHome();
  syncBackGuard();
}

/** Select All / Select None for the expenses showing. */
function toggleSelectAll(entries, allChosen) {
  for (const e of entries) {
    if (allChosen) state.selected.delete(e.id);
    else state.selected.add(e.id);
  }
  renderHome();
  updateSelectBar();
}

/** The bar repeats the count, and says what to do when nothing is chosen. */
function updateSelectBar() {
  const button = $('delete-selected');
  const n = state.selected.size;
  button.disabled = n === 0;
  setChildren(button, n ? icon('trash', 20, 2.2) : null, n ? 'Delete ' + plural(n, 'Expense', 'Expenses') : 'Choose Expenses to Delete');
}

// ===========================================================================
// 12. Receipts
// ===========================================================================

/**
 * Runs when the user picks or takes a photo. Phone photos are often 3–8 MB,
 * so we shrink it first (compressImage), then keep it with the form until
 * Save, where it's encrypted. Saving waits while this runs.
 */
async function handlePhotoChosen() {
  const file = $('photo-input').files[0];
  if (!file) return;
  state.form.preparingPhoto = true;
  $('save-button').disabled = true;
  $('form-banner').hidden = true;
  try {
    const blob = await compressImage(file);
    const data = await blobToBase64(blob);
    const photo = { mimeType: 'image/jpeg', data };
    if (state.form.mode === 'edit') state.form.photo = { state: 'new', data: photo };
    else state.form.photo = photo;
    showPhoto('data:image/jpeg;base64,' + data);
  } catch (err) {
    showFormBanner(err.message);
  } finally {
    $('photo-input').value = '';
    if (state.form) {
      state.form.preparingPhoto = false;
      $('save-button').disabled = false;
    }
  }
}

/** Remove: on New, forget the photo; on Edit, mark it to be removed on save. */
function removeFormPhoto() {
  if (state.form.mode === 'edit') state.form.photo = state.form.original.hasReceipt ? { state: 'remove' } : { state: 'keep' };
  else state.form.photo = null;
  showPhoto(null);
  $('photo-add').focus();
}

/** Shows the photo row: an image, '' (loading) or null (no photo: "Add Receipt Photo"). */
function showPhoto(src) {
  const has = src !== null;
  $('photo-add').hidden = has;
  $('photo-has').hidden = !has;
  const thumb = $('photo-thumb');
  if (src) thumb.src = src;
  else thumb.removeAttribute('src');
  $('photo-replace').hidden = !has || state.form.mode !== 'edit';
}

/** Tapping the thumbnail on the form opens the photo full screen. */
function viewFormPhoto() {
  const src = $('photo-thumb').getAttribute('src');
  if (!src) return;
  openViewer(src, { category: formCategory() || catchAllCat().id, amount: readAmount() || 0, date: state.form.date });
}

/** Opens a saved expense's receipt (from its details). */
async function viewReceipt(id) {
  const e = findExpense(id);
  if (!e) return;
  closeSheet();
  try {
    openViewer(await getReceiptSrc(id), e);
  } catch (err) {
    showToast('Couldn’t load the receipt: ' + err.message, { isError: true });
  }
}

/**
 * Shrinks a photo so its longest side is at most PHOTO_MAX_SIZE pixels and
 * saves it as a JPEG: load it into an <img>, draw it smaller on a <canvas>,
 * then ask the canvas for a JPEG. Browsers turn phone photos the right way up.
 */
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, PHOTO_MAX_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG has no transparency: use white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_QUALITY));
    if (!blob) throw new Error('Could not prepare the photo. Try another one.');
    if (blob.size > 2 * 1024 * 1024) throw new Error('This photo is too large. Try another one.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Loads an image from a URL and waits until it is ready to draw. */
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This file is not a photo the browser can open.'));
    img.src = url;
  });
}

/** Turns a file into base64 text (the part after "data:image/jpeg;base64,"). */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the photo.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * The photo for an expense, as an image address: from the memory cache, or
 * the server (which only gives it to the expense's owner), decrypted here.
 * Photos from before encryption arrive as plain JPEGs.
 */
async function getReceiptSrc(id) {
  if (state.receiptCache.has(id)) return state.receiptCache.get(id);
  const result = await callApi('getReceipt', { id });
  const jpeg = result.encrypted ? await SenVault.decryptPhoto(state.vault.key, id, result.data) : result.data;
  const src = 'data:image/jpeg;base64,' + jpeg;
  state.receiptCache.set(id, src);
  return src;
}

/** The receipt viewer: the photo on black, with what it was for underneath. */
function openViewer(src, values) {
  const viewer = $('receipt-viewer');
  setChildren(viewer,
    h('div', { class: 'viewer-top' },
      h('button', { type: 'button', class: 'btn btn-small', onclick: () => viewer.close() }, icon('close', 18, 2.4), 'Close')),
    h('h2', { class: 'visually-hidden', id: 'viewer-title' }, 'Receipt'),
    h('div', { class: 'viewer-image-wrap' }, h('img', { src, alt: 'Receipt photo for ' + catLabel(values.category) + ', ' + rm(values.amount) })),
    h('div', { class: 'cap' }, catLabel(values.category) + ', ' + rm(values.amount), h('p', { class: 'd' }, formatDay(values.date, true))));
  viewer.showModal();
  syncBackGuard();
}

// ===========================================================================
// 13. Settings
// ===========================================================================

/** The name shown in Settings and on statements: the one chosen, else Google's. */
function displayName() {
  if (!state.user) return '';
  if (state.demo) return 'Demo Visitor';
  try {
    const chosen = localStorage.getItem(NAME_PREFIX + state.user.email);
    if (chosen) return chosen;
  } catch (err) { /* ignore */ }
  return state.user.name || '';
}

/** One row in a Settings card: title, help, an optional value, and a chevron. */
function setRow(label, help, onclick, value, options = {}) {
  return h('button', { type: 'button', class: 'set-row', 'aria-haspopup': options.popup ? 'dialog' : null, onclick },
    h('span', { class: 'grow' }, h('span', { class: 'k' }, label), help ? h('span', { class: 's' }, help) : null),
    value ? h('span', { class: 'v' }, value) : null,
    icon('next', 18, 2), );
}

/**
 * Draws Settings: your name and email with "Encrypted on Your Phone", Theme,
 * Currency and Download Statement, the Privacy rows, then Sign Out and
 * Delete Account. In the demo, rows that need a real account say so.
 */
function renderSettings() {
  const user = state.user || {};
  const name = displayName();
  const demoOnly = () => showToast('Sign in to use this. The demo has no passphrase.', { isError: true });
  const themes = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Automatic']];

  setChildren($('screen-settings'),
    h('div', { class: 'settings-head' }, logo('mark'), h('h1', { id: 'settings-title' }, 'Settings')),
    demoBanner(),
    h('div', { class: 'account' },
      h('div', { class: 'top' },
        h('div', { style: 'min-width:0' }, h('p', { class: 'name' }, name || 'Add Your Name'), h('p', { class: 'email' }, state.demo ? 'Not signed in' : user.email)),
        state.demo ? null : h('button', { type: 'button', class: 'round-btn small', 'aria-label': 'Edit name', 'aria-haspopup': 'dialog', onclick: openNameSheet }, icon('edit', 18, 2.2))),
      state.demo ? null : h('span', { class: 'enc-badge' }, icon('lock', 16, 2.2), 'Encrypted on Your Phone'),
      h('p', { class: 's' }, state.demo ? 'Sample data only. Nothing you add is kept.' : 'Your expenses are locked with your passphrase before they leave this phone.')),
    h('h2', { class: 'section-label' }, 'Appearance'),
    h('div', { class: 'theme-card' },
      h('span', null, h('span', { class: 'k', id: 'theme-label', style: 'display:block' }, 'Theme'),
        h('span', { class: 's' }, 'Automatic follows your phone’s light or dark setting.')),
      h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'theme-label' },
        themes.map(([value, label]) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(state.theme === value), 'data-key': 'theme-' + value,
          onclick: () => { setTheme(value); keepFocus('theme-' + value); renderSettings(); },
        }, label)))),
    h('h2', { class: 'section-label' }, 'General'),
    h('div', { class: 'set-card' },
      setRow('Categories', 'Add, edit and reorder.', () => openCategoriesSheet(), String(state.categories.length), { popup: true }),
      setRow('Currency', 'Symbol shown before every amount.', openCurrencySheet, state.currency, { popup: true }),
      setRow('Download Statement', 'A PDF of one month’s expenses.', () => openStatementSheet(currentMonth()), null, { popup: true })),
    h('h2', { class: 'section-label' }, 'Privacy'),
    h('div', { class: 'set-card' },
      setRow('Change Passphrase', 'The phrase that unlocks and encrypts your data.', state.demo ? demoOnly : openChangePassphraseSheet, null, { popup: true }),
      setRow('New Recovery Code', 'Your old code will stop working.', state.demo ? demoOnly : () => startNewRecoveryCode(), null, { popup: true }),
      setRow('Forget This Device', 'Ask for the passphrase next time.', state.demo ? demoOnly : openForgetDeviceSheet, null, { popup: true }),
      setRow('What the Developer Can See', 'Your email and how many expenses. Never your expenses.', openDeveloperSheet, null, { popup: true }),
      h('a', { class: 'set-row', href: 'privacy.html' },
        h('span', { class: 'grow' }, h('span', { class: 'k' }, 'Privacy Policy'), h('span', { class: 's' }, 'What is stored, where, and how to delete it.')),
        icon('next', 18, 2))),
    h('div', { class: 'end-buttons' },
      state.demo
        ? h('button', { type: 'button', class: 'btn btn-outline', onclick: () => exitDemo() }, 'Exit Demo')
        : h('button', { type: 'button', class: 'btn btn-outline', 'aria-haspopup': 'dialog', onclick: openSignOutSheet }, 'Sign Out'),
      state.demo ? null : h('button', { type: 'button', class: 'btn btn-danger-outline', 'aria-haspopup': 'dialog', onclick: openDeleteDataSheet }, 'Delete Account…')));
  restoreFocus($('screen-settings'));
}

/** Applies and remembers the theme ('light', 'dark' or 'auto'). */
function setTheme(theme) {
  state.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch (err) { /* storage blocked */ }
  applyTheme();
}

/** Sets <html data-theme> and the browser bar colour to match. */
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('theme-color').setAttribute('content', dark ? '#18191c' : '#f3f3f8');
}

/** Edit Name: kept on this device; the Google account name doesn't change. */
function openNameSheet() {
  const input = h('input', { id: 'name-input', class: 'input', type: 'text', maxlength: '60', autocomplete: 'name', value: displayName(), 'aria-required': 'true' });
  const save = () => {
    const value = input.value.trim();
    try {
      if (value && value !== state.user.name) localStorage.setItem(NAME_PREFIX + state.user.email, value);
      else localStorage.removeItem(NAME_PREFIX + state.user.email);
    } catch (err) { /* storage blocked: nothing to save */ }
    closeSheet();
    renderSettings();
    showToast('Name saved');
  };
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') save(); });
  fillSheet({ kind: 'dialog' },
    sheetHead('Edit Name'),
    h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'name-input' }, 'Your Name ', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')), input,
      h('p', { class: 'field-help' }, 'Shown here and on your statements. Kept on this phone only.')),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, 'Save')));
  openSheet();
  input.focus();
  input.select();
}

/** Currency: only the symbol changes; amounts are not converted. */
function openCurrencySheet() {
  fillSheet({ kind: 'sheet' },
    sheetHead('Currency', 'Only the symbol changes. Amounts are not converted.'),
    h('div', { class: 'radio-list', role: 'radiogroup', 'aria-label': 'Currency' },
      CURRENCIES.map(([symbol, name]) => h('button', {
        type: 'button', class: 'radio-row', role: 'radio', 'aria-checked': String(state.currency === symbol),
        onclick: () => {
          state.currency = symbol;
          try { localStorage.setItem(CURRENCY_KEY, symbol); } catch (err) { /* storage blocked */ }
          closeSheet();
          renderSettings();
          showToast('Amounts now show ' + symbol);
        },
      }, h('span', { class: 'grow' }, symbol + ' · ' + name), h('span', { class: 'radio', 'aria-hidden': 'true' })))));
  openSheet();
}

/** "Forget This Device?": nothing is deleted, so no typed confirmation. */
function openForgetDeviceSheet() {
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead('Forget This Device?', 'You’ll be asked for your passphrase next time. Your expenses stay safe.'),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'),
      h('button', {
        type: 'button', class: 'btn btn-danger',
        onclick: async () => {
          closeSheet();
          await SenVault.forget(state.user.email);
          lockApp();
          startUnlock();
        },
      }, 'Forget')));
  openSheet();
}

/** Locks the app now: forgets the key in memory; expenses wait, encrypted, until unlocked. */
function lockApp() {
  state.storedRows = storedRowsNow();
  state.expenses = [];
  state.vault = null;
  state.receiptCache.clear();
  saveCache();
}

/** "Sign Out?": explains the expenses stay encrypted and what's needed to open them again. */
function openSignOutSheet() {
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead('Sign Out?', 'Your expenses stay encrypted. You’ll need to sign in with Google again to see them.'),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { closeSheet(); signOut(); } }, 'Sign Out')));
  openSheet();
}

/**
 * "Delete Your Account?": removes every expense, photo and the key box, and
 * forgets this phone's key. Only possible once DELETE is typed.
 */
function openDeleteDataSheet() {
  const saved = savedExpenses();
  openTypeToConfirm({
    title: 'Delete Your Account?',
    message: 'This removes all ' + plural(saved.length, 'expense', 'expenses') + ' and their receipt photos. It can’t be undone.',
    word: 'DELETE',
    actionLabel: 'Delete',
    cancelLabel: 'Cancel',
    action: async () => {
      if (state.expenses.some((e) => e.status === 'saving')) throw new Error('Some expenses are still saving. Wait a few seconds and try again.');
      await commitPendingDelete();
      const result = await callApi('deleteMyData');
      await SenVault.forget(state.user.email);
      closeSheet();
      clearUserData();
      showSignIn('Your account was deleted: ' + plural(result.deletedRows, 'expense', 'expenses') + ' and ' +
        plural(result.deletedReceipts, 'photo', 'photos') + '.', 'info');
    },
  });
}

/**
 * A dialog for anything that deletes for good: the button stays off until
 * the word (DELETE or ERASE) is typed (WCAG 3.3.4). options.keep adds a
 * "What you keep" box.
 */
function openTypeToConfirm(options) {
  const input = h('input', { id: 'confirm-input', class: 'input mono', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: options.word });
  const error = h('p', { class: 'note-box', role: 'alert', hidden: true });
  const button = h('button', { type: 'button', class: 'btn btn-danger', disabled: true }, options.actionLabel);
  input.addEventListener('input', () => { button.disabled = input.value.trim().toUpperCase() !== options.word; });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Deleting…';
    error.hidden = true;
    try {
      await options.action();
    } catch (err) {
      setChildren(error, icon('alert', 20), h('span', { class: 'text' }, 'Couldn’t delete: ' + err.message));
      error.hidden = false;
      button.disabled = false;
      button.textContent = options.actionLabel;
    }
  });
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead(options.title, options.message),
    options.keep ? h('div', { class: 'keep-box' }, h('b', null, 'What You Keep'), options.keep) : null,
    h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'confirm-input' }, 'Type ' + options.word + ' to Confirm'), input),
    error,
    options.stacked
      ? h('div', { class: 'sheet-actions stack' }, button, h('button', { type: 'button', class: 'btn btn-outline', onclick: options.onCancel || closeSheet }, options.cancelLabel))
      : h('div', { class: 'sheet-actions' }, h('button', { type: 'button', class: 'btn btn-outline', onclick: options.onCancel || closeSheet }, options.cancelLabel), button));
  openSheet();
  input.focus();
}

/**
 * What the Developer Can See: what's readable on the server and what isn't,
 * as two lists, with a link to the privacy policy.
 */
function openDeveloperSheet() {
  const item = (iconName, label, ok) => h('li', { class: 'see-item' },
    h('span', { class: 'ic', 'aria-hidden': 'true' }, icon(iconName, 16, 2.2)),
    h('span', { class: 'grow' }, label),
    h('span', { class: 'mark', 'aria-hidden': 'true' }, icon(ok ? 'checkCircle' : 'xCircle', 20, 2)));
  fillSheet({ kind: 'sheet' },
    sheetHead([icon('shield', 20, 2.2), ' What the Developer Can See'], 'Everything else is encrypted on your phone.'),
    h('section', { class: 'see-group can', 'aria-labelledby': 'can-see' },
      h('h3', { id: 'can-see' }, icon('eye', 18, 2.2), 'Can See'),
      h('ul', null,
        item('user', 'That you signed in with Google, and your email address', true),
        item('hash', 'How many expenses you have, and when each was added', true),
        item('camera', 'The size of each receipt photo', true))),
    h('section', { class: 'see-group cant', 'aria-labelledby': 'cant-see' },
      h('h3', { id: 'cant-see' }, icon('eyeOff', 18, 2.2), 'Can’t See'),
      h('ul', null,
        item('receipt', 'Your expenses: amounts, categories, dates, notes and photos', false),
        item('key', 'Your passphrase or recovery code', false))),
    h('a', { class: 'link', href: 'privacy.html', style: 'align-self:center' }, 'Read the Privacy Policy'),
    h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: closeSheet }, 'Got It'));
  openSheet();
}

// ===========================================================================
// 14. PDF statement
// ===========================================================================

/**
 * Download Statement: pick a month (the ones with expenses, newest first),
 * then download its PDF.
 */
function openStatementSheet(month) {
  SenStatement.load().catch(() => { /* tried again on Download */ });
  const saved = savedExpenses();
  const months = [...new Set(saved.map((e) => e.date.slice(0, 7)).concat(currentMonth()))].sort().reverse().slice(0, 12);
  let chosen = months.includes(month) ? month : months[0];
  const draw = () => {
    const entries = saved.filter((e) => e.date.startsWith(chosen + '-'));
    fillSheet({ kind: 'sheet' },
      sheetHead('Download Statement'),
      h('p', { class: 'field-label', id: 'stmt-month' }, 'Month'),
      h('div', { class: 'radio-list', role: 'radiogroup', 'aria-labelledby': 'stmt-month', style: 'margin-top:-8px' },
        months.map((m) => {
          const n = saved.filter((e) => e.date.startsWith(m + '-')).length;
          return h('button', {
            type: 'button', class: 'radio-row', role: 'radio', 'aria-checked': String(m === chosen), 'data-key': 'm-' + m,
            onclick: () => { chosen = m; keepFocus('m-' + m); draw(); },
          }, h('span', { class: 'grow' }, formatMonth(m), h('span', { class: 's' }, plural(n, 'expense', 'expenses'))), h('span', { class: 'radio', 'aria-hidden': 'true' }));
        })),
      h('div', { class: 'pdf-line' }, h('span', { class: 'pdf-badge', 'aria-hidden': 'true' }, 'PDF'),
        h('span', null, h('span', { class: 'k', style: 'display:block' }, 'PDF Document'), h('span', { class: 's' }, 'Light pages, ready to print or share. Receipt photos are not included.'))),
      entries.length
        ? h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: () => downloadStatement(chosen, entries) }, icon('download', 20, 2.2), 'Download ' + MONTHS[Number(chosen.slice(5)) - 1])
        : h('button', { type: 'button', class: 'btn btn-big', disabled: true }, 'No Expenses in ' + MONTHS[Number(chosen.slice(5)) - 1]));
    restoreFocus($('sheet'));
  };
  draw();
  openSheet();
}

/**
 * Makes the PDF (statement.js does the drawing), saves it to the phone, and
 * shows "Statement Ready" with Open and, where the phone supports it, Share.
 */
async function downloadStatement(month, entries) {
  let pdf;
  try {
    const resources = await SenStatement.load();
    const oldestFirst = (a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time || '') < (b.time || '') ? -1 : 1);
    pdf = SenStatement.build({
      month,
      monthLabel: formatMonth(month),
      name: displayName(),
      email: state.demo ? 'Demo mode (sample data)' : state.user.email,
      currency: state.currency,
      currencyName: (CURRENCIES.find(([s]) => s === state.currency) || CURRENCIES[0])[1],
      entries: entries.slice().sort(oldestFirst).map((e) => ({ ...e, category: catLabel(e.category) })),
      categories: state.categories.map((c) => ({ name: c.name, colour: catColour(c).bar })),
      generatedAt: new Date(),
    }, resources);
  } catch (err) {
    console.error(err);
    showToast('Couldn’t make the statement. Check your connection and try again.', { isError: true });
    return;
  }
  const file = new File([pdf.bytes], pdf.fileName, { type: 'application/pdf' });
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: pdf.fileName, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();

  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  fillSheet({ kind: 'sheet' },
    sheetHead('Statement Ready'),
    h('div', { class: 'pdf-line' }, h('span', { class: 'pdf-badge', 'aria-hidden': 'true' }, 'PDF'),
      h('span', { style: 'min-width:0' }, h('span', { class: 'k', style: 'display:block;overflow-wrap:anywhere' }, pdf.fileName),
        h('span', { class: 's' }, plural(pdf.pages, 'page', 'pages') + ' · saved to your downloads'))),
    h('div', { class: canShare ? 'sheet-actions' : 'sheet-actions stack' },
      canShare ? h('button', {
        type: 'button', class: 'btn btn-outline',
        onclick: () => navigator.share({ files: [file], title: pdf.fileName }).catch(() => { /* cancelled */ }),
      }, icon('share', 18, 2.2), 'Share') : null,
      h('a', { class: 'btn btn-primary', href: url, target: '_blank', rel: 'noopener' }, 'Open')));
}

// ===========================================================================
// 15. Toast, sheets and dialogs
// ===========================================================================

/**
 * Shows the message above the tab bar. It stays up until it's closed or the
 * user leaves the screen (WCAG 2.2.1). options.undo adds Undo;
 * options.onClose runs when the message goes away for any reason (used to
 * send a waiting delete); options.isError marks it as an error.
 */
function showToast(message, options = {}) {
  hideToast();
  const toast = $('toast');
  state.toast = { onClose: options.onClose };
  toast.setAttribute('role', options.isError ? 'alert' : 'status');
  setChildren(toast,
    h('span', { class: 'toast-text' }, options.isError ? h('span', { class: 'err' }, icon('alert', 16, 2.4), ' ') : null, message),
    options.undo ? h('button', { type: 'button', class: 'undo', onclick: options.undo }, 'Undo') : null,
    h('button', { type: 'button', class: 'x', 'aria-label': 'Dismiss', onclick: hideToast }, icon('close', 18, 2.4)));
  toast.hidden = false;
  placeToast();
  // Every message closes by itself: plain ones after 3 seconds; ones with
  // Undo, and errors, after 6 so there's time to read or tap. (Closing a
  // "deleted" message is what sends the delete.)
  const mine = state.toast;
  mine.timer = setTimeout(() => { if (state.toast === mine) hideToast(); }, options.undo || options.isError ? 6000 : 3000);
}

/**
 * An open pop-up makes the rest of the page inert (no taps, and screen
 * readers skip it), so while one is open the message moves inside it, and
 * back out when it closes.
 */
function placeToast() {
  const toast = $('toast');
  const sheet = $('sheet');
  const home = sheet.open ? sheet : $('app-screen');
  if (toast.parentNode !== home) home.append(toast);
}

/** Closes the message (and runs its onClose, e.g. sends a waiting delete). */
function hideToast() {
  const current = state.toast;
  if (current && current.timer) clearTimeout(current.timer);
  state.toast = null;
  $('toast').hidden = true;
  if (current && current.onClose) current.onClose();
}

/** A round × button that closes the sheet (or steps back, see sheetStepBack). */
function closeButton() {
  return h('button', { type: 'button', class: 'round-btn small', 'aria-label': 'Close', onclick: sheetStepBack }, icon('close', 18, 2.4));
}

/**
 * ×, Escape, a tap outside and the phone's Back: a pop-up opened from
 * another one (e.g. Edit Category from Categories) goes back to it;
 * otherwise it closes.
 */
function sheetStepBack() {
  const back = state.sheetBack;
  if (back && $('sheet').open) back();
  else closeSheet();
}

/** A sheet's title (with an optional line under it), and back / close buttons. */
function sheetHead(title, sub, options = {}) {
  return h('div', { class: 'sheet-head' },
    h('div', { class: 't' },
      options.back ? h('button', { type: 'button', class: 'round-btn small', 'aria-label': options.backLabel || 'Back', onclick: options.back, style: 'margin:-6px 0' }, icon('back', 18, 2.4)) : null,
      h('div', null, h('h2', { class: 'sheet-title', id: 'sheet-title', style: 'display:flex;align-items:center;gap:8px' }, title),
        sub ? h('p', { class: 'sheet-sub' }, sub) : null)),
    options.noClose ? null : closeButton());
}

/**
 * Replaces the pop-up's content. kind 'sheet' rises from the bottom with a
 * grip; 'dialog' sits in the middle. role 'alertdialog' for questions that
 * need an answer.
 */
function fillSheet(opts, ...children) {
  const sheet = $('sheet');
  const toast = $('toast');
  state.sheetBack = opts.back || null;
  sheet.classList.toggle('is-dialog', opts.kind === 'dialog');
  if (opts.role) sheet.setAttribute('role', opts.role); else sheet.removeAttribute('role');
  setChildren(sheet, h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }), h('div', { class: 'sheet-body' }, children));
  if (toast.parentNode === null) sheet.append(toast); // it was showing in here: keep it
}

/**
 * Opens the pop-up. Tapping the dimmed area around it closes it: a tap on
 * the backdrop is reported as a tap on the <dialog> itself, outside its box.
 */
function openSheet() {
  const sheet = $('sheet');
  if (!sheet.open) sheet.showModal();
  placeToast();
  syncBackGuard();
  if (!sheet.dataset.wired) {
    sheet.dataset.wired = 'yes';
    sheet.addEventListener('click', (event) => {
      const box = sheet.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
      if (event.target === sheet && outside) sheetStepBack();
    });
    sheet.addEventListener('cancel', (event) => {
      if (!state.sheetBack) return; // Escape closes it as usual
      event.preventDefault();
      sheetStepBack();
    });
  }
}

/** Closes the pop-up and the receipt viewer if they're open. */
function closeSheet() {
  for (const id of ['sheet', 'receipt-viewer']) if ($(id).open) $(id).close();
}

// ---------------------------------------------------------------------------
// The phone's Back button
// ---------------------------------------------------------------------------
// Home (with nothing open on top) is the last stop: Back there closes the
// app. Anywhere else, the app keeps one extra step in the browser's history,
// so Back comes here instead: it closes the pop-up on top, or leaves the
// form, or stops choosing, or returns to Home.

const backGuard = { pushed: false, skip: 0 };

/** True on Home with nothing open on top (or outside the app, e.g. unlock). */
function atRest() {
  if ($('app-screen').hidden) return true;
  return state.screen === 'home' && !$('sheet').open && !$('receipt-viewer').open && !state.selecting;
}

/** Adds the extra history step when leaving Home, and takes it back on return. */
function syncBackGuard() {
  const rest = atRest();
  if (!rest && !backGuard.pushed) {
    history.pushState({ sen: 'away' }, '');
    backGuard.pushed = true;
  } else if (rest && backGuard.pushed) {
    backGuard.pushed = false;
    backGuard.skip++; // this history.back() is ours, not the user's
    history.back();
  }
}

/** One step back toward Home. */
function goBackOneStep() {
  if ($('receipt-viewer').open) $('receipt-viewer').close();
  else if ($('sheet').open) sheetStepBack();
  else if (state.screen === 'form') formBack();
  else if (state.selecting) stopSelecting();
  else if (state.screen !== 'home') showScreen('home');
}

window.addEventListener('popstate', () => {
  if (backGuard.skip) { backGuard.skip--; return; }
  backGuard.pushed = false;
  if ($('app-screen').hidden) return; // sign-in or unlock: nothing to step back through
  goBackOneStep();
  syncBackGuard();
});

// Start once every script (including passphrase.js) has loaded.
document.addEventListener('DOMContentLoaded', start);
