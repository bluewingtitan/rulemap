export default defineEventHandler(event => {
  setResponseHeader(event, "Cache-Control", "no-store");
  const accounts = event.context.accounts;
  const token = sessionId(event);
  const state = accounts.state(token);
  const ai = state.user?.role === "admin" ? accounts.aiSettings(token) : undefined;
  return { ...state, ai, users: state.user?.role === "admin" ? accounts.list(token) : [] };
});
