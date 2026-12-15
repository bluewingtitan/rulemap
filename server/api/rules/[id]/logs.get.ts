export default inboxHandler((event, owner) => {
  const { before } = getQuery(event);
  const cursor = before === undefined ? undefined : Number(before);
  if (before !== undefined && (typeof before !== "string" || !Number.isSafeInteger(cursor) || !cursor || cursor < 1))
    throw createError({ statusCode: 400, message: "Invalid log cursor." });
  const result = event.context.rules.history(owner, getRouterParam(event, "id")!, cursor);
  if (!result) throw createError({ statusCode: 404, message: "Rule not found." });
  return result;
});
