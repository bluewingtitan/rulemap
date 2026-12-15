export default defineNuxtRouteMiddleware(async (to) => {
  const { account, refresh } = useAccount();
  if (!useNuxtApp().isHydrating || !account.value) await refresh();

  const { setup, user } = account.value;
  if (setup) {
    if (to.name !== "setup") return navigateTo("/setup");
    return;
  }
  if (!user) {
    if (to.name !== "login") return navigateTo("/login");
    return;
  }
  if (["index", "setup", "login"].includes(String(to.name)))
    return navigateTo(user.role === "admin" ? "/users" : "/settings");
  if (to.name === "users" && user.role !== "admin")
    return navigateTo("/settings");
});
