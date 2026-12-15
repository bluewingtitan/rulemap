import type { DatabaseSync } from "node:sqlite";
import type { Accounts, Credentials, AiConfiguration } from "../application/ports/accounts";
import type { User } from "../../shared/account";

export function sqliteAccounts(db: DatabaseSync, ai: AiConfiguration): Accounts {
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE COLLATE NOCASE NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','user')),
      passwordHash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS revoke_sessions AFTER UPDATE OF passwordHash ON users
    BEGIN DELETE FROM sessions WHERE userId = NEW.id; END;
  `);
  return {
    initialized: () => !!db.prepare("SELECT 1 FROM users LIMIT 1").get(),
    find: name => db.prepare("SELECT * FROM users WHERE username=?").get(name) as Credentials | undefined,
    list: () => db.prepare("SELECT id, username, role FROM users ORDER BY username").all() as unknown as User[],
    create(user, initial) {
      const insert = db.prepare(`INSERT INTO users(username,role,passwordHash)
        VALUES (?,?,?) ON CONFLICT(username) DO NOTHING RETURNING id, username, role`);
      const create = () => insert.get(user.username, user.role, user.passwordHash) as User | undefined;
      if (!initial) return create();

      db.exec("BEGIN IMMEDIATE");
      try {
        if (db.prepare("SELECT 1 FROM users LIMIT 1").get()) {
          db.exec("ROLLBACK");
          return;
        }
        const admin = create();
        if (!admin || !ai.save(initial)) throw new Error("Setup failed");
        db.exec("COMMIT");
        return admin;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    changePassword(user, hash) {
      return !!db.prepare("UPDATE users SET passwordHash=? WHERE id=? AND passwordHash=?")
        .run(hash, user.id, user.passwordHash).changes;
    },
    startSession(user, token, expires) {
      db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
      return !!db.prepare(`INSERT INTO sessions SELECT ?, id, ? FROM users
        WHERE id=? AND passwordHash=?`).run(token, expires, user.id, user.passwordHash).changes;
    },
    session(token) {
      return db.prepare(`SELECT id, username, role FROM users JOIN sessions ON users.id=sessions.userId
        WHERE token=? AND expires>?`).get(token, Date.now()) as User | undefined;
    },
    logout(token) {
      db.prepare("DELETE FROM sessions WHERE token=?").run(token);
    },
  };
}
