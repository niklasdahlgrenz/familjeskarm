// 4-siffrig lokal PIN-låsning per enhet (SHA-256 hash i localStorage).
const PIN_KEY = 'familjeskarm:ek:pin:v1';
const SALT = 'fs-ekonomi-pin-v1:';

async function hashPin(code) {
  const input = SALT + String(code);
  if (globalThis.crypto?.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Enkel deterministisk reservhash om WebCrypto saknas i osäker testmiljö
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'fnv:' + (h >>> 0).toString(16);
}

export function hasPin() {
  try { return !!localStorage.getItem(PIN_KEY); } catch { return false; }
}

export async function setPin(code) {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 4) throw new Error('PIN måste vara exakt 4 siffror.');
  const h = await hashPin(clean);
  localStorage.setItem(PIN_KEY, h);
}

export async function verifyPin(code) {
  const saved = localStorage.getItem(PIN_KEY);
  if (!saved) return false;
  const h = await hashPin(String(code || '').replace(/\D/g, ''));
  return h === saved;
}

export function clearPin() {
  try { localStorage.removeItem(PIN_KEY); } catch {}
}
