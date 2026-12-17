import { state, commit, uid, ACCOUNT_TYPES, pickColor, isCredit, balanceOf, activeAccounts, totals, accountTxns, category, account } from '../store.js';
import { money, num, parseMoney, todayISO, shortDate } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, openSheet, toast, field, emptyState, vibrate, $, $$ } from '../ui.js';
import { BANKS, MFS, CASH, suggest } from '../data/banks.js';

let showArchived = false;

// ---------------- Main view ----------------
export function render(root) {
  const accts = activeAccounts();
  const archived = state.data.accounts.filter((a) => a.archived);
  const { assets, cardOwed } = totals();

  if (!state.data.accounts.length) {
    root.innerHTML = `
      <header class="page-head"><h1>Accounts</h1></header>
      ${emptyState('wallet', 'No accounts yet', 'Add your cash, bKash, Nagad, bank accounts and cards. BrokeBoy keeps their balances up to date as you add expenses and income.',
        '<button class="btn primary" data-action="add">Add your first account</button>')}`;
    bind(root);
    return;
  }

  const positives = accts.filter((a) => !isCredit(a)).map((a) => ({ a, b: Math.max(0, balanceOf(a.id)) })).filter((x) => x.b > 0);
  const sum = positives.reduce((s, x) => s + x.b, 0) || 1;
  const stack = positives.map((x) => `<span style="width:${(x.b / sum * 100).toFixed(2)}%;background:${x.a.color}" title="${esc(x.a.name)}"></span>`).join('');

  const groups = [
    ['CASH &amp; MOBILE BANKING', accts.filter((a) => a.type === 'cash' || a.type === 'mfs')],
    ['BANKS', accts.filter((a) => a.type === 'bank')],
    ['CARDS', accts.filter((a) => a.type === 'card')],
  ].filter(([, list]) => list.length);

  root.innerHTML = `
    <header class="page-head"><h1>Accounts</h1><button class="pill-btn" data-action="add">${icon('plus', 16)} Add</button></header>
    <section class="card hero-total">
      <span class="muted">Total balance</span>
      <span class="big-amount amt">${money(assets)}</span>
      ${stack ? `<div class="stack-bar" aria-hidden="true">${stack}</div>` : ''}
      ${cardOwed ? `<span class="small red">Owed on cards: <span class="amt">${money(cardOwed)}</span></span>` : ''}
    </section>
    ${accts.length > 1 ? `<button class="btn soft wide" data-action="transfer">${icon('swap', 18)} Transfer between accounts</button>` : ''}
    ${groups.map(([label, list]) => `
      <h2 class="section-label">${label}</h2>
      <div class="card list">${list.map(rowHTML).join('')}</div>`).join('')}
    ${archived.length ? `
      <button class="link-btn center" data-action="toggle-archived">${showArchived ? 'Hide' : 'Show'} archived accounts (${archived.length})</button>
      ${showArchived ? `<div class="card list dim">${archived.map(rowHTML).join('')}</div>` : ''}` : ''}
    <div class="bottom-space"></div>`;
  bind(root);
}

function subtitle(a) {
  const bits = [];
  if (a.nickname) bits.push(esc(a.nickname));
  if (a.type === 'card') bits.push(a.cardKind === 'credit' ? 'Credit' : a.cardKind === 'debit' ? 'Debit' : 'Prepaid');
  if (a.last4) bits.push('••' + esc(a.last4));
  if (a.type === 'card' && a.cardKind === 'credit' && a.dueDay) bits.push(`bill due on the ${ordinal(a.dueDay)}`);
  if (!bits.length) bits.push(ACCOUNT_TYPES[a.type].label);
  if (a.archived) bits.push('archived');
  return bits.join(' · ');
}

