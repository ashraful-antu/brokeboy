// Budgets, savings goals and recurring entries.
import { state, commit, uid, category, account, activeAccounts, categoriesByUse, nextMonthly } from '../store.js';
import { money, num, parseMoney, todayISO, parseISO, localISO, shortDate, longDate, digits } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, openSheet, toast, field, emptyState, vibrate } from '../ui.js';
import { periodFor, totalsFor, daysLeft, categoryBudgets, eventSpent } from '../stats.js';

function back() { return `<header class="page-head"><a class="link-btn back" href="#/insights">${icon('back', 18)} Insights</a></header>`; }
function tone(pct) { return pct >= 100 ? 'var(--red)' : pct >= 80 ? 'var(--amber)' : 'var(--green)'; }
function toneText(pct) { return pct >= 100 ? (pct > 100 ? 'Over budget' : 'Budget used up') : pct >= 80 ? 'Close to the limit' : 'On track'; }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function amountSheet({ title, label, value = '', hint = '', extra = '', onSave, onRemove = null, removeLabel = 'Remove' }) {
  const sh = openSheet({
    title,
    body: `<form class="stack" novalidate>
      ${field({ label, name: 'amount', value: value ? value / 100 : '', placeholder: '0', inputmode: 'decimal', attrs: 'autofocus', hint })}
      ${extra}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">Save</button>
      ${onRemove ? `<button type="button" class="btn ghost red wide" data-rm>${removeLabel}</button>` : ''}</form>`,
  });
  const f = sh.el.querySelector('form');
  f.onsubmit = (e) => {
    e.preventDefault();
    const a = parseMoney(f.amount.value);
    const err = sh.el.querySelector('.form-error');
    if (isNaN(a) || a <= 0) { err.textContent = 'Enter an amount, like 5000.'; err.hidden = false; vibrate(30); return; }
    if (onSave(a, f, err) !== false) sh.close();
  };
  sh.el.querySelector('[data-rm]')?.addEventListener('click', () => { onRemove(); sh.close(); });
  return sh;
}

