// BrokeBoy data store: one JSON object, saved on the device (localStorage).
// Google Drive sync (section 6) will read and write this same object.

const KEY = 'brokeboy.data.v1';
export const SCHEMA_VERSION = 1;

export const state = { data: null, listeners: new Set(), lastUndo: null };

export function uid(prefix = 'id') {
  const r = (crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(2)) : [Math.random() * 1e9, Date.now()]);
  return `${prefix}_${Date.now().toString(36)}${Array.from(r).map((n) => n.toString(36)).join('')}`.slice(0, 24);
}

export const DEFAULT_EXPENSE_CATS = [
  ['food', 'Food', 'food', '#C6F432'], ['groceries', 'Groceries', 'cart', '#86EFAC'], ['transport', 'Transport', 'bus', '#FB923C'],
  ['rent', 'Rent', 'home', '#60A5FA'], ['bills', 'Bills', 'bolt', '#FACC15'], ['internet', 'Mobile & Internet', 'wifi', '#A78BFA'],
  ['shopping', 'Shopping', 'bag', '#F472B6'], ['health', 'Health', 'heart', '#F87171'], ['education', 'Education', 'book', '#38BDF8'],
  ['fun', 'Fun', 'fun', '#FDBA74'], ['family', 'Family', 'users', '#5EEAD4'], ['gifts', 'Gifts', 'gift', '#E879F9'],
  ['personal', 'Personal care', 'heart', '#FDA4AF'], ['travel', 'Travel', 'bus', '#67E8F9'], ['charity', 'Charity', 'heart', '#BEF264'],
  ['other', 'Other', 'dots', '#9AA0AA'], ['fees', 'Fees & charges', 'coin', '#CBD5E1'],
];
export const DEFAULT_INCOME_CATS = [
  ['salary', 'Salary', 'wallet', '#4ADE80'], ['tuition', 'Tuition', 'cap', '#4ADE80'], ['freelance', 'Freelance', 'doc', '#34D399'],
  ['business', 'Business', 'bag', '#2DD4BF'], ['gift_in', 'Gift', 'gift', '#A3E635'], ['other_in', 'Other income', 'coin', '#86EFAC'],
];

function freshData() {
  const now = new Date().toISOString();
  return {
    schema: SCHEMA_VERSION,
    meta: { createdAt: now, updatedAt: now, deviceId: uid('dev') },
    settings: {
      name: '', currency: 'BDT', numberStyle: 'lakh', digits: 'en', theme: 'dark', language: 'en',
      monthlyBudget: 0, budgetStartDay: 1, jokes: true, hideAmounts: false,
      onboarded: false, warn80: true, warn100: true, remindRecurring: true, remindTuition: true, remindLoans: true,
      lock: { enabled: false, pin: null, bio: null, after: 1 }, drive: {}, hideOnOpen: false, notify: false,
    },
    accounts: [],
    transactions: [],
    categories: [
      ...DEFAULT_EXPENSE_CATS.map(([id, name, icon, color]) => ({ id, kind: 'expense', name, icon, color, system: id === 'fees' })),
      ...DEFAULT_INCOME_CATS.map(([id, name, icon, color]) => ({ id, kind: 'income', name, icon, color })),
    ],
    favourites: [],
    loans: [],
    students: [],
    goals: [],
    budgets: {},
    recurring: [],
    events: [],
  };
}

function migrate(d) {
  // Fill anything missing so older saved data keeps working as the app grows.
  const base = freshData();
  for (const k of Object.keys(base)) if (d[k] === undefined) d[k] = base[k];
  d.settings = { ...base.settings, ...d.settings };
  d.meta = { ...base.meta, ...d.meta };
  d.schema = SCHEMA_VERSION;
  return d;
}

export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  if (raw) {
    try { state.data = migrate(JSON.parse(raw)); return; } catch (e) { console.warn('BrokeBoy: saved data unreadable, starting fresh', e); }
  }
  state.data = freshData();
}

let saveTimer = null;
export function saveNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KEY, JSON.stringify(state.data)); return true; } catch (e) { console.warn('BrokeBoy: could not save', e); return false; }
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 150);
}

export function subscribe(fn) { state.listeners.add(fn); return () => state.listeners.delete(fn); }
function emit() { for (const fn of state.listeners) fn(state.data); }

// Change the data. Pass undo:'label' to allow one-step undo of this change.
export function commit(mutator, { undo = null } = {}) {
  const before = undo ? JSON.stringify(state.data) : null;
  mutator(state.data);
  state.data.meta.updatedAt = new Date().toISOString();
  state.lastUndo = undo ? { label: undo, snapshot: before } : state.lastUndo;
  scheduleSave();
  emit();
}
export function undoLast() {
  if (!state.lastUndo) return false;
  state.data = migrate(JSON.parse(state.lastUndo.snapshot));
  state.lastUndo = null;
  saveNow();
  emit();
  return true;
}
export function replaceAll(data) {
  state.data = migrate(data);
  saveNow();
  emit();
}

