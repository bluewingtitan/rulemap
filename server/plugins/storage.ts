import { inboxService } from "../application/inboxes";
import { testImap } from "../adapters/imap";
import { accountService } from "../application/accounts";
import { passwords } from "../adapters/passwords";
import { openSqlite } from "../adapters/sqlite";
import type { StorageHealth } from "../application/ports/storage";

declare module "h3" {
  interface H3EventContext {
    storageHealth: StorageHealth;
    inboxes: ReturnType<typeof inboxService>;
    accounts: ReturnType<typeof accountService>;
  }
}

export default defineNitroPlugin((nitro) => {
  const { databasePath, inboxKey } = useRuntimeConfig();
  const storage = openSqlite(databasePath, inboxKey);
  const inboxes = inboxService(storage.inboxes, testImap);
  const accounts = accountService(storage.accounts, passwords);
  nitro.hooks.hook("close", storage.close);
  nitro.hooks.hook("request", (event) => {
    event.context.storageHealth = storage.health;
    event.context.accounts = accounts;
    event.context.inboxes = inboxes;
  });
});
