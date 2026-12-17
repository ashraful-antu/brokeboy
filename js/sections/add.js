// The + button: add or edit an expense or income.
import { state, commit, uid, activeAccounts, account, category, categoriesByUse, nextMonthly, balanceOf, isCredit } from '../store.js';
import { money, num, parseMoney, todayISO, parseISO } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, openSheet, toast, vibrate } from '../ui.js';
import { parseQuick } from '../parse.js';
import { putFile, getFile, compressImage } from '../files.js';
import { openTransfer, openAccountForm } from './accounts.js';
import { periodFor, categoryBudgets } from '../stats.js';

const CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'AED', 'MYR', 'SGD', 'THB', 'CAD', 'AUD'];
const ICON_CHOICES = ['food', 'cart', 'bus', 'home', 'bolt', 'wifi', 'bag', 'heart', 'book', 'fun', 'users', 'gift', 'cap', 'coin', 'doc', 'phone', 'card', 'target'];
const NEW_CAT_COLORS = ['#5EEAD4', '#FDBA74', '#93C5FD', '#F9A8D4', '#BEF264', '#C4B5FD', '#FCD34D', '#67E8F9'];

const TITLE = { expense: 'Add expense', income: 'Add income' };

export function openAdd({ editId = null, kind = 'expense', preset = null } = {}) {
  const accts = activeAccounts();
  const existing = editId ? state.data.transactions.find((t) => t.id === editId) : null;

  if (existing && existing.kind !== 'expense' && existing.kind !== 'income') return openOtherKind(existing);

  if (!accts.length && !existing) {
    const s = openSheet({
      title: 'Add an account first',
      body: `<p class="muted">BrokeBoy needs to know where money comes from: cash, bKash, a bank… You can add more later.</p>
        <button class="btn primary wide" data-act="cash">${icon('wallet', 18)} Start with a Cash wallet</button>
        <button class="btn soft wide" data-act="acct">Add a different account</button>`,
    });
    s.el.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'cash') {
        commit((d) => d.accounts.push({ id: uid('acc'), type: 'cash', name: 'Wallet', nickname: '', last4: '', opening: 0, cardKind: null, limit: 0, dueDay: null, feePct: null, color: '#C6F432', archived: false, createdAt: new Date().toISOString() }));
        s.close(); setTimeout(() => openAdd({ kind }), 200);
      } else { s.close(); setTimeout(() => openAccountForm(), 200); }
    };
    return;
  }

  const lastAcct = state.data.settings.lastAccountId && account(state.data.settings.lastAccountId) && !account(state.data.settings.lastAccountId).archived ? state.data.settings.lastAccountId : accts.find((a) => a.type === 'cash')?.id || accts[0]?.id;
  const f = existing ? {
    kind: existing.kind, amountText: existing.meta?.fx ? String(existing.meta.fx.amount / 100) : String(existing.amount / 100),
    currency: existing.meta?.fx?.currency || 'BDT', rate: existing.meta?.fx?.rate || '', categoryId: existing.categoryId,
    accountId: existing.accountId, date: existing.date, note: existing.note || '', tags: [...(existing.tags || [])],
    receiptId: existing.receiptId || null, newReceipt: null, panel: null, moreCats: false,
  } : {
    kind, amountText: '', currency: 'BDT', rate: '', categoryId: null, accountId: lastAcct, date: todayISO(), note: '', tags: [],
    receiptId: null, newReceipt: null, panel: null, moreCats: false, split: { names: '', theyOwe: '' }, repeat: false, fav: false,
  };
  const touched = new Set();
  if (preset) Object.assign(f, preset);

  const s = openSheet({ title: existing ? 'Edit ' + existing.kind : TITLE[f.kind], body: '', className: 'add-sheet' });
  s.setBody(`
    <form class="stack" novalidate>
      ${existing ? '' : `
      <div class="field"><span class="field-label">Type it like a message</span>
        <div class="quick"><input class="input" name="quick" placeholder="lunch 150 bkash" autocomplete="off" enterkeyhint="done" aria-describedby="quick-hint"><span class="quick-mic" title="Tip: use your keyboard’s mic to speak">${icon('mic', 18)}</span></div>
        <div class="chips parsed" data-parsed aria-live="polite"></div>
        <span class="field-hint" id="quick-hint">Tip: tap the mic on your keyboard and say “rickshaw sixty taka”.</span>
      </div>`}
      ${existing ? '' : `<div class="seg kind-seg" role="radiogroup" aria-label="Type">
        <button type="button" data-kind="expense" role="radio">Expense</button>
        <button type="button" data-kind="income" role="radio">Income</button>
        <button type="button" data-kind="transfer" role="radio">Transfer</button></div>`}
      <div class="amount-row">
        <button type="button" class="cur-btn" data-act="cur" aria-label="Currency">${esc(f.currency)} ${icon('down', 14)}</button>
        <input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${esc(f.amountText)}" aria-label="Amount" autocomplete="off">
      </div>
      <div class="cur-list chips" data-curlist hidden>${CURRENCIES.map((c) => `<button type="button" class="chip" data-cur="${c}">${c}</button>`).join('')}</div>
      <div class="fx" data-fx hidden></div>
      <div data-favs></div>
      <div class="field"><span class="field-label">Category</span><div class="cat-grid" data-cats></div></div>
      <div data-newcat hidden></div>
      <div class="grid2">
        <label class="field"><span class="field-label" data-acct-label>${f.kind === 'income' ? 'Received in' : 'Paid from'}</span>
          <select class="input" name="account">${accountOptions(f.accountId, existing)}</select></label>
        <label class="field"><span class="field-label">Date</span><input class="input" type="date" name="date" value="${esc(f.date)}" max="${addDaysISO(400)}"></label>
      </div>
      <label class="field"><span class="field-label">Note (optional)</span><input class="input" name="note" value="${esc(f.note)}" placeholder="${f.kind === 'income' ? 'e.g. December salary' : 'e.g. Kacchi with friends'}" autocomplete="off"></label>
      <div class="extras">
        <button type="button" class="extra" data-panel="tags">${icon('tag', 17)}<span>Tags</span></button>
        ${existing ? '' : `<button type="button" class="extra" data-panel="split" data-expense-only>${icon('split', 17)}<span>Split</span></button>`}
        <button type="button" class="extra" data-panel="receipt">${icon('cam', 17)}<span>Receipt</span></button>
        ${existing ? '' : `<button type="button" class="extra" data-panel="repeat">${icon('repeat', 17)}<span>Repeat</span></button>`}
      </div>
      <div data-panelbox></div>
      ${existing ? '' : '<label class="toggle-row"><span>Save as a quick-add button</span><input type="checkbox" class="toggle" name="fav"></label>'}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit" data-save>Save</button>
      ${existing ? `<button type="button" class="btn ghost red wide" data-act="delete">${icon('trash', 16)} Delete</button>` : ''}
    </form>`);

  const el = s.el;
  const form = el.querySelector('form');
  const $ = (sel) => el.querySelector(sel);

  // ---- painting helpers ----
  function paintKind() {
    el.querySelectorAll('[data-kind]').forEach((b) => { const on = b.dataset.kind === f.kind; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    el.querySelector('.sheet-head h2').textContent = existing ? 'Edit ' + f.kind : TITLE[f.kind];
    $('[data-acct-label]').textContent = f.kind === 'income' ? 'Received in' : 'Paid from';
    $('[data-save]').textContent = existing ? 'Save changes' : f.kind === 'income' ? 'Save income' : 'Save expense';
    el.querySelectorAll('[data-expense-only]').forEach((b) => { b.hidden = f.kind !== 'expense'; });
    if (f.kind !== 'expense' && f.panel === 'split') f.panel = null;
    form.note.placeholder = f.kind === 'income' ? 'e.g. December salary' : 'e.g. Kacchi with friends';
  }
  function paintCats() {
    const list = categoriesByUse(f.kind);
    if (f.categoryId && !list.some((c) => c.id === f.categoryId)) {
      const c = category(f.categoryId);
      if (c && c.kind === f.kind) list.unshift(c);
    }
    const shown = f.moreCats ? list : list.slice(0, 8);
    if (!f.moreCats && f.categoryId && !shown.some((c) => c.id === f.categoryId)) { shown.pop(); shown.unshift(category(f.categoryId)); }
    $('[data-cats]').innerHTML = shown.map((c) => `
      <button type="button" class="cat ${c.id === f.categoryId ? 'sel' : ''}" data-cat="${esc(c.id)}" aria-pressed="${c.id === f.categoryId}">
        ${iconBox(c.icon, c.color, 44)}<span>${esc(c.name.replace('Mobile & Internet', 'Internet'))}</span></button>`).join('')
      + (list.length > 8 ? `<button type="button" class="cat more" data-act="morecats">${iconBox(f.moreCats ? 'back' : 'dots', '#9AA0AA', 44)}<span>${f.moreCats ? 'Fewer' : `All ${list.length}`}</span></button>` : '')
      + `<button type="button" class="cat more" data-act="newcat">${iconBox('plus', '#9AA0AA', 44)}<span>New</span></button>`;
  }
  function paintFavs() {
    const favs = state.data.favourites.filter((x) => x.kind === f.kind);
    $('[data-favs]').innerHTML = favs.length && !existing ? `<div class="field"><span class="field-label">Quick add</span><div class="chips fav-row">${favs.map((x) => `
      <button type="button" class="chip fav" data-fav="${esc(x.id)}">${esc(x.label)} <span class="amt">${num(x.amount)}</span></button>`).join('')}
      <button type="button" class="chip ghost-chip" data-act="editfavs" aria-label="Remove quick-add buttons">${icon('edit', 14)}</button></div></div>` : '';
  }
  function paintFx() {
    const box = $('[data-fx]');
    if (f.currency === 'BDT') { box.hidden = true; return; }
    const saved = state.data.settings.fxRates?.[f.currency];
    if (!f.rate && saved) f.rate = String(saved);
    const orig = parseMoney(form.amount.value);
    const rate = Number(String(f.rate).replace(',', '.'));
    const bdt = !isNaN(orig) && rate > 0 ? Math.round(orig * rate) : null;
    box.hidden = false;
    box.innerHTML = `<label class="fx-row">1 ${esc(f.currency)} = <input class="input fx-rate" name="rate" inputmode="decimal" value="${esc(f.rate)}" placeholder="rate"> ৳</label>
      <span class="small muted">${bdt !== null ? `Saved as <span class="amt">${money(bdt)}</span>` : 'Enter today’s rate to convert to taka.'}</span>`;
    box.querySelector('[name=rate]').oninput = (e) => { f.rate = e.target.value; const r = Number(f.rate.replace(',', '.')); const o = parseMoney(form.amount.value); box.querySelector('.small').innerHTML = (!isNaN(o) && r > 0) ? `Saved as <span class="amt">${money(Math.round(o * r))}</span>` : 'Enter today’s rate to convert to taka.'; };
  }
  function paintPanel() {
    el.querySelectorAll('[data-panel]').forEach((b) => b.classList.toggle('on', b.dataset.panel === f.panel || (b.dataset.panel === 'tags' && f.tags.length) || (b.dataset.panel === 'receipt' && (f.receiptId || f.newReceipt)) || (b.dataset.panel === 'repeat' && f.repeat) || (b.dataset.panel === 'split' && f.split?.names)));
    const box = $('[data-panelbox]');
    if (!f.panel) { box.innerHTML = ''; return; }
    if (f.panel === 'tags') {
      box.innerHTML = `<div class="panel"><label class="field"><span class="field-label">Tags (separate with spaces)</span>
        <input class="input" name="tags" value="${esc(f.tags.map((t) => '#' + t).join(' '))}" placeholder="#eid #friday" autocomplete="off"></label>
        <span class="field-hint">Tags let you track one event across categories, like a trip or Eid.</span></div>`;
      box.querySelector('[name=tags]').oninput = (e) => { f.tags = readTags(e.target.value); };
    } else if (f.panel === 'split') {
      box.innerHTML = `<div class="panel stack">
        <label class="field"><span class="field-label">Split with (names, separated by commas)</span>
          <input class="input" name="splitNames" value="${esc(f.split.names)}" placeholder="Sakib, Nabil" autocomplete="off"></label>
        <div data-splitinfo class="small muted"></div>
        <span class="field-hint">You pay the full amount. Your share counts as spending, and each person’s share is added to Lend &amp; borrow as money they owe you.</span></div>`;
      const upd = () => {
        f.split.names = box.querySelector('[name=splitNames]').value;
        const names = splitNames(f.split.names);
        const total = parseMoney(form.amount.value);
        const info = box.querySelector('[data-splitinfo]');
        if (!names.length || isNaN(total) || total <= 0) { info.textContent = names.length ? 'Enter the total amount above.' : ''; return; }
        const shares = equalShares(total, names.length + 1);
        info.innerHTML = `Split equally between ${names.length + 1}: you <span class="amt">${money(shares[0])}</span>, ${names.map((n, i) => `${esc(n)} <span class="amt">${money(shares[i + 1])}</span>`).join(', ')}`;
        paintPanelButtons();
      };
      box.querySelector('[name=splitNames]').oninput = upd;
      form.amount.addEventListener('input', upd);
      upd();
    } else if (f.panel === 'receipt') {
      box.innerHTML = `<div class="panel stack"><div class="receipt-row">
        <div class="receipt-thumb" data-thumb>${icon('cam', 22)}</div>
        <div class="stack-tight"><label class="btn soft"><input type="file" accept="image/*" capture="environment" name="receipt" hidden> ${f.receiptId || f.newReceipt ? 'Replace photo' : 'Take or choose photo'}</label>
        ${f.receiptId || f.newReceipt ? '<button type="button" class="link-btn red" data-act="rmreceipt">Remove photo</button>' : ''}</div></div>
        <span class="field-hint">Photos are kept on this phone. Google Drive backup comes with sync.</span></div>`;
      showThumb();
      box.querySelector('[name=receipt]').onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try { f.newReceipt = await compressImage(file); } catch (err) { f.newReceipt = file; }
        paintPanel();
      };
    } else if (f.panel === 'repeat') {
      const day = parseISO(form.date.value || todayISO()).getDate();
      box.innerHTML = `<div class="panel stack"><label class="toggle-row"><span>Repeat every month on day ${day}</span><input type="checkbox" class="toggle" name="repeat" ${f.repeat ? 'checked' : ''}></label>
        <span class="field-hint">BrokeBoy adds it automatically each month, like rent or an internet bill. Manage repeats in Insights → Recurring.</span></div>`;
      box.querySelector('[name=repeat]').onchange = (e) => { f.repeat = e.target.checked; paintPanelButtons(); };
    }
  }
  function paintPanelButtons() {
    el.querySelectorAll('[data-panel]').forEach((b) => b.classList.toggle('on', b.dataset.panel === f.panel || (b.dataset.panel === 'tags' && f.tags.length) || (b.dataset.panel === 'receipt' && (f.receiptId || f.newReceipt)) || (b.dataset.panel === 'repeat' && f.repeat) || (b.dataset.panel === 'split' && splitNames(f.split?.names || '').length)));
  }
  async function showThumb() {
    const t = $('[data-thumb]');
    if (!t) return;
    let blob = f.newReceipt;
    if (!blob && f.receiptId) { try { blob = await getFile(f.receiptId); } catch (e) { blob = null; } }
    if (blob) {
      const url = URL.createObjectURL(blob);
      t.innerHTML = `<img src="${url}" alt="Receipt photo">`;
    }
  }

  paintKind(); paintCats(); paintFavs(); paintFx(); paintPanel();

  // ---- quick text ----
  const quick = form.quick;
  if (quick) {
    quick.addEventListener('input', () => {
      const p = parseQuick(quick.value);
      const chips = [];
      if (p.kind && p.kind !== f.kind && p.kind === 'income') { f.kind = 'income'; f.categoryId = null; paintKind(); paintFavs(); }
      if (p.amount !== null && !touched.has('amount')) { form.amount.value = num(p.amount).replace(/,/g, ''); f.amountText = form.amount.value; chips.push(`<span class="chip on">${money(p.amount)}</span>`); paintFx(); }
      if (p.categoryId && !touched.has('cat')) { f.categoryId = p.categoryId; paintCats(); chips.unshift(`<span class="chip on">${esc(category(p.categoryId)?.name || '')}</span>`); }
      if (p.accountId && !touched.has('account')) { form.account.value = p.accountId; f.accountId = p.accountId; chips.push(`<span class="chip on">${esc(account(p.accountId).name)}</span>`); }
      if (p.date && !touched.has('date')) { form.date.value = p.date; chips.push(`<span class="chip on">${p.date === todayISO() ? 'Today' : 'Yesterday'}</span>`); }
      if (p.tags.length) { f.tags = Array.from(new Set([...p.tags])); chips.push(...p.tags.map((t) => `<span class="chip on">#${esc(t)}</span>`)); paintPanelButtons(); }
      if (!touched.has('note')) form.note.value = p.note;
      $('[data-parsed]').innerHTML = chips.join('');
    });
    quick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); } });
  }

  form.amount.addEventListener('input', () => { touched.add('amount'); paintFx(); });
  form.note.addEventListener('input', () => touched.add('note'));
  form.account.addEventListener('change', () => { touched.add('account'); f.accountId = form.account.value; });
  form.date.addEventListener('change', () => { touched.add('date'); if (f.panel === 'repeat') paintPanel(); });

  // ---- clicks ----
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    if (b.dataset.kind) {
      if (b.dataset.kind === 'transfer') { s.close(); setTimeout(() => openTransfer(), 200); return; }
      if (b.dataset.kind !== f.kind) { f.kind = b.dataset.kind; f.categoryId = null; f.moreCats = false; paintKind(); paintCats(); paintFavs(); paintPanel(); }
    } else if (b.dataset.cat) { f.categoryId = b.dataset.cat; touched.add('cat'); paintCats(); vibrate(6); }
    else if (b.dataset.act === 'morecats') { f.moreCats = !f.moreCats; paintCats(); }
    else if (b.dataset.act === 'newcat') openNewCat();
    else if (b.dataset.act === 'cur') { const l = $('[data-curlist]'); l.hidden = !l.hidden; }
    else if (b.dataset.cur) { f.currency = b.dataset.cur; f.rate = ''; $('[data-curlist]').hidden = true; $('[data-act=cur]').innerHTML = `${esc(f.currency)} ${icon('down', 14)}`; paintFx(); }
    else if (b.dataset.panel) { f.panel = f.panel === b.dataset.panel ? null : b.dataset.panel; paintPanel(); }
    else if (b.dataset.act === 'rmreceipt') { f.receiptId = null; f.newReceipt = null; paintPanel(); }
    else if (b.dataset.fav) applyFav(b.dataset.fav);
    else if (b.dataset.act === 'editfavs') manageFavs();
    else if (b.dataset.act === 'delete') {
      commit((d) => { d.transactions = d.transactions.filter((t) => t.id !== existing.id); }, { undo: 'delete' });
      s.close(); vibrate(); toast('Deleted', { undo: true });
    }
  });

  function applyFav(id) {
    const x = state.data.favourites.find((v) => v.id === id);
    if (!x) return;
    form.amount.value = String(x.amount / 100); touched.add('amount');
    if (x.categoryId) { f.categoryId = x.categoryId; paintCats(); }
    if (x.accountId && account(x.accountId) && !account(x.accountId).archived) { form.account.value = x.accountId; f.accountId = x.accountId; }
    form.note.value = x.note || ''; touched.add('note');
    vibrate(6);
    $('[data-save]').focus();
  }

  function manageFavs() {
    const box = $('[data-favs]');
    const favs = state.data.favourites.filter((x) => x.kind === f.kind);
    box.innerHTML = `<div class="field"><span class="field-label">Tap to remove a quick-add button</span><div class="chips">${favs.map((x) => `
      <button type="button" class="chip fav removing" data-rmfav="${esc(x.id)}">${esc(x.label)} ${icon('close', 13)}</button>`).join('')}
      <button type="button" class="chip" data-act="donefavs">Done</button></div></div>`;
    box.onclick = (e) => {
      const r = e.target.closest('[data-rmfav]');
      if (r) { commit((d) => { d.favourites = d.favourites.filter((v) => v.id !== r.dataset.rmfav); }); manageFavs(); return; }
      if (e.target.closest('[data-act=donefavs]')) { box.onclick = null; paintFavs(); }
    };
  }

  function openNewCat() {
    const box = $('[data-newcat]');
    let chosen = 'coin';
    box.hidden = false;
    box.innerHTML = `<div class="panel stack"><label class="field"><span class="field-label">New ${f.kind} category</span>
      <input class="input" name="catname" placeholder="e.g. Gym" autocomplete="off" maxlength="24"></label>
      <div class="icon-pick">${ICON_CHOICES.map((i) => `<button type="button" class="ip ${i === chosen ? 'sel' : ''}" data-ic="${i}" aria-label="${i}">${icon(i, 20)}</button>`).join('')}</div>
      <div class="btn-row"><button type="button" class="btn soft" data-nc="cancel">Cancel</button><button type="button" class="btn primary" data-nc="add">Add category</button></div></div>`;
    box.querySelector('[name=catname]').focus();
    box.onclick = (e) => {
      const ic = e.target.closest('[data-ic]');
      if (ic) { chosen = ic.dataset.ic; box.querySelectorAll('.ip').forEach((x) => x.classList.toggle('sel', x === ic)); return; }
      const nc = e.target.closest('[data-nc]');
      if (!nc) return;
      if (nc.dataset.nc === 'add') {
        const name = box.querySelector('[name=catname]').value.trim();
        if (!name) { box.querySelector('[name=catname]').focus(); return; }
        if (state.data.categories.some((c) => c.kind === f.kind && c.name.toLowerCase() === name.toLowerCase())) { toast('That category already exists'); return; }
        const id = uid('cat');
        const used = state.data.categories.filter((c) => c.custom).length;
        commit((d) => d.categories.push({ id, kind: f.kind, name, icon: chosen, color: NEW_CAT_COLORS[used % NEW_CAT_COLORS.length], custom: true }));
        f.categoryId = id; f.moreCats = true; touched.add('cat');
      }
      box.hidden = true; box.innerHTML = ''; box.onclick = null; paintCats();
    };
  }

  // ---- save ----
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.form-error');
    const fail = (m, input) => { err.textContent = m; err.hidden = false; if (input) input.focus(); vibrate(30); };
    err.hidden = true;
    let amount = parseMoney(form.amount.value);
    if (isNaN(amount) || amount <= 0) return fail('Enter an amount, like 150.', form.amount);
    let fx = null;
    if (f.currency !== 'BDT') {
      const rate = Number(String(f.rate).replace(',', '.'));
      if (!(rate > 0)) return fail(`Enter the ${f.currency} to taka rate.`, el.querySelector('[name=rate]'));
      fx = { currency: f.currency, amount, rate };
      amount = Math.round(amount * rate);
    }
    if (!f.categoryId) return fail('Pick a category.', el.querySelector('.cat'));
    const accountId = form.account.value;
    if (!accountId) return fail('Pick an account.', form.account);
    const date = form.date.value;
    if (!date) return fail('Pick a date.', form.date);
    const note = form.note.value.trim();
    const names = (!existing && f.kind === 'expense') ? splitNames(f.split.names) : [];

    let receiptId = f.receiptId;
    if (f.newReceipt) {
      receiptId = uid('rcp');
      try { await putFile(receiptId, f.newReceipt); } catch (er) { receiptId = f.receiptId; toast('Could not save the photo on this device'); }
    }

    const now = new Date().toISOString();
    const cat = category(f.categoryId);
    if (existing) {
      commit((d) => {
        const t = d.transactions.find((x) => x.id === existing.id);
        Object.assign(t, { amount, categoryId: f.categoryId, accountId, date, note, tags: f.tags, receiptId, updatedAt: now });
        t.meta = { ...(t.meta || {}) };
        if (fx) t.meta.fx = fx; else delete t.meta.fx;
        if (fx) d.settings.fxRates = { ...(d.settings.fxRates || {}), [fx.currency]: fx.rate };
      }, { undo: 'edit' });
      s.close(); vibrate(); toast('Changes saved', { undo: true });
      return;
    }

    const id = uid('txn');
    const shares = names.length ? equalShares(amount, names.length + 1) : [amount];
    commit((d) => {
      const meta = {};
      if (fx) { meta.fx = fx; d.settings.fxRates = { ...(d.settings.fxRates || {}), [fx.currency]: fx.rate }; }
      if (names.length) meta.split = { total: amount, people: names };
      let recurringId = null;
      if (f.repeat) {
        const day = parseISO(date).getDate();
        recurringId = uid('rec');
        d.recurring.push({ id: recurringId, kind: f.kind, amount: shares[0], accountId, categoryId: f.categoryId, note: note || cat.name, tags: f.tags, day, nextDate: nextMonthly(date, day), active: true, createdAt: now });
        meta.recurringId = recurringId;
      }
      d.transactions.push({ id, kind: f.kind, amount: shares[0], accountId, categoryId: f.categoryId, note, date, tags: f.tags, receiptId, createdAt: now, updatedAt: now, meta });
      names.forEach((person, i) => {
        const loanId = uid('loan');
        const txnId = uid('txn');
        d.loans.push({ id: loanId, direction: 'lent', person, phone: '', amount: shares[i + 1], date, dueDate: null, note: `Split: ${note || cat.name}`, accountId, events: [], settled: false, createdAt: now, meta: { splitOf: id, txnId } });
        d.transactions.push({ id: txnId, kind: 'lend_out', amount: shares[i + 1], accountId, categoryId: null, note: `${person}’s share: ${note || cat.name}`, date, tags: f.tags, createdAt: now, updatedAt: now, meta: { loanId, splitOf: id } });
      });
      if (form.fav && form.fav.checked) {
        d.favourites.push({ id: uid('fav'), kind: f.kind, label: (note || cat.name).slice(0, 18), amount: fx ? amount : shares[0] + (names.length ? amount - shares[0] : 0), categoryId: f.categoryId, accountId, note });
      }
      d.settings.lastAccountId = accountId;
    }, { undo: 'add' });
    vibrate();
    s.close();
    const acc = account(accountId);
    let low = acc && !isCredit(acc) && balanceOf(accountId) < 0 ? ` · ${acc.name} is now below zero` : '';
    if (f.kind === 'expense' && inPeriodNow(date)) {
      const b = categoryBudgets(periodFor()).find((x) => x.id === f.categoryId);
      const st = state.data.settings;
      if (b && ((b.pct >= 100 && st.warn100 !== false) || (b.pct >= 80 && st.warn80 !== false))) low = ` · ⚠ ${b.cat.name} at ${Math.round(b.pct)}% of budget`;
    }
    toast(`Saved ${f.kind === 'income' ? '+' : ''}৳${num(amount)} · ${cat.name}${names.length ? ` · ${names.length} ${names.length > 1 ? 'people owe' : 'person owes'} you` : ''}${low}`, { undo: true });
  };
}

