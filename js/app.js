import { load, subscribe, state, saveNow, processRecurring } from './store.js';
import { todayISO } from './format.js';
import { icon } from './icons.js';
import { closeTopSheet, applyPrivacy, toast } from './ui.js';
import * as accounts from './sections/accounts.js';
import * as historyView from './sections/history.js';
import { openAdd } from './sections/add.js';
import * as tuition from './sections/tuition.js';
import * as lend from './sections/lend.js';
import * as summary from './sections/summary.js';
import * as insights from './sections/insights.js';
import * as plans from './sections/plans.js';
import * as settingsView from './sections/settings.js';
import * as onboarding from './sections/onboarding.js';
import { applyTheme } from './theme.js';
import { initLock, onUnlock, isLocked } from './lock.js';
import * as drive from './drive.js';
import { reminders } from './sections/summary.js';
import { openSheet } from './ui.js';

const TABS = [
  { key: 'summary', label: 'Summary', icon: 'trend' },
  { key: 'insights', label: 'Insights', icon: 'pie' },
  { key: 'tuition', label: 'Tuition', icon: 'cap' },
  { key: 'lend', label: 'Lend', icon: 'swap' },
  { key: 'accounts', label: 'Accounts', icon: 'wallet' },
];

const SECTIONS = {
  accounts: (root) => accounts.render(root),
  summary: (root) => summary.render(root),
  insights: (root) => insights.render(root),
  calendar: (root) => insights.renderCalendar(root),
  report: (root) => insights.renderReport(root),
  budgets: (root) => plans.renderBudgets(root),
  goals: (root) => plans.renderGoals(root),
  recurring: (root) => plans.renderRecurring(root),
  settings: (root) => settingsView.render(root),
  welcome: (root) => onboarding.render(root),
  tuition: (root) => tuition.render(root),
  student: (root, param) => tuition.renderStudent(root, param),
  lend: (root) => lend.render(root),
  history: (root) => historyView.render(root),
};
const TAB_FOR = { history: 'summary', student: 'tuition', settings: 'summary', calendar: 'insights', report: 'insights', budgets: 'insights', goals: 'insights', recurring: 'insights' };

function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return SECTIONS[parts[0]] ? parts[0] : 'summary';
}
function routeParam() { return decodeURIComponent(location.hash.replace(/^#\/?/, '').split('/')[1] || ''); }

function renderNav(active) {
  const nav = document.getElementById('nav');
  nav.innerHTML = TABS.map((t) => `
    <a href="#/${t.key}" class="tab ${t.key === active ? 'active' : ''}" ${t.key === active ? 'aria-current="page"' : ''}>
      <span class="tab-pill">${icon(t.icon, 22)}</span><span>${t.label}</span>
    </a>`).join('');
}

let lastRoute = null;
function render() {
  let route = currentRoute();
  if (route !== 'welcome' && route !== 'settings' && onboarding.needsOnboarding()) { window.history.replaceState(null, '', '#/welcome'); route = 'welcome'; }
  document.body.classList.toggle('ob-mode', route === 'welcome');
  document.body.classList.toggle('no-fab', route === 'settings');
  const key = route + '/' + routeParam();
  const main = document.getElementById('main');
  const keepScroll = key === lastRoute ? main.scrollTop : 0;
  SECTIONS[route](main, routeParam());
  renderNav(TAB_FOR[route] || route);
  applyPrivacy();
  main.scrollTop = keepScroll;
  if (key !== lastRoute) main.focus({ preventScroll: true });
  lastRoute = key;
}

function checkRecurring() {
  const n = processRecurring(todayISO());
  if (n) { toast(`Added ${n} repeating ${n === 1 ? 'entry' : 'entries'} for this month`); return; }
  // In-app reminder the day before a repeating entry, once a day.
  const s = state.data.settings;
  if (s.remindRecurring === false || s.lastRecurringReminder === todayISO()) return;
  const t = new Date(); t.setDate(t.getDate() + 1);
  const tomorrow = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const due = state.data.recurring.filter((r) => r.active && r.nextDate === tomorrow);
  if (!due.length) return;
  state.data.settings.lastRecurringReminder = todayISO();
  saveNow();
  setTimeout(() => toast(due.length === 1 ? `Tomorrow: ${due[0].note} (৳${(due[0].amount / 100).toLocaleString('en-IN')}) will be added` : `Tomorrow: ${due.length} repeating entries will be added`, { ms: 6000 }), 600);
}

function handleAddRoute() {
  // The home-screen shortcut opens #/add: show the form over Summary.
  if (location.hash.startsWith('#/add')) {
    window.history.replaceState(null, '', '#/summary');
    render();
    setTimeout(() => openAdd(), 50);
    return true;
  }
  return false;
}

// Ask for a PIN to open an encrypted Drive copy (no check here: decryption is the check).
function promptPin(message) {
  return new Promise((resolve) => {
    const sh = openSheet({ title: 'Enter PIN', body: `<form class="stack" novalidate><p class="muted small">${message}</p><input class="input pin-input" name="pin" type="password" inputmode="numeric" maxlength="4" autofocus aria-label="PIN"><button class="btn primary wide">Unlock</button></form>` });
    let done = false;
    sh.el.querySelector('form').onsubmit = (e) => { e.preventDefault(); done = true; sh.close(); resolve(e.target.pin.value); };
    sh.el.closest('.sheet-wrap').addEventListener('click', (e) => { if (e.target.closest('[data-close]') && !done) resolve(null); });
  });
}

// Once a day, show reminders as a phone notification if turned on.
async function notifyDigest() {
  const s = state.data.settings;
  if (!s.notify || !('Notification' in window) || Notification.permission !== 'granted' || s.lastDigest === todayISO()) return;
  const items = reminders();
  if (!items.length) return;
  s.lastDigest = todayISO(); saveNow();
  const text = items.slice(0, 3).map((x) => x.text.replace(/<[^>]+>/g, '')).join('\n');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification('BrokeBoy', { body: text, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'digest' });
    else new Notification('BrokeBoy', { body: text, icon: 'icons/icon-192.png' });
  } catch (e) { /* not supported */ }
}

function init() {
  load();
  applyTheme();
  if (state.data.settings.hideOnOpen) state.data.settings.hideAmounts = true;
  onUnlock((pin) => { if (pin && state.data.settings.drive?.encrypt) drive.setKeyFromPin(pin); });
  drive.setPinPrompt(promptPin);
  drive.initDrive();
  drive.sync.listeners.add(() => { const r = currentRoute(); if (r === 'settings' || r === 'summary') render(); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bbInstall = e; });
  if (!handleAddRoute()) render();
  checkRecurring();
  subscribe(() => render());
  window.addEventListener('hashchange', () => { if (handleAddRoute()) return; closeTopSheet(); render(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTopSheet(); });
  document.getElementById('fab').addEventListener('click', () => openAdd());
  // Save right away when the app goes to the background.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); else checkRecurring(); });
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('brokeboy.data')) { load(); render(); } });

  initLock();
  setTimeout(notifyDigest, 1500);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support unavailable here */ });
  }
  window.BrokeBoy = { state }; // handy for debugging in the browser console
}

init();
