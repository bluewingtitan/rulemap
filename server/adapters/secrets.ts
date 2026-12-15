import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
export function getKey(path: string, configured: string) {
  if (configured) {
    if (!/^[a-f0-9]{64}$/i.test(configured)) throw new Error("Invalid inbox key. Expected 64 hex digits.");
    return Buffer.from(configured, "hex");
  }
  if (path === ":memory:") return randomBytes(32);
  const file = path + ".key";
  try {
    writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const key = readFileSync(file);
  if (key.length !== 32) throw new Error("Invalid inbox key file.");
  return key;
}

export function seal(key: Buffer, context: Buffer, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(context);
  const data = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function unseal(key: Buffer, context: Buffer, secret: Uint8Array) {
  const cipher = createDecipheriv("aes-256-gcm", key, secret.subarray(0, 12));
  cipher.setAAD(context);
  cipher.setAuthTag(secret.subarray(12, 28));
  return Buffer.concat([cipher.update(secret.subarray(28)), cipher.final()]).toString();
}
