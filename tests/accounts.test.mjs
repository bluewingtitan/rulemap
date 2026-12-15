import { checkInboxes } from "./inboxes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

test("account lifecycle on a fresh instance", async t => {
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "38219", NUXT_DATABASE_PATH: ":memory:" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => server.kill());
  await once(server.stdout, "data");
  const url = "http://127.0.0.1:38219";
  async function post(action, body, cookie = "", status = 200) {
    const response = await fetch(url + "/api/account/" + action, {
      method: "POST", headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, action + " " + await response.text());
    return response.headers.get("set-cookie")?.split(";")[0];
  }
  async function page(path, cookie = "") {
    const response = await fetch(url + path, { headers: { cookie } });
    assert.equal(response.status, 200);
    return response.text();
  }
  const admin = { username: "owner", password: "example password", role: "user" };
  const regular = { ...admin, username: "reader" };
  assert.match(await page("/"), /Create your administrator/);
  const attempts = await Promise.all([admin, admin].map(body =>
    fetch(url + "/api/account/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })));
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
  assert.match(await page("/setup"), /Sign in/);
  assert.match(await page("/settings"), /Sign in/);
  await post("users", regular, "", 401);
  const owner = await post("login", admin);
  assert.ok(owner);
  assert.match(await page("/", owner), /New user/);
  assert.match(await page("/settings", owner), /Change password/);
  assert.match(await page("/users", owner), /New user/);
  await post("users", regular, owner);
  await post("users", { ...regular, username: "READER" }, owner, 409);
  await post("users", { ...regular, username: "manager", role: "admin" }, owner);
  await post("users", { ...regular, role: "other" }, owner, 400);
  const reader = await post("login", regular);
  const second = await post("login", regular);
  await checkInboxes(url, reader, owner);
  assert.match(await page("/users", reader), /Change password/);
  assert.deepEqual(JSON.parse(await page("/api/account", reader)).users, []);
  await post("users", admin, reader, 403);
  const password = "another example";
  await post("password", { currentPassword: "wrong", password }, reader, 400);
  await post("password", { currentPassword: regular.password, password }, reader);
  for (const session of [reader, second]) assert.equal(JSON.parse(await page("/api/account", session)).user, null);
  await post("login", regular, "", 401);
  const updated = await post("login", { ...regular, password });
  await post("logout", {}, updated);
  assert.equal(JSON.parse(await page("/api/account", updated)).user, null);
});
