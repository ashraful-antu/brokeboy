// "Type it like a message": turns "lunch 150 bkash" into amount, category, account, date and note.
import { state, activeAccounts } from './store.js';
import { fromBnDigits, todayISO, localISO } from './format.js';
import { BANKS, MFS } from './data/banks.js';

const KEYWORDS = {
  food: ['lunch', 'dinner', 'breakfast', 'nasta', 'kacchi', 'biryani', 'tehari', 'tea', 'cha', 'coffee', 'snack', 'snacks', 'restaurant', 'food', 'burger', 'pizza', 'fuchka', 'khabar', 'iftar', 'sehri'],
  groceries: ['grocery', 'groceries', 'bazar', 'bazaar', 'shwapno', 'meena', 'rice', 'chal', 'vegetables', 'sobji', 'fish', 'mach', 'meat', 'egg', 'dim', 'milk'],
  transport: ['rickshaw', 'riksha', 'bus', 'uber', 'pathao', 'obhai', 'cng', 'train', 'metro', 'taxi', 'fuel', 'petrol', 'octane', 'fare', 'bike', 'launch'],
  rent: ['rent', 'bhara', 'house'],
  bills: ['electricity', 'current', 'desco', 'dpdc', 'gas', 'water', 'wasa', 'bill', 'bills'],
  internet: ['internet', 'wifi', 'data', 'recharge', 'flexiload', 'mb', 'gp', 'robi', 'banglalink', 'teletalk', 'mobile'],
  shopping: ['shoes', 'shoe', 'clothes', 'shirt', 'pant', 'panjabi', 'daraz', 'shopping', 'dress', 'bag', 'watch'],
  health: ['medicine', 'oshud', 'doctor', 'pharmacy', 'hospital', 'clinic', 'test', 'dentist'],
  education: ['book', 'books', 'course', 'exam', 'stationery', 'pen', 'khata', 'coaching', 'school', 'college', 'university'],
  fun: ['movie', 'cinema', 'game', 'games', 'netflix', 'spotify', 'concert', 'hangout', 'adda'],
  family: ['family', 'ammu', 'abbu', 'amma', 'abba', 'bhai', 'apu', 'home'],
  gifts: ['gift', 'gifts', 'present', 'birthday', 'wedding'],
  personal: ['haircut', 'salon', 'parlour', 'shave', 'cosmetics'],
  travel: ['trip', 'tour', 'hotel', 'flight', 'resort', 'cox', 'sylhet'],
  charity: ['zakat', 'donation', 'sadaqah', 'sadka', 'charity', 'fitra'],
  salary: ['salary', 'beton', 'paycheck'],
  tuition: ['tuition', 'tutor', 'teaching'],
  freelance: ['freelance', 'fiverr', 'upwork', 'client', 'project'],
  gift_in: ['eidi', 'salami'],
};
const INCOME_WORDS = new Set(['salary', 'got', 'received', 'receive', 'income', 'earned', 'earn', 'paid me', 'eidi', 'salami', 'refund', 'bonus']);

// Amount like 150, 1,500, 1.5k, ৳150, 150tk, ১৫০
function readAmount(tok) {
  let t = fromBnDigits(tok.toLowerCase()).replace(/^৳/, '').replace(/(tk|taka|৳)$/, '').replace(/,/g, '');
  let mult = 1;
  if (/^\d+(\.\d+)?k$/.test(t)) { mult = 1000; t = t.slice(0, -1); }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const v = Math.round(Number(t) * mult * 100);
  return v > 0 ? v : null;
}

function matchAccount(tok) {
  const t = tok.toLowerCase();
  if (t.length < 2) return null;
  const accts = activeAccounts();
  // Exact or prefix match on name or nickname
  let hit = accts.find((a) => a.name.toLowerCase() === t || (a.nickname || '').toLowerCase() === t);
  if (!hit) hit = accts.find((a) => a.name.toLowerCase().startsWith(t) && t.length >= 2);
  if (!hit && (t === 'cash' || t === 'nogod')) hit = accts.find((a) => a.type === 'cash') || (t === 'nogod' ? accts.find((a) => /nagad/i.test(a.name)) : null);
  if (!hit) {
    // Aliases from the bank / wallet lists (dbbl, bikash, ucb…)
    const inst = [...BANKS, ...MFS].find((b) => b.aka.includes(t));
    if (inst) hit = accts.find((a) => a.name.toLowerCase().startsWith(inst.name.toLowerCase().split(' ')[0].toLowerCase()));
  }
  return hit || null;
}

// Words seen in your own past notes win over the built-in keyword list.
function learnedCategory(word, kind) {
  const counts = {};
  for (const t of state.data.transactions) {
    if (t.kind !== kind || !t.note || !t.categoryId) continue;
    if (t.note.toLowerCase().split(/\s+/).includes(word)) counts[t.categoryId] = (counts[t.categoryId] || 0) + 1;
  }
  let best = null, n = 0;
  for (const [k, v] of Object.entries(counts)) if (v > n) { best = k; n = v; }
  return best;
}

export function parseQuick(text) {
  const out = { amount: null, accountId: null, categoryId: null, kind: null, date: null, tags: [], note: '' };
  if (!text || !text.trim()) return out;
  const tokens = text.trim().split(/\s+/);
  const noteWords = [];
  for (const raw of tokens) {
    const tok = raw.replace(/[.,!?]+$/, '');
    const low = tok.toLowerCase();
    if (low.startsWith('#') && low.length > 1) { out.tags.push(low.slice(1)); continue; }
    if (out.amount === null) { const a = readAmount(tok); if (a !== null) { out.amount = a; continue; } }
    if (low === 'today') { out.date = todayISO(); continue; }
    if (low === 'yesterday' || low === 'kal') { const d = new Date(); d.setDate(d.getDate() - 1); out.date = localISO(d); continue; }
    if (['from', 'via', 'by', 'with', 'in', 'on', 'diye', 'theke'].includes(low)) continue;
    if (!out.accountId) { const acc = matchAccount(low); if (acc) { out.accountId = acc.id; continue; } }
    if (INCOME_WORDS.has(low)) out.kind = 'income';
    noteWords.push(tok);
  }
  if (!out.kind) out.kind = 'expense';
  // Category: learned words first, then keywords, then a category typed by name.
  const cats = state.data.categories.filter((c) => c.kind === out.kind);
  for (const w of noteWords.map((x) => x.toLowerCase())) {
    const learned = learnedCategory(w, out.kind);
    if (learned) { out.categoryId = learned; break; }
    const byName = cats.find((c) => c.name.toLowerCase() === w || c.name.toLowerCase().startsWith(w + ' '));
    if (byName) { out.categoryId = byName.id; break; }
    const kw = Object.entries(KEYWORDS).find(([id, words]) => words.includes(w) && cats.some((c) => c.id === id));
    if (kw) { out.categoryId = kw[0]; break; }
  }
  const note = noteWords.join(' ');
  out.note = note ? note[0].toUpperCase() + note.slice(1) : '';
  return out;
}
