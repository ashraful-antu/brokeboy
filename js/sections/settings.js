// Settings: Google Drive, security, look, money, notifications, data.
import { state, commit, replaceAll, saveNow, uid, sortTxns, category, account } from '../store.js';
import { money, num, todayISO, digits } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, openSheet, toast, vibrate } from '../ui.js';
import * as drive from '../drive.js';
import { isLockEnabled, setupPinSheet, enableBio, disableLock, bioAvailable, lockSettings } from '../lock.js';
import { checkPin } from '../crypto.js';
import { applyTheme } from '../theme.js';

const VERSION = '1.0.0';

function row(label, value, attrs = '', cls = '') { return `<button class="row set-row ${cls}" ${attrs}><span>${label}</span><span class="muted">${value} ${icon('chevron', 16)}</span></button>`; }
function link(label, value, href) { return `<a class="row set-row" href="${href}"><span>${label}</span><span class="muted">${value} ${icon('chevron', 16)}</span></a>`; }
function tog(label, name, on, sub = '', disabled = false) { return `<label class="row toggle-row ${disabled ? 'dis' : ''}"><span class="stack-tight"><span>${label}</span>${sub ? `<span class="small muted">${sub}</span>` : ''}</span><input type="checkbox" class="toggle" name="${name}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`; }
function ago(iso) {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function render(root) {
  const s = state.data.settings;
  const dr = drive.driveSettings();
  const ls = lockSettings();
  const lockOn = isLockEnabled();
  const cid = drive.clientId();
  const st = drive.sync;
  const archived = state.data.accounts.filter((a) => a.archived).length;
  const custom = state.data.categories.filter((c) => c.custom).length;
  const statusLine = !dr.connected ? '' : st.status === 'syncing' ? 'Syncing…' : st.status === 'error' ? `<span class="red">${esc(st.message)}</span>` : st.status === 'signin' ? `<span class="amber">${esc(st.message || 'Tap Sync now to sign in again')}</span>` : `<span class="green">Synced ${ago(dr.lastSync)}</span>`;

  root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/summary">${icon('back', 18)} Summary</a></header>
    <h1 class="title">Settings</h1>

    <h2 class="section-label">GOOGLE DRIVE</h2>
    <section class="card pad">
      ${!cid ? `<p class="small muted">To sync with your Google Drive, BrokeBoy needs a Google Client ID for your site. It’s a one-time setup.</p>
        <label class="field"><span class="field-label">Google Client ID</span><input class="input" name="clientId" placeholder="123456-abc.apps.googleusercontent.com" autocomplete="off" spellcheck="false"></label>
        <div class="btn-row"><button class="btn soft" data-act="howto">How do I get this?</button><button class="btn primary" data-act="saveid">Save</button></div>`
      : !dr.connected ? `<p class="small muted">Keep a copy of everything in your own Google Drive, so it survives a lost phone and works on any device.</p>
        <button class="btn primary wide" data-act="connect">${icon('doc', 18)} Sign in with Google</button>
        <button class="link-btn" data-act="editid">Change Client ID</button>`
      : `<div class="bc-top"><span class="stack-tight"><span class="strong">${esc(dr.email || 'Connected')}</span><span class="small">${statusLine}</span></span><button class="link-btn" data-act="signout">Sign out</button></div>
        <div class="btn-row"><button class="btn primary" data-act="sync">${icon('repeat', 16)} Sync now</button><button class="btn soft" data-act="restore">Restore from Drive</button></div>
        <span class="small muted">File: My Drive › BrokeBoy › brokeboy-data.json</span>`}
    </section>
    ${dr.connected ? `<div class="card list">${tog('Encrypt my Drive file', 'encrypt', !!dr.encrypt, lockOn ? 'Locked with your app PIN. If you forget the PIN, the Drive copy can’t be opened.' : 'Turn on the app lock (PIN) first.', !lockOn)}</div>` : ''}

    <h2 class="section-label">SECURITY</h2>
    <div class="card list">
      ${tog('App lock (PIN)', 'lock', lockOn)}
      ${lockOn ? row('Change PIN', '', 'data-act="pin"') : ''}
      ${lockOn ? `<span data-bio-slot></span>` : ''}
      ${lockOn ? `<label class="row set-row"><span>Lock after</span><select class="mini-select" name="after">${[[0, 'Immediately'], [1, '1 minute'], [5, '5 minutes'], [15, '15 minutes']].map(([v, l]) => `<option value="${v}" ${(ls.after ?? 1) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${tog('Hide amounts when opening', 'hideOnOpen', !!s.hideOnOpen, 'Tap the eye on Summary to show them')}
    </div>

    <h2 class="section-label">LOOK</h2>
    <div class="card list">
      ${row('Your name', esc(s.name || 'Add'), 'data-act="name"')}
      <label class="row set-row"><span>Theme</span><select class="mini-select" name="theme">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'Same as phone']].map(([v, l]) => `<option value="${v}" ${(s.theme || 'dark') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="row set-row"><span>Number style</span><select class="mini-select" name="numberStyle"><option value="lakh" ${s.numberStyle !== 'intl' ? 'selected' : ''}>1,00,000 (lakh)</option><option value="intl" ${s.numberStyle === 'intl' ? 'selected' : ''}>100,000</option></select></label>
      <label class="row set-row"><span>Digits</span><select class="mini-select" name="digits"><option value="en" ${s.digits !== 'bn' ? 'selected' : ''}>123</option><option value="bn" ${s.digits === 'bn' ? 'selected' : ''}>১২৩ (Bangla)</option></select></label>
      ${tog('BrokeBoy jokes & tips', 'jokes', s.jokes !== false)}
    </div>

    <h2 class="section-label">MONEY</h2>
    <div class="card list">
      ${link('Budgets', s.monthlyBudget ? money(s.monthlyBudget) : 'Not set', '#/budgets')}
      ${link('Recurring entries', `${state.data.recurring.filter((r) => r.active).length} active`, '#/recurring')}
      ${link('Savings goals', `${state.data.goals.length}`, '#/goals')}
      ${row('Categories', `${state.data.categories.filter((c) => c.kind === 'expense' && !c.hidden && !c.system).length} expense · ${state.data.categories.filter((c) => c.kind === 'income' && !c.hidden).length} income`, 'data-act="cats"')}
      ${row('Quick-add buttons', `${state.data.favourites.length}`, 'data-act="favs"')}
      ${link('Archived accounts', `${archived}`, '#/accounts')}
    </div>

    <h2 class="section-label">REMINDERS</h2>
    <div class="card list">
      ${tog('Budget warnings', 'warn80', s.warn80 !== false, 'At 80% and when over budget')}
      ${tog('Bills & recurring', 'remindRecurring', s.remindRecurring !== false, 'The day before each one')}
      ${tog('Tuition payment due', 'remindTuition', s.remindTuition !== false)}
      ${tog('Loan due dates', 'remindLoans', s.remindLoans !== false)}
      ${'Notification' in window ? tog('Also as phone notifications', 'notify', !!s.notify, 'Shown when you open BrokeBoy. Works best when installed to your home screen.') : ''}
    </div>

    <h2 class="section-label">DATA</h2>
    <div class="card list">
      ${row('Export backup file', '', 'data-act="export"')}
      ${row('Export to Excel / CSV', '', 'data-act="csv"')}
      <label class="row set-row"><span>Import backup file</span><span class="muted">${icon('chevron', 16)}</span><input type="file" accept="application/json,.json" name="import" hidden></label>
      ${row('<span class="red">Reset all data</span>', '', 'data-act="reset"')}
    </div>
    <div class="card list">
      ${window.__bbInstall ? row('Install BrokeBoy on this phone', '', 'data-act="install"') : ''}
      <div class="row static"><span class="muted">BrokeBoy</span><span class="muted">v${VERSION} · ${digits(state.data.transactions.length)} entries</span></div>
    </div>
    <div class="bottom-space"></div>`;

  if (lockOn) bioAvailable().then((ok) => {
    const slot = root.querySelector('[data-bio-slot]');
    if (slot && ok) { slot.outerHTML = tog('Unlock with fingerprint', 'bio', !!ls.bio); root.querySelector('[name=bio]').onchange = onBio; }
    else slot?.remove();
  });

  async function onBio(e) {
    if (e.target.checked) { const ok = await enableBio(); if (!ok) { e.target.checked = false; toast('Fingerprint isn’t available here. Your PIN still works.'); } else toast('Fingerprint unlock is on'); }
    else commit((d) => { d.settings.lock = { ...d.settings.lock, bio: null }; });
  }

  const on = (name, fn) => { const el = root.querySelector(`[name=${name}]`); if (el) el.onchange = fn; };
  on('lock', async (e) => {
    if (e.target.checked) { const p = await setupPinSheet(); if (!p) e.target.checked = false; }
    else {
      const ok = await askPin('Enter your PIN to turn off the lock');
      if (!ok) { e.target.checked = true; return; }
      if (dr.encrypt) commit((d) => { d.settings.drive = { ...d.settings.drive, encrypt: false }; });
      disableLock(); toast('App lock is off');
    }
  });
  on('after', (e) => commit((d) => { d.settings.lock = { ...d.settings.lock, after: Number(e.target.value) }; }));
  on('hideOnOpen', (e) => commit((d) => { d.settings.hideOnOpen = e.target.checked; }));
  on('theme', (e) => { commit((d) => { d.settings.theme = e.target.value; }); applyTheme(); });
  on('numberStyle', (e) => commit((d) => { d.settings.numberStyle = e.target.value; }));
  on('digits', (e) => commit((d) => { d.settings.digits = e.target.value; }));
  on('jokes', (e) => commit((d) => { d.settings.jokes = e.target.checked; }));
  on('warn80', (e) => commit((d) => { d.settings.warn80 = e.target.checked; d.settings.warn100 = e.target.checked; }));
  on('remindRecurring', (e) => commit((d) => { d.settings.remindRecurring = e.target.checked; }));
  on('remindTuition', (e) => commit((d) => { d.settings.remindTuition = e.target.checked; }));
  on('remindLoans', (e) => commit((d) => { d.settings.remindLoans = e.target.checked; }));
  on('notify', async (e) => {
    if (e.target.checked) {
      let perm = Notification.permission;
      if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (er) { perm = 'denied'; } }
      if (perm !== 'granted') { e.target.checked = false; toast('Notifications are blocked for this site in your browser settings'); return; }
    }
    commit((d) => { d.settings.notify = e.target.checked; });
  });
  on('encrypt', async (e) => {
    if (e.target.checked) {
      const pin = await askPin('Enter your PIN to encrypt the Drive copy', true);
      if (!pin) { e.target.checked = false; return; }
      await drive.setKeyFromPin(pin);
      commit((d) => { d.settings.drive = { ...d.settings.drive, encrypt: true }; });
      toast('Drive copy will be encrypted');
    } else commit((d) => { d.settings.drive = { ...d.settings.drive, encrypt: false }; });
    drive.syncNow({ interactive: true }).catch((er) => toast(er.message));
  });
  on('import', (e) => importBackup(e.target.files[0]));

  root.onclick = async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    try {
      if (act === 'saveid') {
        const v = root.querySelector('[name=clientId]').value.trim();
        if (!/\.apps\.googleusercontent\.com$/.test(v)) { toast('That doesn’t look like a Client ID. It ends in .apps.googleusercontent.com'); return; }
        commit((d) => { d.settings.drive = { ...(d.settings.drive || {}), clientId: v }; }); toast('Client ID saved. Now sign in with Google.');
      } else if (act === 'editid') commit((d) => { d.settings.drive = { ...(d.settings.drive || {}), clientId: '' }; });
      else if (act === 'howto') howTo();
      else if (act === 'connect') { await drive.connect(); toast('Connected to Google Drive'); }
      else if (act === 'sync') { const ok = await drive.syncNow({ interactive: true }); if (ok) toast('Synced with Google Drive'); }
      else if (act === 'restore') { const ok = await drive.restoreFromDrive(); if (ok) toast('Drive copy merged in'); }
      else if (act === 'signout') { drive.disconnect(); toast('Signed out. Your data stays on this phone.'); }
      else if (act === 'pin') setupPinSheet({ change: true });
      else if (act === 'name') editName();
      else if (act === 'cats') manageCategories();
      else if (act === 'favs') manageFavs();
      else if (act === 'export') exportBackup();
      else if (act === 'csv') exportCSV();
      else if (act === 'reset') resetAll();
      else if (act === 'install') { window.__bbInstall.prompt(); window.__bbInstall = null; }
    } catch (err) { toast(err.message || 'Something went wrong'); render(root); }
  };
}

