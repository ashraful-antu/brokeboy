// Tuition: students, classes taught, payments, and each student's past months.
import { state, commit, uid, activeAccounts, account, nextMonthly } from '../store.js';
import { money, num, parseMoney, todayISO, parseISO, localISO, shortDate, longDate, MONTHS, digits } from '../format.js';
import { icon } from '../icons.js';
import { esc, openSheet, toast, field, emptyState, vibrate } from '../ui.js';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // Bangladesh week: Sat → Fri
const COLORS = ['#60A5FA', '#F472B6', '#5EEAD4', '#FB923C', '#A78BFA', '#FACC15', '#86EFAC', '#F87171', '#38BDF8', '#E879F9'];
const PAY_TYPES = {
  classes: { label: 'After a number of classes', hint: 'e.g. 12 classes = ৳5,000' },
  monthly: { label: 'Monthly on a date', hint: 'e.g. ৳4,500 on the 25th' },
  perclass: { label: 'Per class', hint: 'e.g. ৳400 for each class' },
  flexible: { label: 'Flexible / no fixed rule', hint: 'Just count classes; type the amount when paid' },
};

let showArchived = false;
let calMonth = null; // { y, m } shown on the student page

// ---------------- Status maths ----------------
function paidInCycle(s) { return (s.cycle.payments || []).reduce((a, p) => a + p.amount, 0); }

function monthlyDueDate(s) {
  if (s.cycle.dueDate) return s.cycle.dueDate;
  const st = parseISO(s.cycle.start);
  const day = s.payDay || 1;
  const clamp = (y, m) => Math.min(day, new Date(y, m + 1, 0).getDate());
  let d = new Date(st.getFullYear(), st.getMonth(), clamp(st.getFullYear(), st.getMonth()));
  if (d <= st) d = new Date(st.getFullYear(), st.getMonth() + 1, clamp(st.getFullYear(), st.getMonth() + 1));
  return localISO(d);
}

