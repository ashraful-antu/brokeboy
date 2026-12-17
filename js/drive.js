// Google Drive sync. BrokeBoy keeps one file, BrokeBoy/brokeboy-data.json, in YOUR Drive,
// using the drive.file permission (it can only see files it created itself).
// Changes on two devices are merged record by record, using the last synced copy as the common base.
import { state, commit, replaceAll, saveNow, subscribe } from './store.js';
import { encryptJSON, decryptJSON, deriveKey, b64, randomBytes } from './crypto.js';
import { getFile, putFile } from './files.js';
import { GOOGLE_CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';
const API = 'https://www.googleapis.com';
const FILE_NAME = 'brokeboy-data.json';
const BASE_KEY = 'brokeboy.base.v1';
const COLLECTIONS = ['accounts', 'transactions', 'categories', 'favourites', 'loans', 'students', 'goals', 'recurring', 'events'];
// Settings that belong to this phone only and are never synced.
const LOCAL_SETTINGS = ['lock', 'drive', 'hideAmounts', 'lastAccountId', 'lastRecurringReminder', 'theme', 'hideOnOpen', 'notify'];

let token = null, tokenExp = 0, tokenClient = null, gisPromise = null;
let driveKey = null;
let applying = false, timer = null, running = null;
export const sync = { status: 'off', message: '', listeners: new Set() };
function setStatus(status, message = '') { sync.status = status; sync.message = message; for (const fn of sync.listeners) fn(sync); }

export function driveSettings() { return state.data.settings.drive || {}; }
export function clientId() { return (driveSettings().clientId || GOOGLE_CLIENT_ID || '').trim(); }
export function isConnected() { return !!driveSettings().connected; }
export function hasToken() { return !!token && Date.now() < tokenExp - 60000; }

function patchDrive(p) { commit((d) => { d.settings.drive = { ...(d.settings.drive || {}), ...p }; }); }

// ---------- Google sign-in (Google Identity Services, token model) ----------
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve() : reject(new Error('Google sign-in did not load')));
    s.onerror = () => { gisPromise = null; reject(new Error('Could not reach Google. Check your internet, or lower Brave Shields for this site.')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}

function requestToken(prompt = '') {
  return new Promise((resolve, reject) => {
    const id = clientId();
    if (!id) return reject(new Error('Add your Google Client ID in Settings first.'));
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        token = resp.access_token;
        tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
        resolve(token);
      },
      error_callback: (err) => reject(new Error(err?.type === 'popup_closed' ? 'Sign-in was closed.' : err?.type === 'popup_failed_to_open' ? 'The sign-in popup was blocked. Allow popups (or lower Brave Shields) for this site.' : (err?.message || 'Sign-in failed.'))),
    });
    const hint = driveSettings().email;
    tokenClient.requestAccessToken({ prompt, ...(hint ? { login_hint: hint } : {}) });
  });
}

