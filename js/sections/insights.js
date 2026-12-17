// Insights hub, calendar and monthly report.
import { state, category, account, sortTxns } from '../store.js';
import { money, num, todayISO, parseISO, localISO, longDate, MONTHS, digits } from '../format.js';
import { icon, iconBox } from '../icons.js';
import { esc, toast } from '../ui.js';
import { periodFor, totalsFor, dailySpending, spentByDay, netWorthSeries, streaks } from '../stats.js';
import { openAdd } from './add.js';

const TILES = [
  ['Calendar', 'calendar', 'cal', '#60A5FA'], ['Report', 'report', 'doc', '#C6F432'], ['Budgets', 'budgets', 'pie', '#FBBF24'],
  ['Goals', 'goals', 'target', '#F472B6'], ['Recurring', 'recurring', 'repeat', '#A78BFA'], ['Search', 'history', 'search', '#5EEAD4'],
];

function back(label = 'Insights', href = '#/insights') { return `<header class="page-head"><a class="link-btn back" href="${href}">${icon('back', 18)} ${label}</a></header>`; }

// ---------------- Hub ----------------
export function render(root) {
  const p = periodFor();
  const days = dailySpending(p).filter((d) => d.date <= todayISO());
  const max = Math.max(1, ...days.map((d) => d.amount));
  const total = days.reduce((a, d) => a + d.amount, 0);
  const biggest = days.reduce((m, d) => (d.amount > (m?.amount || 0) ? d : m), null);
  const series = netWorthSeries(6);
  const nw = series[series.length - 1].value;
  const first = series[0].value;
  const st = streaks().filter((x) => x.current >= 2)[0];

  root.innerHTML = `
    <header class="page-head"><h1>Insights</h1><span class="small muted">${esc(p.label)}</span></header>
    <div class="tiles">${TILES.map(([l, r, i, c]) => `<a class="card tile" href="#/${r}">${iconBox(i, c, 36)}<span>${l}</span></a>`).join('')}</div>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Daily spending</span><span class="small muted">avg <span class="amt">${money(Math.round(total / Math.max(1, days.length) / 100) * 100)}</span>/day</span></div>
      ${total ? `<div class="bars" role="img" aria-label="Daily spending this month">${days.map((d) => `<span title="${d.date}: ${num(d.amount)}" style="height:${Math.max(3, d.amount / max * 100).toFixed(1)}%;background:${d === biggest ? 'var(--red)' : d.date === todayISO() ? 'var(--lime)' : '#3A3F4A'}"></span>`).join('')}</div>
        <span class="small muted">Biggest day: ${longDate(biggest.date)}, <span class="amt">${money(biggest.amount)}</span></span>` : '<p class="small muted">No spending yet this month.</p>'}
    </section>
    <section class="card pad">
      <div class="bc-top"><span class="strong">Net worth</span>${series.length > 1 && nw !== first ? `<span class="small ${nw >= first ? 'green' : 'red'}">${nw >= first ? '↑' : '↓'} <span class="amt">${money(Math.abs(nw - first))}</span> since ${MONTHS[parseISO(series[0].date).getMonth()]}</span>` : ''}</div>
      <span class="big-amount amt ${nw < 0 ? 'red' : ''}" style="font-size:26px">${money(nw)}</span>
      ${sparkline(series.map((s) => s.value))}
      <span class="small muted">Accounts − card dues + money owed to you − money you owe${series.length < 2 ? '. The chart fills in as months go by.' : ''}</span>
    </section>
    ${st ? `<section class="card mini-row static">${iconBox('flame', '#FB923C')}<div class="stack-tight"><span class="strong">${st.current}-day no-${esc(st.cat.name)} streak</span><span class="small muted">Your best this year is ${st.best} day${st.best === 1 ? '' : 's'}</span></div></section>` : ''}
    <div class="bottom-space"></div>`;
}