function rowHTML(a) {
  const b = balanceOf(a.id);
  let right;
  if (isCredit(a)) {
    right = b < 0 ? `<span class="red strong amt">Owe ${money(-b)}</span>` : `<span class="strong amt">${money(b)}</span>`;
  } else {
    right = `<span class="strong amt ${b < 0 ? 'red' : ''}">${money(b)}</span>`;
  }
  let extra = '';
  if (isCredit(a) && a.limit) {
    const used = Math.min(100, Math.max(0, (-b) / a.limit * 100));
    extra = `<div class="row-extra"><div class="bar"><span style="width:${used.toFixed(1)}%;background:var(--red)"></span></div>
      <span class="small muted">${Math.round(used)}% of <span class="amt">${money(a.limit)}</span> limit used${payoffLine(-b)}</span></div>`;
  }
  return `<button class="row" data-action="open" data-id="${esc(a.id)}">
      <span class="row-main">${iconBox(ACCOUNT_TYPES[a.type].icon, a.color)}<span class="row-text"><span class="row-title">${esc(a.name)}</span><span class="row-sub">${subtitle(a)}</span></span></span>
      ${right}
    </button>${extra ? `<div class="row-after">${extra}</div>` : ''}`;
}

function payoffLine(owed) {
  if (owed <= 0) return '';
  const monthly = Math.max(50000, Math.ceil(owed / 4 / 50000) * 50000); // round to ৳500, at least ৳500
  const months = Math.ceil(owed / monthly);
  return ` · pay <span class="amt">${money(monthly)}</span>/month to clear in ${months} month${months > 1 ? 's' : ''}`;
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function bind(root) {
  root.onclick = (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const act = btn.dataset.action;
    if (act === 'add') openAccountForm();
    else if (act === 'transfer') openTransfer();
    else if (act === 'open') openDetail(btn.dataset.id);
    else if (act === 'toggle-archived') { showArchived = !showArchived; render(root); }
  };
}

// ---------------- Add / edit account ----------------
export function openAccountForm(existing = null) {
  const draft = existing ? { ...existing } : { type: null, cardKind: 'credit' };
  const sheet = openSheet({ title: existing ? 'Edit account' : 'Add account', body: '', onMount: (s) => paint(s) });

  function paint(s) {
    const t = draft.type;
    const typeBtn = `
      <div class="field"><span class="field-label">Type</span>
        <button type="button" class="select ${t ? '' : 'placeholder'}" data-act="types" aria-haspopup="listbox" aria-expanded="${draft.openTypes ? 'true' : 'false'}" ${existing ? 'disabled' : ''}>
          <span>${t ? ACCOUNT_TYPES[t].label : 'Choose a type'}</span>${existing ? '' : icon('down', 18)}
        </button>
        ${draft.openTypes ? `<div class="options" role="listbox">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `
          <button type="button" role="option" class="option ${k === t ? 'sel' : ''}" data-type="${k}" aria-selected="${k === t}">
            ${iconBox(v.icon, k === 'cash' ? '#C6F432' : k === 'mfs' ? '#F472B6' : k === 'bank' ? '#60A5FA' : '#A78BFA', 38)}
            <span class="row-text"><span class="row-title">${v.label}</span><span class="row-sub">${v.hint}</span></span>
          </button>`).join('')}</div>` : ''}
      </div>`;

    if (!t || draft.openTypes) {
      s.setBody(`${existing ? '' : '<p class="muted small">Step 1 · What kind of account?</p>'}${typeBtn}
        <button class="btn soft wide" disabled>Next</button>`);
      wire(s);
      return;
    }

    const nameLabel = { bank: 'Bank name', mfs: 'Service', card: 'Card issuer (bank)', cash: 'Name' }[t];
    const namePh = { bank: 'Start typing, e.g. Dutch', mfs: 'bKash, Nagad, Rocket…', card: 'e.g. City Bank', cash: 'Wallet' }[t];
    const credit = t === 'card' && draft.cardKind === 'credit';

    s.setBody(`
      <form class="stack" novalidate>
        ${typeBtn}
        <div class="field ac-wrap"><span class="field-label">${nameLabel}</span>
          <input class="input" name="name" value="${esc(draft.name || '')}" placeholder="${namePh}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ac-list" required>
          <div class="options ac" id="ac-list" role="listbox" hidden></div>
          ${(t === 'mfs' || t === 'cash') ? `<div class="chips">${(t === 'mfs' ? ['bKash', 'Nagad', 'Rocket', 'Upay'] : ['Wallet', 'Cash at home']).map((n) => `<button type="button" class="chip" data-quick="${n}">${n}</button>`).join('')}</div>` : ''}
        </div>
        ${t === 'card' ? `
          <div class="field"><span class="field-label">Card type</span>
            <div class="seg" role="radiogroup">${['credit', 'debit', 'prepaid'].map((k) => `<button type="button" role="radio" aria-checked="${draft.cardKind === k}" class="${draft.cardKind === k ? 'on' : ''}" data-kind="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
            ${draft.cardKind === 'debit' ? '<span class="field-hint">Tip: spending on a debit card comes out of your bank account, so you can also just pick that bank account when you add expenses.</span>' : ''}
          </div>` : ''}
        <div class="grid2">
          ${field({ label: 'Nickname (optional)', name: 'nickname', value: draft.nickname || '', placeholder: t === 'bank' ? 'Savings' : t === 'mfs' ? 'Personal' : '' })}
          ${t !== 'cash' ? field({ label: t === 'mfs' ? 'Last 4 of number' : 'Last 4 digits', name: 'last4', value: draft.last4 || '', placeholder: '••••', inputmode: 'numeric', attrs: 'maxlength="4"' }) : '<span></span>'}
        </div>
        ${credit ? `
          <div class="grid2">
            ${field({ label: 'Amount owed now', name: 'owed', value: existing ? (Math.max(0, -(existing.opening || 0)) / 100 || '') : '', placeholder: '0', inputmode: 'decimal' })}
            ${field({ label: 'Credit limit', name: 'limit', value: draft.limit ? draft.limit / 100 : '', placeholder: 'optional', inputmode: 'decimal' })}
          </div>
          ${field({ label: 'Bill due day (1–31)', name: 'dueDay', value: draft.dueDay || '', placeholder: 'e.g. 5', inputmode: 'numeric', attrs: 'maxlength="2"' })}`
        : field({ label: existing ? 'Starting balance' : 'Balance right now', name: 'opening', value: existing ? (existing.opening || 0) / 100 : '', placeholder: '0', inputmode: 'decimal',
            hint: existing ? 'The balance this account had when you added it. Changing it shifts the current balance by the same amount.' : '' })}
        ${t === 'mfs' ? field({ label: 'Cash-out fee % (optional)', name: 'feePct', value: draft.feePct ?? '', placeholder: 'Check your app, e.g. 1.85', inputmode: 'decimal', hint: 'Used to add the fee automatically when you cash out.' }) : ''}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? 'Save changes' : 'Save account'}</button>
      </form>`);
    wire(s);
    setupAutocomplete(s, t);
  }

  function wire(s) {
    const el = s.el;
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.act === 'types') { readForm(el); draft.openTypes = !draft.openTypes; paint(s); }
      else if (b.dataset.type) { readForm(el); draft.type = b.dataset.type; draft.openTypes = false; paint(s); setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || a.tagName === 'BUTTON') el.querySelector('[name=name]')?.focus(); }, 30); }
      else if (b.dataset.kind) { readForm(el); draft.cardKind = b.dataset.kind; paint(s); }
      else if (b.dataset.quick) { const i = el.querySelector('[name=name]'); i.value = b.dataset.quick; el.querySelector('[name=nickname]')?.focus(); }
    };
    const form = el.querySelector('form');
    if (form) form.onsubmit = (e) => { e.preventDefault(); save(s); };
  }

  function readForm(el) {
    const f = el.querySelector('form');
    if (!f) return;
    for (const k of ['name', 'nickname', 'last4', 'feePct']) if (f[k]) draft[k] = f[k].value;
    if (f.limit) draft.limit = parseMoney(f.limit.value) || 0;
    if (f.dueDay) draft.dueDay = parseInt(f.dueDay.value, 10) || '';
  }

  function save(s) {
    const f = s.el.querySelector('form');
    const err = s.el.querySelector('.form-error');
    const fail = (msg, input) => { err.textContent = msg; err.hidden = false; if (input) input.focus(); vibrate(30); };
    const name = f.name.value.trim();
    if (!name) return fail('Please enter a name.', f.name);
    const last4 = f.last4 ? f.last4.value.trim() : '';
    if (last4 && !/^\d{4}$/.test(last4)) return fail('Last 4 digits should be exactly 4 numbers.', f.last4);
    const credit = draft.type === 'card' && draft.cardKind === 'credit';
    let opening = 0, limit = 0, dueDay = null;
    if (credit) {
      const owed = f.owed.value.trim() ? parseMoney(f.owed.value) : 0;
      if (isNaN(owed) || owed < 0) return fail('Amount owed should be a number like 12300.', f.owed);
      opening = -owed;
      limit = f.limit.value.trim() ? parseMoney(f.limit.value) : 0;
      if (isNaN(limit) || limit < 0) return fail('Credit limit should be a number.', f.limit);
      dueDay = f.dueDay.value.trim() ? parseInt(f.dueDay.value, 10) : null;
      if (dueDay !== null && (isNaN(dueDay) || dueDay < 1 || dueDay > 31)) return fail('Bill due day should be between 1 and 31.', f.dueDay);
    } else {
      opening = f.opening.value.trim() ? parseMoney(f.opening.value) : 0;
      if (isNaN(opening)) return fail('Balance should be a number like 8500.', f.opening);
    }
    let feePct = null;
    if (f.feePct && f.feePct.value.trim()) {
      feePct = Number(f.feePct.value.replace(',', '.'));
      if (isNaN(feePct) || feePct < 0 || feePct > 20) return fail('Cash-out fee % should be between 0 and 20.', f.feePct);
    }
    const nickname = f.nickname.value.trim();

    if (existing) {
      commit((d) => {
        const a = d.accounts.find((x) => x.id === existing.id);
        Object.assign(a, { name, nickname, last4, opening, cardKind: draft.cardKind, limit, dueDay, feePct });
      });
      toast('Account updated');
    } else {
      commit((d) => d.accounts.push({
        id: uid('acc'), type: draft.type, name, nickname, last4, opening,
        cardKind: draft.type === 'card' ? draft.cardKind : null, limit, dueDay, feePct,
        color: pickColor(name), archived: false, createdAt: new Date().toISOString(),
      }));
      toast(`${name} added`);
    }
    vibrate();
    s.close();
  }
}

function setupAutocomplete(s, type) {
  const input = s.el.querySelector('[name=name]');
  const list = s.el.querySelector('#ac-list');
  const source = type === 'mfs' ? MFS : type === 'cash' ? CASH : BANKS;
  let items = [], active = -1;
  const hl = (name, q) => {
    const i = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (i < 0) return esc(name);
    return esc(name.slice(0, i)) + '<b>' + esc(name.slice(i, i + q.length)) + '</b>' + esc(name.slice(i + q.length));
  };
  function show() {
    const q = input.value;
    items = suggest(source, q, 6);
    const typed = q.trim();
    const exact = items.some((b) => b.name.toLowerCase() === typed.toLowerCase());
    if (!typed) { list.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
    list.innerHTML = items.map((b, i) => `<button type="button" role="option" id="ac-${i}" class="option ac-opt ${i === active ? 'sel' : ''}" data-i="${i}">
        <span class="row-text"><span class="row-title">${hl(b.name, typed)}</span>${b.note ? `<span class="row-sub">${esc(b.note)}</span>` : ''}</span></button>`).join('')
      + (typed && !exact ? `<button type="button" class="option ac-opt muted" data-custom="1">Not listed? Use “${esc(typed)}”</button>` : '');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function pick(b) {
    input.value = (b.merged ? 'Sammilito Islami Bank PLC' : b.name).replace(/\s+(PLC|Limited)$/, '');
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    if (b.merged) toast(`${b.name} is now part of Sammilito Islami Bank`);
    const next = s.el.querySelector('[name=nickname]');
    if (next) next.focus();
  }
  input.addEventListener('input', () => { active = -1; show(); });
  input.addEventListener('focus', () => { if (input.value.trim()) show(); });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); show(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); show(); e.preventDefault(); }
    else if (e.key === 'Enter' && active >= 0) { pick(items[active]); e.preventDefault(); }
    else if (e.key === 'Escape') { list.hidden = true; }
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 150));
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const b = e.target.closest('.ac-opt');
    if (!b) return;
    if (b.dataset.custom) { list.hidden = true; s.el.querySelector('[name=nickname]')?.focus(); return; }
    pick(items[Number(b.dataset.i)]);
  });
}

// ---------------- Account detail ----------------
function openDetail(id) {
  const a = account(id);
  if (!a) return;
  const b = balanceOf(id);
  const txns = accountTxns(id, 15);
  const hasTxns = state.data.transactions.some((t) => t.accountId === id || t.toAccountId === id);
  const credit = isCredit(a);
  const s = openSheet({
    title: a.name,
    body: `
      <div class="detail-top">${iconBox(ACCOUNT_TYPES[a.type].icon, a.color, 48)}
        <div class="stack-tight"><span class="muted small">${subtitle(a)}</span>
        <span class="big-amount amt ${b < 0 ? 'red' : ''}">${credit && b < 0 ? 'Owe ' + money(-b) : money(b)}</span></div></div>
      <div class="btn-row">
        <button class="btn soft" data-act="edit">${icon('edit', 16)} Edit</button>
        ${activeAccounts().length > 1 && !a.archived ? `<button class="btn soft" data-act="transfer">${icon('swap', 16)} ${credit ? 'Pay bill' : 'Transfer'}</button>` : ''}
      </div>
      <h3 class="section-label">RECENT</h3>
      ${txns.length ? `<div class="card list">${txns.map((t) => txnRow(t, id)).join('')}</div>` : '<p class="muted small">No transactions yet. Expenses and income you add with the + button will show up here.</p>'}
      <div class="btn-row">
        <button class="btn ghost" data-act="archive">${icon('archive', 16)} ${a.archived ? 'Unarchive' : 'Archive'}</button>
        ${!hasTxns ? `<button class="btn ghost red" data-act="delete">${icon('trash', 16)} Delete</button>` : ''}
      </div>
      ${hasTxns && !a.archived ? '<p class="muted small center">Archive hides a closed account but keeps its history.</p>' : ''}`,
  });
  s.el.onclick = (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'edit') { s.close(); setTimeout(() => openAccountForm(a), 190); }
    else if (act === 'transfer') { s.close(); setTimeout(() => openTransfer(credit ? null : id, credit ? id : null), 190); }
    else if (act === 'archive') {
      commit((d) => { d.accounts.find((x) => x.id === id).archived = !a.archived; }, { undo: 'archive' });
      s.close(); toast(a.archived ? `${a.name} is back` : `${a.name} archived`, { undo: true });
    } else if (act === 'delete') {
      commit((d) => { d.accounts = d.accounts.filter((x) => x.id !== id); }, { undo: 'delete account' });
      s.close(); toast(`Deleted ${a.name}`, { undo: true });
    }
  };
}

function txnRow(t, perspectiveId) {
  let title, sub, amt;
  if (t.kind === 'transfer') {
    const out = t.accountId === perspectiveId;
    const other = account(out ? t.toAccountId : t.accountId);
    title = out ? `To ${other ? other.name : 'deleted account'}` : `From ${other ? other.name : 'deleted account'}`;
    sub = 'Transfer';
    amt = money(out ? -t.amount : t.amount, { sign: true, cls: out ? 'red' : 'green' });
  } else {
    const c = category(t.categoryId);
    title = t.note || (c ? c.name : (t.kind === 'income' ? 'Income' : 'Expense'));
    sub = c ? c.name : '';
    amt = money(t.kind === 'income' ? t.amount : -t.amount, { sign: true, cls: t.kind === 'income' ? 'green' : 'red' });
  }
  return `<div class="row static"><span class="row-main"><span class="row-text"><span class="row-title">${esc(title)}</span><span class="row-sub">${esc(sub)}${sub ? ' · ' : ''}${shortDate(t.date)}</span></span></span><span class="strong amt">${amt}</span></div>`;
}

// ---------------- Transfer ----------------
export function openTransfer(fromId = null, toId = null) {
  const accts = activeAccounts();
  const first = fromId || accts.find((a) => !isCredit(a))?.id || accts[0]?.id;
  const second = toId || accts.find((a) => a.id !== first)?.id;
  const opts = (sel) => accts.map((a) => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}${a.nickname ? ' · ' + esc(a.nickname) : ''}</option>`).join('');
  const s = openSheet({
    title: 'Transfer',
    body: `
      <form class="stack" novalidate>
        <div class="grid2">
          <label class="field"><span class="field-label">From</span><select class="input" name="from">${opts(first)}</select></label>
          <label class="field"><span class="field-label">To</span><select class="input" name="to">${opts(second)}</select></label>
        </div>
        <span class="small muted" data-bal></span>
        ${field({ label: 'Amount', name: 'amount', placeholder: '0', inputmode: 'decimal', attrs: 'autofocus' })}
        <div class="fee-box" hidden>
          <label class="toggle-row"><span>Add cash-out fee as an expense</span><input type="checkbox" class="toggle" name="addFee" checked></label>
          <div class="grid2">
            ${field({ label: 'Fee %', name: 'feePct', placeholder: 'e.g. 1.85', inputmode: 'decimal' })}
            ${field({ label: 'Fee amount', name: 'fee', placeholder: '0', inputmode: 'decimal' })}
          </div>
          <span class="field-hint">The fee % is remembered for this account.</span>
        </div>
        <div class="grid2">
          ${field({ label: 'Date', name: 'date', type: 'date', value: todayISO() })}
          ${field({ label: 'Note (optional)', name: 'note', placeholder: '' })}
        </div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save transfer</button>
      </form>`,
  });
  const f = s.el.querySelector('form');
  const feeBox = s.el.querySelector('.fee-box');
  let feeTouched = false;
  function refresh() {
    const from = account(f.from.value), to = account(f.to.value);
    const balEl = s.el.querySelector('[data-bal]');
    const fb = balanceOf(from.id);
    balEl.innerHTML = `${esc(from.name)} has <span class="amt">${money(fb)}</span>${isCredit(to) ? ' · this pays your card bill' : ''}`;
    const isCashOut = from.type === 'mfs' && (to.type === 'cash' || to.type === 'bank');
    feeBox.hidden = !isCashOut;
    if (isCashOut) {
      if (!f.feePct.value && from.feePct != null) f.feePct.value = from.feePct;
      if (!feeTouched) calcFee();
    }
  }
  function calcFee() {
    const amt = parseMoney(f.amount.value);
    const pct = Number(String(f.feePct.value).replace(',', '.'));
    f.fee.value = (!isNaN(amt) && amt > 0 && pct > 0) ? (Math.round(amt * pct / 100) / 100).toFixed(2).replace(/\.00$/, '') : '';
  }
  f.from.onchange = () => { feeTouched = false; f.feePct.value = ''; refresh(); };
  f.to.onchange = refresh;
  f.amount.oninput = () => { if (!feeTouched) calcFee(); };
  f.feePct.oninput = () => { feeTouched = false; calcFee(); };
  f.fee.oninput = () => { feeTouched = true; };
  refresh();

  f.onsubmit = (e) => {
    e.preventDefault();
    const err = s.el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const from = f.from.value, to = f.to.value;
    if (from === to) return fail('Pick two different accounts.', f.to);
    const amount = parseMoney(f.amount.value);
    if (isNaN(amount) || amount <= 0) return fail('Enter an amount, like 2000.', f.amount);
    if (!f.date.value) return fail('Pick a date.', f.date);
    let fee = 0, feePct = null;
    if (!feeBox.hidden && f.addFee.checked) {
      fee = f.fee.value.trim() ? parseMoney(f.fee.value) : 0;
      if (isNaN(fee) || fee < 0) return fail('Fee should be a number.', f.fee);
      if (f.feePct.value.trim()) feePct = Number(f.feePct.value.replace(',', '.'));
      if (feePct !== null && (isNaN(feePct) || feePct < 0 || feePct > 20)) return fail('Fee % should be between 0 and 20.', f.feePct);
    }
    const now = new Date().toISOString();
    const tid = uid('txn');
    commit((d) => {
      d.transactions.push({ id: tid, kind: 'transfer', amount, accountId: from, toAccountId: to, note: f.note.value.trim(), date: f.date.value, tags: [], createdAt: now, updatedAt: now });
      if (fee > 0) d.transactions.push({ id: uid('txn'), kind: 'expense', amount: fee, accountId: from, categoryId: 'fees', note: `Cash-out fee (${account(from).name})`, date: f.date.value, tags: [], createdAt: now, updatedAt: now, meta: { feeFor: tid } });
      if (feePct !== null) d.accounts.find((a) => a.id === from).feePct = feePct;
    }, { undo: 'transfer' });
    vibrate();
    s.close();
    toast(fee > 0 ? `Transferred ${num(amount)} + ${num(fee)} fee` : `Transferred ${num(amount)}`, { undo: true });
  };
}
