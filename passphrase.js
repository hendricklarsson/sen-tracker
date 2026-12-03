// passphrase.js — the screens around encryption.
//
//   First sign-in, for everyone (Step 1 to 3):
//     Create Your Passphrase → Your Recovery Code → You're All Set
//     (existing users' older expenses are encrypted during step 3)
//   New phone, or signed out with "Remember on This Device" off:
//     Unlock Your Expenses (passphrase)
//   Passphrase forgotten:
//     Use Recovery Code → Choose a New Passphrase
//   Both forgotten:
//     Forgot Both? → type ERASE → Create Your Passphrase
//   Settings:
//     Change Passphrase and New Recovery Code (pop-ups); Forget This Device
//     is in app.js.
//
// The full-screen steps draw into #vault-screen (no tab bar). The current
// step lives in state.flow: {kind, step, ...}. The maths is in crypto.js
// (SenVault); this file only draws and moves between steps.

'use strict';

state.flow = null;

// ---------------------------------------------------------------------------
// Starting each flow
// ---------------------------------------------------------------------------

/**
 * First sign-in since encryption arrived (or a brand-new user, or after
 * Start Fresh): make a passphrase. Does nothing if a flow is already showing.
 */
function startSetup() {
  if (state.demo) return;
  if (!state.flow || state.flow.kind !== 'setup') state.flow = { kind: 'setup', step: 'create' };
  showVault();
}

/** "Secure Now" on Home: encrypt expenses saved before encryption. */
function startSecuring() {
  state.flow = { kind: 'secure', step: 'secure', done: 0 };
  showVault();
  runSecuring();
}

/** The entries are locked on this phone: ask for the passphrase. */
function startUnlock() {
  if (state.flow && state.flow.kind === 'unlock' && !$('vault-screen').hidden) return;
  state.flow = { kind: 'unlock', step: 'unlock' };
  showVault();
}

/** Shows the full-screen step and draws it. */
function showVault() {
  closeSheet();
  hideToast();
  $('signin-screen').hidden = true;
  $('app-screen').hidden = true;
  $('vault-screen').hidden = false;
  renderVault();
  window.scrollTo(0, 0);
}

/** Leaves the flow for Home (or another screen of the app). */
function finishFlow(screen = 'home') {
  state.flow = null;
  state.screen = screen;
  showScreen(screen);
}

/** Draws the current step of state.flow. */
function renderVault() {
  const flow = state.flow;
  if (!flow) return;
  const steps = {
    create: renderCreateStep, code: renderCodeStep, secure: renderSecureStep,
    unlock: renderUnlockStep, 'unlock-code': renderUnlockCodeStep, 'new-pass': renderNewPassStep,
  };
  setChildren($('vault-screen'), steps[flow.step]());
  const first = $('vault-screen').querySelector('[data-autofocus]');
  if (first) first.focus();
}

// ---------------------------------------------------------------------------
// Pieces shared by the steps
// ---------------------------------------------------------------------------

/** The top row: a Back button (if there's somewhere to go back to) and the logo. */
function vaultTop(onBack) {
  return h('div', { class: 'vault-top' },
    onBack ? h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Back', onclick: onBack }, icon('back', 20, 2.2)) : null,
    logo());
}

/**
 * A passphrase (or code) field with an eye button to show what's typed.
 * Returns {el, input}. Errors are shown in a box below the fields
 * (errorBox), so one message can cover both passphrase fields.
 */
function secretField(options) {
  const input = h('input', {
    id: options.id, class: 'input has-eye' + (options.mono ? ' mono' : ''), type: options.mono ? 'text' : 'password',
    autocomplete: options.autocomplete || 'off', spellcheck: 'false', autocapitalize: options.mono ? 'characters' : 'none',
    'aria-describedby': (options.help ? options.id + '-help ' : '') + (options.errorId || ''),
    'data-autofocus': options.autofocus ? 'true' : null, placeholder: options.placeholder || null,
  });
  const eye = h('button', { type: 'button', class: 'eye', 'aria-pressed': 'false', 'aria-label': 'Show ' + options.label.toLowerCase() }, icon('eye', 20, 2));
  eye.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    setChildren(eye, icon(show ? 'eyeOff' : 'eye', 20, 2));
  });
  if (options.mono) eye.hidden = true;
  const el = h('div', { class: 'field' },
    h('label', { class: 'field-label', for: options.id }, options.label),
    h('div', { class: 'input-wrap' }, input, eye),
    options.help ? h('span', { class: 'field-help', id: options.id + '-help' }, options.help) : null);
  return { el, input };
}