export function statusOf(s) {
  const n = s.cycle.classes.length;
  const paid = paidInCycle(s);
  const today = todayISO();
  const r = { n, paid, owed: 0, total: null, due: false, label: '', tone: 'muted', progress: null, line: '' };
  if (s.payType === 'classes') {
    const count = s.classCount || 12;
    r.total = s.amount;
    r.progress = Math.min(1, n / count);
    if (n >= count) { r.due = true; r.owed = Math.max(0, s.amount - paid); r.label = n > count ? `Due · ${n - count} extra` : 'Payment due'; r.tone = 'amber'; }
    else if (count - n <= 2) { r.label = 'Due soon'; r.tone = 'amber'; }
    else r.label = `${count - n} to go`;
    r.line = `Paid after ${count} classes · ${money(s.amount)} · ${n >= count ? 'ready to collect' : `${count - n} more to go`}`;
  } else if (s.payType === 'monthly') {
    const dd = monthlyDueDate(s);
    r.total = s.amount;
    r.dueDate = dd;
    const days = Math.round((parseISO(dd) - parseISO(today)) / 86400000);
    const span = Math.max(1, Math.round((parseISO(dd) - parseISO(s.cycle.start)) / 86400000));
    r.progress = Math.min(1, Math.max(0, 1 - days / span));
    if (days <= 0) { r.due = true; r.owed = Math.max(0, s.amount - paid); r.label = days === 0 ? 'Due today' : `Overdue ${-days}d`; r.tone = days === 0 ? 'amber' : 'red'; }
    else if (days <= 3) { r.label = `Due in ${days}d`; r.tone = 'amber'; }
    else r.label = `Due ${shortDate(dd)}`;
    r.line = `Paid monthly on the ${ordinal(s.payDay)} · ${money(s.amount)} · ${n} class${n === 1 ? '' : 'es'} so far`;
  } else if (s.payType === 'perclass') {
    const earned = n * (s.rate || 0);
    r.total = earned;
    r.owed = Math.max(0, earned - paid);
    r.due = r.owed > 0;
    r.label = r.owed > 0 ? `${money(r.owed)} owed` : 'All paid';
    r.tone = r.owed > 0 ? 'amber' : 'green';
    r.line = `${money(s.rate || 0)} per class · ${n} class${n === 1 ? '' : 'es'} = ${money(earned)}`;
  } else {
    r.label = `${n} class${n === 1 ? '' : 'es'}`;
    r.line = `Flexible · ${n} class${n === 1 ? '' : 'es'} this month${paid ? ` · ${money(paid)} received` : ''}`;
  }
  if (paid && s.payType !== 'flexible' && !r.due) r.line += ` · ${money(paid)} paid early`;
  return r;
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function students(archived = false) { return state.data.students.filter((s) => !!s.archived === archived); }
function student(id) { return state.data.students.find((s) => s.id === id); }
function initial(name) { return esc((name.trim()[0] || '?').toUpperCase()); }
function avatar(s, size = 40) { return `<span class="avatar" style="--c:${s.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${initial(s.name)}</span>`; }

function tuitionIncome(fromIso, toIso) {
  return state.data.transactions.filter((t) => t.kind === 'income' && t.meta?.studentId && t.date >= fromIso && t.date <= toIso).reduce((a, t) => a + t.amount, 0);
}

// This calendar month: tuition received, and payments ready to collect.
export function tuitionSummary() {
  const t = parseISO(todayISO());
  const monthStart = localISO(new Date(t.getFullYear(), t.getMonth(), 1));
  const monthEnd = localISO(new Date(t.getFullYear(), t.getMonth() + 1, 0));
  const received = tuitionIncome(monthStart, monthEnd);
  let due = 0, dueCount = 0;
  for (const s of students(false)) {
    const st = statusOf(s);
    let add = 0;
    if (s.payType === 'monthly') { if (st.dueDate <= monthEnd) add = Math.max(0, s.amount - st.paid); }
    else if (s.payType === 'classes') { if (st.due) add = st.owed; }
    else add = st.owed;
    due += add; if (add > 0) dueCount++;
  }
  return { received, due, dueCount, count: students(false).length };
}

// ---------------- Main tab ----------------
export function render(root) {
  const list = students(false);
  const archived = students(true);
  if (!state.data.students.length) {
    root.innerHTML = `<header class="page-head"><h1>Tuition</h1></header>
      ${emptyState('cap', 'No students yet', 'Add a student to count classes, see when payment is due, and record payments as income.', '<button class="btn primary" data-act="add">Add your first student</button>')}`;
    root.onclick = (e) => { if (e.target.closest('[data-act=add]')) openStudentForm(); };
    return;
  }
  const t = parseISO(todayISO());
  const { received, due } = tuitionSummary();
  const todayWd = t.getDay();
  const todays = list.filter((s) => (s.days || []).includes(todayWd));

  root.innerHTML = `
    <header class="page-head"><h1>Tuition</h1><button class="pill-btn" data-act="add">${icon('plus', 16)} Student</button></header>
    <section class="tu-sum">
      <div><span>Expected</span><strong class="amt">${money(received + due)}</strong></div>
      <div><span>Received</span><strong class="amt green">${money(received)}</strong></div>
      <div><span>Still due</span><strong class="amt amber">${money(due)}</strong></div>
      <p class="small">${MONTHS[t.getMonth()]} so far · due counts payments ready to collect this month</p>
    </section>
    ${todays.length ? `<h2 class="section-label">TODAY · ${esc(WD[todayWd].toUpperCase())} ${digits(t.getDate())} ${MONTHS[t.getMonth()].toUpperCase()}</h2>
      <div class="card list">${todays.map((s) => {
        const done = s.cycle.classes.includes(todayISO());
        return `<div class="row static"><span class="row-main">${avatar(s, 36)}<span class="row-text"><span class="row-title">${esc(s.name)}${s.time ? ` · ${esc(fmtTime(s.time))}` : ''}</span><span class="row-sub">${esc([s.className, s.subject].filter(Boolean).join(' · ') || 'Class today')}</span></span></span>
          <button class="mark-btn ${done ? 'done' : ''}" data-mark="${esc(s.id)}" aria-pressed="${done}">${icon('check', 16, 2.6)}${done ? 'Done' : 'Taught'}</button></div>`;
      }).join('')}</div>` : ''}
    <h2 class="section-label">STUDENTS</h2>
    ${list.length ? list.map(cardHTML).join('') : '<p class="muted small">All students are archived.</p>'}
    ${archived.length ? `<button class="link-btn center" data-act="arch">${showArchived ? 'Hide' : 'Show'} archived students (${archived.length})</button>
      ${showArchived ? `<div class="dim">${archived.map(cardHTML).join('')}</div>` : ''}` : ''}
    <div class="bottom-space"></div>`;

  root.onclick = (e) => {
    const m = e.target.closest('[data-mark]');
    if (m) { e.preventDefault(); toggleClass(m.dataset.mark, todayISO()); return; }
    const a = e.target.closest('[data-act]');
    if (a?.dataset.act === 'add') openStudentForm();
    else if (a?.dataset.act === 'arch') { showArchived = !showArchived; render(root); }
  };
}

function cardHTML(s) {
  const st = statusOf(s);
  let prog = '';
  if (s.payType === 'classes') {
    const count = s.classCount || 12;
    prog = count <= 30 ? `<div class="dots" aria-label="${st.n} of ${count} classes">${Array.from({ length: count }, (_, i) => `<span class="${i < st.n ? 'on' : ''}"></span>`).join('')}</div>` : `<div class="bar"><span style="width:${st.progress * 100}%;background:${s.color}"></span></div>`;
  } else if (s.payType === 'monthly') {
    prog = `<div class="bar"><span style="width:${(st.progress * 100).toFixed(0)}%;background:${s.color}"></span></div>`;
  }
  return `<a class="card stu" href="#/student/${esc(s.id)}">
    <div class="stu-top"><span class="row-main">${avatar(s)}<span class="row-text"><span class="row-title">${esc(s.name)}</span><span class="row-sub">${esc([s.className, s.subject].filter(Boolean).join(' · ') || daysText(s))}</span></span></span>
      <span class="pill tone-${st.tone}">${st.label}</span></div>
    ${prog}
    <span class="small muted">${st.line}</span></a>`;
}

function daysText(s) {
  const d = WEEK_ORDER.filter((w) => (s.days || []).includes(w)).map((w) => WD[w]);
  return d.length ? d.join(', ') : 'No fixed days';
}
function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  if (isNaN(h)) return t;
  return digits(`${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`);
}