// ================= Budgets =================
export function renderBudgets(root) {
  const s = state.data.settings;
  const p = periodFor();
  const t = totalsFor(p);
  const cb = categoryBudgets(p);
  const events = state.data.events || [];
  const overall = s.monthlyBudget || 0;
  const pct = overall ? t.expense / overall * 100 : 0;
  root.innerHTML = `${back()}
    <h1 class="title">Budgets</h1>
    <span class="small muted">Budget month: ${esc(p.label)} · ${daysLeft(p)} days left</span>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Monthly budget</span><button class="link-btn" data-act="overall">${overall ? 'Edit' : 'Set'}</button></div>
      ${overall ? `<div class="bc-top"><span class="big-amount amt" style="font-size:24px">${money(t.expense)}</span><span class="muted">of <span class="amt">${money(overall)}</span></span></div>
        <div class="bar thick"><span style="width:${Math.min(100, pct).toFixed(1)}%;background:${tone(pct)}"></span></div>
        <span class="small" style="color:${tone(pct)}">${toneText(pct)} · ${overall > t.expense ? `<span class="amt">${money(overall - t.expense)}</span> left, about <span class="amt">${money(Math.floor((overall - t.expense) / Math.max(1, daysLeft(p) + 1)))}</span> a day` : `<span class="amt">${money(t.expense - overall)}</span> over`}</span>`
        : '<p class="small muted">Set one number for the whole month and BrokeBoy tracks how much is left each day.</p>'}
    </section>
    <label class="field"><span class="field-label">Budget month starts on</span>
      <select class="input" name="startDay">${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === (s.budgetStartDay || 1) ? 'selected' : ''}>${d === 1 ? 'The 1st (calendar month)' : `The ${ordinal(d)} (e.g. payday)`}</option>`).join('')}</select></label>
    ${events.length ? `<h2 class="section-label">EVENT BUDGETS</h2>${events.map((ev) => {
      const sp = eventSpent(ev), pc = ev.amount ? sp / ev.amount * 100 : 0;
      return `<button class="card event" data-ev="${esc(ev.id)}"><div class="bc-top"><span class="row-main">${iconBox('gift', '#E879F9', 36)}<span class="row-text"><span class="row-title">${esc(ev.name)}</span><span class="row-sub">Expenses tagged #${esc(ev.tag)}</span></span></span><span class="small"><span class="amt">${money(sp)}</span> / <span class="amt">${money(ev.amount)}</span></span></div>
        <div class="bar"><span style="width:${Math.min(100, pc).toFixed(1)}%;background:${tone(pc)}"></span></div></button>`;
    }).join('')}` : ''}
    <h2 class="section-label">BY CATEGORY</h2>
    ${cb.length ? `<div class="card list">${cb.map((b) => `<button class="row bud" data-cat="${esc(b.id)}">${iconBox(b.cat.icon, b.cat.color, 38)}
      <span class="bud-main"><span class="bc-top"><span class="row-title">${esc(b.cat.name)}</span><span><span class="amt strong">${money(b.spent)}</span> <span class="small muted">/ ${num(b.limit)}</span></span></span>
      <span class="bar"><span style="width:${Math.min(100, b.pct).toFixed(1)}%;background:${tone(b.pct)}"></span></span>
      <span class="small" style="color:${tone(b.pct)}">${toneText(b.pct)}${b.pct < 100 ? ` · <span class="amt">${money(b.limit - b.spent)}</span> left` : ''}</span></span></button>`).join('')}</div>`
      : '<p class="small muted">No category budgets yet. Add one for the things you overspend on, like Food or Shopping.</p>'}
    <div class="btn-row"><button class="btn ghost" data-act="addcat">${icon('plus', 16)} Category budget</button><button class="btn ghost" data-act="addev">${icon('gift', 16)} Event budget</button></div>
    <h2 class="section-label">WARN ME</h2>
    <div class="card list">
      <label class="row toggle-row"><span>When a category reaches 80%</span><input type="checkbox" class="toggle" name="warn80" ${s.warn80 !== false ? 'checked' : ''}></label>
      <label class="row toggle-row"><span>When a category goes over 100%</span><input type="checkbox" class="toggle" name="warn100" ${s.warn100 !== false ? 'checked' : ''}></label>
    </div>
    <div class="bottom-space"></div>`;

  root.querySelector('[name=startDay]').onchange = (e) => { commit((d) => { d.settings.budgetStartDay = Number(e.target.value); }); toast('Budget month updated'); };
  root.querySelector('[name=warn80]').onchange = (e) => commit((d) => { d.settings.warn80 = e.target.checked; });
  root.querySelector('[name=warn100]').onchange = (e) => commit((d) => { d.settings.warn100 = e.target.checked; });
  root.onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (a?.dataset.act === 'overall') amountSheet({ title: 'Monthly budget', label: 'How much do you want to spend in a month?', value: overall,
      onSave: (v) => { commit((d) => { d.settings.monthlyBudget = v; }); toast('Monthly budget saved'); },
      onRemove: overall ? () => commit((d) => { d.settings.monthlyBudget = 0; }) : null, removeLabel: 'Remove monthly budget' });
    else if (a?.dataset.act === 'addcat') pickCategory();
    else if (a?.dataset.act === 'addev') eventForm();
    const c = e.target.closest('[data-cat]');
    if (c) catBudget(c.dataset.cat);
    const ev = e.target.closest('[data-ev]');
    if (ev) eventForm(state.data.events.find((x) => x.id === ev.dataset.ev));
  };
}

function catBudget(id) {
  const c = category(id);
  const cur = state.data.budgets[id] || 0;
  amountSheet({ title: `${c.name} budget`, label: 'Monthly limit', value: cur,
    onSave: (v) => { commit((d) => { d.budgets = { ...d.budgets, [id]: v }; }); toast(`${c.name} budget set`); },
    onRemove: cur ? () => commit((d) => { const b = { ...d.budgets }; delete b[id]; d.budgets = b; }) : null, removeLabel: 'Remove this budget' });
}
function pickCategory() {
  const avail = categoriesByUse('expense').filter((c) => !state.data.budgets[c.id]);
  const sh = openSheet({ title: 'Budget a category', body: `<div class="cat-grid">${avail.map((c) => `<button type="button" class="cat" data-pick="${esc(c.id)}">${iconBox(c.icon, c.color, 44)}<span>${esc(c.name)}</span></button>`).join('')}</div>` });
  sh.el.onclick = (e) => { const b = e.target.closest('[data-pick]'); if (b) { sh.close(); setTimeout(() => catBudget(b.dataset.pick), 200); } };
}
function eventForm(ev = null) {
  const sh = openSheet({
    title: ev ? 'Edit event budget' : 'Event budget',
    body: `<form class="stack" novalidate>
      <p class="small muted">For Eid, a wedding, a trip… Tag expenses with the event’s tag and they count here, whatever their category.</p>
      ${field({ label: 'Name', name: 'name', value: ev?.name || '', placeholder: 'Eid shopping', attrs: 'autofocus maxlength="30"' })}
      <div class="grid2">${field({ label: 'Tag', name: 'tag', value: ev ? '#' + ev.tag : '', placeholder: '#eid' })}${field({ label: 'Budget', name: 'amount', value: ev ? ev.amount / 100 : '', placeholder: '15000', inputmode: 'decimal' })}</div>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">Save</button>
      ${ev ? '<button type="button" class="btn ghost red wide" data-rm>Delete event budget</button>' : ''}</form>`,
  });
  const f = sh.el.querySelector('form');
  f.name.addEventListener('input', () => { if (!ev && !f.tag.dataset.touched) f.tag.value = '#' + f.name.value.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9\u0980-\u09ff]/g, ''); });
  f.tag.addEventListener('input', () => { f.tag.dataset.touched = '1'; });
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = sh.el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const name = f.name.value.trim(); if (!name) return fail('Give it a name.', f.name);
    const tag = f.tag.value.trim().replace(/^#+/, '').toLowerCase().split(/\s+/)[0]; if (!tag) return fail('Add a tag, like #eid.', f.tag);
    const amount = parseMoney(f.amount.value); if (isNaN(amount) || amount <= 0) return fail('Enter the budget amount.', f.amount);
    commit((d) => {
      d.events = d.events || [];
      if (ev) Object.assign(d.events.find((x) => x.id === ev.id), { name, tag, amount });
      else d.events.push({ id: uid('evt'), name, tag, amount, createdAt: new Date().toISOString() });
    });
    sh.close(); toast(ev ? 'Event budget updated' : `Tag expenses #${tag} to count them`);
  };
  sh.el.querySelector('[data-rm]')?.addEventListener('click', () => { commit((d) => { d.events = d.events.filter((x) => x.id !== ev.id); }, { undo: 'delete event' }); sh.close(); toast('Event budget deleted', { undo: true }); });
}

