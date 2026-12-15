import type { Judge, Mailbox, Rules, Target } from "./ports/rules";
import { plan } from "./rules.ts";

export async function poll(rules: Rules, target: Target, box: Mailbox, current: () => boolean, judge?: Judge) {
  try {
    if (!current()) return;
    const from = rules.start(target, box.validity, box.next);
    if (from >= box.next) return;
    const ids = await box.search(from);
    for (const uid of ids.sort((a,b) => a-b).slice(0, 100)) {
      if (!current()) return;
      if (uid < from || uid >= box.next) continue;
      const mail = await box.read(uid);
      if (!mail || !current()) continue;
      const eligible = rules.eligible(target, box.validity, uid);
      if (!eligible.length) continue;
      const actions = await plan(eligible, mail, judge);
      // Retry failed judgments, but never replay IMAP actions after a partial failure.
      if (!current() || !rules.claim(target, box.validity, uid, eligible)) return;
      if (actions.length) await box.apply(uid, actions);
    }
  } finally {
    box.close();
  }
}
