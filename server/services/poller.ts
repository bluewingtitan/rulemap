import { JudgmentError } from "../application/rules";
import type { Inboxes } from "../application/ports/inboxes";
import type { Judge, Rules, Target } from "../application/ports/rules";
import { poll, recordInboxError } from "../application/poll";
import { openInbox } from "../adapters/imap";

export function startPoller(rules: Rules, inboxes: Inboxes, judge: Judge) {
  let stopped = false;
  const pending = new Map<string, Target>();
  let running: Promise<void> | undefined;

  async function drain() {
    for (const [id, target] of pending) {
      pending.delete(id);
      if (stopped) return;
      let opened = false;
      let context = target;
      try {
        const { owner, inbox } = target;
        const connection = inboxes.credentials(owner, inbox);
        if (!connection) continue;
        context = { ...target, inboxName: connection.name };
        const current = () => {
          if (stopped) return false;
          const item = inboxes.list(owner).find(row => row.id === inbox);
          return item?.host === connection.host && item.port === connection.port &&
            item.security === connection.security && item.username === connection.username;
        };
        const box = await openInbox(connection);
        opened = true;
        await poll(rules, context, box, current, judge);
      } catch (error) {
        if (!opened) recordInboxError(rules, context, "Opening mailbox", error);
        const reason = error instanceof JudgmentError ? error.message : "Rule processing failed";
        console.warn(reason, "for inbox", target.inbox);
      }
    }
  }

  function schedule(targets: Target[]) {
    if (stopped) return;
    for (const target of targets) pending.set(target.inbox, target);
    if (!running && pending.size)
      running = drain().finally(() => { running = undefined; });
  }

  function tick() {
    try {
      schedule(rules.targets());
    } catch {
      console.warn("Rule polling failed");
    }
  }
  const timer = setInterval(tick, 60_000);
  timer.unref();
  tick();
  return {
    schedule,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