// ================= Goals =================
const GOAL_ICONS = ['target', 'card', 'gift', 'heart', 'home', 'bus', 'book', 'phone', 'bag', 'cap'];
const GOAL_COLORS = ['#60A5FA', '#F472B6', '#4ADE80', '#FB923C', '#A78BFA', '#FACC15', '#5EEAD4'];
function saved(g) { return (g.contributions || []).reduce((a, c) => a + c.amount, 0); }
function monthsUntil(iso) { const t = parseISO(todayISO()), d = parseISO(iso); return Math.max(1, (d.getFullYear() - t.getFullYear()) * 12 + d.getMonth() - t.getMonth() + (d.getDate() >= t.getDate() ? 0 : 0)); }

export function renderGoals(root) {
  const goals = state.data.goals;
  const total = goals.reduce((a, g) => a + saved(g), 0);
  root.innerHTML = `${back()}
    <h1 class="title">Savings goals</h1>
    ${goals.length ? `<section class="card pad row-between"><span class="muted">Set aside for goals</span><span class="big-amount amt" style="font-size:22px">${money(total)}</span></section>
      <p class="small muted">Money stays in your accounts. Goals just show how much of it is set aside.</p>
      ${goals.map((g) => {
        const s = saved(g), pc = Math.min(100, s / g.target * 100);
        let meta = 'No deadline';
        if (s >= g.target) meta = 'Goal reached!';
        else if (g.deadline) { const m = monthsUntil(g.deadline); meta = `By ${shortDate(g.deadline)} · save <span class="amt">${money(Math.ceil((g.target - s) / m / 100) * 100)}</span>/month`; }
        return `<section class="card goal" data-goal="${esc(g.id)}">
          <div class="bc-top"><span class="row-main">${iconBox(g.icon, g.color, 36)}<span class="row-title">${esc(g.name)}</span></span><span class="small muted">${Math.floor(pc)}%</span></div>
          <div class="goal-amt"><span class="big-amount amt" style="font-size:22px">${money(s)}</span><span class="muted small">of <span class="amt">${money(g.target)}</span></span></div>
          <div class="bar thick"><span style="width:${pc.toFixed(1)}%;background:${g.color}"></span></div>
          <div class="bc-top"><span class="small ${s >= g.target ? 'green' : 'muted'}">${meta}</span><button class="sbtn grow-0" data-add="${esc(g.id)}">+ Add money</button></div>
        </section>`;
      }).join('')}` : emptyState('target', 'No goals yet', 'Saving for a laptop, Eid or an emergency fund? Set a goal and watch it fill up.')}
    <button class="btn ghost wide" data-act="new">${icon('plus', 16)} New goal</button>
    <div class="bottom-space"></div>`;
  root.onclick = (e) => {
    const add = e.target.closest('[data-add]');
    if (add) { addToGoal(add.dataset.add); return; }
    if (e.target.closest('[data-act=new]')) { goalForm(); return; }
    const g = e.target.closest('[data-goal]');
    if (g) goalDetail(g.dataset.goal);
  };
}

