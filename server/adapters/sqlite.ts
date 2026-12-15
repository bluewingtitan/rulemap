import { sqliteAi } from "./ai";
import { getKey } from "./secrets";
import { sqliteRules } from "./rules";
import { sqliteInboxes } from "./inboxes";
import { sqliteAccounts } from "./accounts";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { StorageHealth } from "../application/ports/storage";

export function openSqlite(path: string, inboxKey = "") {
  mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  const key = getKey(path, inboxKey);
  const ai = sqliteAi(database, key);

  const health: StorageHealth = {
    async check() {
      database.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get();
    },
  };

  return {
    ai,
    accounts: sqliteAccounts(database, ai),
    inboxes: sqliteInboxes(database, key),
    rules: sqliteRules(database),
    health,
    close: () => database.close(),
  };
}