/** A red box for what's wrong; hidden until there's something to say. */
function errorBox(id) {
  const box = h('p', { id, class: 'note-box', role: 'alert', hidden: true });
  return {
    el: box,
    show(message) { setChildren(box, icon('alert', 20, 2.2), h('span', { class: 'text' }, message)); box.hidden = false; },
    hide() { box.hidden = true; },
  };
}

/** The "Remember on This Device" switch (on by default). Reads and writes state.remember. */
function rememberSwitch() {
  const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(state.remember), 'aria-labelledby': 'remember-label', 'aria-describedby': 'remember-help' }, h('span'));
  sw.addEventListener('click', () => {
    state.remember = !state.remember;
    sw.setAttribute('aria-checked', String(state.remember));
  });
  return h('div', { class: 'switch-card' },
    h('span', { class: 'grow' }, h('span', { class: 'k', id: 'remember-label' }, 'Remember on This Device'),
      h('span', { class: 's', id: 'remember-help' }, 'You won’t need to type it again here.')),
    sw);
}

/** The quiet warning that nobody can recover the expenses without the passphrase or code. */
function warnLine(words) {
  return h('p', { class: 'warn-line' }, icon('warn', 16, 2), h('span', null, words));
}

/** Saves the unlocked key on this device (or forgets it), as the switch says. */
async function applyRemember(raw, keyId) {
  if (state.demo || !state.user) return;
  if (state.remember) {
    try { await SenVault.remember(state.user.email, raw, keyId); } catch (err) { console.warn('Could not remember the key:', err); }
  } else {
    await SenVault.forget(state.user.email);
  }
}

/**
 * After unlocking: decrypt the expenses that were waiting, send a delete
 * left over from before, go Home and refresh from the server.
 */
async function afterUnlock() {
  const rows = state.storedRows || [];
  state.storedRows = null;
  await applyRows(rows);
  state.hasLoaded = true;
  sendLeftoverDelete();
  finishFlow('home');
  loadExpenses();
}

/** Plain words for an error from the server or the network. */
function failureWords(err, what) {
  return err.code === 'NETWORK'
    ? 'Couldn’t reach the server. Check your internet, then try again. ' + what
    : 'Something went wrong: ' + err.message;
}

/**
 * Two passphrase fields with the rule stated before typing (WCAG 3.3.2).
 * Length is the only rule: at least 12 characters (NIST 800-63B). Paste and
 * password managers work (autocomplete="new-password"). The button says why
 * it's off until something is typed; mistakes are explained after Continue.
 * Returns {els, button, run(onValid)}.
 */