function addToGoal(id, withdraw = false) {
  const g = state.data.goals.find((x) => x.id === id);
  amountSheet({ title: withdraw ? `Take from ${g.name}` : `Add to ${g.name}`, label: withdraw ? 'Amount to take out' : 'Amount to set aside',
    hint: withdraw ? '' : `${num(Math.max(0, g.target - saved(g)))} to go.`,
    onSave: (v, f, err) => {
      if (withdraw && v > saved(g)) { err.textContent = `Only ${num(saved(g))} is set aside.`; err.hidden = false; return false; }
      commit((d) => { const x = d.goals.find((y) => y.id === id); x.contributions = [...(x.contributions || []), { id: uid('gc'), amount: withdraw ? -v : v, date: todayISO() }]; }, { undo: 'goal' });
      const after = saved(state.data.goals.find((x) => x.id === id));
      toast(!withdraw && after >= g.target ? `${g.name} goal reached!` : withdraw ? `Took ৳${num(v)} from ${g.name}` : `Added ৳${num(v)} to ${g.name}`, { undo: true });
      vibrate(20);
    } });
}
function goalDetail(id) {
  const g = state.data.goals.find((x) => x.id === id);
  const sh = openSheet({
    title: g.name,
    body: `<div class="btn-row"><button class="btn primary" data-a="add">+ Add money</button><button class="btn soft" data-a="take">Take out</button></div>
      <h3 class="section-label">HISTORY</h3>
      ${(g.contributions || []).length ? `<div class="card list">${g.contributions.slice().reverse().map((c) => `<div class="row static"><span>${longDate(c.date)}</span><span class="amt strong ${c.amount < 0 ? 'red' : 'green'}">${money(c.amount, { sign: true })}</span></div>`).join('')}</div>` : '<p class="small muted">Nothing set aside yet.</p>'}
      <div class="btn-row"><button class="btn ghost" data-a="edit">${icon('edit', 16)} Edit</button><button class="btn ghost red" data-a="del">${icon('trash', 16)} Delete</button></div>`,
  });
  sh.el.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    sh.close();
    setTimeout(() => {
      if (a.dataset.a === 'add') addToGoal(id);
      else if (a.dataset.a === 'take') addToGoal(id, true);
      else if (a.dataset.a === 'edit') goalForm(g);
      else { commit((d) => { d.goals = d.goals.filter((x) => x.id !== id); }, { undo: 'delete goal' }); toast(`Deleted ${g.name}`, { undo: true }); }
    }, 200);
  };
}
function goalForm(g = null) {
  let ic = g?.icon || 'target';
  const sh = openSheet({
    title: g ? 'Edit goal' : 'New goal',
    body: `<form class="stack" novalidate>
      ${field({ label: 'What are you saving for?', name: 'name', value: g?.name || '', placeholder: 'Laptop', attrs: 'autofocus maxlength="30"' })}
      <div class="grid2">${field({ label: 'Target amount', name: 'target', value: g ? g.target / 100 : '', placeholder: '60000', inputmode: 'decimal' })}${field({ label: 'By (optional)', name: 'deadline', type: 'date', value: g?.deadline || '' })}</div>
      <div class="icon-pick">${GOAL_ICONS.map((i) => `<button type="button" class="ip ${i === ic ? 'sel' : ''}" data-ic="${i}" aria-label="${i}">${icon(i, 20)}</button>`).join('')}</div>
      ${g ? '' : field({ label: 'Already saved (optional)', name: 'start', placeholder: '0', inputmode: 'decimal' })}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">${g ? 'Save changes' : 'Create goal'}</button></form>`,
  });
  sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-ic]'); if (b) { ic = b.dataset.ic; sh.el.querySelectorAll('.ip').forEach((x) => x.classList.toggle('sel', x === b)); } });
  const f = sh.el.querySelector('form');
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = sh.el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const name = f.name.value.trim(); if (!name) return fail('Name your goal.', f.name);
    const target = parseMoney(f.target.value); if (isNaN(target) || target <= 0) return fail('Enter a target amount.', f.target);
    const deadline = f.deadline.value || null;
    if (deadline && deadline <= todayISO()) return fail('Pick a date in the future.', f.deadline);
    const start = f.start && f.start.value.trim() ? parseMoney(f.start.value) : 0;
    if (isNaN(start) || start < 0) return fail('Already saved should be a number.', f.start);
    commit((d) => {
      if (g) Object.assign(d.goals.find((x) => x.id === g.id), { name, target, deadline, icon: ic });
      else d.goals.push({ id: uid('goal'), name, target, deadline, icon: ic, color: GOAL_COLORS[d.goals.length % GOAL_COLORS.length], contributions: start ? [{ id: uid('gc'), amount: start, date: todayISO() }] : [], createdAt: new Date().toISOString() });
    });
    sh.close(); toast(g ? 'Goal updated' : `${name} goal created`);
  };
}

