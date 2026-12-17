// Summary: the month at a glance.
import { state, commit, sortTxns, category, account } from '../store.js';
import { money, shortDate } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, emptyState } from '../ui.js';
import { periodFor, totalsFor, daysLeft, accountsTotal, budgetWarnings } from '../stats.js';
import { tuitionSummary } from './tuition.js';
import { loanTotals, remaining as loanRemaining } from './lend.js';
import { statusOf } from './tuition.js';
import * as drive from '../drive.js';
import { todayISO, parseISO, localISO } from '../format.js';
import { balanceOf, isCredit } from '../store.js';

const OTHER = '#9AA0AA';

function greeting() {
  const h = new Date().getHours();
  const name = state.data.settings.name ? `, ${state.data.settings.name.split(' ')[0]}` : '';
  return (h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + name;
}

function quip(t, p, budget) {
  if (!state.data.settings.jokes) return '';
  const left = daysLeft(p);
  const pct = budget ? t.expense / budget * 100 : null;
  if (!t.expense && !t.income) return 'Fresh month. Clean slate. Don’t blow it.';
  if (pct !== null && pct >= 100) return 'Over budget. The wallet has filed a complaint.';
  if (pct !== null && pct >= 85) return `${left} days to go and the budget is sweating.`;
  if (pct !== null && pct < 50 && left < 12) return 'Under budget this month. Who are you?';
  if (t.left < 0) return 'Spending more than earning. Bold strategy.';
  if (left <= 3) return `New month in ${left} day${left === 1 ? '' : 's'}. Hang in there.`;
  return `${left} days left in this budget month.`;
}

function donut(cats, total) {
  if (!total) return '';
  const top = cats.slice(0, 3);
  const rest = total - top.reduce((a, c) => a + c.amount, 0);
  const parts = [...top.map((c) => ({ name: c.cat?.name || 'Other', color: c.cat?.color || OTHER, amount: c.amount })), ...(rest > 0 ? [{ name: 'Everything else', color: OTHER, amount: rest }] : [])];
  let off = 25;
  const circ = parts.map((p) => {
    const len = p.amount / total * 100;
    const seg = `<circle cx="21" cy="21" r="15.9155" fill="none" stroke="${p.color}" stroke-width="5" stroke-dasharray="${Math.max(0, len - 0.6).toFixed(2)} ${(100 - len + 0.6).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"></circle>`;
    off = (off - len + 100) % 100;
    return seg;
  }).join('');
  const k = total >= 100000 * 100 ? (total / 100 / 100000).toFixed(1) + 'L' : total >= 1000 * 100 ? (total / 100 / 1000).toFixed(1) + 'k' : String(Math.round(total / 100));
  return `<section class="card donut-card">
    <div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Spending by category"><circle cx="21" cy="21" r="15.9155" fill="none" stroke="#22262D" stroke-width="5"></circle>${circ}</svg>
      <div class="donut-mid"><span>spent</span><strong class="amt">${k}</strong></div></div>
    <div class="legend">${parts.map((p) => `<div><span class="lg-name"><i style="background:${p.color}"></i>${esc(p.name)}</span><span class="amt">${money(p.amount)}</span></div>`).join('')}</div>
  </section>`;
}

// Things worth knowing today: tuition due, loans due, bills tomorrow, card bills.
export function reminders() {
  const s = state.data.settings;
  const out = [];
  const today = todayISO();
  const plus = (n) => { const d = parseISO(today); d.setDate(d.getDate() + n); return localISO(d); };
  if (s.remindTuition !== false) for (const st of state.data.students.filter((x) => !x.archived)) {
    const r = statusOf(st);
    if (r.due && (r.owed > 0 || st.payType === 'flexible')) out.push({ icon: 'cap', color: '#4ADE80', text: `${st.name}’s tuition is due${r.owed ? ': ' + money(r.owed) : ''}`, href: `#/student/${st.id}` });
  }
  if (s.remindLoans !== false) for (const l of state.data.loans) {
    if (l.settled || !l.dueDate || loanRemaining(l) <= 0) continue;
    if (l.dueDate < today) out.push({ icon: 'swap', color: '#FBBF24', text: l.direction === 'lent' ? `${l.person} is late paying back ${money(loanRemaining(l))}` : `You’re late paying ${l.person} back ${money(loanRemaining(l))}`, href: '#/lend' });
    else if (l.dueDate <= plus(2)) out.push({ icon: 'swap', color: '#FBBF24', text: l.direction === 'lent' ? `${l.person} should pay you back ${money(loanRemaining(l))} soon` : `Pay ${l.person} back ${money(loanRemaining(l))} by ${l.dueDate === today ? 'today' : 'soon'}`, href: '#/lend' });
  }
  if (s.remindRecurring !== false) for (const r of state.data.recurring.filter((x) => x.active && x.nextDate === plus(1))) out.push({ icon: 'repeat', color: '#A78BFA', text: `Tomorrow: ${r.note} ${money(r.amount)} will be added`, href: '#/recurring' });
  for (const a of state.data.accounts.filter((x) => !x.archived && isCredit(x) && x.dueDay)) {
    const b = balanceOf(a.id);
    if (b >= 0) continue;
    for (let i = 0; i <= 3; i++) if (parseISO(plus(i)).getDate() === a.dueDay) { out.push({ icon: 'card', color: '#FF7A7A', text: `${a.name} card bill ${money(-b)} is due ${i === 0 ? 'today' : i === 1 ? 'tomorrow' : `in ${i} days`}`, href: '#/accounts' }); break; }
  }
  return out;
}

function syncChip() {
  if (!drive.isConnected()) return '';
  const st = drive.sync.status;
  if (st === 'syncing') return '<span class="sync-chip">Syncing…</span>';
  if (st === 'error') return `<button class="sync-chip err" data-act="sync" title="${esc(drive.sync.message)}">Sync problem</button>`;
  if (st === 'signin') return '<button class="sync-chip warn" data-act="sync">Tap to sync</button>';
  return '<span class="sync-chip ok">● Synced</span>';
}

export function render(root) {
  const s = state.data.settings;
  const p = periodFor();
  const t = totalsFor(p);
  const budget = s.monthlyBudget || 0;
  const hasAnything = state.data.accounts.length || state.data.transactions.length;
  const hideBtn = `<button class="icon-btn" data-act="hide" aria-label="${s.hideAmounts ? 'Show amounts' : 'Hide amounts'}" aria-pressed="${!!s.hideAmounts}">${icon(s.hideAmounts ? 'eyeoff' : 'eye', 18)}</button>`;
  const head = `<header class="page-head"><div class="stack-tight"><span class="muted small">${esc(greeting())}</span><span class="brand">Broke<span>Boy</span></span></div>
    <div class="head-btns">${hideBtn}<a class="icon-btn" href="#/settings" aria-label="Settings">${icon('gear', 18)}</a></div></header>`;

  if (!hasAnything) {
    root.innerHTML = head + emptyState('wallet', 'Welcome to BrokeBoy', 'Start by adding where your money lives: cash, bKash, a bank. Then tap + to add what you spend.', '<a class="btn primary" href="#/accounts">Add your accounts</a>');
    bind(root);
    return;
  }

  const tu = tuitionSummary();
  const lt = loanTotals();
  const warns = budgetWarnings(p);
  const recent = sortTxns(state.data.transactions).slice(0, 4);
  const q = quip(t, p, budget);

  root.innerHTML = `${head}
    <section class="hero">
      <div class="hero-top"><span>Left this month</span>${syncChip() || `<span class="small">${esc(p.label)}</span>`}</div>
      <span class="hero-amt amt ${t.left < 0 ? 'neg' : ''}">${money(t.left)}</span>
      <div class="hero-io"><span class="green">↑ In <span class="amt">${money(t.income)}</span></span><span class="red">↓ Out <span class="amt">${money(t.expense)}</span></span></div>
      ${q ? `<span class="hero-quip">${esc(q)}</span>` : ''}
    </section>
    ${(() => { const r = reminders(); return r.length ? `<section class="card heads"><span class="section-label">HEADS UP</span>${r.slice(0, 3).map((x) => `<a class="head-row" href="${x.href}">${iconBox(x.icon, x.color, 30)}<span>${x.text}</span></a>`).join('')}${r.length > 3 ? `<span class="small muted">+${r.length - 3} more</span>` : ''}</section>` : ''; })()}
    <div class="grid2">
      <a class="card stat" href="#/accounts"><span>All accounts</span><strong class="amt">${money(accountsTotal())}</strong></a>
      ${tu.count ? `<a class="card stat" href="#/tuition"><span>Tuition still due</span><strong class="amt ${tu.due ? 'green' : ''}">${money(tu.due)}</strong></a>`
        : `<a class="card stat" href="#/lend"><span>${lt.owesMe >= lt.iOwe ? 'Owed to you' : 'You owe'}</span><strong class="amt ${lt.owesMe >= lt.iOwe ? 'green' : 'red'}">${money(Math.abs(lt.owesMe - lt.iOwe))}</strong></a>`}
    </div>
    ${budget ? `<a class="card budget-card" href="#/budgets">
      <div class="bc-top"><span class="strong">Monthly budget</span><span class="muted"><span class="amt">${money(t.expense)}</span> / <span class="amt">${money(budget)}</span></span></div>
      <div class="bar thick"><span style="width:${Math.min(100, t.expense / budget * 100).toFixed(1)}%;background:${t.expense >= budget ? 'var(--red)' : t.expense >= budget * 0.8 ? 'var(--amber)' : 'var(--lime)'}"></span></div>
      ${warns.length ? `<span class="small ${warns[0].pct >= 100 ? 'red' : 'amber'}">⚠ ${esc(warns[0].cat.name)} is at ${Math.round(warns[0].pct)}% of its budget${warns.length > 1 ? ` · ${warns.length - 1} more` : ''}</span>`
        : `<span class="small muted">${Math.round(t.expense / budget * 100)}% used · ${daysLeft(p)} days left</span>`}
    </a>` : `<a class="card budget-card set" href="#/budgets"><span class="strong">Set a monthly budget</span><span class="small muted">Get warnings before you overspend ›</span></a>`}
    ${donut(t.cats, t.expense)}
    ${lt.owesMe || lt.iOwe ? (tu.count ? `<a class="card mini-row" href="#/lend"><span>${icon('swap', 18)} ${lt.owesMe ? `People owe you <span class="amt green">${money(lt.owesMe)}</span>` : ''}${lt.owesMe && lt.iOwe ? ' · ' : ''}${lt.iOwe ? `you owe <span class="amt red">${money(lt.iOwe)}</span>` : ''}</span><span class="muted">›</span></a>` : '') : ''}
    <div class="page-head"><h2 class="section-label">RECENT</h2><a class="link-btn" href="#/history">See all ›</a></div>
    ${recent.length ? `<div class="card list">${recent.map(rowHTML).join('')}</div>` : '<p class="muted small">Nothing yet. Tap + to add your first expense.</p>'}
    <div class="bottom-space"></div>`;
  bind(root);
}

function rowHTML(t) {
  const c = category(t.categoryId), a = account(t.accountId);
  const isIn = ['income', 'lend_back', 'borrow_in'].includes(t.kind);
  const amt = t.kind === 'transfer' ? money(t.amount) : money(isIn ? t.amount : -t.amount, { sign: isIn, cls: isIn ? 'green' : (t.kind === 'expense' ? 'red' : '') });
  const ib = iconBox(t.kind === 'transfer' ? 'swap' : (c?.icon || 'users'), c?.color || (t.kind === 'transfer' ? OTHER : '#5EEAD4'));
  return `<a class="row" href="#/history"><span class="row-main">${ib}<span class="row-text"><span class="row-title">${esc(t.note || c?.name || (t.kind === 'transfer' ? 'Transfer' : 'Entry'))}</span><span class="row-sub">${esc(a?.name || '')} · ${shortDate(t.date)}</span></span></span><span class="strong amt">${amt}</span></a>`;
}

function bind(root) {
  root.onclick = (e) => {
    if (e.target.closest('[data-act=hide]')) commit((d) => { d.settings.hideAmounts = !d.settings.hideAmounts; });
    if (e.target.closest('[data-act=sync]')) drive.syncNow({ interactive: true }).catch((er) => import('../ui.js').then((u) => u.toast(er.message)));
  };
}
