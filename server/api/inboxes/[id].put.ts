export default inboxHandler(async (event, owner) =>
  event.context.inboxes.save(owner, await inboxBody(event), getRouterParam(event, "id")!));
