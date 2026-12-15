export default inboxHandler((event, owner) => {
  if (!event.context.rules.remove(owner, getRouterParam(event, "id")!))
    throw createError({ statusCode: 404, message: "Rule not found." });
  return { ok: true };
});
