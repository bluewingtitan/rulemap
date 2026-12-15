import { sqliteInboxes } from "./inboxes";
import { sqliteAccounts } from "./accounts";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { StorageHealth } from "../application/ports/storage";

export function openSqlite(path: string, inboxKey = "") {
  mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);

  const health: StorageHealth = {
    async check() {
      database.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get();
    },
  };

  return {
    accounts: sqliteAccounts(database),
    inboxes: sqliteInboxes(database, path, inboxKey),
    health,
    close: () => database.close(),
  };
}
