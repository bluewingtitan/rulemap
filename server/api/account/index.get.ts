export default defineEventHandler(event => {
  setResponseHeader(event, "Cache-Control", "no-store");
  const accounts = event.context.accounts;
  const token = sessionId(event);
  const state = accounts.state(token);
  return { ...state, users: state.user?.role === "admin" ? accounts.list(token) : [] };
});
