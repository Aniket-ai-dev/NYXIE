import crypto from "node:crypto";
import { getServerEnv } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;

export interface EncryptedPayload {
  encryptedKey: string;
  keyIv: string;
  keyAuthTag: string;
  keyLast4: string;
}

function parseKeyBuffer(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    throw new Error("ENCRYPTION_KEY environment variable is not configured.");
  }

  let buf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    buf = Buffer.from(trimmed, "hex");
  } else {
    buf = Buffer.from(trimmed, "base64");
  }

  if (buf.length !== 32) {
    throw new Error(
      "ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars or 32-byte base64)."
    );
  }
  return buf;
}

export function encryptSecret(
  plaintext: string,
  overrideKey?: string
): EncryptedPayload {
  if (!plaintext || !plaintext.trim()) {
    throw new Error("Cannot encrypt an empty secret.");
  }
  const key = parseKeyBuffer(overrideKey ?? getServerEnv().encryptionKey);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext.trim(), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  const clean = plaintext.trim();
  const keyLast4 = clean.length >= 4 ? clean.slice(-4) : "****";

  return {
    encryptedKey: encrypted.toString("hex"),
    keyIv: iv.toString("hex"),
    keyAuthTag: authTag.toString("hex"),
    keyLast4,
  };
}

export function decryptSecret(
  payload: Pick<EncryptedPayload, "encryptedKey" | "keyIv" | "keyAuthTag">,
  overrideKey?: string
): string {
  const key = parseKeyBuffer(overrideKey ?? getServerEnv().encryptionKey);
  const iv = Buffer.from(payload.keyIv, "hex");
  const authTag = Buffer.from(payload.keyAuthTag, "hex");
  const ciphertext = Buffer.from(payload.encryptedKey, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