// Ask for the PIN; resolves to the PIN (if correct) or null.
export function askPin(message, returnPin = false) {
  return new Promise((resolve) => {
    const sh = openSheet({ title: 'Enter PIN', body: `<form class="stack" novalidate><p class="muted small">${esc(message)}</p>
      <input class="input pin-input" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password" autofocus aria-label="PIN">
      <p class="form-error" role="alert" hidden></p><button class="btn primary wide" type="submit">OK</button></form>` });
    let done = false;
    const f = sh.el.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const ok = await checkPin(f.pin.value, lockSettings().pin);
      if (!ok) { const er = sh.el.querySelector('.form-error'); er.textContent = 'Wrong PIN.'; er.hidden = false; vibrate(40); f.pin.value = ''; return; }
      done = true; sh.close(); resolve(returnPin ? f.pin.value : true);
    };
    sh.el.closest('.sheet-wrap').addEventListener('click', (e) => { if (e.target.closest('[data-close]') && !done) resolve(null); });
  });
}

function howTo() {
  openSheet({
    title: 'Set up Google sign-in',
    body: `<ol class="howto">
      <li>On a computer, open <b>console.cloud.google.com</b> and create a project called <b>BrokeBoy</b>.</li>
      <li>Go to <b>APIs &amp; Services › Library</b>, search <b>Google Drive API</b> and click <b>Enable</b>.</li>
      <li>Go to <b>OAuth consent screen</b> (also called Google Auth Platform). Choose <b>External</b>, fill in the app name and your email, and keep it in <b>Testing</b>. Under <b>Test users</b>, add your own Gmail.</li>
      <li>Go to <b>Credentials › Create credentials › OAuth client ID</b>. Type: <b>Web application</b>.</li>
      <li>Under <b>Authorized JavaScript origins</b>, add your site’s address exactly, e.g. <b>https://brokeboy-yourname.netlify.app</b> (no slash at the end).</li>
      <li>Click <b>Create</b>, copy the <b>Client ID</b> (it ends in .apps.googleusercontent.com) and paste it here.</li>
    </ol>
    <p class="small muted">The Client ID isn’t a password, it’s safe to paste. While the app is in Testing mode, Google may ask you to sign in again about once a week.</p>
    <p class="small muted">This site’s address: <b>${esc(location.origin)}</b></p>`,
  });
}

