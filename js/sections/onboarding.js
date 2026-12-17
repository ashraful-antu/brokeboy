// First-time setup: name → accounts → budget → lock & Google Drive.
import { state, commit, uid, pickColor } from '../store.js';
import { parseMoney, num, money } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, toast } from '../ui.js';
import { openAccountForm } from './accounts.js';
import { setupPinSheet, isLockEnabled } from '../lock.js';
import * as drive from '../drive.js';

let step = 1;
const QUICK = [['cash', 'Wallet', 'wallet', '#C6F432', 'Cash'], ['mfs', 'bKash', 'phone', '#F472B6'], ['mfs', 'Nagad', 'phone', '#FB923C'], ['mfs', 'Rocket', 'phone', '#A78BFA'], ['mfs', 'Upay', 'phone', '#FACC15']];
const picks = { Wallet: { on: true, bal: '' }, bKash: { on: true, bal: '' }, Nagad: { on: false, bal: '' }, Rocket: { on: false, bal: '' }, Upay: { on: false, bal: '' } };

export function needsOnboarding() {
  const d = state.data;
  if (d.settings.onboarded) return false;
  if (d.accounts.length || d.transactions.length) { d.settings.onboarded = true; return false; }
  return true;
}

function finish() {
  commit((d) => { d.settings.onboarded = true; });
  step = 1;
  location.hash = '#/summary';
}

