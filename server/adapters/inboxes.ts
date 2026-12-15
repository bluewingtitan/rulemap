import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import type { Inbox } from "../../shared/inbox";
import type { Inboxes } from "../application/ports/inboxes";

function getKey(path: string, configured: string) {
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

export function sqliteInboxes(db: DatabaseSync, path: string, configured: string): Inboxes {
  db.exec(`CREATE TABLE IF NOT EXISTS inboxes (
    id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL,
    security TEXT NOT NULL, username TEXT NOT NULL, secret BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS inbox_owner ON inboxes(owner);`);
  const key = getKey(path, configured);
  const columns = "id, name, host, port, security, username";
  function context(owner: number, item: Inbox) {
    return Buffer.from(JSON.stringify([owner, item.id, item.host, item.port, item.security]));
  }
  function encrypt(owner: number, item: Inbox, password: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(context(owner, item));
    const data = Buffer.concat([cipher.update(password), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]);
  }
  return {
    list(owner) {
      return db.prepare(`SELECT ${columns} FROM inboxes WHERE owner=? ORDER BY name COLLATE NOCASE`)
        .all(owner) as unknown as Inbox[];
    },
    insert(owner, item, password) {
      db.prepare(`INSERT INTO inboxes (owner, ${columns}, secret) VALUES (?,?,?,?,?,?,?,?)`)
        .run(owner, item.id, item.name, item.host, item.port, item.security, item.username, encrypt(owner, item, password));
    },
    update(owner, item, password) {
      if (!password) {
        db.prepare("UPDATE inboxes SET name=?, username=? WHERE owner=? AND id=?")
          .run(item.name, item.username, owner, item.id);
        return;
      }
      db.prepare(`UPDATE inboxes SET name=?, host=?, port=?, security=?, username=?, secret=?
        WHERE owner=? AND id=?`).run(item.name, item.host, item.port, item.security, item.username,
          encrypt(owner, item, password), owner, item.id);
    },
    remove(owner, id) {
      return !!db.prepare("DELETE FROM inboxes WHERE owner=? AND id=?").run(owner, id).changes;
    },
    credentials(owner, id) {
      const row = db.prepare(`SELECT ${columns}, secret FROM inboxes WHERE owner=? AND id=?`)
        .get(owner, id) as (Inbox & { secret: Uint8Array }) | undefined;
      if (!row) return;
      const { secret, ...item } = row;
      const cipher = createDecipheriv("aes-256-gcm", key, secret.subarray(0, 12));
      cipher.setAAD(context(owner, item));
      cipher.setAuthTag(secret.subarray(12, 28));
      const password = Buffer.concat([cipher.update(secret.subarray(28)), cipher.final()]).toString();
      return { ...item, password };
    },
  };
}
