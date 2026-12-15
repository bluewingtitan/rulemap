export default defineEventHandler(async (event) => {
  try {
    await event.context.storageHealth.check();
    return { ready: true };
  } catch {
    setResponseStatus(event, 503);
    return { ready: false };
  }
});
