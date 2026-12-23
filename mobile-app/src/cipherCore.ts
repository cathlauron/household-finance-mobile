import CryptoJS from 'crypto-js';

// B-132 (2026-12-23, Cath's yes): locking and unlocking data (AES, and the HMAC check of the
// tamper-checked kind) in JavaScript froze the screen: about 0.3 to 0.45 s each for this
// household on a fast computer, several times when the app opens and again after every save.
// The installed app now lets the phone do it (modules/ff-crypto, Aes.java). What is saved is
// exactly the same, so older apps, Expo Go and other phones read it as before.
//
// Safety: the phone's version is only used after it gives exactly the JavaScript result for a
// test text (checked once per app start). Everything it locks is opened again and compared
// before it is saved. If anything is off, the JavaScript version does it, as before.
//
// No Expo imports here, so the checks can run it with a stand-in (fastCrypto.ts gives the real one).

export type NativeCipher = {
  aesEncrypt(text: string, keyBase64: string, ivBase64: string): string;
  aesDecrypt(lockedBase64: string, keyBase64: string, ivBase64: string): string;
  hmacSha256(text: string, keyBase64: string): string;
};
type Words = CryptoJS.lib.WordArray;

const b64 = (w: Words) => CryptoJS.enc.Base64.stringify(w);
const hexToB64 = (hex: string) => b64(CryptoJS.enc.Hex.parse(hex));

const js = {
  encrypt: (text: string, key: Words, ivHex: string) => CryptoJS.AES.encrypt(text, key, { iv: CryptoJS.enc.Hex.parse(ivHex) }).toString(),
  decrypt: (locked: string, key: Words, ivHex: string) =>
    CryptoJS.AES.decrypt(locked, key, { iv: CryptoJS.enc.Hex.parse(ivHex) }).toString(CryptoJS.enc.Utf8),
  hmacHex: (text: string, key: Words) => CryptoJS.HmacSHA256(text, key).toString(CryptoJS.enc.Hex),
};

function nativeMatches(n: NativeCipher): boolean {
  try {
    const key = CryptoJS.enc.Hex.parse('00112233445566778899aabbccddeeffffeeddccbbaa99887766554433221100');
    const iv = '000102030405060708090a0b0c0d0e0f';
    const text = '{"check":"Finance Flow ₱1,000 ñ ✓ 中 🔐"}';
    const locked = js.encrypt(text, key, iv);
    return (
      n.aesEncrypt(text, b64(key), hexToB64(iv)) === locked &&
      n.aesDecrypt(locked, b64(key), hexToB64(iv)) === text &&
      n.hmacSha256(text, b64(key)) === b64(CryptoJS.HmacSHA256(text, key))
    );
  } catch {
    return false;
  }
}

let load: () => NativeCipher | null = () => null;
let checked = false;
let native: NativeCipher | null = null;

export function setNativeCipher(loader: () => unknown): void {
  load = loader as () => NativeCipher | null;
  checked = false;
  native = null;
}

function getNative(): NativeCipher | null {
  if (checked) return native;
  checked = true;
  try {
    const c = load();
    // (An installed app from before this has the module without these.)
    native = c && typeof c.aesEncrypt === 'function' && typeof c.aesDecrypt === 'function' && typeof c.hmacSha256 === 'function' && nativeMatches(c) ? c : null;
  } catch {
    native = null;
  }
  return native;
}

// Returns the ciphertext as base64.
export function lockText(text: string, key: Words, ivHex: string): string {
  const n = getNative();
  if (n) {
    try {
      const k = b64(key);
      const iv = hexToB64(ivHex);
      const locked = n.aesEncrypt(text, k, iv);
      if (locked && n.aesDecrypt(locked, k, iv) === text) return locked;
    } catch {
      // JavaScript below
    }
  }
  return js.encrypt(text, key, ivHex);
}

// The text, or '' / an error for a wrong key, exactly like crypto-js.
export function unlockText(locked: string, key: Words, ivHex: string): string {
  const n = getNative();
  if (n) {
    try {
      const text = n.aesDecrypt(locked, b64(key), hexToB64(ivHex));
      if (typeof text === 'string' && text) return text;
    } catch {
      // a wrong key, or damaged data: JavaScript decides, as before
    }
  }
  return js.decrypt(locked, key, ivHex);
}

export function hmacHex(text: string, key: Words): string {
  const n = getNative();
  if (n) {
    try {
      const out = CryptoJS.enc.Base64.parse(n.hmacSha256(text, b64(key)));
      if (out.sigBytes === 32) return out.toString(CryptoJS.enc.Hex);
    } catch {
      // JavaScript below
    }
  }
  return js.hmacHex(text, key);
}