function passphrasePair(options) {
  const first = secretField({ id: 'pass-new', label: options.newLabel || 'Passphrase', autocomplete: 'new-password', autofocus: true, help: 'At least 12 characters. A short sentence works.', errorId: 'pass-error' });
  const second = secretField({ id: 'pass-confirm', label: options.confirmLabel || 'Confirm Passphrase', autocomplete: 'new-password', errorId: 'pass-error' });
  const error = errorBox('pass-error');
  const button = h('button', { type: 'submit', class: 'btn btn-primary btn-big btn-block' });
  let busy = false;
  const update = () => {
    const empty = !first.input.value;
    button.disabled = empty || busy;
    button.textContent = busy ? (options.busyLabel || 'Saving…') : empty ? 'Type a Passphrase First' : options.buttonLabel;
  };
  for (const f of [first, second]) f.input.addEventListener('input', () => { error.hide(); f.input.removeAttribute('aria-invalid'); update(); });
  update();
  /** Checks the two fields; returns the passphrase or null after showing what's wrong. */
  const check = () => {
    const a = first.input.value;
    const b = second.input.value;
    const length = [...a].length;
    if (length < SenVault.MIN_PASSPHRASE) {
      first.input.setAttribute('aria-invalid', 'true');
      error.show('Use at least ' + SenVault.MIN_PASSPHRASE + ' characters. You have ' + length + '.');
      first.input.focus();
      return null;
    }
    if (a !== b) {
      second.input.setAttribute('aria-invalid', 'true');
      error.show(b ? 'These don’t match. Tap the eye to check both.' : 'Type your passphrase again to confirm it.');
      second.input.focus();
      return null;
    }
    return a;
  };
  return {
    els: [first.el, second.el, error.el],
    button,
    async run(onValid) {
      const passphrase = check();
      if (!passphrase) return;
      busy = true;
      update();
      try {
        await onValid(passphrase);
      } catch (err) {
        busy = false;
        update();
        if (!err.quiet) error.show(failureWords(err, 'Nothing was changed.'));
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Step 1 of 3: Create Your Passphrase
// ---------------------------------------------------------------------------

function renderCreateStep() {
  const pair = passphrasePair({ buttonLabel: 'Continue', busyLabel: 'Creating…' });
  const form = h('form', { class: 'vault-main', novalidate: true },
    h('p', { class: 'step' }, 'Step 1 of 3'),
    h('h1', { class: 'v-title' }, 'Create Your Passphrase'),
    h('p', { class: 'v-lede' }, 'It encrypts every expense on this phone.'),
    pair.els,
    rememberSwitch(),
    warnLine('No one can recover your expenses without your passphrase or recovery code.'),
    h('div', { class: 'spacer' }),
    pair.button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    pair.run(async (passphrase) => {
      const vault = await SenVault.create(passphrase);
      Object.assign(state.flow, { step: 'code', vault, code: vault.code, saved: false });
      renderVault();
    });
  });
  return [vaultTop(() => { state.flow = null; clearUserData(); showSignIn('You have signed out.', 'info'); }), form];
}

// ---------------------------------------------------------------------------
// Step 2 of 3: Your Recovery Code
// ---------------------------------------------------------------------------

/** Copy and Download buttons for a recovery code, with a status line. */
function codeSavers(code) {
  const formatted = SenVault.codeGroups(code).join('-');
  const status = h('p', { class: 'copy-status', role: 'status' });
  const copy = h('button', { type: 'button', class: 'btn btn-outline' }, 'Copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(formatted);
      setChildren(copy, icon('check', 18, 2.6), 'Copied');
      status.style.color = '';
      status.textContent = 'Code copied. Paste it somewhere safe.';
    } catch (err) {
      status.style.color = 'var(--err)';
      status.textContent = 'Couldn’t copy. Write the code down or use Download.';
    }
  });
  const download = h('button', { type: 'button', class: 'btn btn-outline' }, 'Download');
  download.addEventListener('click', () => {
    const text = 'Sen Tracker recovery code\n\n' + formatted + '\n\n' +
      'If you forget your passphrase, this code lets you choose a new one.\n' +
      'Keep it somewhere away from your phone.\n\n' +
      (state.user && state.user.email ? 'Account: ' + state.user.email + '\n' : '') + 'Made: ' + formatDay(today(), true) + '\n';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = h('a', { href: url, download: 'sen-tracker-recovery-code.txt', hidden: true });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.style.color = '';
    status.textContent = 'Saved to your downloads. Move it somewhere safe.';
  });
  return { copy, download, status };
}

/**
 * Six groups of four, with no look-alike characters, in monospace. Continue
 * stays off until "I've saved my recovery code" is ticked; it then saves the
 * key box on the server.
 */
function renderCodeStep() {
  const flow = state.flow;
  const groups = SenVault.codeGroups(flow.code);
  const savers = codeSavers(flow.code);
  const tick = h('button', { type: 'button', class: 'checkline', role: 'checkbox', 'aria-checked': String(Boolean(flow.saved)) },
    h('span', { class: 'checkbox', 'aria-hidden': 'true' }), 'I’ve saved my recovery code');
  const error = errorBox('code-error');
  const button = h('button', { type: 'button', class: 'btn btn-primary btn-big btn-block' });
  const update = (busy) => {
    tick.setAttribute('aria-checked', String(Boolean(flow.saved)));
    setChildren(tick.querySelector('.checkbox'), flow.saved ? icon('check', 16, 3) : null);
    button.disabled = !flow.saved || busy;
    button.textContent = busy ? 'Saving…' : !flow.saved ? 'Save Your Code First' : flow.failed ? 'Try Again' : 'Continue';
  };
  tick.addEventListener('click', () => { flow.saved = !flow.saved; update(false); });
  button.addEventListener('click', async () => {
    update(true);
    error.hide();
    try {
      await saveFirstKeyBox();
    } catch (err) {
      flow.failed = true;
      update(false);
      error.show(failureWords(err, 'Your code is still the one above.'));
    }
  });
  update(false);
  return [
    vaultTop(() => { flow.step = 'create'; renderVault(); }),
    h('div', { class: 'vault-main' },
      h('p', { class: 'step' }, 'Step 2 of 3'),
      h('h1', { class: 'v-title' }, 'Your Recovery Code'),
      h('p', { class: 'v-lede' }, 'Save it away from this phone: a password manager, or on paper.'),
      h('p', { class: 'code-card', 'aria-label': 'Recovery code: ' + groups.map((g) => g.split('').join(' ')).join(', ') },
        groups.map((g) => h('span', { class: 'code-chip', 'aria-hidden': 'true' }, g))),
      h('div', { class: 'two' }, savers.copy, savers.download),
      savers.status,
      tick,
      warnLine('No one can recover your expenses without this code or your passphrase.'),
      error.el,
      h('div', { class: 'spacer' }),
      button),
  ];
}

/**
 * Continue on the code step: saves the new key box. If one already exists
 * (made on another phone a moment ago), that one wins and the user unlocks
 * with its passphrase instead.
 */
async function saveFirstKeyBox() {
  const flow = state.flow;
  const vault = flow.vault;
  try {
    await callApi('setKeys', { box: vault.box });
  } catch (err) {
    if (err.code !== 'CONFLICT') throw err;
    state.keys = err.keys;
    state.storedRows = [];
    state.flow = { kind: 'unlock', step: 'unlock', notice: 'A passphrase was already made for this account, maybe on another phone. Type that one to unlock.' };
    renderVault();
    loadExpenses();
    return;
  }
  state.keys = vault.box;
  state.vault = { key: vault.key, keyId: vault.keyId, raw: vault.raw };
  await applyRemember(vault.raw, vault.keyId);
  await applyRows(state.legacyRows || []);
  state.legacyRows = null;
  state.hasLoaded = true;
  saveCache();
  Object.assign(flow, { step: 'secure', done: 0 });
  renderVault();
  runSecuring();
}

// ---------------------------------------------------------------------------
// Step 3 of 3: You're All Set (encrypting older expenses first, if any)
// ---------------------------------------------------------------------------

/** How many steps the job has: one per expense, plus one per photo. */
function securingTotals() {
  const flow = state.flow;
  if (flow.total === undefined) {
    const legacy = state.expenses.filter((e) => e.legacy);
    flow.entries = legacy.length;
    flow.photos = legacy.filter((e) => e.hasReceipt).length;
    flow.total = flow.entries + flow.photos;
    flow.all = state.expenses.length;
  }
  return flow;
}

/**
 * Encrypts every expense (and photo) saved before encryption, one at a
 * time: photo first (download, encrypt, re-upload), then the expense. If it
 * stops (no internet), nothing is lost, and Try Again carries on.
 */
async function runSecuring() {
  const flow = securingTotals();
  if (flow.running) return;
  flow.running = true;
  flow.error = null;
  try {
    for (const entry of state.expenses.filter((e) => e.legacy)) {
      let receipt;
      if (entry.hasReceipt) {
        const photo = await callApi('getReceipt', { id: entry.id });
        if (!photo.encrypted) receipt = { data: await SenVault.encryptPhoto(state.vault.key, entry.id, photo.data) };
        state.receiptCache.set(entry.id, 'data:image/jpeg;base64,' + photo.data);
      }
      const data = await SenVault.encryptEntry(state.vault.key, entry);
      const result = await callApi('migrate', { expense: { id: entry.id, data, receipt } });
      entry.data = result.expense.data;
      entry.hasReceipt = result.expense.hasReceipt;
      delete entry.legacy;
      flow.done += 1 + (entry.hasReceipt ? 1 : 0);
      saveCache();
      updateSecuringProgress();
    }
    flow.done = flow.total;
    flow.finished = true;
  } catch (err) {
    flow.error = err;
    if (err.code === 'AUTH') { flow.running = false; return; } // the sign-in screen is showing
  }
  flow.running = false;
  if (state.flow === flow) renderVault();
}

/** Moves the bar and the count without redrawing the screen. */
function updateSecuringProgress() {
  const flow = state.flow;
  const bar = $('secure-bar');
  if (!bar) return;
  bar.setAttribute('aria-valuenow', String(flow.done));
  bar.firstChild.style.width = Math.round((flow.done / Math.max(1, flow.total)) * 100) + '%';
  $('secure-count').textContent = flow.done + ' of ' + flow.total + ' done';
}

/** Step 3: running, done, or stopped. */
function renderSecureStep() {
  const flow = securingTotals();
  const bar = flow.total ? [
    h('div', { id: 'secure-bar', class: 'progress', role: 'progressbar', 'aria-label': 'Encrypting expenses and photos', 'aria-valuemin': '0', 'aria-valuemax': String(flow.total), 'aria-valuenow': String(flow.done) },
      h('span', { style: 'width:' + Math.round((flow.done / Math.max(1, flow.total)) * 100) + '%' })),
    h('p', { id: 'secure-count', style: 'font-weight:600;font-variant-numeric:tabular-nums' }, flow.done + ' of ' + flow.total + ' done'),
  ] : null;
  const stepLabel = flow.kind === 'setup' ? h('p', { class: 'step' }, 'Step 3 of 3') : null;
  const what = plural(flow.entries, 'expense', 'expenses') + (flow.photos ? ' and ' + plural(flow.photos, 'photo', 'photos') : '');

  if (flow.error) {
    return [vaultTop(null), h('div', { class: 'vault-main' }, stepLabel,
      h('h1', { class: 'v-title' }, 'Encrypting Paused'),
      h('p', { class: 'note-box', role: 'alert' }, icon('alert', 20, 2.2), h('span', { class: 'text' },
        'Stopped at ' + flow.done + ' of ' + flow.total + '. ', h('b', null, 'Nothing was lost.'), ' Your expenses and photos are all still here.')),
      bar,
      h('p', { class: 'v-lede', style: 'margin-top:0' }, flow.error.code === 'NETWORK'
        ? 'Check your internet, then try again. It carries on from where it stopped.'
        : 'The server said: ' + flow.error.message + ' Try again in a moment.'),
      h('div', { class: 'spacer' }),
      h('div', { class: 'two' },
        h('button', { type: 'button', class: 'btn btn-outline btn-big', onclick: () => finishFlow('home') }, 'Do It Later'),
        h('button', { type: 'button', class: 'btn btn-primary btn-big', 'data-autofocus': 'true', onclick: () => { flow.error = null; renderVault(); runSecuring(); } }, 'Try Again')))];
  }
  if (!flow.finished) {
    return [vaultTop(null), h('div', { class: 'vault-main' }, stepLabel,
      h('h1', { class: 'v-title' }, 'Encrypting Your Expenses'),
      h('p', { class: 'v-lede', role: 'status' }, 'Encrypting ' + what + '. This takes about a minute. Keep Sen Tracker open.'),
      bar)];
  }
  const words = flow.entries ? 'All ' + what + ' are now encrypted on this phone.' :
    flow.all ? 'All ' + plural(flow.all, 'expense is', 'expenses are') + ' encrypted on this phone.' :
    'Every expense you add is encrypted on this phone before it’s saved.';
  return [vaultTop(null), h('div', { class: 'vault-main' }, stepLabel,
    h('h1', { class: 'v-title' }, 'You’re All Set'),
    h('p', { class: 'v-lede', role: 'status' }, words),
    bar,
    h('div', { class: 'spacer' }),
    h('button', { type: 'button', class: 'btn btn-primary btn-big btn-block', 'data-autofocus': 'true', onclick: () => finishFlow('home') }, 'Get Started'))];
}

// ---------------------------------------------------------------------------
// Unlock Your Expenses
// ---------------------------------------------------------------------------

/**
 * Shown on a new phone, or after signing out with Remember off. No numbers
 * appear until it's unlocked. Back signs out.
 */
function renderUnlockStep() {
  const flow = state.flow;
  const field = secretField({ id: 'unlock-input', label: 'Passphrase', autocomplete: 'current-password', autofocus: true, errorId: 'unlock-error' });
  const error = errorBox('unlock-error');
  field.input.addEventListener('input', () => { error.hide(); field.input.removeAttribute('aria-invalid'); });
  const button = h('button', { type: 'submit', class: 'btn btn-primary btn-big btn-block' }, 'Unlock');
  const form = h('form', { class: 'vault-main', novalidate: true },
    h('h1', { class: 'v-title' }, 'Unlock Your Expenses'),
    h('p', { class: 'v-lede' }, 'Your expenses are encrypted. Type your passphrase to open them on this phone.'),
    flow.notice ? h('p', { class: 'note-box', role: 'status' }, icon('info', 20, 2.2), h('span', { class: 'text' }, flow.notice)) : null,
    field.el,
    error.el,
    rememberSwitch(),
    h('div', { class: 'spacer' }),
    button,
    h('div', { class: 'vault-links' },
      h('button', { type: 'button', class: 'link ink', onclick: () => { flow.step = 'unlock-code'; renderVault(); } }, 'Use Recovery Code Instead'),
      h('button', { type: 'button', class: 'link quiet', 'aria-haspopup': 'dialog', onclick: openForgotBoth }, 'Forgot Both? Start Fresh')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!field.input.value) {
      field.input.setAttribute('aria-invalid', 'true');
      error.show('Type your passphrase first.');
      return field.input.focus();
    }
    button.disabled = true;
    button.textContent = 'Unlocking…';
    try {
      const opened = await SenVault.openWithPassphrase(state.keys, field.input.value);
      state.vault = { key: opened.key, keyId: opened.keyId, raw: opened.raw };
      await applyRemember(opened.raw, opened.keyId);
      await afterUnlock();
    } catch (err) {
      button.disabled = false;
      button.textContent = 'Unlock';
      field.input.setAttribute('aria-invalid', 'true');
      error.show(err instanceof SenVault.WrongSecretError ? 'That passphrase isn’t right. Check for typos, or use your recovery code.' : 'Something went wrong: ' + err.message);
      field.input.focus();
    }
  });
  return [vaultTop(() => { state.flow = null; signOut(); }), form];
}