// ================= Recurring =================
export function renderRecurring(root) {
  const rec = state.data.recurring;
  const active = rec.filter((r) => r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const next = active[0];
  const group = (kind) => rec.filter((r) => r.kind === kind);
  const rowHTML = (r) => {
    const c = category(r.categoryId), a = account(r.accountId);
    return `<div class="row rec ${r.active ? '' : 'off'}"><button class="row-main plain" data-rec="${esc(r.id)}">${iconBox(c?.icon || 'repeat', c?.color || '#A78BFA', 38)}<span class="row-text"><span class="row-title">${esc(r.note || c?.name || 'Repeat')}</span>
      <span class="row-sub">${r.active ? `Monthly on the ${ordinal(r.day)}` : 'Paused'} · ${esc(a?.name || 'deleted account')}</span></span></button>
      <span class="row-right"><span class="strong amt ${r.kind === 'income' ? 'green' : ''}">${money(r.amount, { sign: r.kind === 'income' })}</span>
      <input type="checkbox" class="toggle sm" data-toggle="${esc(r.id)}" ${r.active ? 'checked' : ''} aria-label="${r.active ? 'Pause' : 'Resume'} ${esc(r.note || '')}"></span></div>`;
  };
  root.innerHTML = `${back()}
    <h1 class="title">Recurring</h1>
    <span class="small muted">Added automatically on their day each month.</span>
    ${next ? `<section class="card pad"><span class="small muted">Next up</span><span class="strong">${esc(next.note || category(next.categoryId)?.name || '')} <span class="amt">${money(next.amount)}</span> on ${longDate(next.nextDate)}</span></section>` : ''}
    ${group('expense').length ? `<h2 class="section-label">EXPENSES</h2><div class="card list">${group('expense').map(rowHTML).join('')}</div>` : ''}
    ${group('income').length ? `<h2 class="section-label">INCOME</h2><div class="card list">${group('income').map(rowHTML).join('')}</div>` : ''}
    ${!rec.length ? emptyState('repeat', 'Nothing repeating yet', 'Add rent, internet, a mobile pack or salary once, and BrokeBoy adds it every month.') : ''}
    ${state.data.students.length ? `<a class="card mini-row tuition-note" href="#/tuition">${iconBox('cap', '#4ADE80', 36)}<span class="small">Tuition income is tracked class by class in the Tuition tab.</span></a>` : ''}
    <div class="card list"><label class="row toggle-row"><span>Remind me in the app before each one</span><input type="checkbox" class="toggle" name="remind" ${state.data.settings.remindRecurring !== false ? 'checked' : ''}></label></div>
    <button class="btn ghost wide" data-act="new">${icon('plus', 16)} Add recurring entry</button>
    <div class="bottom-space"></div>`;
  root.querySelector('[name=remind]').onchange = (e) => commit((d) => { d.settings.remindRecurring = e.target.checked; });
  root.onclick = (e) => {
    const tg = e.target.closest('[data-toggle]');
    if (tg) { const id = tg.dataset.toggle; commit((d) => { const r = d.recurring.find((x) => x.id === id); r.active = tg.checked; if (r.active && r.nextDate < todayISO()) r.nextDate = firstOnOrAfter(todayISO(), r.day); }); return; }
    const r = e.target.closest('[data-rec]');
    if (r) recurringForm(state.data.recurring.find((x) => x.id === r.dataset.rec));
    if (e.target.closest('[data-act=new]')) recurringForm();
  };
}

function firstOnOrAfter(iso, day) {
  const d = parseISO(iso);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const cand = new Date(d.getFullYear(), d.getMonth(), Math.min(day, last));
  if (localISO(cand) >= iso) return localISO(cand);
  return nextMonthly(localISO(cand), day);
}

function recurringForm(r = null) {
  const accts = activeAccounts();
  if (!accts.length) { toast('Add an account first'); return; }
  let kind = r?.kind || 'expense';
  const catOpts = (k, sel) => categoriesByUse(k).map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const sh = openSheet({
    title: r ? 'Edit recurring' : 'New recurring',
    body: `<form class="stack" novalidate>
      ${r ? '' : '<div class="seg"><button type="button" data-k="expense">Expense</button><button type="button" data-k="income">Income</button></div>'}
      <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${r ? r.amount / 100 : ''}" aria-label="Amount" autofocus></div>
      ${field({ label: 'Name', name: 'note', value: r?.note || '', placeholder: 'Home internet' })}
      <div class="grid2">
        <label class="field"><span class="field-label">Category</span><select class="input" name="cat">${catOpts(kind, r?.categoryId)}</select></label>
        <label class="field"><span class="field-label">Account</span><select class="input" name="account">${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === r?.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      </div>
      ${field({ label: 'Day of the month (1–31)', name: 'day', value: r?.day || parseISO(todayISO()).getDate(), inputmode: 'numeric', attrs: 'maxlength="2"', hint: 'In shorter months it happens on the last day.' })}
      <p class="small muted" data-first></p>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary wide" type="submit">${r ? 'Save changes' : 'Save'}</button>
      ${r ? `<button type="button" class="btn ghost red wide" data-rm>${icon('trash', 16)} Delete</button>` : ''}</form>`,
  });
  const el = sh.el, f = el.querySelector('form');
  const paintK = () => el.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
  const firstLine = () => { const d = parseInt(f.day.value, 10); el.querySelector('[data-first]').textContent = d >= 1 && d <= 31 ? `${r ? 'Next' : 'First'} one: ${longDate(r && r.day === d ? r.nextDate : firstOnOrAfter(todayISO(), d))}` : ''; };
  paintK(); firstLine();
  f.day.oninput = firstLine;
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; paintK(); f.cat.innerHTML = catOpts(kind); } });
  el.querySelector('[data-rm]')?.addEventListener('click', () => { commit((d) => { d.recurring = d.recurring.filter((x) => x.id !== r.id); }, { undo: 'delete recurring' }); sh.close(); toast('Recurring entry deleted', { undo: true }); });
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const amount = parseMoney(f.amount.value); if (isNaN(amount) || amount <= 0) return fail('Enter an amount.', f.amount);
    const day = parseInt(f.day.value, 10); if (!(day >= 1 && day <= 31)) return fail('Day should be between 1 and 31.', f.day);
    const note = f.note.value.trim() || category(f.cat.value)?.name || '';
    commit((d) => {
      if (r) {
        const x = d.recurring.find((y) => y.id === r.id);
        const dayChanged = x.day !== day;
        Object.assign(x, { amount, note, categoryId: f.cat.value, accountId: f.account.value, day });
        if (dayChanged) x.nextDate = firstOnOrAfter(todayISO(), day);
      } else {
        d.recurring.push({ id: uid('rec'), kind, amount, accountId: f.account.value, categoryId: f.cat.value, note, tags: [], day, nextDate: firstOnOrAfter(todayISO(), day), active: true, createdAt: new Date().toISOString() });
      }
    });
    sh.close(); toast(r ? 'Recurring entry updated' : `${note} will be added every month`);
  };
}