// Mark or unmark a class on a date (in the current month).
function toggleClass(id, iso) {
  const s = student(id);
  if (!s) return;
  const closed = (s.history || []).some((h) => h.classes.includes(iso));
  if (closed) { toast('That class is in a month that’s already paid'); return; }
  const had = s.cycle.classes.includes(iso);
  commit((d) => {
    const x = d.students.find((v) => v.id === id);
    if (had) x.cycle.classes = x.cycle.classes.filter((c) => c !== iso);
    else { x.cycle.classes.push(iso); x.cycle.classes.sort(); if (iso < x.cycle.start) x.cycle.start = iso; }
  }, { undo: 'class' });
  vibrate(had ? 6 : 14);
  const st = statusOf(student(id));
  if (had) toast(`Removed class on ${shortDate(iso)}`, { undo: true });
  else if (s.payType === 'classes' && st.n === (s.classCount || 12)) toast(`${s.name}: ${st.n} classes done. Payment is due!`, { undo: true });
  else toast(`Class marked for ${s.name} · ${st.n} this month`, { undo: true });
}

// ---------------- Student page ----------------
export function renderStudent(root, id) {
  const s = student(id);
  if (!s) { root.innerHTML = `<header class="page-head"><a class="link-btn back" href="#/tuition">${icon('back', 18)} Tuition</a></header>${emptyState('cap', 'Student not found', 'They may have been deleted.')}`; return; }
  const st = statusOf(s);
  if (!calMonth || calMonth.id !== id) { const t = parseISO(todayISO()); calMonth = { id, y: t.getFullYear(), m: t.getMonth() }; }
  const count = s.classCount || 12;
  const payments = s.cycle.payments || [];
  const phone = waNumber(s.phone);

  let big;
  if (s.payType === 'classes') big = `<div class="big-count"><strong>${digits(st.n)}</strong><span>of ${digits(count)} classes</span></div>${count <= 30 ? `<div class="dots big">${Array.from({ length: count }, (_, i) => `<span class="${i < st.n ? 'on' : ''}"></span>`).join('')}</div>` : ''}`;
  else big = `<div class="big-count"><strong>${digits(st.n)}</strong><span>class${st.n === 1 ? '' : 'es'} this month</span></div>`;

  let dueText;
  if (s.payType === 'classes') dueText = st.due ? `<span class="amber">${money(st.owed)} is due now.</span>` : `Then ${money(s.amount)} is due.`;
  else if (s.payType === 'monthly') dueText = `${money(s.amount)} ${st.due ? `<span class="${st.tone}">was due ${shortDate(st.dueDate)}</span>` : `due on ${longDate(st.dueDate)}`}.`;
  else if (s.payType === 'perclass') dueText = `${money(st.total)} earned · ${st.owed ? `<span class="amber">${money(st.owed)} not paid yet</span>` : 'all paid'}.`;
  else dueText = 'Type the amount when they pay.';

  root.innerHTML = `
    <header class="page-head"><a class="link-btn back" href="#/tuition">${icon('back', 18)} Tuition</a><button class="link-btn" data-act="edit">Edit</button></header>
    <div class="stu-head">${avatar(s, 54)}<div class="stack-tight"><h1 class="title">${esc(s.name)}</h1><span class="muted small">${esc([s.className, s.subject, daysText(s), s.time ? fmtTime(s.time) : ''].filter(Boolean).join(' · '))}</span></div></div>
    <section class="card cyc">
      <div class="cyc-top"><span class="muted small">This month · since ${shortDate(s.cycle.start)}</span><span class="pill tone-${st.tone}">${st.label}</span></div>
      ${big}
      <span class="small muted">${dueText}${paidInCycle(s) ? ` ${money(paidInCycle(s))} received so far.` : ''} <span class="muted">${PAY_TYPES[s.payType].label}.</span></span>
    </section>
    <section class="card calcard">${calendarHTML(s)}</section>
    <div class="btn-row">
      <button class="btn soft" data-act="today">${icon('check', 16)} ${s.cycle.classes.includes(todayISO()) ? 'Unmark today' : 'Mark today'}</button>
      <button class="btn primary" data-act="pay">Payment received</button>
    </div>
    ${phone && (st.due || st.owed) ? `<a class="btn wa wide" href="https://wa.me/${phone}?text=${encodeURIComponent(reminderText(s, st))}" target="_blank" rel="noopener">${icon('chat', 17)} Remind on WhatsApp</a>` : ''}
    ${payments.length ? `<h2 class="section-label">PAID SO FAR THIS MONTH</h2><div class="card list">${payments.map((p) => `<div class="row static"><span class="row-text"><span class="row-title">${shortDate(p.date)}</span><span class="row-sub">${esc(account(p.accountId)?.name || '')}</span></span><span class="strong amt green">${money(p.amount)}</span></div>`).join('')}</div>` : ''}
    <h2 class="section-label">PAST MONTHS</h2>
    ${(s.history || []).length ? `<div class="card list">${s.history.slice().reverse().map((h, i) => `
      <details class="hist">
        <summary class="row"><span class="row-main"><span class="ibox" style="--c:#4ADE80;width:36px;height:36px">${icon('check', 18)}</span><span class="row-text"><span class="row-title">${shortDate(h.start)} – ${shortDate(h.end)} · ${digits(h.classes.length)} classes</span><span class="row-sub">${h.paid ? `Paid ${shortDate(h.paidOn)}${h.accountName ? ' · ' + esc(h.accountName) : ''}` : 'Closed without payment'}${h.writtenOff ? ` · ${money(h.writtenOff)} written off` : ''}</span></span></span><span class="strong amt">${money(h.paid)}</span></summary>
        <div class="hist-dates">${h.classes.map((c) => `<span>${shortDate(c)}</span>`).join('') || '<span class="muted">No classes recorded</span>'}</div>
      </details>`).join('')}</div>` : '<p class="muted small">When a month is paid, its class dates and payment are saved here.</p>'}
    <div class="btn-row">
      <button class="btn ghost" data-act="archive">${icon('archive', 16)} ${s.archived ? 'Unarchive' : 'Archive'}</button>
      ${!(s.history || []).length && !payments.length ? `<button class="btn ghost red" data-act="delete">${icon('trash', 16)} Delete</button>` : ''}
    </div>
    <div class="bottom-space"></div>`;

  root.onclick = (e) => {
    const day = e.target.closest('[data-day]');
    if (day) { toggleClass(id, day.dataset.day); return; }
    const nav = e.target.closest('[data-cal]');
    if (nav) { const d = new Date(calMonth.y, calMonth.m + Number(nav.dataset.cal), 1); calMonth = { id, y: d.getFullYear(), m: d.getMonth() }; root.querySelector('.calcard').innerHTML = calendarHTML(s); return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'edit') openStudentForm(s);
    else if (act === 'today') toggleClass(id, todayISO());
    else if (act === 'pay') openPayment(s);
    else if (act === 'archive') {
      commit((d) => { d.students.find((v) => v.id === id).archived = !s.archived; }, { undo: 'archive' });
      toast(s.archived ? `${s.name} is back` : `${s.name} archived`, { undo: true });
    } else if (act === 'delete') {
      commit((d) => { d.students = d.students.filter((v) => v.id !== id); }, { undo: 'delete' });
      location.hash = '#/tuition';
      toast(`Deleted ${s.name}`, { undo: true });
    }
  };
}

