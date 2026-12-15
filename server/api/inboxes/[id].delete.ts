export default inboxHandler((event, owner) => {
  event.context.inboxes.remove(owner, getRouterParam(event, "id")!);
  return { ok: true };
});