/**
 * Use Recovery Code: case, spaces and dashes don't matter. Then a new
 * passphrase is chosen (the code keeps working).
 */
function renderUnlockCodeStep() {
  const flow = state.flow;
  const field = secretField({ id: 'code-input', label: 'Recovery Code', mono: true, autofocus: true, placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX', errorId: 'code-error' });
  field.input.value = flow.typed || '';
  const error = errorBox('code-error');
  field.input.addEventListener('input', () => { flow.typed = field.input.value; error.hide(); field.input.removeAttribute('aria-invalid'); });
  const button = h('button', { type: 'submit', class: 'btn btn-primary btn-big btn-block' }, 'Unlock With Code');
  const form = h('form', { class: 'vault-main', novalidate: true },
    h('h1', { class: 'v-title' }, 'Use Recovery Code'),
    h('p', { class: 'v-lede' }, 'Type the 24-character code you saved. Dashes and spaces don’t matter. You’ll then set a new passphrase.'),
    field.el,
    error.el,
    h('div', { class: 'spacer' }),
    button,
    h('div', { class: 'vault-links' },
      h('button', { type: 'button', class: 'link ink', onclick: () => { flow.step = 'unlock'; renderVault(); } }, 'Use Passphrase Instead'),
      h('button', { type: 'button', class: 'link quiet', 'aria-haspopup': 'dialog', onclick: openForgotBoth }, 'Forgot Both? Start Fresh')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = field.input.value;
    const fail = (message) => { field.input.setAttribute('aria-invalid', 'true'); error.show(message); field.input.focus(); };
    if (!SenVault.looksLikeCode(text)) {
      const length = SenVault.cleanCode(text).length;
      return fail(length !== SenVault.CODE_LENGTH
        ? 'A recovery code has 24 letters and numbers. This one has ' + length + '.'
        : 'This code has a character that’s never in a recovery code. Check each group of 4.');
    }
    button.disabled = true;
    button.textContent = 'Checking…';
    try {
      const opened = await SenVault.openWithCode(state.keys, text);
      flow.raw = opened.raw;
      flow.step = 'new-pass';
      renderVault();
    } catch (err) {
      button.disabled = false;
      button.textContent = 'Unlock With Code';
      fail(err instanceof SenVault.WrongSecretError ? 'This code doesn’t match. Check each group of 4 against your saved copy.' : 'Something went wrong: ' + err.message);
    }
  });
  return [vaultTop(() => { flow.step = 'unlock'; renderVault(); }), form];
}

/** After the recovery code: choose a new passphrase. */
function renderNewPassStep() {
  const flow = state.flow;
  const pair = passphrasePair({ newLabel: 'New Passphrase', confirmLabel: 'Confirm New Passphrase', buttonLabel: 'Save New Passphrase' });
  const form = h('form', { class: 'vault-main', novalidate: true },
    h('h1', { class: 'v-title' }, 'Choose a New Passphrase'),
    h('p', { class: 'v-lede' }, 'Code accepted. Your recovery code keeps working afterwards.'),
    pair.els,
    rememberSwitch(),
    h('div', { class: 'spacer' }),
    pair.button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    pair.run(async (passphrase) => {
      const box = await SenVault.withNewPassphrase(state.keys, flow.raw, passphrase);
      await callApi('setKeys', { box, replace: true });
      state.keys = box;
      const key = await SenVault.importDataKey(flow.raw, false);
      state.vault = { key, keyId: SenVault.boxKeyId(box), raw: flow.raw };
      await applyRemember(flow.raw, state.vault.keyId);
      saveCache();
      await afterUnlock();
      showToast('New passphrase saved. If someone may have seen your recovery code, make a new one in Settings.');
    });
  });
  return [vaultTop(() => { flow.step = 'unlock-code'; renderVault(); }), form];
}

/**
 * "Forgot Both?": nothing can bring the expenses back, so the only way on is
 * to erase them and set up a new passphrase. Only after typing ERASE.
 */
function openForgotBoth() {
  const rows = (state.storedRows || []).filter((r) => !isCategoryRow(r));
  openTypeToConfirm({
    title: 'Forgot Both?',
    message: 'Your ' + plural(rows.length, 'expense is', 'expenses are') + ' locked with them, so no one can open them, not even the developer. You can erase them and set up a new passphrase on this phone.',
    keep: 'Your Google sign-in, your name and settings, and any statements you downloaded.',
    word: 'ERASE',
    actionLabel: 'Erase and Start Fresh',
    cancelLabel: 'Keep Trying',
    stacked: true,
    action: async () => {
      await callApi('deleteMyData');
      await SenVault.forget(state.user.email);
      localStorage.removeItem(CACHE_PREFIX + state.user.email);
      localStorage.removeItem(PENDING_DELETE_PREFIX + state.user.email);
      Object.assign(state, { keys: null, vault: null, storedRows: null, legacyRows: [], expenses: [], pendingDelete: null });
      resetCategories();
      closeSheet();
      state.flow = { kind: 'setup', step: 'create' };
      showVault();
    },
  });
}

// ---------------------------------------------------------------------------
// Settings: Change Passphrase and New Recovery Code
// ---------------------------------------------------------------------------

/**
 * Change Passphrase: the current one (to open the key box), then the new one
 * twice. The key itself doesn't change, so nothing needs re-encrypting.
 */
function openChangePassphraseSheet() {
  const current = secretField({ id: 'pass-current', label: 'Current Passphrase', autocomplete: 'current-password', errorId: 'pass-error' });
  const pair = passphrasePair({ newLabel: 'New Passphrase', confirmLabel: 'Confirm New Passphrase', buttonLabel: 'Save' });
  pair.button.className = 'btn btn-primary';
  const currentError = errorBox('current-error');
  current.input.addEventListener('input', () => { currentError.hide(); current.input.removeAttribute('aria-invalid'); });
  const form = h('form', { class: 'sheet-body', novalidate: true },
    sheetHead('Change Passphrase', 'Unlocks and encrypts your data. At least 12 characters.'),
    current.el, currentError.el, pair.els,
    h('div', { class: 'sheet-actions' }, h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'), pair.button));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    pair.run(async (passphrase) => {
      let opened;
      try {
        opened = await SenVault.openWithPassphrase(state.keys, current.input.value);
      } catch (err) {
        if (!(err instanceof SenVault.WrongSecretError)) throw err;
        current.input.setAttribute('aria-invalid', 'true');
        currentError.show('That isn’t your current passphrase. Check for typos.');
        current.input.focus();
        throw Object.assign(new Error('Current passphrase not right.'), { quiet: true });
      }
      const box = await SenVault.withNewPassphrase(state.keys, opened.raw, passphrase);
      await callApi('setKeys', { box, replace: true });
      state.keys = box;
      state.vault.raw = opened.raw;
      saveCache();
      closeSheet();
      showToast('Passphrase changed. Use the new one from now on.');
    });
  });
  setSheetContent({ kind: 'dialog' }, form);
  openSheet();
  current.input.focus();
}

