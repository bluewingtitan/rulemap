import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Passwords } from "../application/ports/accounts";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export const passwords: Passwords = {
  async hash(password) {
    const salt = randomBytes(16).toString("hex");
    return salt + ":" + (await derive(password, salt)).toString("hex");
  },
  async verify(password, hash) {
    const [salt, key] = hash.split(":");
    return timingSafeEqual(await derive(password, salt!), Buffer.from(key!, "hex"));
  },
};
