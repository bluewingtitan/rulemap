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
    const text = await response.text();
    assert.doesNotMatch(text, /synthetic-key|apiKey/);
    assert.equal(response.status, status, action + " " + text);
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
  const ai = { baseUrl: "https://openrouter.ai/api", model: "~typesafe/jev-latest", apiKey: "synthetic-key" };
  const setup = { ...admin, ai };
  await post("setup", admin, "", 400);
  await post("setup", { ...admin, ai: { ...ai, apiKey: "" } }, "", 400);
  await post("setup", { ...admin, ai: { ...ai, model: "" } }, "", 400);
  const attempts = await Promise.all([setup, setup].map(body =>
    fetch(url + "/api/account/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })));
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
  assert.match(await page("/setup"), /Sign in/);
  assert.match(await page("/settings"), /Sign in/);
  await post("users", regular, "", 401);
  const owner = await post("login", admin);
  assert.ok(owner);
  const state = async cookie => JSON.parse(await page("/api/account", cookie));
  assert.deepEqual((await state(owner)).ai, { baseUrl: ai.baseUrl, model: ai.model, configured: true });
  assert.doesNotMatch(await page("/settings", owner), /synthetic-key/);
  await post("ai", ai, "", 401);
  await post("ai", { ...ai, baseUrl: "http://example.org" }, owner, 400);
  await post("ai", { ...ai, baseUrl: "https://example.org", apiKey: "" }, owner, 400);
  await post("ai", { ...ai, model: "new-model", apiKey: "" }, owner);
  assert.equal((await state(owner)).ai.model, "new-model");
  await post("ai", { ...ai, apiKey: "synthetic-key-2" }, owner);
  assert.match(await page("/", owner), /New user/);
  assert.match(await page("/settings", owner), /Change password/);
  assert.match(await page("/users", owner), /New user/);
  await post("users", regular, owner);
  await post("users", { ...regular, username: "READER" }, owner, 409);
  await post("users", { ...regular, username: "manager", role: "admin" }, owner);
  await post("users", { ...regular, role: "other" }, owner, 400);
  const reader = await post("login", regular);
  const second = await post("login", regular);
  assert.equal((await state(owner)).logLimit, 1000);
  assert.equal((await state(reader)).logLimit, undefined);
  await post("log-limit", { limit: 1 }, reader, 403);
  await post("log-limit", { limit: 1 }, "", 401);
  for (const limit of [-1, 0.1, "5", null]) await post("log-limit", { limit }, owner, 400);
  await post("log-limit", { limit: 50 }, owner);
  assert.equal((await state(owner)).logLimit, 50);
  assert.equal((await state(reader)).ai, undefined);
  await post("ai", ai, reader, 403);
  assert.doesNotMatch(await page("/settings", reader), /AI provider|synthetic-key/);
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
