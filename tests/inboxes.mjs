import assert from "node:assert/strict";

export async function checkInboxes(url, reader, owner) {
  async function request(cookie, method, path, body, status = 200) {
    const response = await fetch(url + "/api/inboxes" + path, {
      method, headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    assert.equal(response.status, status, method + " " + path + " " + text);
    assert.doesNotMatch(text, /private-value|"secret"|"password":/);
    return JSON.parse(text);
  }
  const input = {
    name: "Work", username: "test", password: "private-value",
    host: "127.0.0.1", port: 993, security: "tls",
  };
  await request("", "GET", "", undefined, 401);
  await request(reader, "POST", "", { ...input, password: "" }, 400);
  const first = await request(reader, "POST", "", input);
  const path = "/" + first.id;
  await request(reader, "POST", "", { ...input, name: "Personal" });
  assert.equal((await request(reader, "GET", "")).length, 2);
  assert.deepEqual(await request(owner, "GET", ""), []);
  await request(owner, "PUT", path, input, 404);
  await request(owner, "POST", path + "/test", {}, 404);
  await request(owner, "DELETE", path, undefined, 404);
  await request(reader, "PUT", path, { ...first, host: "example.com" }, 400);
  await request(reader, "PUT", path, { ...first, name: "Office", password: "" });
  await request(reader, "POST", path + "/test", {}, 400);
  const html = await (await fetch(url + "/inboxes", { headers: { cookie: reader } })).text();
  assert.match(html, /Office/);
  assert.doesNotMatch(html, /private-value/);
  async function rules(cookie, method, suffix, body, status = 200) {
    const response = await fetch(url + "/api/rules" + suffix, {
      method, headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  const draft = {
    name: "Star new mail", active: false, inboxIds: [first.id],
    nodes: [
      { id: "in", data: { kind: "entry" }, position: { x: 0, y: 0 } },
      { id: "out", data: { kind: "action", action: "star" }, position: { x: 0, y: 180 } },
    ],
    links: [{ source: "in", output: "next", target: "out" }],
  };
  await rules("", "GET", "", undefined, 401);
  await rules(owner, "POST", "", draft, 404);
  await rules(reader, "POST", "", { ...draft, links: [] }, 400);
  const created = await rules(reader, "POST", "", draft);
  const rulePath = "/" + created.id;
  assert.deepEqual(await rules(reader, "GET", rulePath + "/logs"), { lines: [], next: null });
  await rules(owner, "GET", rulePath + "/logs", undefined, 404);
  await rules("", "GET", rulePath + "/logs", undefined, 401);
  await rules(reader, "GET", rulePath + "/logs?before=bad", undefined, 400);
  assert.deepEqual(await rules(owner, "GET", ""), []);
  await rules(owner, "PUT", rulePath, draft, 404);
  await rules(owner, "DELETE", rulePath, undefined, 404);
  await rules(reader, "PUT", rulePath, { ...draft, name: "Updated" });
  assert.equal((await rules(reader, "GET", ""))[0].name, "Updated");
  await request(reader, "DELETE", path, undefined, 409);
  await rules(reader, "DELETE", rulePath);
  await request(reader, "DELETE", path);
  assert.equal((await request(reader, "GET", "")).length, 1);
}
