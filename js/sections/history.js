// All transactions: search, filters, swipe to delete, tap to edit.
import { state, commit, account, category, sortTxns } from '../store.js';
import { money, longDate, todayISO, parseISO, localISO } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, toast, emptyState, vibrate } from '../ui.js';
import { openAdd } from './add.js';

const view = { q: '', kind: 'all', range: 'month' };
const KIND_LABEL = { lend_out: 'Lent', lend_back: 'Repaid to you', borrow_in: 'Borrowed', borrow_back: 'You repaid' };

export function render(root) {
  root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/summary">${icon('back', 18)} Summary</a></header>
    <h1 class="title">All transactions</h1>
    <label class="search">${icon('search', 18)}<input class="input" type="search" name="q" placeholder="Search “kacchi”, “bKash”, #eid, 500…" value="${esc(view.q)}" autocomplete="off" aria-label="Search transactions"></label>
    <div class="chips filter-row" role="group" aria-label="Filter">
      ${[['all', 'All'], ['expense', 'Expenses'], ['income', 'Income'], ['transfer', 'Transfers'], ['loan', 'Loans']].map(([k, l]) => `<button type="button" class="chip ${view.kind === k ? 'chip-on' : ''}" data-kind="${k}" aria-pressed="${view.kind === k}">${l}</button>`).join('')}
    </div>
    <label class="field range"><select class="input" name="range" aria-label="Time period">
      ${[['month', 'This month'], ['last', 'Last month'], ['3m', 'Last 3 months'], ['year', 'This year'], ['all', 'All time']].map(([k, l]) => `<option value="${k}" ${view.range === k ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label>
    <div data-results></div>
    <div class="bottom-space"></div>`;
  const results = root.querySelector('[data-results]');
  paint(results);

  root.querySelector('[name=q]').addEventListener('input', (e) => { view.q = e.target.value; paint(results); });
  root.querySelector('[name=range]').addEventListener('change', (e) => { view.range = e.target.value; paint(results); });
  root.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    view.kind = b.dataset.kind;
    root.querySelectorAll('[data-kind]').forEach((x) => { const on = x === b; x.classList.toggle('chip-on', on); x.setAttribute('aria-pressed', on); });
    paint(results);
  }));
  results.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { deleteTxn(del.dataset.del); return; }
    const row = e.target.closest('[data-open]');
    if (row && !row.closest('.swiped')) openAdd({ editId: row.dataset.open });
    else if (row) row.closest('.swipe').classList.remove('swiped');
  });
  enableSwipe(results);
}

function inRange(date) {
  const t = parseISO(todayISO());
  const y = t.getFullYear(), m = t.getMonth();
  const startOf = (yy, mm) => localISO(new Date(yy, mm, 1));
  switch (view.range) {
    case 'month': return date >= startOf(y, m);
    case 'last': return date >= startOf(y, m - 1) && date < startOf(y, m);
    case '3m': return date >= startOf(y, m - 2);
    case 'year': return date >= `${y}-01-01`;
    default: return true;
  }
}

function matches(t) {
  if (view.kind === 'expense' && t.kind !== 'expense') return false;
  if (view.kind === 'income' && t.kind !== 'income') return false;
  if (view.kind === 'transfer' && t.kind !== 'transfer') return false;
  if (view.kind === 'loan' && !KIND_LABEL[t.kind]) return false;
  if (!inRange(t.date)) return false;
  const q = view.q.trim().toLowerCase();
  if (!q) return true;
  const c = category(t.categoryId), a = account(t.accountId), b = account(t.toAccountId);
  const hay = [t.note, c?.name, a?.name, a?.nickname, b?.name, ...(t.tags || []).map((x) => '#' + x), String(t.amount / 100), KIND_LABEL[t.kind]].filter(Boolean).join(' ').toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w.replace(/,/g, '')));
}

function paint(box) {
  const list = sortTxns(state.data.transactions.filter(matches));
  if (!state.data.transactions.length) {
    box.innerHTML = emptyState('doc', 'Nothing here yet', 'Tap the + button to add your first expense or income.');
    return;
  }
  if (!list.length) {
    box.innerHTML = emptyState('search', 'No matches', 'Try another word, or a different time period.');
    return;
  }
  let spent = 0, earned = 0;
  for (const t of list) { if (t.kind === 'expense') spent += t.amount; else if (t.kind === 'income') earned += t.amount; }
  const groups = [];
  for (const t of list) {
    const g = groups[groups.length - 1];
    if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
  }
  box.innerHTML = `
    <div class="totals-line"><span>${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span>
      ${spent ? `<span class="red">Spent <span class="amt">${money(spent)}</span></span>` : ''}
      ${earned ? `<span class="green">Earned <span class="amt">${money(earned)}</span></span>` : ''}</div>
    ${groups.slice(0, 120).map((g) => `
      <h2 class="section-label">${dayLabel(g.date)}</h2>
      <div class="card list">${g.items.map(rowHTML).join('')}</div>`).join('')}
    ${groups.length > 120 ? '<p class="muted small center">Showing the latest 120 days. Narrow the search to see older entries.</p>' : ''}`;
}