/**
 * New Recovery Code: a new code replaces the old one when Done is pressed.
 * Asks for the passphrase first unless it was typed in this session.
 */
function startNewRecoveryCode() {
  if (state.vault.raw) return showNewCodeSheet(state.vault.raw);
  const field = secretField({ id: 'pass-current', label: 'Passphrase', autocomplete: 'current-password', errorId: 'current-error' });
  const error = errorBox('current-error');
  const button = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Continue');
  const form = h('form', { class: 'sheet-body', novalidate: true },
    sheetHead('Type Your Passphrase', 'To make a new recovery code, first type your passphrase.'),
    field.el, error.el,
    h('div', { class: 'sheet-actions' }, h('button', { type: 'button', class: 'btn btn-outline', onclick: closeSheet }, 'Cancel'), button));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    try {
      const opened = await SenVault.openWithPassphrase(state.keys, field.input.value);
      state.vault.raw = opened.raw;
      showNewCodeSheet(opened.raw);
    } catch (err) {
      button.disabled = false;
      field.input.setAttribute('aria-invalid', 'true');
      error.show(err instanceof SenVault.WrongSecretError ? 'That passphrase isn’t right. Check for typos.' : 'Something went wrong: ' + err.message);
      field.input.focus();
    }
  });
  setSheetContent({ kind: 'dialog' }, form);
  openSheet();
  field.input.focus();
}