// ---------- Accounts ----------
export const ACCOUNT_TYPES = {
  cash: { label: 'Cash', icon: 'wallet', hint: 'Wallet or cash at home' },
  mfs: { label: 'Mobile financial service', icon: 'phone', hint: 'bKash, Nagad, Rocket, Upay…' },
  bank: { label: 'Bank account', icon: 'bank', hint: 'Savings or current account' },
  card: { label: 'Card', icon: 'card', hint: 'Credit, debit or prepaid' },
};
export const PALETTE = ['#60A5FA', '#F472B6', '#FB923C', '#A78BFA', '#5EEAD4', '#FACC15', '#F87171', '#38BDF8', '#86EFAC', '#E879F9', '#C6F432', '#FDBA74'];
const KNOWN_COLORS = { bkash: '#F472B6', nagad: '#FB923C', rocket: '#A78BFA', upay: '#FACC15', wallet: '#C6F432', 'cash at home': '#C6F432' };

export function pickColor(name) {
  const k = name.trim().toLowerCase();
  if (KNOWN_COLORS[k]) return KNOWN_COLORS[k];
  const used = new Set(state.data.accounts.map((a) => a.color));
  return PALETTE.find((c) => !used.has(c)) || PALETTE[state.data.accounts.length % PALETTE.length];
}

// Transaction kinds. Loans move money but are not spending or income.
//   expense, income, transfer, lend_out (you lent), lend_back (they repaid you),
//   borrow_in (you borrowed), borrow_back (you repaid them)
export const MONEY_IN = new Set(['income', 'lend_back', 'borrow_in']);

export function isCredit(a) { return a.type === 'card' && a.cardKind === 'credit'; }

// Balance in paisa. For a credit card, a negative balance means money owed.
export function balanceOf(accountId) {
  const a = state.data.accounts.find((x) => x.id === accountId);
  if (!a) return 0;
  let bal = a.opening || 0;
  for (const t of state.data.transactions) {
    if (t.kind === 'transfer') {
      if (t.accountId === accountId) bal -= t.amount;
      if (t.toAccountId === accountId) bal += t.amount;
    } else if (t.accountId === accountId) {
      bal += MONEY_IN.has(t.kind) ? t.amount : -t.amount;
    }
  }
  return bal;
}

export function activeAccounts() { return state.data.accounts.filter((a) => !a.archived); }

export function totals() {
  let assets = 0, cardOwed = 0;
  for (const a of activeAccounts()) {
    const b = balanceOf(a.id);
    if (isCredit(a)) { if (b < 0) cardOwed += -b; else assets += b; } else assets += b;
  }
  return { assets, cardOwed };
}

export function accountTxns(accountId, limit = 20) {
  return state.data.transactions
    .filter((t) => t.accountId === accountId || t.toAccountId === accountId)
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
    .slice(0, limit);
}

export function category(id) { return state.data.categories.find((c) => c.id === id); }
export function account(id) { return state.data.accounts.find((a) => a.id === id); }

export function sortTxns(list) {
  return list.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}

// Categories ordered by how often they were used in the last 90 days.
export function categoriesByUse(kind) {
  const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const count = {};
  for (const t of state.data.transactions) if (t.kind === kind && t.date >= cutoff) count[t.categoryId] = (count[t.categoryId] || 0) + 1;
  return state.data.categories.filter((c) => c.kind === kind && !c.system && !c.hidden)
    .map((c, i) => ({ c, n: count[c.id] || 0, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c);
}

// ---------- Repeating entries ----------
function addMonthsClamped(iso, months, day) {
  const [y, m] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  const mm = String(target.getMonth() + 1).padStart(2, '0'), dd = String(target.getDate()).padStart(2, '0');
  return `${target.getFullYear()}-${mm}-${dd}`;
}
export function nextMonthly(iso, day) { return addMonthsClamped(iso, 1, day); }

// Create any repeating entries that have come due. Returns how many were added.
export function processRecurring(todayIso) {
  let added = 0;
  const now = new Date().toISOString();
  const due = state.data.recurring.filter((r) => r.active && r.nextDate && r.nextDate <= todayIso);
  if (!due.length) return 0;
  commit((d) => {
    for (const r of d.recurring) {
      if (!r.active) continue;
      let guard = 0;
      while (r.nextDate && r.nextDate <= todayIso && guard++ < 24) {
        if (d.accounts.some((a) => a.id === r.accountId)) {
          d.transactions.push({ id: uid('txn'), kind: r.kind, amount: r.amount, accountId: r.accountId, categoryId: r.categoryId,
            note: r.note, date: r.nextDate, tags: r.tags || [], createdAt: now, updatedAt: now, meta: { recurringId: r.id } });
          added++;
        }
        r.nextDate = nextMonthly(r.nextDate, r.day);
      }
    }
  });
  return added;
}
