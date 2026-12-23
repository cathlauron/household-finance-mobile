package expo.modules.ffcrypto;

import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

// 2026-12-23 (B-132, Cath's yes): locking and unlocking the household's data, done by the phone
// itself instead of in JavaScript, which froze the screen each time. The same AES-256-CBC with
// PKCS#7 padding and the same HMAC-SHA256 as crypto-js, so what one locks the other opens. The
// app checks that they match before using this, and falls back to JavaScript if they don't
// (src/cipherCore.ts). Text that isn't proper Unicode is refused, never quietly changed.
final class Aes {
  private Aes() {}

  private static byte[] utf8(String text) throws Exception {
    ByteBuffer b = StandardCharsets.UTF_8.newEncoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
      .encode(CharBuffer.wrap(text));
    byte[] out = new byte[b.remaining()];
    b.get(out);
    return out;
  }

  private static Cipher cipher(int mode, byte[] key, byte[] iv) throws Exception {
    Cipher c = Cipher.getInstance("AES/CBC/PKCS5Padding");
    c.init(mode, new SecretKeySpec(key, "AES"), new IvParameterSpec(iv));
    return c;
  }

  static byte[] encrypt(String text, byte[] key, byte[] iv) throws Exception {
    return cipher(Cipher.ENCRYPT_MODE, key, iv).doFinal(utf8(text));
  }

  static String decrypt(byte[] locked, byte[] key, byte[] iv) throws Exception {
    byte[] plain = cipher(Cipher.DECRYPT_MODE, key, iv).doFinal(locked);
    return StandardCharsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
      .decode(ByteBuffer.wrap(plain))
      .toString();
  }

  static byte[] hmacSha256(String text, byte[] key) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(utf8(text));
  }
}
