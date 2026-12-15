export default inboxHandler(async (event, owner) => {
  await inboxBody(event);
  await event.context.inboxes.test(owner, getRouterParam(event, "id")!);
  return { ok: true };
});