function calendarHTML(s) {
  const { y, m } = calMonth;
  const first = new Date(y, m, 1);
  const daysIn = new Date(y, m + 1, 0).getDate();
  const offset = WEEK_ORDER.indexOf(first.getDay());
  const today = todayISO();
  const cur = new Set(s.cycle.classes);
  const past = new Set((s.history || []).flatMap((h) => h.classes));
  let cells = WEEK_ORDER.map((w) => `<span class="cal-h">${WD[w].slice(0, 2)}</span>`).join('') + '<span></span>'.repeat(offset);
  for (let d = 1; d <= daysIn; d++) {
    const iso = localISO(new Date(y, m, d));
    const wd = new Date(y, m, d).getDay();
    const cls = cur.has(iso) ? 'on' : past.has(iso) ? 'past' : '';
    const sched = (s.days || []).includes(wd) && !cls ? 'sched' : '';
    const fut = iso > today;
    cells += `<button type="button" class="cal-d ${cls} ${sched} ${iso === today ? 'today' : ''}" data-day="${iso}" ${fut ? 'disabled' : ''} aria-pressed="${cur.has(iso)}" aria-label="${longDate(iso)}${cur.has(iso) ? ', taught' : past.has(iso) ? ', paid month' : ''}">${digits(d)}</button>`;
  }
  return `<div class="cal-top"><button type="button" class="icon-btn sm" data-cal="-1" aria-label="Previous month">${icon('back', 16)}</button>
      <span class="strong">${MONTHS[m]} ${digits(y)}</span>
      <button type="button" class="icon-btn sm" data-cal="1" aria-label="Next month" ${y * 12 + m >= parseISO(today).getFullYear() * 12 + parseISO(today).getMonth() ? 'disabled' : ''}>${icon('chevron', 16)}</button></div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-legend small muted"><span><i class="lg on"></i>taught</span><span><i class="lg past"></i>paid month</span><span><i class="lg sched"></i>usual day</span><span>Tap a date to add or remove a class</span></div>`;
}