function editName() {
  const sh = openSheet({ title: 'Your name', body: `<form class="stack"><input class="input" name="n" value="${esc(state.data.settings.name || '')}" maxlength="30" autofocus placeholder="Rafi"><button class="btn primary wide">Save</button></form>` });
  sh.el.querySelector('form').onsubmit = (e) => { e.preventDefault(); commit((d) => { d.settings.name = e.target.n.value.trim(); }); sh.close(); };
}

function manageCategories() {
  const paint = (sh) => {
    const cats = state.data.categories.filter((c) => !c.system);
    const used = new Set(state.data.transactions.map((t) => t.categoryId));
    const block = (kind) => cats.filter((c) => c.kind === kind).map((c) => `<div class="row static ${c.hidden ? 'dimrow' : ''}"><span class="row-main">${iconBox(c.icon, c.color, 34)}<span class="row-title">${esc(c.name)}</span></span>
      <span class="row-acts"><button class="link-btn" data-ren="${esc(c.id)}">Rename</button>${c.custom && !used.has(c.id) ? `<button class="link-btn red" data-del="${esc(c.id)}">Delete</button>` : `<button class="link-btn" data-hide="${esc(c.id)}">${c.hidden ? 'Show' : 'Hide'}</button>`}</span></div>`).join('');
    sh.setBody(`<p class="small muted">Hidden categories don’t show in the + form but keep their history. New categories can be added from the + form.</p>
      <h3 class="section-label">EXPENSES</h3><div class="card list">${block('expense')}</div><h3 class="section-label">INCOME</h3><div class="card list">${block('income')}</div>`);
  };
  const sh = openSheet({ title: 'Categories', body: '' });
  paint(sh);
  sh.el.onclick = (e) => {
    const r = e.target.closest('[data-ren]'), h = e.target.closest('[data-hide]'), d = e.target.closest('[data-del]');
    if (h) { commit((x) => { const c = x.categories.find((y) => y.id === h.dataset.hide); c.hidden = !c.hidden; }); paint(sh); }
    if (d) { commit((x) => { x.categories = x.categories.filter((y) => y.id !== d.dataset.del); }, { undo: 'delete cat' }); paint(sh); }
    if (r) {
      const c = category(r.dataset.ren);
      const row = r.closest('.row');
      row.innerHTML = `<input class="input" value="${esc(c.name)}" maxlength="24" aria-label="New name"><button class="btn primary" style="min-height:44px;padding:8px 14px">Save</button>`;
      const inp = row.querySelector('input'); inp.focus();
      row.querySelector('button').onclick = () => { const v = inp.value.trim(); if (v) commit((x) => { x.categories.find((y) => y.id === c.id).name = v; }); paint(sh); };
    }
  };
}

