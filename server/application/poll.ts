import { actions, type Action, type Rule } from "../../shared/rules.ts";
import type { Judge, Mailbox, Rules, Target } from "./ports/rules";
import { errorDetail } from "./runErrors.ts";
import { JudgmentError, plan, type Mail, type RuleRun } from "./rules.ts";

async function execute(rules: Rules, target: Target, box: Mailbox, current: () => boolean,
  uid: number, mail: Mail, eligible: Rule[], judge?: Judge) {
  const runs: RuleRun[] = [];
  const completed = new Set<Action>();
  const prefix = [new Date().toISOString(), mail.inbox[0], "UID " + uid].join(" · ");
  type Status = "evaluating" | "cancelled" | "applying" | "done";
  let status: Status = "evaluating";
  let pending: Action[] = [];
  let failure = "";
  try {
    pending = await plan(eligible, mail, judge, runs);
    // Retry failed judgments, but never replay IMAP actions after a partial failure.
    status = "cancelled";
    if (!current() || !rules.claim(target, box.validity, uid, eligible)) return false;
    status = "applying";
    if (pending.length) await box.apply(uid, pending, action => completed.add(action));
    status = "done";
    return true;
  } catch (error) {
    if (!(error instanceof JudgmentError)) {
      const stage = status === "evaluating" ? "Rule evaluation" : status === "applying" ? "IMAP action" : "Saving progress";
      failure = stage + " failed · " + errorDetail(error);
    }
    throw error;
  } finally {
    const failed = status === "applying" && pending.find(step => !completed.has(step));
    const entries = runs.map(({ rule, steps }) => {
      const details = steps.map(step => {
        if (typeof step === "string") return step;
        const label = actions[step.action] + (step.folder && ["copy", "move"].includes(step.action) ? " " + step.folder : "");
        if (completed.has(step)) return label + " (done)";
        return label + (failed === step ? " (failed)" : " (not run)");
      });
      if (failure && (!failed || steps.includes(failed))) details.push(failure);
      if (status === "evaluating") details.push("Evaluation interrupted. Pending retry.");
      if (status === "cancelled" && !failure) details.push("Cancelled because the inbox or rules changed.");
      if (status === "applying" && !failed) details.push("Mailbox synchronization failed.");
      if (!steps.some(step => typeof step !== "string") && !steps.includes("Stopped processing") && status === "done")
        details.push("No action");
      return { rule, text: [prefix, ...details].join(" · ").replace(/[\r\n\u2028\u2029]/g, " ") };
    });
    try {
      rules.record(target.owner, entries);
    } catch {
      console.warn("Could not save rule logs for inbox", target.inbox);
    }
  }
}

export function recordInboxError(rules: Rules, target: Target, stage: string, error: unknown) {
  try {
    const text = [new Date().toISOString(), target.inboxName ?? "Inbox " + target.inbox, stage + " failed", errorDetail(error)].join(" · ");
    const entries = rules.list(target.owner)
      .filter(rule => rule.active && rule.inboxIds.includes(target.inbox))
      .map(rule => ({ rule: rule.id, text }));
    rules.record(target.owner, entries);
  } catch {
    console.warn("Could not save rule logs for inbox", target.inbox);
  }
}

export async function poll(rules: Rules, target: Target, box: Mailbox, current: () => boolean, judge?: Judge) {
  let stage = "Starting mailbox check";
  try {
    if (!current()) return;
    const from = rules.start(target, box.validity, box.next);
    if (from >= box.next) return;
    stage = "Searching for messages";
    const ids = await box.search(from);
    for (const uid of ids.sort((a,b) => a-b).slice(0, 100)) {
      stage = "Reading UID " + uid;
      if (!current()) return;
      if (uid < from || uid >= box.next) continue;
      const mail = await box.read(uid);
      if (!mail || !current()) continue;
      const eligible = rules.eligible(target, box.validity, uid);
      if (!eligible.length) continue;
      stage = ""; // execute records errors for the individual rules it reached.
      if (!await execute(rules, target, box, current, uid, mail, eligible, judge)) return;
    }
  } catch (error) {
    if (stage) recordInboxError(rules, target, stage, error);
    throw error;
  } finally {
    try {
      box.close();
    } catch (error) {
      recordInboxError(rules, target, "Closing mailbox", error);
    }
  }
}
