import { seal, unseal } from "./secrets.ts";
import type { DatabaseSync } from "node:sqlite";
import type { Inbox } from "../../shared/inbox";
import type { Inboxes } from "../application/ports/inboxes";

export function sqliteInboxes(db: DatabaseSync, key: Buffer): Inboxes {
  db.exec(`CREATE TABLE IF NOT EXISTS inboxes (
    id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL,
    security TEXT NOT NULL, username TEXT NOT NULL, secret BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS inbox_owner ON inboxes(owner);`);
  const columns = "id, name, host, port, security, username";
  function context(owner: number, item: Inbox) {
    return Buffer.from(JSON.stringify([owner, item.id, item.host, item.port, item.security]));
  }
  function encrypt(owner: number, item: Inbox, password: string) {
    return seal(key, context(owner, item), password);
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
      const password = unseal(key, context(owner, item), secret);
      return { ...item, password };
    },
  };
}