function manageFavs() {
  const paint = (sh) => sh.setBody(state.data.favourites.length ? `<div class="card list">${state.data.favourites.map((f) => `<div class="row static"><span class="row-text"><span class="row-title">${esc(f.label)}</span><span class="row-sub">${esc(category(f.categoryId)?.name || '')} · ${esc(account(f.accountId)?.name || '')}</span></span><span class="row-acts"><span class="amt">${money(f.amount)}</span><button class="link-btn red" data-rm="${esc(f.id)}">Remove</button></span></div>`).join('')}</div>`
    : '<p class="muted">No quick-add buttons yet. In the + form, tick “Save as a quick-add button”.</p>');
  const sh = openSheet({ title: 'Quick-add buttons', body: '' });
  paint(sh);
  sh.el.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { commit((d) => { d.favourites = d.favourites.filter((x) => x.id !== b.dataset.rm); }); paint(sh); } };
}

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportBackup() {
  const copy = JSON.parse(JSON.stringify(state.data));
  delete copy.settings.lock; delete copy.settings.drive;
  download(`BrokeBoy backup ${todayISO()}.json`, new Blob([JSON.stringify({ brokeboyBackup: 1, exportedAt: new Date().toISOString(), data: copy }, null, 1)], { type: 'application/json' }));
  toast('Backup file saved. Keep it somewhere safe.');
}
function exportCSV() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const kindLabel = { expense: 'Expense', income: 'Income', transfer: 'Transfer', lend_out: 'Lent', lend_back: 'Repaid to you', borrow_in: 'Borrowed', borrow_back: 'You repaid' };
  const rows = [['Date', 'Type', 'Amount (BDT)', 'Category', 'Account', 'To account', 'Note', 'Tags']];
  for (const t of sortTxns(state.data.transactions).reverse()) {
    rows.push([t.date, kindLabel[t.kind] || t.kind, (t.amount / 100).toFixed(2), category(t.categoryId)?.name || '', account(t.accountId)?.name || '', account(t.toAccountId)?.name || '', t.note || '', (t.tags || []).map((x) => '#' + x).join(' ')]);
  }
  download(`BrokeBoy transactions ${todayISO()}.csv`, new Blob(['\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  toast('CSV saved. It opens in Excel or Google Sheets.');
}
async function importBackup(file) {
  if (!file) return;
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch (e) { toast('That file isn’t a BrokeBoy backup'); return; }
  const data = parsed.brokeboyBackup ? parsed.data : parsed;
  if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.transactions)) { toast('That file isn’t a BrokeBoy backup'); return; }
  const sh = openSheet({
    title: 'Import backup?',
    body: `<p class="muted">The file has ${data.accounts.length} accounts and ${data.transactions.length} entries${parsed.exportedAt ? `, saved ${new Date(parsed.exportedAt).toLocaleDateString('en-GB')}` : ''}.</p>
      <button class="btn primary wide" data-i="merge">Add it to what’s here</button>
      <button class="btn soft wide" data-i="replace">Replace everything on this phone</button>`,
  });
  sh.el.onclick = async (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const keep = { lock: state.data.settings.lock, drive: state.data.settings.drive };
    let next;
    if (b.dataset.i === 'replace') next = { ...data, settings: { ...data.settings, ...keep } };
    else next = drive.merge3(null, state.data, data);
    const snapshot = JSON.stringify(state.data);
    replaceAll(next);
    state.lastUndo = { label: 'import', snapshot };
    sh.close();
    toast('Backup imported', { undo: true });
  };
}
function resetAll() {
  const sh = openSheet({
    title: 'Reset all data?',
    body: `<p class="muted">This deletes every account, entry, student and loan on this phone. ${drive.isConnected() ? 'Your Google Drive copy is not touched, but the next sync would empty it too, so you’ll be signed out first.' : ''}</p>
      <label class="field"><span class="field-label">Type RESET to confirm</span><input class="input" name="c" autocomplete="off" autocapitalize="characters"></label>
      <button class="btn ghost red wide" data-r>Delete everything</button>`,
  });
  sh.el.querySelector('[data-r]').onclick = () => {
    if (sh.el.querySelector('[name=c]').value.trim().toUpperCase() !== 'RESET') { toast('Type RESET to confirm'); return; }
    if (drive.isConnected()) drive.disconnect();
    try { localStorage.removeItem('brokeboy.data.v1'); localStorage.removeItem('brokeboy.base.v1'); } catch (e) { /* ignore */ }
    location.hash = '#/summary';
    location.reload();
  };
}
