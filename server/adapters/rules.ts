import type { DatabaseSync } from "node:sqlite";
import type { Rules, Target } from "../application/ports/rules";
import type { Rule } from "../../shared/rules";

export function sqliteRules(db: DatabaseSync): Rules {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      definition TEXT NOT NULL, active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS log_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), keep INTEGER NOT NULL CHECK(keep>=0)
    );
    INSERT OR IGNORE INTO log_settings VALUES (1,1000);
    CREATE TABLE IF NOT EXISTS rule_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule TEXT NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
      message TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS rule_history ON rule_logs(rule,id DESC);
    CREATE TABLE IF NOT EXISTS rule_targets (
      rule TEXT REFERENCES rules(id) ON DELETE CASCADE,
      inbox TEXT REFERENCES inboxes(id) ON DELETE RESTRICT,
      validity TEXT, next INTEGER, PRIMARY KEY(rule,inbox)
    );
    CREATE INDEX IF NOT EXISTS targets_inbox ON rule_targets(inbox);
    CREATE TRIGGER IF NOT EXISTS reset_inbox_cursor AFTER UPDATE OF host,port,security,username ON inboxes
    WHEN OLD.host != NEW.host OR OLD.port != NEW.port OR OLD.username != NEW.username OR OLD.security != NEW.security
    BEGIN UPDATE rule_targets SET validity=NULL,next=NULL WHERE inbox=NEW.id; END;
  `);
  function transaction<T>(work: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function eligible({ inbox, owner }: Target, validity: string, uid: number) {
    return db.prepare(`SELECT definition FROM rules r JOIN rule_targets t ON t.rule=r.id
      WHERE active=1 AND owner=? AND inbox=? AND validity=? AND next<=? ORDER BY r.rowid`)
      .all(owner, inbox, validity, uid).map(row => JSON.parse(String(row.definition)) as Rule);
  }
  const logLimit = () => Number(db.prepare("SELECT keep FROM log_settings WHERE id=1").get()!.keep);
  const append = db.prepare(`INSERT INTO rule_logs(rule,message)
    SELECT id,? FROM rules WHERE id=? AND owner=?`);
  const prune = db.prepare(`DELETE FROM rule_logs WHERE rule=? AND id<=(
    SELECT id FROM rule_logs WHERE rule=? ORDER BY id DESC LIMIT 1 OFFSET ?
  )`);
  return {
    logLimit,
    setLogLimit(limit) {
      transaction(() => {
        db.prepare("UPDATE log_settings SET keep=? WHERE id=1").run(limit);
        for (const { id } of db.prepare("SELECT id FROM rules").all()) prune.run(String(id), String(id), limit);
      });
    },
    record(owner, entries) {
      transaction(() => {
        const keep = logLimit();
        if (!keep) return;
        for (const { rule, text } of entries) {
          if (append.run(text, rule, owner).changes) prune.run(rule, rule, keep);
        }
      });
    },
    history(owner, rule, before = Number.MAX_SAFE_INTEGER) {
      if (!db.prepare("SELECT 1 FROM rules WHERE id=? AND owner=?").get(rule, owner)) return;
      const rows = db.prepare(`SELECT id,message FROM rule_logs WHERE rule=? AND id<?
        ORDER BY id DESC LIMIT 26`).all(rule, before);
      return {
        lines: rows.slice(0, 25).map(row => String(row.message)),
        next: rows.length > 25 ? Number(rows[24]!.id) : null,
      };
    },
    list(owner) {
      return db.prepare(`SELECT definition, json_group_array(t.inbox) AS ids FROM rules r
        JOIN rule_targets t ON t.rule=r.id WHERE owner=? GROUP BY r.rowid ORDER BY r.rowid`)
        .all(owner).map(row => ({ ...JSON.parse(String(row.definition)), inboxIds: JSON.parse(String(row.ids)) }));
    },
    save(owner, rule, create) {
      return transaction(() => {
        const { inboxIds, ...definition } = rule;
        const json = JSON.stringify(definition);
        const previous = db.prepare("SELECT active FROM rules WHERE owner=? AND id=?").get(owner, rule.id);
        if (!create && !previous) return false;
        if (!inboxIds.every(id => db.prepare("SELECT 1 FROM inboxes WHERE id=? AND owner=?").get(id, owner))) return false;
        if (create) db.prepare("INSERT INTO rules VALUES (?,?,?,?)").run(rule.id, owner, json, Number(rule.active));
        else db.prepare("UPDATE rules SET definition=?,active=? WHERE id=? AND owner=?")
          .run(json, Number(rule.active), rule.id, owner);
        db.prepare(`DELETE FROM rule_targets WHERE rule=? AND
          (?=0 OR inbox NOT IN (SELECT value FROM json_each(?)))`)
          .run(rule.id, Number(rule.active), JSON.stringify(inboxIds));
        const add = db.prepare("INSERT OR IGNORE INTO rule_targets(rule,inbox) VALUES (?,?)");
        for (const inbox of inboxIds) add.run(rule.id, inbox);
        return true;
      });
    },
    remove(owner, id) {
      return !!db.prepare("DELETE FROM rules WHERE owner=? AND id=?").run(owner, id).changes;
    },
    targets() {
      return db.prepare(`SELECT DISTINCT owner,inbox FROM rules JOIN rule_targets ON rule=id WHERE active=1`)
        .all() as unknown as ReturnType<Rules["targets"]>;
    },
    start({ inbox, owner }, validity, next) {
      return transaction(() => {
        db.prepare(`UPDATE rule_targets SET validity=?,next=? WHERE inbox=? AND validity IS NOT ?
          AND rule IN (SELECT id FROM rules WHERE active=1 AND owner=?)`).run(validity, next, inbox, validity, owner);
        return Number(db.prepare(`SELECT min(next) AS first FROM rule_targets JOIN rules ON rule=id
          WHERE inbox=? AND active=1 AND owner=?`).get(inbox, owner)?.first ?? next);
      });
    },
    eligible,
    claim(target, validity, uid, expected) {
      return transaction(() => {
        // The graph or cursor may have changed during an asynchronous model call.
        if (JSON.stringify(eligible(target, validity, uid)) !== JSON.stringify(expected)) return false;
        const { inbox, owner } = target;
        db.prepare(`UPDATE rule_targets SET next=? WHERE inbox=? AND validity=? AND next<=?
          AND rule IN (SELECT id FROM rules WHERE active=1 AND owner=?)`).run(uid+1, inbox, validity, uid, owner);
        return true;
      });
    },
  };
}