export function render(root) {
  const bar = `<div class="ob-bar">${[1, 2, 3, 4].map((i) => `<span class="${i <= step ? 'on' : ''}"></span>`).join('')}</div>`;
  const backBtn = step > 1 ? `<button class="link-btn back" data-ob="back">${icon('back', 18)} Back</button>` : '<span></span>';
  const s = state.data.settings;
  let body = '', actions = '';
  if (step === 1) {
    body = `<div class="ob-hero"><div class="lock-logo">BB</div><h1 class="ob-title">Broke<span>Boy</span></h1><p class="muted">Know where every taka goes: spending, tuition, loans and all your accounts. Everything stays on your phone, with an optional copy in your Google Drive.</p></div>
      <label class="field"><span class="field-label">What should we call you?</span><input class="input" name="name" value="${esc(s.name || '')}" placeholder="Your name" maxlength="30" autocomplete="given-name"></label>`;
    actions = `<button class="btn primary wide" data-ob="next">Get started</button><a class="link-btn center" href="#/settings" data-ob="restore">Already use BrokeBoy? Restore from Drive or a backup</a>`;
  } else if (step === 2) {
    const existing = state.data.accounts;
    body = `<span class="small muted">Step 2 of 4</span><h1 class="ob-title sm">Where does your money live?</h1>
      <p class="muted">Turn on what you use and type today’s balance. You can change this any time.</p>
      <div class="card list">${QUICK.map(([type, name, ic, col, label]) => {
        const p = picks[name];
        const added = existing.some((a) => a.name.toLowerCase() === name.toLowerCase());
        return `<div class="row static ob-acc">${iconBox(ic, col)}<span class="row-title">${label || name}</span>
          ${added ? '<span class="small green">Added</span>' : `<input class="input bal" data-bal="${name}" inputmode="decimal" placeholder="৳ 0" value="${esc(p.bal)}" aria-label="${name} balance" ${p.on ? '' : 'disabled'}>
          <input type="checkbox" class="toggle" data-on="${name}" ${p.on ? 'checked' : ''} aria-label="Use ${name}">`}</div>`;
      }).join('')}
      ${existing.filter((a) => !QUICK.some((q) => q[1].toLowerCase() === a.name.toLowerCase())).map((a) => `<div class="row static">${iconBox(a.type === 'bank' ? 'bank' : a.type === 'card' ? 'card' : 'phone', a.color)}<span class="row-title">${esc(a.name)}</span><span class="small green">Added</span></div>`).join('')}
      <button class="row ob-add" data-ob="bank">${iconBox('bank', '#60A5FA')}<span class="row-title muted">Add a bank or card…</span></button></div>`;
    actions = `<button class="btn primary wide" data-ob="next">Continue</button>`;
  } else if (step === 3) {
    body = `<span class="small muted">Step 3 of 4</span><h1 class="ob-title sm">Set a monthly budget?</h1>
      <p class="muted">One number for the whole month. BrokeBoy warns you before you blow it. Optional.</p>
      <div class="amount-row"><input class="amount-input" name="budget" inputmode="decimal" placeholder="0" value="${s.monthlyBudget ? s.monthlyBudget / 100 : ''}" aria-label="Monthly budget"></div>
      <label class="field"><span class="field-label">My month starts on</span><select class="input" name="startDay">${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === (s.budgetStartDay || 1) ? 'selected' : ''}>${d === 1 ? 'The 1st' : `The ${d}${d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : d === 21 ? 'st' : 'th'} (payday)`}</option>`).join('')}</select></label>`;
    actions = `<button class="btn primary wide" data-ob="next">Continue</button><button class="link-btn center" data-ob="skip">Skip for now</button>`;
  } else {
    const dr = drive.driveSettings();
    body = `<span class="small muted">Step 4 of 4</span><h1 class="ob-title sm">Keep it safe</h1>
      <div class="card ob-card">${iconBox('lock', '#C6F432')}<div class="stack-tight"><span class="strong">App lock</span><span class="small muted">A 4-digit PIN (and fingerprint, if your phone has it) when opening BrokeBoy.</span></div>
        ${isLockEnabled() ? '<span class="small green">On</span>' : '<button class="sbtn grow-0" data-ob="pin">Set PIN</button>'}</div>
      <div class="card ob-card">${iconBox('doc', '#60A5FA')}<div class="stack-tight"><span class="strong">Google Drive backup</span><span class="small muted">${dr.connected ? esc(dr.email) : drive.clientId() ? 'Sync your data to your own Drive.' : 'Needs a one-time Google setup. You can do it later in Settings.'}</span></div>
        ${dr.connected ? '<span class="small green">On</span>' : drive.clientId() ? '<button class="sbtn grow-0" data-ob="google">Sign in</button>' : ''}</div>`;
    actions = `<button class="btn primary wide" data-ob="finish">Finish</button>`;
  }
  root.innerHTML = `<div class="ob"><div class="ob-top">${backBtn}${bar}</div><div class="ob-body">${body}</div><div class="ob-actions">${actions}</div></div>`;

  root.oninput = (e) => { const b = e.target.closest('[data-bal]'); if (b) picks[b.dataset.bal].bal = b.value; };
  root.onchange = (e) => { const t = e.target.closest('[data-on]'); if (t) { picks[t.dataset.on].on = t.checked; render(root); } };
  root.onclick = async (e) => {
    const b = e.target.closest('[data-ob]');
    if (!b) return;
    const a = b.dataset.ob;
    if (a === 'back') { step--; render(root); return; }
    if (a === 'restore') { commit((d) => { d.settings.onboarded = true; }); return; }
    if (a === 'bank') { openAccountForm(); return; }
    if (a === 'pin') { await setupPinSheet(); render(root); return; }
    if (a === 'google') { try { await drive.connect(); toast('Connected to Google Drive'); } catch (er) { toast(er.message); } render(root); return; }
    if (a === 'finish') { finish(); return; }
    if (a === 'skip') { step++; render(root); return; }
    if (a === 'next') {
      if (step === 1) { const n = root.querySelector('[name=name]').value.trim(); commit((d) => { d.settings.name = n; }); }
      if (step === 2) {
        for (const [name, p] of Object.entries(picks)) {
          if (p.bal && isNaN(parseMoney(p.bal))) { toast(`${name} balance should be a number`); return; }
        }
        commit((d) => {
          for (const [type, name] of QUICK) {
            const p = picks[name];
            if (!p.on || d.accounts.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
            d.accounts.push({ id: uid('acc'), type, name, nickname: '', last4: '', opening: p.bal ? parseMoney(p.bal) : 0, cardKind: null, limit: 0, dueDay: null, feePct: null, color: pickColor(name), archived: false, createdAt: new Date().toISOString() });
          }
        });
        if (!state.data.accounts.length) { toast('Turn on at least one account'); return; }
      }
      if (step === 3) {
        const v = root.querySelector('[name=budget]').value.trim();
        const amt = v ? parseMoney(v) : 0;
        if (isNaN(amt)) { toast('Budget should be a number'); return; }
        commit((d) => { d.settings.monthlyBudget = amt; d.settings.budgetStartDay = Number(root.querySelector('[name=startDay]').value); });
      }
      step++; render(root);
    }
  };
}
