// B-132 (2026-12-23): the phone's own encryption must be interchangeable with the JavaScript one,
// and anything wrong with it must fall back to JavaScript.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHmac } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CryptoJS from 'crypto-js';
import { hmacHex, lockText, setNativeCipher, unlockText } from '../src/cipherCore.ts';
import { openV2, sealV2 } from '../src/envelopeV2.ts';

const KEY = CryptoJS.SHA256('household key for the test');
const IV = '00112233445566778899aabbccddeeff';
const buf = (b) => Buffer.from(b, 'base64');
const good = () => ({
  calls: 0,
  aesEncrypt(t, k, iv) {
    this.calls++;
    const c = createCipheriv('aes-256-cbc', buf(k), buf(iv));
    return Buffer.concat([c.update(t, 'utf8'), c.final()]).toString('base64');
  },
  aesDecrypt(l, k, iv) {
    this.calls++;
    const c = createDecipheriv('aes-256-cbc', buf(k), buf(iv));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat([c.update(buf(l)), c.final()]));
  },
  hmacSha256(t, k) {
    this.calls++;
    return createHmac('sha256', buf(k)).update(t, 'utf8').digest('base64');
  },
});
const jsLock = (t) => CryptoJS.AES.encrypt(t, KEY, { iv: CryptoJS.enc.Hex.parse(IV) }).toString();
const TEXTS = ['a', 'exactly 16 bytes', '{"peso":"₱1,000","n":"ñ 中 🔐"}', '\ufeffstarts with a mark', JSON.stringify({ odd: '\u0000 "quotes" \\ \n' }), 'x'.repeat(100_000)];
afterEach(() => setNativeCipher(() => null));

test('what the phone locks is exactly what JavaScript locks, and each opens the other', () => {
  const n = good();
  setNativeCipher(() => n);
  for (const t of TEXTS) {
    const before = n.calls;
    const locked = lockText(t, KEY, IV);
    assert.ok(n.calls > before, 'the phone did it');
    assert.equal(locked, jsLock(t));
    assert.equal(unlockText(jsLock(t), KEY, IV), t);
    assert.equal(hmacHex(t, KEY), CryptoJS.HmacSHA256(t, KEY).toString());
  }
  const sealed = sealV2(KEY, TEXTS[2], IV, 'part');
  setNativeCipher(() => null);
  assert.equal(sealV2(KEY, TEXTS[2], IV, 'part'), sealed);
  assert.equal(openV2(KEY, sealed, 'part'), TEXTS[2]);
});

test('a missing, old, wrong or throwing phone version is not used', () => {
  const wrong = [null, {}, { pbkdf2Sha256() {} }, { ...good(), aesEncrypt: () => 'AAAA' }, { ...good(), hmacSha256: () => 'AAAA' }, { ...good(), aesDecrypt() { throw new Error('x'); } }];
  for (const w of wrong) {
    setNativeCipher(() => w);
    assert.equal(lockText('hello', KEY, IV), jsLock('hello'));
    assert.equal(unlockText(jsLock('hello'), KEY, IV), 'hello');
  }
  setNativeCipher(() => { throw new Error('no module'); });
  assert.equal(lockText('hello', KEY, IV), jsLock('hello'));
});

test('a phone version that goes wrong later never spoils what is saved', () => {
  let bad = false;
  const n = good();
  setNativeCipher(() => ({
    aesEncrypt: (t, k, iv) => n.aesEncrypt(bad ? t.replace('₱', '?') : t, k, iv),
    aesDecrypt: (...a) => n.aesDecrypt(...a),
    hmacSha256: (...a) => n.hmacSha256(...a),
  }));
  lockText('warm up', KEY, IV);
  bad = true;
  assert.equal(lockText('₱5', KEY, IV), jsLock('₱5'));
});

test('a wrong key or changed data is refused, as before', () => {
  const other = CryptoJS.SHA256('another key');
  for (const n of [null, good()]) {
    setNativeCipher(() => n);
    const s = sealV2(KEY, 'hello', IV);
    assert.throws(() => openV2(other, s));
    assert.throws(() => openV2(KEY, s.slice(0, -1) + (s.endsWith('0') ? '1' : '0')));
    let opened = '';
    try { opened = unlockText(jsLock('{"a":1}'), other, IV); } catch {}
    assert.notEqual(opened, '{"a":1}');
  }
});

test('nothing in the app locks or unlocks in JavaScript directly', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url));
  const direct = readdirSync(src, { recursive: true })
    .filter((f) => /\.tsx?$/.test(f) && f !== 'cipherCore.ts')
    .filter((f) => /CryptoJS\.AES\./.test(readFileSync(path.join(src, f), 'utf8')));
  assert.deepEqual(direct, []);
  // ...and the app hands the phone's version over.
  assert.match(readFileSync(path.join(src, 'fastCrypto.ts'), 'utf8'), /setNativeCipher\(/);
});

// The phone's real code (Aes.java), run here on this computer's Java.
const hasJava = spawnSync('javac', ['-version']).status === 0;
test("the phone's real code gives the JavaScript result", { skip: !hasJava && 'no Java on this computer' }, () => {
  const src = fileURLToPath(new URL('../modules/ff-crypto/android/src/main/java/expo/modules/ffcrypto/Aes.java', import.meta.url));
  const dir = mkdtempSync(path.join(tmpdir(), 'aes-'));
  writeFileSync(path.join(dir, 'Run.java'), `package expo.modules.ffcrypto;
import java.nio.charset.StandardCharsets; import java.nio.file.*; import java.util.Base64;
public class Run { public static void main(String[] a) throws Exception {
  byte[] k = Base64.getDecoder().decode(a[1]), iv = Base64.getDecoder().decode(a[2]);
  Base64.Encoder e = Base64.getEncoder(); Base64.Decoder d = Base64.getDecoder(); StringBuilder o = new StringBuilder();
  for (String line : Files.readAllLines(Paths.get(a[0]))) {
    String[] p = line.split(" "); String t = new String(d.decode(p[0]), StandardCharsets.UTF_8);
    o.append(e.encodeToString(Aes.encrypt(t, k, iv))).append(' ').append(Aes.decrypt(d.decode(p[1]), k, iv).equals(t)).append(' ').append(e.encodeToString(Aes.hmacSha256(t, k))).append('\\n');
  }
  boolean refused = false; try { Aes.encrypt("a\\uD83D", k, iv); } catch (Exception x) { refused = true; }
  Files.write(Paths.get(a[0] + ".out"), (o.toString() + refused).getBytes(StandardCharsets.UTF_8));
} }`);
  execFileSync('javac', ['-encoding', 'UTF-8', '-d', dir, src, path.join(dir, 'Run.java')], { stdio: 'pipe' });
  const list = path.join(dir, 'in');
  writeFileSync(list, TEXTS.map((t) => `${Buffer.from(t).toString('base64')} ${jsLock(t)}`).join('\n'));
  execFileSync('java', ['-cp', dir, 'expo.modules.ffcrypto.Run', list, CryptoJS.enc.Base64.stringify(KEY), Buffer.from(IV, 'hex').toString('base64')], { stdio: 'pipe' });
  const out = readFileSync(`${list}.out`, 'utf8').split('\n');
  TEXTS.forEach((t, i) => assert.equal(out[i], `${jsLock(t)} true ${CryptoJS.enc.Base64.stringify(CryptoJS.HmacSHA256(t, KEY))}`));
  assert.equal(out.at(-1), 'true');
});