async function api(path, opts = {}, raw = false) {
  const res = await fetch(path.startsWith('http') ? path : API + path, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  if (res.status === 401 || res.status === 403 && /insufficient|auth/i.test(await res.clone().text())) {
    token = null;
    const e = new Error('Google sign-in expired'); e.auth = true; throw e;
  }
  if (!res.ok) { const e = new Error(`Drive error ${res.status}`); e.status = res.status; throw e; }
  return raw ? res : res.json();
}

function multipart(metadata, body, contentType) {
  const boundary = 'bb' + Math.random().toString(36).slice(2);
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
  const tail = `\r\n--${boundary}--`;
  return { body: new Blob([head, body, tail]), type: `multipart/related; boundary=${boundary}` };
}

async function findOrCreateFolder(name, parent = null) {
  const q = `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parent ? ` and '${parent}' in parents` : ''}`;
  const r = await api(`/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`);
  if (r.files?.length) return r.files[0].id;
  const c = await api('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }) });
  return c.id;
}
async function findDataFile() {
  const q = `name='${FILE_NAME}' and trashed=false`;
  const r = await api(`/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&spaces=drive`);
  return r.files?.[0] || null;
}
async function download(id) {
  const res = await api(`/drive/v3/files/${id}?alt=media`, {}, true);
  return res.json();
}
async function upload(content, id = null) {
  const json = JSON.stringify(content);
  if (id) {
    const m = multipart({}, json, 'application/json');
    return api(`/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': m.type }, body: m.body });
  }
  const folder = await findOrCreateFolder('BrokeBoy');
  patchDrive({ folderId: folder });
  const m = multipart({ name: FILE_NAME, parents: [folder], mimeType: 'application/json' }, json, 'application/json');
  return api('/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', { method: 'POST', headers: { 'Content-Type': m.type }, body: m.body });
}

// ---------- merging ----------
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
const eq = (a, b) => stable(a) === stable(b);
const newer = (a, b) => ((a?.updatedAt || a?.createdAt || '') >= (b?.updatedAt || b?.createdAt || '') ? a : b);

function mergeArr(base = [], L = [], R = []) {
  const B = new Map(base.map((x) => [x.id, x])), Lm = new Map(L.map((x) => [x.id, x])), Rm = new Map(R.map((x) => [x.id, x]));
  const out = [];
  const ids = [...L.map((x) => x.id), ...R.map((x) => x.id).filter((id) => !Lm.has(id))];
  for (const id of ids) {
    const b = B.get(id), l = Lm.get(id), r = Rm.get(id);
    if (l && r) out.push(eq(l, r) ? l : eq(l, b) ? r : eq(r, b) ? l : newer(l, r));
    else if (l) { if (!b || !eq(l, b)) out.push(l); } // missing remotely: deleted there unless changed here
    else if (r) { if (!b || !eq(r, b)) out.push(r); } // missing locally: deleted here unless changed there
  }
  return out;
}
function mergeObj(base = {}, L = {}, R = {}, skip = []) {
  const out = {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    if (skip.includes(k)) { if (k in L) out[k] = L[k]; continue; }
    const b = base[k], l = L[k], r = R[k];
    const v = eq(l, r) ? l : eq(l, b) ? r : l;
    if (v !== undefined) out[k] = v;
  }
  return out;
}
export function merge3(base, local, remote) {
  base = base || {};
  const out = { ...local };
  for (const c of COLLECTIONS) out[c] = mergeArr(base[c], local[c], remote[c]);
  out.budgets = mergeObj(base.budgets, local.budgets, remote.budgets);
  out.settings = mergeObj(base.settings, local.settings, remote.settings, LOCAL_SETTINGS);
  out.meta = { ...local.meta, updatedAt: [local.meta?.updatedAt, remote.meta?.updatedAt].filter(Boolean).sort().pop() };
  return out;
}
function forUpload(d) {
  const copy = JSON.parse(JSON.stringify(d));
  for (const k of LOCAL_SETTINGS) delete copy.settings[k];
  return copy;
}
function loadBase() { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); } catch (e) { return null; } }
function saveBase(d) { try { localStorage.setItem(BASE_KEY, JSON.stringify(forUpload(d))); } catch (e) { /* storage full */ } }

// ---------- encryption key ----------
export async function setKeyFromPin(pin) {
  if (!pin) return;
  let salt = driveSettings().encSalt;
  if (!salt) { salt = b64(randomBytes(16)); patchDrive({ encSalt: salt }); }
  driveKey = await deriveKey(pin, salt);
  try { await putFile('__drivekey', driveKey); } catch (e) { /* keep in memory only */ }
}
async function getKey() {
  if (driveKey) return driveKey;
  try { driveKey = await getFile('__drivekey'); } catch (e) { driveKey = null; }
  return driveKey || null;
}
export function forgetKey() { driveKey = null; putFile('__drivekey', null).catch(() => {}); }

let pinPrompt = null; // set by the UI: async (message) => pin | null
export function setPinPrompt(fn) { pinPrompt = fn; }

async function unwrap(remote) {
  if (!remote || !remote.encrypted) return remote;
  let key = await getKey();
  if (key) { try { return await decryptJSON(remote, key); } catch (e) { key = null; } }
  for (let tries = 0; tries < 3 && pinPrompt; tries++) {
    const pin = await pinPrompt(tries ? 'Wrong PIN. Enter the PIN you used when you turned on encryption:' : 'Your Drive copy is encrypted. Enter the PIN you used when you turned on encryption:');
    if (!pin) break;
    try {
      const k = await deriveKey(pin, remote.salt);
      const data = await decryptJSON(remote, k);
      driveKey = k; patchDrive({ encSalt: remote.salt, encrypt: true }); putFile('__drivekey', k).catch(() => {});
      return data;
    } catch (e) { /* try again */ }
  }
  const e = new Error('Your Drive copy is encrypted and needs your PIN.'); e.needsPin = true; throw e;
}
async function wrap(data) {
  if (!driveSettings().encrypt) return { brokeboy: 1, encrypted: false, ...data };
  const key = await getKey();
  if (!key) { const e = new Error('Unlock with your PIN to sync the encrypted copy.'); e.needsPin = true; throw e; }
  return encryptJSON(data, key, driveSettings().encSalt);
}

// ---------- public actions ----------
export async function connect() {
  setStatus('syncing', 'Signing in…');
  try {
    await loadGis();
    await requestToken(driveSettings().email ? '' : 'consent');
    const info = await api('https://www.googleapis.com/oauth2/v3/userinfo');
    patchDrive({ connected: true, email: info.email || '' });
    await syncNow({ interactive: true, first: true });
    return true;
  } catch (e) {
    setStatus(isConnected() ? 'error' : 'off', e.message);
    throw e;
  }
}

export async function syncNow({ interactive = false, first = false } = {}) {
  if (running) return running;
  running = (async () => {
    try {
      if (!isConnected()) { setStatus('off'); return false; }
      if (!hasToken()) {
        if (!interactive) { setStatus('signin', 'Tap to sync with Google Drive'); return false; }
        await loadGis(); await requestToken('');
      }
      setStatus('syncing', 'Syncing…');
      let file = driveSettings().fileId ? { id: driveSettings().fileId } : await findDataFile();
      let remote = null;
      if (file) {
        try { remote = await unwrap(await download(file.id)); }
        catch (e) { if (e.status === 404) { file = await findDataFile(); remote = file ? await unwrap(await download(file.id)) : null; } else throw e; }
      }
      const local = state.data;
      // First sync on a fresh phone: there's no common base, so nothing is treated as deleted.
      // A phone with nothing on it yet takes everything from Drive (its own defaults count as unchanged).
      const empty = !local.accounts.length && !local.transactions.length && !local.students.length && !local.loans.length;
      const base = empty ? forUpload(local) : first ? null : loadBase();
      let merged = local;
      if (remote && remote.accounts) {
        delete remote.brokeboy; delete remote.encrypted;
        merged = merge3(base, local, remote);
        if (!eq(forUpload(merged), forUpload(local))) {
          applying = true;
          replaceAll({ ...merged, settings: { ...merged.settings, ...pick(local.settings, LOCAL_SETTINGS) } });
          applying = false;
        }
      }
      const res = await upload(await wrap(forUpload(state.data)), file?.id || null);
      saveBase(state.data);
      applying = true;
      patchDrive({ fileId: res.id, lastSync: new Date().toISOString() });
      applying = false;
      syncReceipts().catch(() => {});
      setStatus('idle', 'Synced');
      return true;
    } catch (e) {
      applying = false;
      if (e.auth) setStatus('signin', 'Sign in again to sync');
      else if (e.needsPin) setStatus('error', e.message);
      else setStatus('error', e.message || 'Sync failed');
      if (interactive) throw e;
      return false;
    } finally { running = null; }
  })();
  return running;
}
function pick(o, keys) { const r = {}; for (const k of keys) if (o && k in o) r[k] = o[k]; return r; }

// Upload new receipt photos; download ones this phone doesn't have yet.
async function syncReceipts() {
  const map = { ...(driveSettings().receipts || {}) };
  const ids = Array.from(new Set(state.data.transactions.map((t) => t.receiptId).filter(Boolean)));
  let folder = driveSettings().receiptFolder;
  let changed = false, n = 0;
  for (const id of ids) {
    if (n >= 10) break;
    if (!map[id]) {
      const blob = await getFile(id).catch(() => null);
      if (!blob) continue;
      if (!folder) { folder = await findOrCreateFolder('Receipts', driveSettings().folderId || await findOrCreateFolder('BrokeBoy')); changed = true; }
      const m = multipart({ name: `${id}.jpg`, parents: [folder], mimeType: 'image/jpeg' }, blob, 'image/jpeg');
      const r = await api('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': m.type }, body: m.body });
      map[id] = r.id; changed = true; n++;
    } else if (!(await getFile(id).catch(() => null))) {
      const res = await api(`/drive/v3/files/${map[id]}?alt=media`, {}, true);
      await putFile(id, await res.blob()); n++;
    }
  }
  if (changed) { applying = true; patchDrive({ receipts: map, receiptFolder: folder }); applying = false; saveBase(state.data); }
}

export async function restoreFromDrive() {
  // Pull the Drive copy and merge it in, without treating anything as deleted.
  return syncNow({ interactive: true, first: true });
}

export function disconnect() {
  try { if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* ignore */ }
  token = null; tokenExp = 0;
  patchDrive({ connected: false, fileId: null, lastSync: null });
  try { localStorage.removeItem(BASE_KEY); } catch (e) { /* ignore */ }
  setStatus('off');
}

export async function reauthForReset() {
  try {
    await loadGis();
    await requestToken('select_account');
    const info = await api('https://www.googleapis.com/oauth2/v3/userinfo');
    return !!info.email && info.email === driveSettings().email;
  } catch (e) { return false; }
}

// Sync a few seconds after each change, when signed in.
export function initDrive() {
  if (isConnected()) setStatus(hasToken() ? 'idle' : 'signin', hasToken() ? '' : 'Tap to sync with Google Drive');
  subscribe(() => {
    if (applying || !isConnected()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (hasToken()) syncNow(); else setStatus('signin', 'Not synced yet. Tap to sync.'); }, 4000);
  });
  window.addEventListener('online', () => { if (isConnected() && hasToken()) syncNow(); });
}