function dayLabel(iso) {
  const t = todayISO();
  if (iso === t) return 'TODAY';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (iso === localISO(y)) return 'YESTERDAY';
  return longDate(iso).toUpperCase();
}

function rowHTML(t) {
  const a = account(t.accountId);
  let ib, title, sub, amt;
  if (t.kind === 'transfer') {
    const b = account(t.toAccountId);
    ib = iconBox('swap', '#9AA0AA');
    title = t.note || 'Transfer';
    sub = `${esc(a?.name || '?')} → ${esc(b?.name || '?')}`;
    amt = money(t.amount);
  } else if (KIND_LABEL[t.kind]) {
    const inflow = t.kind === 'lend_back' || t.kind === 'borrow_in';
    ib = iconBox('users', '#5EEAD4');
    title = t.note || KIND_LABEL[t.kind];
    sub = `${KIND_LABEL[t.kind]} · ${esc(a?.name || '?')}`;
    amt = money(inflow ? t.amount : -t.amount, { sign: true, cls: inflow ? 'green' : '' });
  } else {
    const c = category(t.categoryId);
    ib = iconBox(c?.icon || 'dots', c?.color || '#9AA0AA');
    title = t.note || c?.name || (t.kind === 'income' ? 'Income' : 'Expense');
    const bits = [esc(c?.name || ''), esc(a?.name || '?')];
    if (t.meta?.fx) bits.push(`${esc(t.meta.fx.currency)} ${(t.meta.fx.amount / 100).toLocaleString('en')}`);
    if (t.meta?.split) bits.push(`split with ${t.meta.split.people.length}`);
    if (t.tags?.length) bits.push(t.tags.map((x) => '#' + esc(x)).join(' '));
    sub = bits.filter(Boolean).join(' · ');
    amt = money(t.kind === 'income' ? t.amount : -t.amount, { sign: t.kind === 'income', cls: t.kind === 'income' ? 'green' : 'red' });
  }
  const extras = `${t.receiptId ? `<span class="tiny-ico" title="Has receipt">${icon('cam', 13)}</span>` : ''}${t.meta?.recurringId ? `<span class="tiny-ico" title="Repeats monthly">${icon('repeat', 13)}</span>` : ''}`;
  return `<div class="swipe">
      <button type="button" class="swipe-del" data-del="${esc(t.id)}" aria-label="Delete ${esc(title)}">Delete</button>
      <button type="button" class="row swipe-fg" data-open="${esc(t.id)}">
        <span class="row-main">${ib}<span class="row-text"><span class="row-title">${esc(title)}</span><span class="row-sub">${sub}</span></span></span>
        <span class="row-right"><span class="strong amt">${amt}</span>${extras ? `<span class="row-icons">${extras}</span>` : ''}</span>
      </button></div>`;
}

function deleteTxn(id) {
  const t = state.data.transactions.find((x) => x.id === id);
  if (!t) return;
  if (KIND_LABEL[t.kind]) { toast('Loan entries are managed in the Lend tab'); return; }
  const label = t.note || category(t.categoryId)?.name || 'entry';
  commit((d) => { d.transactions = d.transactions.filter((x) => x.id !== id && x.meta?.feeFor !== id); }, { undo: 'delete' });
  vibrate();
  toast(`Deleted “${label}”`, { undo: true });
}

// Swipe a row left to show Delete.
function enableSwipe(box) {
  let startX = 0, startY = 0, cur = null, dx = 0, locked = null;
  box.addEventListener('touchstart', (e) => {
    const fg = e.target.closest('.swipe-fg');
    box.querySelectorAll('.swiped').forEach((s) => { if (!fg || s !== fg.parentElement) s.classList.remove('swiped'); });
    if (!fg) return;
    cur = fg; startX = e.touches[0].clientX; startY = e.touches[0].clientY; dx = 0; locked = null;
  }, { passive: true });
  box.addEventListener('touchmove', (e) => {
    if (!cur) return;
    const mx = e.touches[0].clientX - startX, my = e.touches[0].clientY - startY;
    if (locked === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (locked !== 'x') return;
    const base = cur.parentElement.classList.contains('swiped') ? -88 : 0;
    dx = Math.max(-120, Math.min(0, base + mx));
    cur.style.transition = 'none';
    cur.style.transform = `translateX(${dx}px)`;
  }, { passive: true });
  box.addEventListener('touchend', () => {
    if (!cur) return;
    cur.style.transition = '';
    cur.style.transform = '';
    if (locked === 'x') cur.parentElement.classList.toggle('swiped', dx < -50);
    cur = null;
  });
}
