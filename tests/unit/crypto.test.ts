import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";

describe("AES-256-GCM BYOK secret encryption", () => {
  const testKey = crypto.randomBytes(32).toString("hex");

  it("encrypts and decrypts secrets with unique random IVs per record", () => {
    const secret = "sk-test-super-secret-api-key-1234";
    const first = encryptSecret(secret, testKey);
    const second = encryptSecret(secret, testKey);

    expect(first.keyIv).not.toBe(second.keyIv);
    expect(first.encryptedKey).not.toBe(second.encryptedKey);
    expect(first.keyLast4).toBe("1234");
    expect(first.encryptedKey).not.toContain(secret);

    expect(decryptSecret(first, testKey)).toBe(secret);
    expect(decryptSecret(second, testKey)).toBe(secret);
  });

  it("rejects tampered ciphertext or auth tag", () => {
    const encrypted = encryptSecret("AIzaSyFakeTestKey9999", testKey);
    const tampered = {
      ...encrypted,
      keyAuthTag:
        encrypted.keyAuthTag.slice(0, -2) +
        (encrypted.keyAuthTag.endsWith("00") ? "ff" : "00"),
    };
    expect(() => decryptSecret(tampered, testKey)).toThrow();
  });

  it("fails safely when ENCRYPTION_KEY is invalid", () => {
    expect(() => encryptSecret("secret", "short-key")).toThrow();
  });
});
