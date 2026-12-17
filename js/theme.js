// Dark, light, or follow the phone.
import { state } from './store.js';

const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

export function currentTheme() {
  const t = state.data?.settings?.theme || 'dark';
  if (t === 'system') return mq && mq.matches ? 'light' : 'dark';
  return t;
}
export function applyTheme() {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', t === 'light' ? '#F6F7F4' : '#0D0F12');
  const cs = document.querySelector('meta[name=color-scheme]');
  if (cs) cs.setAttribute('content', t);
}
if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (state.data?.settings?.theme === 'system') applyTheme(); });