/** Shows a new code; Done saves it (and the old code stops working). */
function showNewCodeSheet(raw) {
  const code = SenVault.makeRecoveryCode();
  const savers = codeSavers(code);
  savers.copy.textContent = 'Copy Code';
  const error = errorBox('newcode-error');
  const done = h('button', { type: 'button', class: 'btn btn-primary' }, 'Done');
  done.addEventListener('click', async () => {
    done.disabled = true;
    done.textContent = 'Saving…';
    error.hide();
    try {
      const box = await SenVault.withNewCode(state.keys, raw, code);
      await callApi('setKeys', { box, replace: true });
      state.keys = box;
      saveCache();
      closeSheet();
      showToast('New recovery code saved. The old one no longer works.');
    } catch (err) {
      done.disabled = false;
      done.textContent = 'Try Again';
      error.show(failureWords(err, 'Your old code still works.'));
    }
  });
  fillSheet({ kind: 'dialog', role: 'alertdialog' },
    sheetHead('New Recovery Code', 'Write this down and keep it safe. It’s the only way back in if you forget your passphrase. Your old code stops working when you press Done.'),
    h('p', { class: 'code-big', 'aria-label': 'Recovery code: ' + SenVault.codeGroups(code).map((g) => g.split('').join(' ')).join(', ') }, SenVault.codeGroups(code).join('-')),
    savers.status,
    error.el,
    h('div', { class: 'sheet-actions' }, savers.copy, done));
  openSheet();
}

/** Puts a ready-made element (a form) in the pop-up, keeping the grip. */
function setSheetContent(opts, body) {
  const sheet = $('sheet');
  sheet.classList.toggle('is-dialog', opts.kind === 'dialog');
  if (opts.role) sheet.setAttribute('role', opts.role); else sheet.removeAttribute('role');
  setChildren(sheet, h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }), body);
}
