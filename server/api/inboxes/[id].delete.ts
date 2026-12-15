import type { Rule } from "../../../shared/rules";
export default inboxHandler((event, owner) => {
  const id = getRouterParam(event, "id")!;
  if (event.context.rules.list(owner).some((rule: Rule) => rule.inboxIds.includes(id)))
    throw createError({ statusCode: 409, message: "Remove this inbox from its rules before deleting it." });
  event.context.inboxes.remove(owner, id);
  return { ok: true };
});