// Transfers and loan entries open a simpler sheet.
function openOtherKind(t) {
  const isTransfer = t.kind === 'transfer';
  const from = account(t.accountId), to = account(t.toAccountId);
  const label = { transfer: 'Transfer', lend_out: 'Money lent', lend_back: 'Repayment received', borrow_in: 'Money borrowed', borrow_back: 'Repayment made' }[t.kind] || 'Entry';
  const s = openSheet({
    title: label,
    body: `<div class="card list">
        ${isTransfer ? `<div class="row static"><span class="muted">From</span><span>${esc(from?.name || 'Deleted account')}</span></div>
        <div class="row static"><span class="muted">To</span><span>${esc(to?.name || 'Deleted account')}</span></div>` : `<div class="row static"><span class="muted">Account</span><span>${esc(from?.name || 'Deleted account')}</span></div>`}
        <div class="row static"><span class="muted">Amount</span><span class="strong amt">${money(t.amount)}</span></div>
        <div class="row static"><span class="muted">Date</span><span>${esc(t.date)}</span></div>
        ${t.note ? `<div class="row static"><span class="muted">Note</span><span>${esc(t.note)}</span></div>` : ''}
      </div>
      ${isTransfer ? `<p class="muted small">To change a transfer, delete it and add it again.</p>
        <button class="btn ghost red wide" data-act="del">${icon('trash', 16)} Delete transfer</button>` : '<p class="muted small">Loan entries are managed in the Lend tab.</p>'}`,
  });
  s.el.onclick = (e) => {
    if (!e.target.closest('[data-act=del]')) return;
    commit((d) => { d.transactions = d.transactions.filter((x) => x.id !== t.id && x.meta?.feeFor !== t.id); }, { undo: 'delete transfer' });
    s.close(); toast('Transfer deleted', { undo: true });
  };
}

function accountOptions(sel, existing) {
  const list = state.data.accounts.filter((a) => !a.archived || (existing && a.id === sel));
  return list.map((a) => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}${a.nickname ? ' · ' + esc(a.nickname) : ''}</option>`).join('');
}
function readTags(v) { return Array.from(new Set(v.split(/[\s,]+/).map((x) => x.replace(/^#+/, '').toLowerCase()).filter(Boolean))).slice(0, 10); }
function splitNames(v) { return (v || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12); }
// Split in whole paisa; any leftover paisa goes to you so totals always match.
function equalShares(total, n) {
  const base = Math.floor(total / n);
  const shares = Array(n).fill(base);
  shares[0] += total - base * n;
  return shares;
}
function addDaysISO(days) { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); }

function inPeriodNow(iso) { const p = periodFor(); return iso >= p.start && iso <= p.end; }
