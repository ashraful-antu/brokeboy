// Institutions in Bangladesh for the "Add account" name suggestions.
// aka: other names people may type (old names, short forms). note: shown under the suggestion.
// Last checked December 2026. Anything missing can still be typed in by hand.

const MERGED = 'Now part of Sammilito Islami Bank';

export const BANKS = [
  // State-owned
  { name: 'Sonali Bank PLC', aka: ['sonali'] },
  { name: 'Janata Bank PLC', aka: ['janata'] },
  { name: 'Agrani Bank PLC', aka: ['agrani'] },
  { name: 'Rupali Bank PLC', aka: ['rupali'] },
  { name: 'BASIC Bank Limited', aka: ['basic'] },
  { name: 'Bangladesh Development Bank PLC', aka: ['bdbl'] },
  { name: 'Sammilito Islami Bank PLC', aka: ['sammilito', 'sommilito', 'united islami', 'exim', 'first security', 'fsibl', 'global islami', 'social islami', 'sibl', 'union bank'] },
  // Specialised
  { name: 'Bangladesh Krishi Bank', aka: ['bkb', 'krishi'] },
  { name: 'Rajshahi Krishi Unnayan Bank', aka: ['rakub'] },
  { name: 'Probashi Kallyan Bank', aka: ['probashi', 'expatriate'] },
  // Private conventional
  { name: 'AB Bank PLC', aka: ['arab bangladesh'] },
  { name: 'Bangladesh Commerce Bank Limited', aka: ['bcbl'] },
  { name: 'Bank Asia PLC', aka: [] },
  { name: 'Bengal Commercial Bank PLC', aka: ['bengal bank'] },
  { name: 'BRAC Bank PLC', aka: ['brac'] },
  { name: 'Citizens Bank PLC', aka: [] },
  { name: 'City Bank PLC', aka: ['the city bank', 'citybank'] },
  { name: 'Community Bank Bangladesh PLC', aka: [] },
  { name: 'Dhaka Bank PLC', aka: [] },
  { name: 'Dutch-Bangla Bank PLC', aka: ['dbbl', 'dutch bangla'] },
  { name: 'Eastern Bank PLC', aka: ['ebl'] },
  { name: 'IFIC Bank PLC', aka: ['ific'] },
  { name: 'Jamuna Bank PLC', aka: [] },
  { name: 'Meghna Bank PLC', aka: [] },
  { name: 'Mercantile Bank PLC', aka: ['mbl'] },
  { name: 'Midland Bank PLC', aka: [] },
  { name: 'Modhumoti Bank PLC', aka: ['madhumati'] },
  { name: 'Mutual Trust Bank PLC', aka: ['mtb'] },
  { name: 'National Bank PLC', aka: ['nbl'] },
  { name: 'National Credit & Commerce Bank PLC', aka: ['ncc', 'nccbl'] },
  { name: 'NRB Bank PLC', aka: [] },
  { name: 'NRBC Bank PLC', aka: ['nrb commercial'] },
  { name: 'ONE Bank PLC', aka: ['one bank'] },
  { name: 'Padma Bank PLC', aka: ['farmers bank'] },
  { name: 'Prime Bank PLC', aka: [] },
  { name: 'Pubali Bank PLC', aka: [] },
  { name: 'SBAC Bank PLC', aka: ['south bangla agriculture'] },
  { name: 'Shimanto Bank PLC', aka: [] },
  { name: 'Southeast Bank PLC', aka: [] },
  { name: 'The Premier Bank PLC', aka: ['premier'] },
  { name: 'Trust Bank PLC', aka: [] },
  { name: 'United Commercial Bank PLC', aka: ['ucb'] },
  { name: 'Uttara Bank PLC', aka: [] },
  // Private Islamic
  { name: 'Islami Bank Bangladesh PLC', aka: ['ibbl', 'islami bank'] },
  { name: 'Al-Arafah Islami Bank PLC', aka: ['al arafah', 'aibl'] },
  { name: 'Shahjalal Islami Bank PLC', aka: ['sjibl'] },
  { name: 'ICB Islamic Bank PLC', aka: ['icb'] },
  { name: 'Standard Bank PLC', aka: [] },
  // Merged into Sammilito (kept so old names still find something)
  { name: 'EXIM Bank', aka: ['export import'], note: MERGED, merged: true },
  { name: 'First Security Islami Bank', aka: [], note: MERGED, merged: true },
  { name: 'Global Islami Bank', aka: [], note: MERGED, merged: true },
  { name: 'Social Islami Bank', aka: [], note: MERGED, merged: true },
  { name: 'Union Bank', aka: [], note: MERGED, merged: true },
  // Foreign banks in Bangladesh
  { name: 'Standard Chartered Bank', aka: ['scb', 'stanchart'], note: 'Foreign bank' },
  { name: 'HSBC', aka: ['hongkong'], note: 'Foreign bank' },
  { name: 'Citibank N.A.', aka: ['citi'], note: 'Foreign bank' },
  { name: 'State Bank of India', aka: ['sbi'], note: 'Foreign bank' },
  { name: 'Woori Bank', aka: [], note: 'Foreign bank' },
  { name: 'Commercial Bank of Ceylon', aka: ['ceylon'], note: 'Foreign bank' },
  { name: 'Habib Bank Limited', aka: ['hbl'], note: 'Foreign bank' },
  { name: 'National Bank of Pakistan', aka: ['nbp'], note: 'Foreign bank' },
];

export const MFS = [
  { name: 'bKash', aka: ['bikash', 'bkash'] },
  { name: 'Nagad', aka: ['nogod'] },
  { name: 'Rocket', aka: ['dbbl mobile', 'dutch bangla mobile'] },
  { name: 'Upay', aka: ['ucb upay'] },
  { name: 'tap', aka: ['trust axiata', 'tap pay'] },
  { name: 'mCash', aka: ['islami bank mcash'] },
  { name: 'OK Wallet', aka: ['one bank wallet'] },
  { name: 'SureCash', aka: [] },
  { name: 'CellFin', aka: ['islami bank app'], note: 'Islami Bank wallet app' },
];

export const CASH = [
  { name: 'Wallet', aka: ['cash', 'pocket'] },
  { name: 'Cash at home', aka: ['home', 'savings box'] },
];

// Best-first matching: starts-with beats word-start beats anywhere; aliases count too.
export function suggest(list, query, limit = 6) {
  const q = query.trim().toLowerCase();
  if (!q) return list.filter((b) => !b.merged).slice(0, limit);
  const scored = [];
  for (const b of list) {
    const n = b.name.toLowerCase();
    let score = -1;
    if (n.startsWith(q)) score = 3;
    else if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) score = 2;
    else if (n.includes(q)) score = 1;
    if (b.aka.some((a) => a.startsWith(q) || a.includes(' ' + q))) score = Math.max(score, 2);
    else if (b.aka.some((a) => a.includes(q))) score = Math.max(score, 1);
    if (score >= 0) scored.push({ b, score: score - (b.merged ? 0.5 : 0) });
  }
  scored.sort((a, z) => z.score - a.score || a.b.name.localeCompare(z.b.name));
  return scored.slice(0, limit).map((s) => s.b);
}

// Short label for icons, e.g. "Dutch-Bangla Bank PLC" → "DB"
export function initials(name) {
  const words = name.replace(/\b(PLC|Limited|Ltd|Bank|The|N\.A\.)\b/gi, '').trim().split(/[\s-]+/).filter(Boolean);
  if (!words.length) return name.slice(0, 2).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2);
  return (words[0][0] + words[1][0]).toUpperCase();
}
