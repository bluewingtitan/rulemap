import type { Rule } from "../../shared/rules";
import { randomUUID } from "node:crypto";
import type { H3Event } from "h3";
import { ruleProblem } from "../../shared/rules";

export async function saveRule(event: H3Event, owner: number) {
  const input = await inboxBody(event);
  const id = getRouterParam(event, "id");
  const rule: Rule = { ...input, id: id ?? randomUUID() };
  const problem = ruleProblem(rule);
  if (problem) throw createError({ statusCode: 400, message: problem });
  if (!event.context.rules.save(owner, rule, !id))
    throw createError({ statusCode: 404, message: "Rule or inbox not found." });
  if (rule.active) event.context.scheduleRules(rule.inboxIds.map(inbox => ({ owner, inbox })));
  return rule;
}
