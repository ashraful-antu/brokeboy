// PIN hashing and optional encryption of the Google Drive file (Web Crypto, all on the device).

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function randomBytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }

async function pbkdf2Bits(pin, salt, iterations = 150000) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  return { base, bits: await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256) };
}

// Store only a salted hash of the PIN, never the PIN itself.
export async function hashPin(pin, saltB64 = null) {
  const salt = saltB64 ? unb64(saltB64) : randomBytes(16);
  const { bits } = await pbkdf2Bits(pin, salt);
  return { salt: b64(salt), hash: b64(bits) };
}
export async function checkPin(pin, rec) {
  if (!rec?.hash) return false;
  const { hash } = await hashPin(pin, rec.salt);
  return hash === rec.hash;
}

// AES-GCM key from the PIN, for the Drive file.
export async function deriveKey(pin, saltB64) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: 200000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encryptJSON(obj, key, saltB64) {
  const iv = randomBytes(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { brokeboy: 1, encrypted: true, salt: saltB64, iv: b64(iv), data: b64(data) };
}
export async function decryptJSON(wrapped, key) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(wrapped.iv) }, key, unb64(wrapped.data));
  return JSON.parse(dec.decode(plain));
}
