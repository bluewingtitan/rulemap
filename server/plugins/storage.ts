import { typeSafeJudge } from "../adapters/typesafe";
import { startPoller } from "../services/poller";
import type { Rules } from "../application/ports/rules";
import { inboxService } from "../application/inboxes";
import { testImap } from "../adapters/imap";
import { accountService } from "../application/accounts";
import { passwords } from "../adapters/passwords";
import { openSqlite } from "../adapters/sqlite";
import type { StorageHealth } from "../application/ports/storage";

declare module "h3" {
  interface H3EventContext {
    storageHealth: StorageHealth;
    rules: Rules;
    scheduleRules: ReturnType<typeof startPoller>["schedule"];
    inboxes: ReturnType<typeof inboxService>;
    accounts: ReturnType<typeof accountService>;
  }
}

export default defineNitroPlugin((nitro) => {
  const { databasePath, inboxKey } = useRuntimeConfig();
  const storage = openSqlite(databasePath, inboxKey);
  const inboxes = inboxService(storage.inboxes, testImap);
  const accounts = accountService(storage.accounts, passwords, storage.ai, storage.rules);
  const poller = startPoller(storage.rules, storage.inboxes, typeSafeJudge(storage.ai.client));
  nitro.hooks.hook("close", async () => {
    await poller.stop();
    storage.close();
  });
  nitro.hooks.hook("request", (event) => {
    event.context.storageHealth = storage.health;
    event.context.accounts = accounts;
    event.context.rules = storage.rules;
    event.context.scheduleRules = poller.schedule;
    event.context.inboxes = inboxes;
  });
});