function waNumber(p) {
  if (!p) return '';
  let n = String(p).replace(/[^\d]/g, '');
  if (n.startsWith('01') && n.length === 11) n = '88' + n;
  else if (n.startsWith('1') && n.length === 10) n = '880' + n;
  return n.length >= 11 ? n : '';
}
function reminderText(s, st) {
  const amt = st.owed ? `৳${num(st.owed)}` : '';
  return `Assalamu alaikum. This is a gentle reminder that ${s.name}'s tuition fee${amt ? ` of ${amt}` : ''} is due (${st.n} classes this month). Thank you!`;
}

// ---------------- Payment received ----------------
function openPayment(s) {
  const st = statusOf(s);
  const remaining = s.payType === 'flexible' ? 0 : (s.payType === 'perclass' ? st.owed : Math.max(0, (s.amount || 0) - st.paid));
  const accts = activeAccounts();
  if (!accts.length) { toast('Add an account first (Accounts tab)'); return; }
  const defAcct = (s.accountId && account(s.accountId) && !account(s.accountId).archived) ? s.accountId : accts[0].id;
  const sheet = openSheet({
    title: `Payment from ${s.name}`,
    body: `
      <form class="stack" novalidate>
        <div class="amount-row"><input class="amount-input" name="amount" inputmode="decimal" placeholder="0" value="${remaining ? remaining / 100 : ''}" aria-label="Amount received" autofocus></div>
        <p class="small muted center">${s.payType === 'flexible' ? `${st.n} classes this month · type what they paid` : `${digits(st.n)} classes · ${remaining ? `${money(remaining)} expected` : 'nothing owed right now'}`}</p>
        <div class="grid2">
          <label class="field"><span class="field-label">Received in</span><select class="input" name="account">${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === defAcct ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          ${field({ label: 'Date', name: 'date', type: 'date', value: todayISO() })}
        </div>
        <div class="partial" hidden>
          <span class="small">That’s less than expected. What about the rest?</span>
          <label class="radio"><input type="radio" name="rest" value="keep" checked> Keep this month open, the rest is still due</label>
          <label class="radio"><input type="radio" name="rest" value="writeoff"> Close the month and write off the rest</label>
        </div>
        <div class="effects">
          <span>${icon('check', 16)} <span data-e1></span></span>
          <span data-close-effects>${icon('check', 16)} Saves this month’s ${digits(st.n)} class dates to history</span>
          <span data-close-effects2>${icon('check', 16)} Starts a fresh month for ${esc(s.name)}</span>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Confirm payment</button>
      </form>`,
  });
  const f = sheet.el.querySelector('form');
  const partialBox = sheet.el.querySelector('.partial');
  function willClose() {
    const amt = parseMoney(f.amount.value);
    if (s.payType === 'flexible') return true;
    if (isNaN(amt)) return true;
    if (s.payType === 'monthly' || s.payType === 'classes' || s.payType === 'perclass') {
      if (amt >= remaining) return true;
      return f.rest.value === 'writeoff';
    }
    return true;
  }
  function refresh() {
    const amt = parseMoney(f.amount.value);
    const isPartial = s.payType !== 'flexible' && remaining > 0 && !isNaN(amt) && amt > 0 && amt < remaining;
    partialBox.hidden = !isPartial;
    const acc = account(f.account.value);
    sheet.el.querySelector('[data-e1]').innerHTML = `Adds ${!isNaN(amt) && amt > 0 ? money(amt) : 'it'} as Tuition income in ${esc(acc?.name || '')}`;
    const close = willClose();
    sheet.el.querySelector('[data-close-effects]').hidden = !close;
    sheet.el.querySelector('[data-close-effects2]').hidden = !close;
  }
  f.amount.oninput = refresh; f.account.onchange = refresh;
  partialBox.addEventListener('change', refresh);
  refresh();

  f.onsubmit = (e) => {
    e.preventDefault();
    const err = sheet.el.querySelector('.form-error');
    const amt = parseMoney(f.amount.value);
    if (isNaN(amt) || amt <= 0) { err.textContent = 'Enter the amount you received.'; err.hidden = false; f.amount.focus(); vibrate(30); return; }
    if (!f.date.value) { err.textContent = 'Pick a date.'; err.hidden = false; return; }
    const close = willClose();
    const date = f.date.value, accountId = f.account.value;
    const now = new Date().toISOString();
    const txnId = uid('txn');
    commit((d) => {
      const x = d.students.find((v) => v.id === s.id);
      d.transactions.push({ id: txnId, kind: 'income', amount: amt, accountId, categoryId: 'tuition', note: `${x.name} · tuition`, date, tags: [], createdAt: now, updatedAt: now, meta: { studentId: x.id } });
      x.cycle.payments = [...(x.cycle.payments || []), { id: uid('pay'), amount: amt, date, accountId, txnId }];
      if (close) {
        const paid = x.cycle.payments.reduce((a, p) => a + p.amount, 0);
        const expected = x.payType === 'flexible' ? paid : (x.payType === 'perclass' ? x.cycle.classes.length * (x.rate || 0) : x.amount);
        x.history = [...(x.history || []), {
          id: uid('mon'), start: x.cycle.start, end: date, classes: x.cycle.classes.slice(), paid, expected,
          writtenOff: Math.max(0, expected - paid), paidOn: date, accountName: account(accountId)?.name || '', payments: x.cycle.payments,
          rule: { payType: x.payType, amount: x.amount, classCount: x.classCount, rate: x.rate, payDay: x.payDay },
        }];
        // Classes taught after the payment date belong to the new month.
        const later = x.cycle.classes.filter((c) => c > date);
        x.history[x.history.length - 1].classes = x.cycle.classes.filter((c) => c <= date);
        const next = { start: date, classes: later, payments: [] };
        // Monthly: the next due date is one month after the one just paid, even if paid early or late.
        if (x.payType === 'monthly') next.dueDate = nextMonthly(monthlyDueDate(x), x.payDay);
        x.cycle = next;
      }
    }, { undo: 'payment' });
    vibrate(20);
    sheet.close();
    toast(close ? `৳${num(amt)} received · new month started for ${s.name}` : `৳${num(amt)} received · rest still due`, { undo: true });
  };
}

