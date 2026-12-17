// App lock: 4-digit PIN, optional fingerprint (WebAuthn), auto-lock after a while in the background.
// This is a privacy lock for your phone, not bank-grade security: data on the phone itself is not encrypted.
import { state, commit, saveNow } from './store.js';
import { hashPin, checkPin, b64, unb64, randomBytes } from './crypto.js';
import { icon } from './icons.js';
import { esc, openSheet, toast, vibrate } from './ui.js';

let locked = false;
let hiddenAt = 0;
let failures = 0, coolUntil = 0;
const listeners = [];

export function lockSettings() { return state.data.settings.lock || {}; }
export function isLockEnabled() { return !!lockSettings().enabled && !!lockSettings().pin?.hash; }
export function isLocked() { return locked; }
export function onUnlock(fn) { listeners.push(fn); }

export async function bioAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
}

export function initLock() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (!isLockEnabled() || locked || !hiddenAt) return;
    const after = (lockSettings().after ?? 1) * 60000;
    if (Date.now() - hiddenAt >= after) showLock();
  });
  if (isLockEnabled()) showLock();
}

export function showLock() {
  if (locked) return;
  locked = true;
  const el = document.createElement('div');
  el.id = 'lock';
  el.className = 'lock';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'BrokeBoy is locked');
  const bio = !!lockSettings().bio;
  el.innerHTML = `
    <div class="lock-inner">
      <div class="lock-logo">BB</div>
      <p class="lock-msg" aria-live="polite">Enter your PIN</p>
      <div class="pin-dots" aria-hidden="true">${'<span></span>'.repeat(4)}</div>
      <div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', bio ? 'bio' : '', '0', 'del'].map((k) => k === '' ? '<span></span>'
        : k === 'bio' ? `<button type="button" class="key bio" data-k="bio" aria-label="Unlock with fingerprint">${icon('lock', 24)}</button>`
        : k === 'del' ? `<button type="button" class="key" data-k="del" aria-label="Delete">${icon('back', 22)}</button>`
        : `<button type="button" class="key" data-k="${k}">${k}</button>`).join('')}</div>
      <button type="button" class="link-btn" data-k="forgot">Forgot PIN?</button>
    </div>`;
  document.body.appendChild(el);
  document.querySelector('.app')?.setAttribute('inert', '');
  let entry = '';
  const dots = el.querySelectorAll('.pin-dots span');
  const msg = el.querySelector('.lock-msg');
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < entry.length));
  const press = async (k) => {
    if (k === 'forgot') return forgot();
    if (k === 'bio') return tryBio();
    if (Date.now() < coolUntil) { msg.textContent = `Too many tries. Wait ${Math.ceil((coolUntil - Date.now()) / 1000)}s`; return; }
    if (k === 'del') { entry = entry.slice(0, -1); paint(); return; }
    if (entry.length >= 4) return;
    entry += k; paint(); vibrate(5);
    if (entry.length === 4) {
      const ok = await checkPin(entry, lockSettings().pin);
      if (ok) { failures = 0; unlock(entry); }
      else {
        failures++;
        if (failures >= 5) { coolUntil = Date.now() + 30000; failures = 0; }
        el.querySelector('.pin-dots').classList.add('shake'); vibrate(60);
        msg.textContent = Date.now() < coolUntil ? 'Too many tries. Wait 30s' : 'Wrong PIN, try again';
        setTimeout(() => { el.querySelector('.pin-dots')?.classList.remove('shake'); entry = ''; paint(); }, 450);
      }
    }
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  el._keys = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
  document.addEventListener('keydown', el._keys);
  if (bio) setTimeout(tryBio, 300);

  async function tryBio() {
    try {
      const id = lockSettings().bio;
      const cred = await navigator.credentials.get({ publicKey: { challenge: randomBytes(32), allowCredentials: [{ id: unb64(id), type: 'public-key' }], userVerification: 'required', timeout: 60000 } });
      if (cred) unlock(null);
    } catch (e) { msg.textContent = 'Use your PIN'; }
  }
  function unlock(pin) {
    locked = false;
    document.removeEventListener('keydown', el._keys);
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
    document.querySelector('.app')?.removeAttribute('inert');
    for (const fn of listeners) fn(pin);
  }
  function forgot() {
    const driveOn = !!state.data.settings.drive?.connected;
    const sh = openSheet({
      title: 'Forgot your PIN?',
      body: driveOn
        ? `<p class="muted">Sign in to the same Google account you sync with, and BrokeBoy will remove the PIN so you can set a new one.</p><button class="btn primary wide" data-f="google">Sign in with Google</button>`
        : `<p class="muted">Without Google Drive sync there’s no way to check it’s you. You can erase the data on this phone and start again${'<br>'}(a backup file or Drive copy can be imported afterwards).</p><button class="btn ghost red wide" data-f="erase">Erase this phone’s data</button>`,
    });
    sh.el.parentElement.style.zIndex = 200;
    sh.el.onclick = async (e) => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      if (b.dataset.f === 'google') {
        const { reauthForReset } = await import('./drive.js');
        const ok = await reauthForReset();
        if (ok) { commit((d) => { d.settings.lock = { ...d.settings.lock, enabled: false, pin: null, bio: null }; }); sh.close(); unlock(null); toast('PIN removed. Set a new one in Settings.'); }
        else toast('That wasn’t the same Google account');
      } else {
        try { localStorage.clear(); } catch (er) { /* ignore */ }
        location.reload();
      }
    };
  }
}

// ---------- setup ----------
export function setupPinSheet({ change = false } = {}) {
  return new Promise((resolve) => {
    const sh = openSheet({
      title: change ? 'Change PIN' : 'Set a PIN',
      body: `<form class="stack" novalidate>
        <p class="muted small">4 digits. You’ll enter it when opening BrokeBoy.</p>
        <label class="field"><span class="field-label">New PIN</span><input class="input pin-input" name="p1" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" autofocus></label>
        <label class="field"><span class="field-label">Type it again</span><input class="input pin-input" name="p2" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Save PIN</button></form>`,
    });
    const f = sh.el.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = sh.el.querySelector('.form-error');
      const p1 = f.p1.value.trim(), p2 = f.p2.value.trim();
      if (!/^\d{4}$/.test(p1)) { err.textContent = 'PIN must be exactly 4 numbers.'; err.hidden = false; f.p1.focus(); return; }
      if (p1 !== p2) { err.textContent = 'The two PINs don’t match.'; err.hidden = false; f.p2.focus(); return; }
      const pin = await hashPin(p1);
      commit((d) => { d.settings.lock = { after: 1, ...(d.settings.lock || {}), enabled: true, pin }; });
      saveNow();
      sh.close();
      toast(change ? 'PIN changed' : 'App lock is on');
      for (const fn of listeners) fn(p1);
      resolve(p1);
    };
    sh.el.querySelector('[data-close]')?.addEventListener('click', () => resolve(null));
  });
}

export async function enableBio() {
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'BrokeBoy' }, user: { id: randomBytes(16), name: 'brokeboy', displayName: state.data.settings.name || 'BrokeBoy' },
      challenge: randomBytes(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000, attestation: 'none',
    } });
    if (!cred) return false;
    commit((d) => { d.settings.lock = { ...d.settings.lock, bio: b64(cred.rawId) }; });
    return true;
  } catch (e) { return false; }
}
export function disableLock() { commit((d) => { d.settings.lock = { ...(d.settings.lock || {}), enabled: false, pin: null, bio: null }; }); }