function sparkline(vals) {
  if (vals.length < 2) return '';
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 280).toFixed(1)},${(56 - (v - min) / span * 50).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 280 60" preserveAspectRatio="none" role="img" aria-label="Net worth over the last 6 months"><polyline points="${pts}" fill="none" stroke="var(--lime)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline></svg>`;
}

// ---------------- Calendar ----------------
let cal = null;
export function renderCalendar(root) {
  const t = parseISO(todayISO());
  if (!cal) cal = { y: t.getFullYear(), m: t.getMonth(), sel: todayISO() };
  const { y, m } = cal;
  const map = spentByDay(y, m);
  const vals = Object.values(map);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const first = new Date(y, m, 1);
  const offset = [6, 0, 1, 2, 3, 4, 5].indexOf(first.getDay());
  const daysIn = new Date(y, m + 1, 0).getDate();
  const heat = (v) => (!v ? '' : v >= avg * 2 ? 'h3' : v >= avg * 1.25 ? 'h2' : v >= avg * 0.6 ? 'h1' : 'h0');
  const fmtK = (v) => v >= 100000 ? (v / 100000).toFixed(v >= 1000000 ? 0 : 1) + 'k' : String(Math.round(v / 100));
  let cells = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => `<span class="cal-h">${d}</span>`).join('') + '<span></span>'.repeat(offset);
  for (let d = 1; d <= daysIn; d++) {
    const iso = localISO(new Date(y, m, d));
    const v = map[iso] || 0;
    cells += `<button type="button" class="hc ${heat(v)} ${iso === cal.sel ? 'sel' : ''} ${iso > todayISO() ? 'fut' : ''}" data-d="${iso}" aria-pressed="${iso === cal.sel}" aria-label="${longDate(iso)}: ${v ? num(v) + ' taka' : 'no spending'}"><span>${digits(d)}</span>${v ? `<small>${digits(fmtK(v))}</small>` : ''}</button>`;
  }
  const dayTx = sortTxns(state.data.transactions.filter((x) => x.date === cal.sel && x.kind !== 'transfer'));
  const daySpent = dayTx.filter((x) => x.kind === 'expense').reduce((a, x) => a + x.amount, 0);
  const monthTotal = vals.reduce((a, b) => a + b, 0);
  const isNow = y === t.getFullYear() && m === t.getMonth();
  root.innerHTML = `${back()}
    <div class="page-head"><h1 class="title">${MONTHS[m]} ${digits(y)}</h1>
      <div class="head-btns"><button class="icon-btn" data-nav="-1" aria-label="Previous month">${icon('back', 16)}</button><button class="icon-btn" data-nav="1" aria-label="Next month" ${isNow ? 'disabled' : ''}>${icon('chevron', 16)}</button></div></div>
    <span class="small muted">Spent <span class="amt">${money(monthTotal)}</span> this month${vals.length ? ` · average day <span class="amt">${money(Math.round(avg / 100) * 100)}</span>` : ''}</span>
    <div class="heat-grid">${cells}</div>
    <div class="cal-legend small muted"><span><i class="lg h1"></i>normal</span><span><i class="lg h2"></i>above average</span><span><i class="lg h3"></i>2× average</span></div>
    <div class="bc-top"><span class="strong">${longDate(cal.sel)}</span>${daySpent ? `<span class="red strong amt">${money(daySpent)}</span>` : ''}</div>
    ${dayTx.length ? `<div class="card list">${dayTx.map((x) => {
      const c = category(x.categoryId), a = account(x.accountId);
      const isIn = ['income', 'lend_back', 'borrow_in'].includes(x.kind);
      return `<button class="row" data-edit="${esc(x.id)}"><span class="row-main">${iconBox(c?.icon || 'users', c?.color || '#5EEAD4')}<span class="row-text"><span class="row-title">${esc(x.note || c?.name || 'Entry')}</span><span class="row-sub">${esc(c?.name || '')}${c ? ' · ' : ''}${esc(a?.name || '')}</span></span></span><span class="strong amt">${money(isIn ? x.amount : -x.amount, { sign: isIn, cls: isIn ? 'green' : x.kind === 'expense' ? 'red' : '' })}</span></button>`;
    }).join('')}</div>` : '<p class="small muted">Nothing on this day.</p>'}
    <div class="bottom-space"></div>`;
  root.onclick = (e) => {
    const d = e.target.closest('[data-d]');
    if (d) { cal.sel = d.dataset.d; renderCalendar(root); return; }
    const n = e.target.closest('[data-nav]');
    if (n && !n.disabled) { const nd = new Date(cal.y, cal.m + Number(n.dataset.nav), 1); cal = { y: nd.getFullYear(), m: nd.getMonth(), sel: localISO(nd) }; renderCalendar(root); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) openAdd({ editId: ed.dataset.edit });
  };
}

// ---------------- Monthly report ----------------
let repOffset = 0;
export function renderReport(root) {
  const p = periodFor(todayISO(), repOffset);
  const prev = periodFor(todayISO(), repOffset - 1);
  const t = totalsFor(p), pt = totalsFor(prev);
  const isCurrent = repOffset === 0;
  const change = pt.expense ? Math.round((t.expense - pt.expense) / pt.expense * 100) : null;
  const lines = whatChanged(p, t, pt);
  const catIds = Array.from(new Set([...t.cats.slice(0, 5).map((c) => c.id), ...pt.cats.slice(0, 3).map((c) => c.id)])).slice(0, 6);
  const amt = (list, id) => list.cats.find((c) => c.id === id)?.amount || 0;
  const max = Math.max(1, ...catIds.flatMap((id) => [amt(t, id), amt(pt, id)]));
  root.innerHTML = `${back()}
    <div class="page-head"><h1 class="title">${isCurrent ? 'This month' : esc(p.label)}</h1>
      <div class="head-btns"><button class="icon-btn" data-nav="-1" aria-label="Previous month">${icon('back', 16)}</button><button class="icon-btn" data-nav="1" aria-label="Next month" ${isCurrent ? 'disabled' : ''}>${icon('chevron', 16)}</button></div></div>
    <span class="small muted">${esc(p.label)}${isCurrent ? ' · so far' : ''}</span>
    <div class="grid2">
      <div class="card stat"><span>Spent</span><strong class="amt">${money(t.expense)}</strong>${change !== null ? `<span class="small ${change > 0 ? 'red' : 'green'}">${change > 0 ? '↑' : '↓'} ${Math.abs(change)}% vs ${esc(prev.label)}</span>` : ''}</div>
      <div class="card stat"><span>${t.left >= 0 ? 'Saved' : 'Overspent'}</span><strong class="amt ${t.left >= 0 ? 'green' : 'red'}">${money(Math.abs(t.left))}</strong>${t.income ? `<span class="small muted">${Math.round(Math.abs(t.left) / t.income * 100)}% of income</span>` : ''}</div>
    </div>
    <h2 class="section-label">WHAT CHANGED</h2>
    <section class="card pad changes">${lines.length ? lines.map((l) => `<p class="${l.tone || ''}">${l.html}</p>`).join('') : '<p class="muted">Add a few weeks of spending to see what changed.</p>'}</section>
    ${catIds.length ? `<div class="bc-top"><h2 class="section-label">${esc(prev.label).toUpperCase()} VS ${esc(p.label).toUpperCase()}</h2></div>
    <section class="card pad cmp">${catIds.map((id) => {
      const a = amt(pt, id), b = amt(t, id);
      const ch = a ? Math.round((b - a) / a * 100) : null;
      return `<div class="cmp-row"><div class="bc-top"><span>${esc(category(id)?.name || 'Other')}</span><span class="small strong ${ch === null ? 'muted' : ch > 0 ? 'red' : ch < 0 ? 'green' : 'muted'}">${ch === null ? 'new' : ch === 0 ? 'same' : (ch > 0 ? '↑ ' : '↓ ') + Math.abs(ch) + '%'}</span></div>
        <div class="cmp-bar prev" style="width:${(a / max * 100).toFixed(1)}%"></div><div class="cmp-bar" style="width:${(b / max * 100).toFixed(1)}%"></div></div>`;
    }).join('')}<div class="cal-legend small muted"><span><i class="lg" style="background:#3A3F4A"></i>${esc(prev.label)}</span><span><i class="lg" style="background:var(--lime)"></i>${esc(p.label)}</span></div></section>` : ''}
    <button class="btn primary wide" data-act="share">${icon('doc', 18)} Share summary image</button>
    <div class="bottom-space"></div>`;
  root.onclick = async (e) => {
    const n = e.target.closest('[data-nav]');
    if (n && !n.disabled) { repOffset += Number(n.dataset.nav); renderReport(root); return; }
    if (e.target.closest('[data-act=share]')) shareImage(p, t, lines);
  };
}

function whatChanged(p, t, pt) {
  const out = [];
  const prevMap = Object.fromEntries(pt.cats.map((c) => [c.id, c.amount]));
  const changes = t.cats.map((c) => ({ ...c, prev: prevMap[c.id] || 0 })).filter((c) => c.prev > 0).map((c) => ({ ...c, pct: Math.round((c.amount - c.prev) / c.prev * 100) }));
  const up = changes.filter((c) => c.pct >= 10).sort((a, b) => (b.amount - b.prev) - (a.amount - a.prev))[0];
  const down = changes.filter((c) => c.pct <= -10).sort((a, b) => (a.amount - a.prev) - (b.amount - b.prev))[0];
  if (up) out.push({ html: `${esc(up.cat?.name)} is up ${up.pct}%: <span class="amt">${money(up.amount - up.prev)}</span> more than last month.` });
  const big = state.data.transactions.filter((x) => x.kind === 'expense' && x.date >= p.start && x.date <= p.end).sort((a, b) => b.amount - a.amount)[0];
  if (big && t.expense && big.amount >= t.expense * 0.15) out.push({ html: `Biggest spend: ${esc(big.note || category(big.categoryId)?.name || 'an expense')}, <span class="amt">${money(big.amount)}</span> on ${longDate(big.date)}.` });
  const tuition = state.data.transactions.filter((x) => x.kind === 'income' && x.meta?.studentId && x.date >= p.start && x.date <= p.end).reduce((a, x) => a + x.amount, 0);
  if (tuition) out.push({ html: `Tuition brought in <span class="amt">${money(tuition)}</span>.` });
  if (t.cats[0] && !up) out.push({ html: `Most went on ${esc(t.cats[0].cat?.name || 'Other')}: <span class="amt">${money(t.cats[0].amount)}</span> (${Math.round(t.cats[0].amount / t.expense * 100)}%).` });
  if (down) out.push({ html: `${esc(down.cat?.name)} is down ${Math.abs(down.pct)}%. Nice.`, tone: 'green' });
  if (t.income && t.left > 0 && t.left / t.income >= 0.2) out.push({ html: `You kept ${Math.round(t.left / t.income * 100)}% of what came in. Keep it up.`, tone: 'green' });
  return out.slice(0, 5);
}

// Draw a summary card and share or save it.
async function shareImage(p, t, lines) {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  try { await document.fonts?.ready; } catch (e) { /* ignore */ }
  const F = (w, s) => `${w} ${s}px 'Space Grotesk', 'Hind Siliguri', Inter, sans-serif`;
  const I = (w, s) => `${w} ${s}px Inter, 'Hind Siliguri', sans-serif`;
  g.fillStyle = '#0D0F12'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#C6F432'; g.beginPath(); g.roundRect(72, 72, 96, 96, 26); g.fill();
  g.fillStyle = '#0F1115'; g.font = F(700, 44); g.textAlign = 'center'; g.fillText('BB', 120, 136); g.textAlign = 'left';
  g.fillStyle = '#F2F3F5'; g.font = F(700, 52); g.fillText('BrokeBoy', 196, 118);
  g.fillStyle = '#9AA0AA'; g.font = I(500, 32); g.fillText(p.label, 196, 160);
  const tk = (v) => '৳' + num(v);
  g.fillStyle = '#9AA0AA'; g.font = I(500, 34); g.fillText('Spent', 72, 290);
  g.fillStyle = '#F2F3F5'; g.font = F(700, 110); g.fillText(tk(t.expense), 72, 400);
  g.fillStyle = '#9AA0AA'; g.font = I(500, 34); g.fillText(t.left >= 0 ? 'Saved' : 'Overspent', 72, 490);
  g.fillStyle = t.left >= 0 ? '#4ADE80' : '#FF7A7A'; g.font = F(700, 72); g.fillText(tk(Math.abs(t.left)), 72, 570);
  let y = 680;
  g.fillStyle = '#9AA0AA'; g.font = I(600, 28); g.fillText('WHERE IT WENT', 72, y); y += 40;
  const top = t.cats.slice(0, 5);
  const max = Math.max(1, ...top.map((x) => x.amount));
  for (const x of top) {
    g.fillStyle = '#F2F3F5'; g.font = I(500, 34); g.fillText(x.cat?.name || 'Other', 72, y + 34);
    g.textAlign = 'right'; g.fillText(tk(x.amount), W - 72, y + 34); g.textAlign = 'left';
    g.fillStyle = '#262A33'; g.beginPath(); g.roundRect(72, y + 54, W - 144, 16, 8); g.fill();
    g.fillStyle = x.cat?.color || '#9AA0AA'; g.beginPath(); g.roundRect(72, y + 54, Math.max(16, (W - 144) * x.amount / max), 16, 8); g.fill();
    y += 106;
  }
  g.fillStyle = '#6B7280'; g.font = I(500, 26); g.fillText('Made with BrokeBoy', 72, H - 72);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([blob], `BrokeBoy ${p.label.replace(/[^\w\s-]/g, '')}.png`, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'My BrokeBoy month' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    toast('Image saved to your downloads');
  } catch (e) { toast('Sharing isn’t available here'); }
}
