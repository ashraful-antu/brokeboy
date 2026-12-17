// Lend & borrow: who owes you, who you owe, repayments and reminders.
import { state, commit, uid, activeAccounts, account } from '../store.js';
import { money, num, parseMoney, todayISO, parseISO, shortDate, longDate } from '../format.js';
import { icon } from '../icons.js';
import { esc, openSheet, toast, field, emptyState, vibrate } from '../ui.js';

const COLORS = ['#60A5FA', '#FB923C', '#5EEAD4', '#A78BFA', '#F472B6', '#FACC15', '#86EFAC', '#38BDF8'];
let view = 'open';

// ---------- maths ----------
export function repaid(l) { return (l.events || []).filter((e) => e.type === 'repay').reduce((a, e) => a + e.amount, 0); }
export function remaining(l) { return l.settled ? 0 : Math.max(0, l.amount - repaid(l)); }
function isOverdue(l) { return !l.settled && l.dueDate && l.dueDate < todayISO() && remaining(l) > 0; }
function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
function colorFor(name) { let h = 0; for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; }
function avatar(name, size = 40) { return `<span class="avatar" style="--c:${colorFor(name)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${esc((name.trim()[0] || '?').toUpperCase())}</span>`; }
function loans() { return state.data.loans; }
function people() {
  const map = new Map();
  for (const l of loans()) {
    const k = l.person.trim().toLowerCase();
    if (!map.has(k)) map.set(k, { name: l.person.trim(), owesMe: 0, iOwe: 0, count: 0, phone: '' });
    const p = map.get(k);
    p.count++;
    if (l.phone) p.phone = l.phone;
    if (l.direction === 'lent') p.owesMe += remaining(l); else p.iOwe += remaining(l);
  }
  return [...map.values()].sort((a, b) => (b.owesMe + b.iOwe) - (a.owesMe + a.iOwe) || a.name.localeCompare(b.name));
}
export function loanTotals() {
  let owesMe = 0, iOwe = 0;
  for (const l of loans()) { if (l.direction === 'lent') owesMe += remaining(l); else iOwe += remaining(l); }
  return { owesMe, iOwe };
}
function waNumber(p) {
  if (!p) return '';
  let n = String(p).replace(/[^\d]/g, '');
  if (n.startsWith('01') && n.length === 11) n = '88' + n;
  else if (n.startsWith('1') && n.length === 10) n = '880' + n;
  return n.length >= 11 ? n : '';
}
function waLink(l) {
  const text = `Hi ${l.person.split(' ')[0]}! Just a friendly reminder about the ৳${num(remaining(l))} from ${shortDate(l.date)}${l.note && !l.note.startsWith('Split:') ? ` (${l.note})` : l.note ? ` (${l.note.replace(/^Split:\s*/, '')})` : ''}. No rush, whenever you can. Thanks!`;
  const n = waNumber(l.phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

// ---------- main view ----------
export function render(root) {
  const all = loans();
  if (!all.length) {
    root.innerHTML = `<header class="page-head"><h1>Lend &amp; borrow</h1></header>
      ${emptyState('swap', 'No loans yet', 'Track money you lend to friends or borrow from family. Bills you split in the + form show up here too.', '<div class="btn-row"><button class="btn primary" data-new="lent">I lent money</button><button class="btn soft" data-new="borrowed">I borrowed</button></div>')}`;
    root.onclick = (e) => { const b = e.target.closest('[data-new]'); if (b) openLoanForm({ direction: b.dataset.new }); };
    return;
  }
  const { owesMe, iOwe } = loanTotals();
  const overdue = all.filter(isOverdue);
  const open = all.filter((l) => !l.settled && remaining(l) > 0);
  const settled = all.filter((l) => l.settled || remaining(l) === 0);
  if (view === 'overdue' && !overdue.length) view = 'open';

  let body = '';
  if (view === 'people') {
    const ps = people();
    body = `<div class="card list">${ps.map((p) => {
      const net = p.owesMe - p.iOwe;
      return `<button class="row" data-person="${esc(p.name)}"><span class="row-main">${avatar(p.name)}<span class="row-text"><span class="row-title">${esc(p.name)}</span><span class="row-sub">${p.count} loan${p.count > 1 ? 's' : ''}${p.owesMe && p.iOwe ? ` · owes you ${money(p.owesMe)}, you owe ${money(p.iOwe)}` : ''}</span></span></span>
        <span class="strong amt ${net > 0 ? 'green' : net < 0 ? 'red' : 'muted'}">${net === 0 ? 'Even' : (net > 0 ? 'Owes you ' : 'You owe ') + money(Math.abs(net))}</span></button>`;
    }).join('')}</div>`;
  } else {
    const list = view === 'settled' ? settled : view === 'overdue' ? overdue : open;
    const sortFn = (a, b) => (isOverdue(b) - isOverdue(a)) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.date.localeCompare(a.date);
    const lent = list.filter((l) => l.direction === 'lent').sort(sortFn);
    const borrowed = list.filter((l) => l.direction === 'borrowed').sort(sortFn);
    if (!list.length) body = `<p class="muted center small">${view === 'settled' ? 'Nothing settled yet.' : 'All clear. Nobody owes anybody.'}</p>`;
    if (lent.length) body += `<h2 class="section-label green">THEY OWE ME</h2>${lent.map(loanCard).join('')}`;
    if (borrowed.length) body += `<h2 class="section-label red">I OWE THEM</h2>${borrowed.map(loanCard).join('')}`;
  }

  root.innerHTML = `
    <header class="page-head"><h1>Lend &amp; borrow</h1><button class="pill-btn" data-act="new">${icon('plus', 16)} New</button></header>
    <div class="grid2">
      <div class="owe-card in"><span>↓ They owe me</span><strong class="amt">${money(owesMe)}</strong></div>
      <div class="owe-card out"><span>↑ I owe them</span><strong class="amt">${money(iOwe)}</strong></div>
    </div>
    <div class="chips filter-row" role="group" aria-label="Show">
      ${[['open', `Open${open.length ? ' · ' + open.length : ''}`], ...(overdue.length ? [['overdue', `Overdue · ${overdue.length}`]] : []), ['settled', 'Settled'], ['people', 'People']].map(([k, l]) => `<button type="button" class="chip ${view === k ? 'chip-on' : ''} ${k === 'overdue' ? 'warn' : ''}" data-view="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}
    </div>
    ${body}
    <div class="bottom-space"></div>`;

  root.onclick = (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { view = v.dataset.view; render(root); return; }
    if (e.target.closest('[data-act=new]')) { openLoanForm({}); return; }
    const rp = e.target.closest('[data-repay]');
    if (rp) { openRepay(rp.dataset.repay); return; }
    const st = e.target.closest('[data-settle]');
    if (st) { openSettle(st.dataset.settle); return; }
    if (e.target.closest('a.wa-btn')) return; // let the WhatsApp link open
    const p = e.target.closest('[data-person]');
    if (p) { openPerson(p.dataset.person); return; }
    const c = e.target.closest('[data-loan]');
    if (c) openLoan(c.dataset.loan);
  };
  root.onkeydown = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-loan]')) { e.preventDefault(); openLoan(e.target.dataset.loan); }
  };
}

function loanCard(l) {
  const rem = remaining(l), paid = repaid(l);
  const od = isOverdue(l);
  const lent = l.direction === 'lent';
  let meta = `${lent ? 'Lent' : 'Borrowed'} ${shortDate(l.date)}`;
  if (l.settled) meta = paid >= l.amount ? `Paid back${l.settledOn ? ' ' + shortDate(l.settledOn) : ''}` : `Settled${l.settledOn ? ' ' + shortDate(l.settledOn) : ''} · ${money(l.amount - paid)} let go`;
  else if (od) meta = `⚠ Overdue by ${daysBetween(l.dueDate, todayISO())} day${daysBetween(l.dueDate, todayISO()) > 1 ? 's' : ''}`;
  else if (l.dueDate) { const d = daysBetween(todayISO(), l.dueDate); meta += ` · due ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : shortDate(l.dueDate)}`; }
  if (l.meta?.splitOf && !l.settled) meta += ' · split bill';
  const amountHTML = paid && !l.settled ? `${money(rem)}<span class="muted small"> / ${num(l.amount)}</span>` : money(l.settled ? l.amount : rem);
  const showWa = lent && !l.settled && rem > 0;
  return `<div class="card loan ${od ? 'overdue' : ''} ${l.settled ? 'done' : ''}" data-loan="${esc(l.id)}" role="button" tabindex="0" aria-label="${esc(l.person)}, ${lent ? 'owes you' : 'you owe'} ${num(rem)} taka">
    <div class="loan-top"><span class="row-main">${avatar(l.person)}<span class="row-text"><span class="row-title">${esc(l.person)}</span><span class="row-sub ${od ? 'amber' : ''}">${meta}</span></span></span>
      <span class="strong amt loan-amt">${amountHTML}</span></div>
    ${l.note && !l.settled ? `<span class="small muted note-line">${esc(l.note)}</span>` : ''}
    ${paid && !l.settled ? `<div class="bar"><span style="width:${Math.min(100, paid / l.amount * 100).toFixed(1)}%;background:${lent ? 'var(--green)' : 'var(--red)'}"></span></div>` : ''}
    ${!l.settled ? `<div class="btn-row sm">
      <button type="button" class="sbtn" data-repay="${esc(l.id)}">${lent ? 'Got it back' : 'I paid back'}</button>
      ${showWa ? `<a class="sbtn wa-btn" href="${waLink(l)}" target="_blank" rel="noopener">${icon('chat', 15)} Remind</a>` : ''}
      <button type="button" class="sbtn" data-settle="${esc(l.id)}">Settle</button></div>` : ''}
  </div>`;
}

// ---------- new / edit loan ----------
export function openLoanForm({ direction = 'lent', existing = null, person = '' }) {
  const accts = activeAccounts();
  const d0 = existing || { direction, person, date: todayISO(), accountId: state.data.settings.lastAccountId && account(state.data.settings.lastAccountId) ? state.data.settings.lastAccountId : accts[0]?.id || '' };
  let dir = d0.direction;
  const knownPeople = people().map((p) => p.name);
  const sheet = openSheet({
    title: existing ? 'Edit loan' : 'New loan',
    body: `
      <form class="stack" novalidate>
        ${existing ? '' : `<div class="seg" role="radiogroup"><button type="button" data-dir="lent" role="radio">I lent money</button><button type="button" data-dir="borrowed" role="radio">I borrowed</button></div>`}
        <div class="field"><span class="field-label" data-plabel>${dir === 'lent' ? 'Who did you lend to?' : 'Who did you borrow from?'}</span>
          <input class="input" name="person" value="${esc(d0.person || '')}" placeholder="Name" list="people-list" autocomplete="off" maxlength="40" ${existing ? '' : 'autofocus'}>
          <datalist id="people-list">${knownPeople.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        </div>
        ${knownPeople.length && !existing ? `<div class="chips">${knownPeople.slice(0, 6).map((n) => `<button type="button" class="chip" data-pick="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${existing ? existing.amount / 100 : ''}" aria-label="Amount"></div>
        ${existing && repaid(existing) ? '<p class="small muted center">Some has already been repaid, so the amount can’t go below that.</p>' : ''}
        <div class="grid2">
          ${existing ? '' : `<label class="field"><span class="field-label" data-alabel>${dir === 'lent' ? 'Paid from' : 'Received in'}</span><select class="input" name="account">
            <option value="">Just track it (no account)</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === d0.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>`}
          ${existing ? '' : field({ label: 'Date', name: 'date', type: 'date', value: d0.date })}
        </div>
        <div class="grid2">
          ${field({ label: 'Due date (optional)', name: 'dueDate', type: 'date', value: d0.dueDate || '' })}
          ${field({ label: 'Phone (optional)', name: 'phone', value: d0.phone || '', placeholder: '01XXXXXXXXX', inputmode: 'tel' })}
        </div>
        ${field({ label: 'Note (optional)', name: 'note', value: d0.note || '', placeholder: 'e.g. For his bike repair' })}
        <span class="field-hint">${existing ? '' : 'Pick an account and BrokeBoy updates its balance. Loans aren’t counted as spending or income.'}</span>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? 'Save changes' : 'Save loan'}</button>
        ${existing ? `<button type="button" class="btn ghost red wide" data-act="delete">${icon('trash', 16)} Delete loan</button>` : ''}
      </form>`,
  });
  const el = sheet.el, f = el.querySelector('form');
  const paintDir = () => {
    el.querySelectorAll('[data-dir]').forEach((b) => { const on = b.dataset.dir === dir; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const pl = el.querySelector('[data-plabel]'); if (pl) pl.textContent = dir === 'lent' ? 'Who did you lend to?' : 'Who did you borrow from?';
    const al = el.querySelector('[data-alabel]'); if (al) al.textContent = dir === 'lent' ? 'Paid from' : 'Received in';
  };
  paintDir();
  const fillPhone = () => { const p = people().find((x) => x.name.toLowerCase() === f.person.value.trim().toLowerCase()); if (p?.phone && !f.phone.value) f.phone.value = p.phone; };
  f.person.addEventListener('change', fillPhone);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dir]');
    if (b) { dir = b.dataset.dir; paintDir(); return; }
    const pk = e.target.closest('[data-pick]');
    if (pk) { f.person.value = pk.dataset.pick; fillPhone(); f.amount.focus(); return; }
    if (e.target.closest('[data-act=delete]')) {
      const ids = new Set([existing.meta?.txnId, ...(existing.events || []).map((x) => x.txnId)].filter(Boolean));
      commit((d) => { d.loans = d.loans.filter((x) => x.id !== existing.id); d.transactions = d.transactions.filter((t) => !ids.has(t.id) && t.meta?.loanId !== existing.id); }, { undo: 'delete loan' });
      sheet.close(); toast(`Deleted loan with ${existing.person}`, { undo: true });
    }
  });
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const person = f.person.value.trim();
    if (!person) return fail('Enter a name.', f.person);
    const amount = parseMoney(f.amount.value);
    if (isNaN(amount) || amount <= 0) return fail('Enter an amount, like 2000.', f.amount);
    if (existing && amount < repaid(existing)) return fail(`Already ${num(repaid(existing))} repaid, so the amount can’t be less than that.`, f.amount);
    const phone = f.phone.value.trim();
    if (phone && !waNumber(phone)) return fail('Phone should look like 01XXXXXXXXX.', f.phone);
    const dueDate = f.dueDate.value || null;
    const note = f.note.value.trim();
    const now = new Date().toISOString();
    if (existing) {
      commit((d) => {
        const l = d.loans.find((x) => x.id === existing.id);
        Object.assign(l, { person, amount, dueDate, phone, note });
        const t = d.transactions.find((x) => x.id === l.meta?.txnId);
        if (t) { t.amount = amount; t.note = loanNote(l); t.updatedAt = now; }
        if (repaid(l) >= l.amount && !l.settled) { l.settled = true; l.settledOn = todayISO(); }
      }, { undo: 'edit loan' });
      sheet.close(); toast('Loan updated', { undo: true });
      return;
    }
    const date = f.date.value || todayISO();
    if (dueDate && dueDate < date) return fail('Due date can’t be before the loan date.', f.dueDate);
    const accountId = f.account.value || null;
    const loanId = uid('loan');
    commit((d) => {
      const l = { id: loanId, direction: dir, person, phone, amount, date, dueDate, note, accountId, events: [], settled: false, createdAt: now, meta: {} };
      if (accountId) {
        const txnId = uid('txn');
        l.meta.txnId = txnId;
        d.transactions.push({ id: txnId, kind: dir === 'lent' ? 'lend_out' : 'borrow_in', amount, accountId, categoryId: null, note: loanNote(l), date, tags: [], createdAt: now, updatedAt: now, meta: { loanId } });
        d.settings.lastAccountId = accountId;
      }
      d.loans.push(l);
    }, { undo: 'new loan' });
    vibrate();
    sheet.close();
    toast(dir === 'lent' ? `${person} owes you ৳${num(amount)}` : `You owe ${person} ৳${num(amount)}`, { undo: true });
  };
}
function loanNote(l) { return `${l.direction === 'lent' ? 'Lent to' : 'Borrowed from'} ${l.person}${l.note ? ' · ' + l.note : ''}`; }

// ---------- repayment ----------
function openRepay(id) {
  const l = loans().find((x) => x.id === id);
  if (!l) return;
  const lent = l.direction === 'lent';
  const rem = remaining(l);
  const accts = activeAccounts();
  const def = l.accountId && account(l.accountId) && !account(l.accountId).archived ? l.accountId : accts[0]?.id || '';
  const sheet = openSheet({
    title: lent ? `${l.person} paid you back` : `You paid ${l.person} back`,
    body: `
      <form class="stack" novalidate>
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" value="${rem / 100}" aria-label="Amount" autofocus></div>
        <p class="small muted center">${money(rem)} ${lent ? 'still owed to you' : 'still to pay'}${repaid(l) ? ` · ${money(repaid(l))} repaid so far` : ''}</p>
        <div class="grid2">
          <label class="field"><span class="field-label">${lent ? 'Received in' : 'Paid from'}</span><select class="input" name="account"><option value="">Just track it (no account)</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === def ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          ${field({ label: 'Date', name: 'date', type: 'date', value: todayISO() })}
        </div>
        <p class="small muted" data-after></p>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save repayment</button>
      </form>`,
  });
  const f = sheet.el.querySelector('form');
  const after = () => {
    const a = parseMoney(f.amount.value);
    sheet.el.querySelector('[data-after]').innerHTML = isNaN(a) || a <= 0 ? '' : a >= rem ? `${icon('check', 14)} This settles the loan.` : `${money(rem - a)} will still be ${lent ? 'owed to you' : 'left to pay'}.`;
  };
  f.amount.oninput = after; after();
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = sheet.el.querySelector('.form-error');
    const a = parseMoney(f.amount.value);
    if (isNaN(a) || a <= 0) { err.textContent = 'Enter an amount.'; err.hidden = false; vibrate(30); return; }
    if (a > rem) { err.textContent = `That’s more than the ৳${num(rem)} left.`; err.hidden = false; vibrate(30); return; }
    const date = f.date.value || todayISO();
    const accountId = f.account.value || null;
    const now = new Date().toISOString();
    commit((d) => {
      const x = d.loans.find((v) => v.id === id);
      const ev = { id: uid('ev'), type: 'repay', amount: a, date, accountId, txnId: null };
      if (accountId) {
        ev.txnId = uid('txn');
        d.transactions.push({ id: ev.txnId, kind: lent ? 'lend_back' : 'borrow_back', amount: a, accountId, categoryId: null, note: lent ? `${x.person} paid back` : `Paid back ${x.person}`, date, tags: [], createdAt: now, updatedAt: now, meta: { loanId: id } });
      }
      x.events = [...(x.events || []), ev];
      if (repaid(x) >= x.amount) { x.settled = true; x.settledOn = date; }
    }, { undo: 'repayment' });
    vibrate(20);
    sheet.close();
    toast(a >= rem ? `All settled with ${l.person}` : `Saved ৳${num(a)} · ৳${num(rem - a)} left`, { undo: true });
  };
}

// ---------- settle without (full) payment ----------
function openSettle(id) {
  const l = loans().find((x) => x.id === id);
  if (!l) return;
  const rem = remaining(l);
  const lent = l.direction === 'lent';
  const sheet = openSheet({
    title: `Settle with ${l.person}?`,
    body: `<p class="muted">${money(rem)} is still ${lent ? 'owed to you' : 'unpaid'}. Choose what happened:</p>
      <button class="btn primary wide" data-s="paid">${lent ? 'They paid it all back' : 'I paid it all back'}</button>
      <button class="btn soft wide" data-s="forgive">${lent ? 'Let it go (forgive the rest)' : 'They said no need to pay'}</button>`,
  });
  sheet.el.onclick = (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    sheet.close();
    if (b.dataset.s === 'paid') { setTimeout(() => openRepay(id), 200); return; }
    commit((d) => { const x = d.loans.find((v) => v.id === id); x.settled = true; x.settledOn = todayISO(); x.events = [...(x.events || []), { id: uid('ev'), type: 'writeoff', amount: rem, date: todayISO() }]; }, { undo: 'settle' });
    toast(`Settled with ${l.person}`, { undo: true });
  };
}

// ---------- loan detail ----------
function openLoan(id) {
  const l = loans().find((x) => x.id === id);
  if (!l) return;
  const lent = l.direction === 'lent';
  const events = [{ type: 'start', amount: l.amount, date: l.date, accountId: l.accountId }, ...(l.events || [])];
  const sheet = openSheet({
    title: `${lent ? 'Lent to' : 'Borrowed from'} ${l.person}`,
    body: `
      <div class="detail-top">${avatar(l.person, 48)}<div class="stack-tight"><span class="muted small">${l.settled ? 'Settled' : lent ? 'Owes you' : 'You owe'}</span><span class="big-amount amt">${money(l.settled ? l.amount : remaining(l))}</span></div></div>
      ${l.note ? `<p class="muted small">${esc(l.note)}</p>` : ''}
      <h3 class="section-label">TIMELINE</h3>
      <div class="card list">${events.map((ev) => `<div class="row static"><span class="row-text"><span class="row-title">${ev.type === 'start' ? (lent ? 'Lent' : 'Borrowed') : ev.type === 'repay' ? (lent ? 'Paid back to you' : 'You paid back') : 'Rest let go'}</span>
        <span class="row-sub">${longDate(ev.date)}${ev.accountId && account(ev.accountId) ? ' · ' + esc(account(ev.accountId).name) : ''}</span></span><span class="strong amt">${money(ev.amount)}</span></div>`).join('')}
        ${l.dueDate ? `<div class="row static"><span class="row-text"><span class="row-title">Due date</span><span class="row-sub">${longDate(l.dueDate)}</span></span>${isOverdue(l) ? '<span class="pill tone-amber">Overdue</span>' : ''}</div>` : ''}</div>
      <div class="btn-row"><button class="btn soft" data-act="edit">${icon('edit', 16)} Edit</button>${l.settled ? '<button class="btn soft" data-act="reopen">Reopen</button>' : ''}</div>`,
  });
  sheet.el.onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'edit') { sheet.close(); setTimeout(() => openLoanForm({ existing: l }), 200); }
    else if (a.dataset.act === 'reopen') {
      commit((d) => { const x = d.loans.find((v) => v.id === id); x.settled = false; x.settledOn = null; x.events = (x.events || []).filter((ev) => ev.type !== 'writeoff'); }, { undo: 'reopen' });
      sheet.close(); toast('Loan reopened', { undo: true });
    }
  };
}

// ---------- person history ----------
function openPerson(name) {
  const list = loans().filter((l) => l.person.trim().toLowerCase() === name.toLowerCase()).sort((a, b) => b.date.localeCompare(a.date));
  const p = people().find((x) => x.name.toLowerCase() === name.toLowerCase());
  const net = p.owesMe - p.iOwe;
  const sheet = openSheet({
    title: name,
    body: `
      <div class="detail-top">${avatar(name, 48)}<div class="stack-tight"><span class="muted small">${net > 0 ? 'Owes you' : net < 0 ? 'You owe' : 'All even'}</span><span class="big-amount amt ${net > 0 ? 'green' : net < 0 ? 'red' : ''}">${money(Math.abs(net))}</span></div></div>
      <div class="btn-row"><button class="btn soft" data-new="lent">Lend more</button><button class="btn soft" data-new="borrowed">Borrow</button></div>
      <h3 class="section-label">ALL LOANS</h3>
      <div class="card list">${list.map((l) => `<button class="row" data-open="${esc(l.id)}"><span class="row-text"><span class="row-title">${l.direction === 'lent' ? 'You lent' : 'You borrowed'} ${money(l.amount)}</span>
        <span class="row-sub">${shortDate(l.date)}${l.note ? ' · ' + esc(l.note) : ''}</span></span><span class="small ${l.settled ? 'muted' : l.direction === 'lent' ? 'green' : 'red'}">${l.settled ? 'Settled' : money(remaining(l)) + ' left'}</span></button>`).join('')}</div>`,
  });
  sheet.el.onclick = (e) => {
    const n = e.target.closest('[data-new]');
    if (n) { sheet.close(); setTimeout(() => openLoanForm({ direction: n.dataset.new, person: name, }), 200); return; }
    const o = e.target.closest('[data-open]');
    if (o) { sheet.close(); setTimeout(() => openLoan(o.dataset.open), 200); }
  };
}
