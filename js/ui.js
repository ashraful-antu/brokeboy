// Small UI toolkit: escaping, bottom sheets, toasts, toggles, amount fields.
import { icon } from './icons.js';
import { undoLast, state } from './store.js';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function vibrate(ms = 12) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ }
}

// ---------- Bottom sheet ----------
let sheetStack = [];
export function openSheet({ title, body, onMount, className = '' }) {
  const host = document.getElementById('sheets');
  document.getElementById('toast')?.classList.remove('show');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <section class="sheet ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-head"><h2>${esc(title)}</h2><button class="link-btn" data-close>Cancel</button></header>
      <div class="sheet-body">${body}</div>
    </section>`;
  host.appendChild(wrap);
  const prevFocus = document.activeElement;
  const api = {
    el: wrap.querySelector('.sheet'),
    close() {
      wrap.classList.add('closing');
      setTimeout(() => wrap.remove(), 180);
      sheetStack = sheetStack.filter((s) => s !== api);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    },
    setBody(html) { wrap.querySelector('.sheet-body').innerHTML = html; },
  };
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });
  sheetStack.push(api);
  requestAnimationFrame(() => {
    wrap.classList.add('open');
    const first = wrap.querySelector('[autofocus], input, select, button:not([data-close])');
    if (first) first.focus({ preventScroll: true });
  });
  if (onMount) onMount(api);
  return api;
}
export function closeTopSheet() {
  const s = sheetStack[sheetStack.length - 1];
  if (s) { s.close(); return true; }
  return false;
}

// ---------- Toast ----------
let toastTimer = null;
export function toast(message, { undo = false, ms = 3500 } = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(message)}</span>${undo ? '<button class="toast-undo" type="button">UNDO</button>' : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : ms);
  const btn = el.querySelector('.toast-undo');
  if (btn) btn.onclick = () => { undoLast(); el.classList.remove('show'); vibrate(8); };
}

// ---------- Form bits ----------
export function toggleHTML(name, on, label) {
  return `<label class="toggle-row"><span>${esc(label)}</span><input type="checkbox" class="toggle" name="${esc(name)}" ${on ? 'checked' : ''}></label>`;
}

export function field({ label, name, value = '', type = 'text', placeholder = '', inputmode = '', hint = '', attrs = '' }) {
  return `<label class="field"><span class="field-label">${esc(label)}</span>
    <input class="input" name="${esc(name)}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${inputmode ? `inputmode="${inputmode}"` : ''} ${attrs} autocomplete="off">
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}</label>`;
}

export function emptyState(iconName, title, text, actionHTML = '') {
  return `<div class="empty">${icon(iconName, 34, 1.6)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHTML}</div>`;
}

// Blur amounts when "hide amounts" is on.
export function applyPrivacy() {
  document.body.classList.toggle('hide-amounts', !!state.data.settings.hideAmounts);
}
