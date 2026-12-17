// Numbers for Summary and Insights. All amounts in paisa.
import { state, balanceOf, activeAccounts, isCredit, category } from './store.js';
import { todayISO, parseISO, localISO } from './format.js';

// The budget month, e.g. 25 Nov – 24 Dec when "budget month starts" is the 25th.
export function periodFor(iso = todayISO(), offset = 0) {
  const startDay = Math.min(28, Math.max(1, state.data.settings.budgetStartDay || 1));
  const d = parseISO(iso);
  let y = d.getFullYear(), m = d.getMonth();
  if (d.getDate() < startDay) m -= 1;
  m += offset;
  const start = new Date(y, m, startDay);
  const end = new Date(y, m + 1, startDay - 1);
  return { start: localISO(start), end: localISO(end), label: periodLabel(start, end, startDay) };
}
function periodLabel(start, end, startDay) {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (startDay === 1) return `${M[start.getMonth()]} ${start.getFullYear()}`;
  return `${start.getDate()} ${M[start.getMonth()]} – ${end.getDate()} ${M[end.getMonth()]}`;
}
export function daysLeft(p) { return Math.max(0, Math.round((parseISO(p.end) - parseISO(todayISO())) / 86400000)); }

export function inPeriod(t, p) { return t.date >= p.start && t.date <= p.end; }

export function totalsFor(p) {
  let income = 0, expense = 0;
  const byCat = {};
  for (const t of state.data.transactions) {
    if (!inPeriod(t, p)) continue;
    if (t.kind === 'income') income += t.amount;
    else if (t.kind === 'expense') { expense += t.amount; byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount; }
  }
  const cats = Object.entries(byCat).map(([id, amount]) => ({ id, amount, cat: category(id) })).sort((a, b) => b.amount - a.amount);
  return { income, expense, left: income - expense, cats };
}

export function dailySpending(p) {
  const days = [];
  const s = parseISO(p.start), e = parseISO(p.end);
  const map = {};
  for (const t of state.data.transactions) if (t.kind === 'expense' && inPeriod(t, p)) map[t.date] = (map[t.date] || 0) + t.amount;
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) { const iso = localISO(d); days.push({ date: iso, amount: map[iso] || 0 }); }
  return days;
}

export function spentByDay(y, m) {
  const map = {};
  const pre = `${y}-${String(m + 1).padStart(2, '0')}-`;
  for (const t of state.data.transactions) if (t.kind === 'expense' && t.date.startsWith(pre)) map[t.date] = (map[t.date] || 0) + t.amount;
  return map;
}

// ---------- budgets ----------
export function categoryBudgets(p) {
  const { cats } = totalsFor(p);
  const spent = Object.fromEntries(cats.map((c) => [c.id, c.amount]));
  return Object.entries(state.data.budgets || {}).filter(([, v]) => v > 0).map(([id, limit]) => {
    const s = spent[id] || 0;
    return { id, cat: category(id), limit, spent: s, pct: limit ? s / limit * 100 : 0 };
  }).filter((b) => b.cat).sort((a, b) => b.pct - a.pct);
}
export function budgetWarnings(p) {
  const st = state.data.settings;
  return categoryBudgets(p).filter((b) => (b.pct >= 100 && st.warn100 !== false) || (b.pct >= 80 && st.warn80 !== false));
}
export function eventSpent(ev) {
  const tag = (ev.tag || '').toLowerCase();
  return state.data.transactions.filter((t) => t.kind === 'expense' && tag && (t.tags || []).includes(tag)).reduce((a, t) => a + t.amount, 0);
}

// ---------- net worth ----------
function loanRemainingAt(l, iso) {
  if (l.date > iso) return 0;
  if (l.settled && l.settledOn && l.settledOn <= iso) return 0;
  const repaid = (l.events || []).filter((e) => e.type === 'repay' && e.date <= iso).reduce((a, e) => a + e.amount, 0);
  return Math.max(0, l.amount - repaid);
}
export function netWorthAt(iso) {
  let total = 0;
  for (const a of state.data.accounts) {
    const created = (a.createdAt || '').slice(0, 10) || '0000-00-00';
    if (created > iso) continue;
    let bal = a.opening || 0;
    for (const t of state.data.transactions) {
      if (t.date > iso) continue;
      if (t.kind === 'transfer') { if (t.accountId === a.id) bal -= t.amount; if (t.toAccountId === a.id) bal += t.amount; }
      else if (t.accountId === a.id) bal += ['income', 'lend_back', 'borrow_in'].includes(t.kind) ? t.amount : -t.amount;
    }
    total += bal;
  }
  for (const l of state.data.loans) total += (l.direction === 'lent' ? 1 : -1) * loanRemainingAt(l, iso);
  return total;
}
export function netWorthNow() {
  let total = 0;
  for (const a of activeAccounts()) total += balanceOf(a.id);
  for (const a of state.data.accounts.filter((x) => x.archived)) total += balanceOf(a.id);
  for (const l of state.data.loans) total += (l.direction === 'lent' ? 1 : -1) * loanRemainingAt(l, todayISO());
  return total;
}
export function netWorthSeries(months = 6) {
  const t = parseISO(todayISO());
  const pts = [];
  // Only count months after the first account or entry existed.
  const starts = [...state.data.accounts.map((a) => (a.createdAt || '').slice(0, 10)), ...state.data.transactions.map((x) => x.date)].filter(Boolean).sort();
  const since = starts[0] || todayISO();
  for (let i = months - 1; i >= 1; i--) {
    const end = new Date(t.getFullYear(), t.getMonth() - i + 1, 0);
    if (localISO(end) < since) continue;
    pts.push({ date: localISO(end), value: netWorthAt(localISO(end)) });
  }
  pts.push({ date: todayISO(), value: netWorthNow() });
  return pts;
}

// ---------- streaks ----------
// Current run of days (up to today) with no spending in a category, and the best run this year.
export function streaks() {
  const today = todayISO();
  const yearStart = today.slice(0, 4) + '-01-01';
  const firstDate = state.data.transactions.reduce((m, t) => (t.date < m ? t.date : m), today);
  const from = firstDate > yearStart ? firstDate : yearStart;
  const spendDays = {};
  for (const t of state.data.transactions) {
    if (t.kind !== 'expense' || t.date < from) continue;
    (spendDays[t.categoryId] ||= new Set()).add(t.date);
  }
  const out = [];
  for (const id of ['shopping', 'fun', 'food']) {
    if (!category(id) || !spendDays[id]) continue;
    const set = spendDays[id];
    let cur = 0;
    for (let d = parseISO(today); localISO(d) >= from; d.setDate(d.getDate() - 1)) { if (set.has(localISO(d))) break; cur++; }
    let best = 0, run = 0;
    for (let d = parseISO(from); localISO(d) <= today; d.setDate(d.getDate() + 1)) { if (set.has(localISO(d))) run = 0; else { run++; best = Math.max(best, run); } }
    out.push({ id, cat: category(id), current: cur, best });
  }
  return out.sort((a, b) => b.current - a.current);
}

// Accounts minus card dues, for the Summary card.
export function accountsTotal() {
  let assets = 0;
  for (const a of activeAccounts()) { const b = balanceOf(a.id); if (!(isCredit(a) && b < 0)) assets += b; }
  return assets;
}