// ---------------- Add / edit student ----------------
export function openStudentForm(existing = null) {
  const accts = activeAccounts();
  const d0 = existing || { payType: 'classes', classCount: 12, days: [], accountId: accts.find((a) => a.type === 'mfs')?.id || accts[0]?.id || '' };
  const draft = { payType: d0.payType, days: [...(d0.days || [])] };
  const sheet = openSheet({
    title: existing ? `Edit ${existing.name}` : 'Add student',
    body: `
      <form class="stack" novalidate>
        ${field({ label: 'Name', name: 'name', value: d0.name || '', placeholder: 'e.g. Arif', attrs: 'autofocus maxlength="40"' })}
        <div class="grid2">
          ${field({ label: 'Class (optional)', name: 'className', value: d0.className || '', placeholder: 'Class 8' })}
          ${field({ label: 'Subject (optional)', name: 'subject', value: d0.subject || '', placeholder: 'Math & Science' })}
        </div>
        <div class="field"><span class="field-label">Teaching days</span>
          <div class="day-pick" role="group" aria-label="Teaching days">${WEEK_ORDER.map((w) => `<button type="button" class="dp ${draft.days.includes(w) ? 'on' : ''}" data-wd="${w}" aria-pressed="${draft.days.includes(w)}">${WD[w].slice(0, 2)}</button>`).join('')}</div></div>
        ${field({ label: 'Usual time (optional)', name: 'time', type: 'time', value: d0.time || '' })}
        <div class="field"><span class="field-label">How do they pay?</span>
          <div class="pay-types" role="radiogroup">${Object.entries(PAY_TYPES).map(([k, v]) => `
            <button type="button" role="radio" class="pt ${draft.payType === k ? 'on' : ''}" data-pt="${k}" aria-checked="${draft.payType === k}"><span class="pt-dot"></span><span class="row-text"><span class="row-title">${v.label}</span><span class="row-sub">${v.hint}</span></span></button>`).join('')}</div></div>
        <div data-ptfields></div>
        <label class="field"><span class="field-label">Usually paid into</span><select class="input" name="accountId"><option value="">Ask each time</option>${accts.map((a) => `<option value="${esc(a.id)}" ${a.id === d0.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        ${field({ label: 'Guardian’s phone (optional)', name: 'phone', value: d0.phone || '', placeholder: '01XXXXXXXXX', inputmode: 'tel', hint: 'For WhatsApp payment reminders.' })}
        ${existing ? '<p class="small muted">Changing how they pay applies to the current month. Past months keep what was recorded.</p>' : field({ label: 'This month started on', name: 'start', type: 'date', value: todayISO(), hint: 'After saving, tap dates on the calendar to add classes you’ve already taught.' })}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">${existing ? 'Save changes' : 'Add student'}</button>
      </form>`,
  });
  const el = sheet.el;
  const f = el.querySelector('form');
  function paintPt() {
    const box = el.querySelector('[data-ptfields]');
    const t = draft.payType;
    if (t === 'classes') box.innerHTML = `<div class="grid2">${field({ label: 'Number of classes', name: 'classCount', value: d0.classCount || 12, inputmode: 'numeric', attrs: 'maxlength="3"' })}${field({ label: 'Amount', name: 'amount', value: d0.amount ? d0.amount / 100 : '', placeholder: '5000', inputmode: 'decimal' })}</div>`;
    else if (t === 'monthly') box.innerHTML = `<div class="grid2">${field({ label: 'Amount per month', name: 'amount', value: d0.amount ? d0.amount / 100 : '', placeholder: '4500', inputmode: 'decimal' })}${field({ label: 'Pay day (1–31)', name: 'payDay', value: d0.payDay || '', placeholder: '25', inputmode: 'numeric', attrs: 'maxlength="2"' })}</div>`;
    else if (t === 'perclass') box.innerHTML = field({ label: 'Amount per class', name: 'rate', value: d0.rate ? d0.rate / 100 : '', placeholder: '400', inputmode: 'decimal' });
    else box.innerHTML = '<p class="small muted">No fixed amount. BrokeBoy counts classes, and you type what they paid each time. Paying closes the month.</p>';
  }
  paintPt();
  el.addEventListener('click', (e) => {
    const wd = e.target.closest('[data-wd]');
    if (wd) { const n = Number(wd.dataset.wd); draft.days = draft.days.includes(n) ? draft.days.filter((x) => x !== n) : [...draft.days, n]; wd.classList.toggle('on'); wd.setAttribute('aria-pressed', draft.days.includes(n)); return; }
    const pt = e.target.closest('[data-pt]');
    if (pt) { draft.payType = pt.dataset.pt; el.querySelectorAll('[data-pt]').forEach((b) => { const on = b === pt; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); paintPt(); }
  });
  f.onsubmit = (e) => {
    e.preventDefault();
    const err = el.querySelector('.form-error');
    const fail = (m, i) => { err.textContent = m; err.hidden = false; i?.focus(); vibrate(30); };
    const name = f.name.value.trim();
    if (!name) return fail('Please enter the student’s name.', f.name);
    const rec = { name, className: f.className.value.trim(), subject: f.subject.value.trim(), days: draft.days.sort(), time: f.time.value, payType: draft.payType, accountId: f.accountId.value, phone: f.phone.value.trim() };
    if (rec.phone && !waNumber(rec.phone)) return fail('Phone should look like 01XXXXXXXXX.', f.phone);
    if (draft.payType === 'classes') {
      const c = parseInt(f.classCount.value, 10);
      if (!(c >= 1 && c <= 200)) return fail('Number of classes should be between 1 and 200.', f.classCount);
      const a = parseMoney(f.amount.value);
      if (isNaN(a) || a <= 0) return fail('Enter the amount for those classes.', f.amount);
      Object.assign(rec, { classCount: c, amount: a });
    } else if (draft.payType === 'monthly') {
      const a = parseMoney(f.amount.value);
      if (isNaN(a) || a <= 0) return fail('Enter the monthly amount.', f.amount);
      const pd = parseInt(f.payDay.value, 10);
      if (!(pd >= 1 && pd <= 31)) return fail('Pay day should be between 1 and 31.', f.payDay);
      Object.assign(rec, { amount: a, payDay: pd });
    } else if (draft.payType === 'perclass') {
      const r = parseMoney(f.rate.value);
      if (isNaN(r) || r <= 0) return fail('Enter the amount per class.', f.rate);
      rec.rate = r;
    }
    if (existing) {
      commit((d) => {
        const x = d.students.find((v) => v.id === existing.id);
        const dueChanged = rec.payType !== x.payType || rec.payDay !== x.payDay;
        Object.assign(x, rec);
        if (dueChanged) delete x.cycle.dueDate;
      }, { undo: 'edit student' });
      toast('Student updated', { undo: true });
    } else {
      const start = f.start.value || todayISO();
      const id = uid('stu');
      commit((d) => d.students.push({ id, ...rec, color: COLORS[d.students.length % COLORS.length], archived: false, createdAt: new Date().toISOString(), cycle: { start, classes: [], payments: [] }, history: [] }));
      toast(`${name} added`);
      sheet.close();
      location.hash = `#/student/${id}`;
      return;
    }
    vibrate();
    sheet.close();
  };
}
