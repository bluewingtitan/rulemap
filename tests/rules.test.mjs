import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { sqliteRules } from "../server/adapters/rules.ts";
import { ruleProblem, fields, outputs } from "../shared/rules.ts";
import { plan } from "../server/application/rules.ts";
import { poll } from "../server/application/poll.ts";

const node = (id, data) => ({ id, data, position: { x: 0, y: 0 } });
const link = (source, output, target) => ({ source, output, target });
const rule = {
  id: "one", name: "One", active: true, inboxIds: ["a", "b"],
  nodes: [
    node("start", { kind: "entry" }),
    node("check", { kind: "filter", field: "subject", operator: "contain", text: "news", negate: false }),
    node("yes", { kind: "action", action: "star" }),
    node("no", { kind: "action", action: "stop" }),
  ],
  links: [link("start", "next", "check"), link("check", "true", "yes"), link("check", "false", "no")],
};
const mail = Object.fromEntries(fields.map(field => [field, ["Newsletter"]]));

test("graph validation allows convergence and rejects invalid branches and incomplete AI steps", () => {
  assert.equal(ruleProblem(rule), undefined);
  const merged = structuredClone(rule);
  merged.nodes.pop();
  merged.links[2].target = "yes";
  assert.equal(ruleProblem(merged), undefined);
  for (const edge of [link("yes", "next", "check"), link("check", "true", "no"),
    link("no", "next", "yes"), link("yes", "next", "missing")]) {
    assert.ok(ruleProblem({ ...rule, links: [...rule.links, edge] }));
  }
  assert.ok(ruleProblem({ ...rule, links: rule.links.slice(0, 2) }));
  for (const kind of ["noul", "choice"]) {
    const draft = structuredClone(rule);
    draft.nodes[1].data = { kind };
    assert.ok(ruleProblem(draft));
  }
  assert.deepEqual(outputs({ kind: "choice", criteria: { a: "", b: "" } }), ["a", "b", "unsure"]);
  assert.deepEqual(outputs({ kind: "noul" }), ["true", "false", "unsure"]);
});

test("filters compare all fields and stop only on the chosen path", async () => {
  for (const field of fields) {
    const draft = structuredClone(rule);
    const filter = draft.nodes[1].data;
    filter.field = field;
    const input = { [field]: mail[field] };
    assert.equal((await plan([draft, draft], input)).length, 2);
    filter.operator = "match";
    assert.deepEqual(await plan([draft, rule], mail), []);
    filter.negate = true;
    assert.equal((await plan([draft], input)).length, 1);
    filter.text = "NEWSLETTER";
    assert.equal((await plan([draft], input)).length, 0);
  }
  assert.deepEqual(await plan([{ ...rule, active: false }], mail), []);
});

test("per-target UID checkpoints survive restart, pause, multiple rules and UID validity changes", async t => {
  const dir = mkdtempSync(tmpdir() + "/rulemap-rules-");
  let db = new DatabaseSync(dir + "/app.db");
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE inboxes(id TEXT PRIMARY KEY, owner INTEGER, host TEXT, username TEXT, security TEXT, port INTEGER);
    INSERT INTO users VALUES (1),(2);
    INSERT INTO inboxes(id,owner) VALUES ('a',1),('b',1),('c',2)`);
  let repo = sqliteRules(db);
  assert.equal(repo.save(2, rule, true), false);
  assert.equal(repo.save(1, rule, true), true);
  assert.deepEqual(repo.list(2), []);
  assert.equal(repo.targets().length, 2);
  assert.equal(repo.remove(2, rule.id), false);
  const actions = [];
  let closed = 0;
  const check = (inbox, next, validity = "1") => poll(repo, { inbox, owner: 1 }, {
    validity, next,
    async search(from) { return Array.from({ length: next - from }, (_,i) => next - 1 - i); },
    async read() { return mail; },
    async apply(uid, steps, completed) { steps.forEach(completed); actions.push([inbox, uid, steps.map(step => step.action)]); },
    close() { closed++; },
  }, () => true);
  await check("a", 9);
  await check("b", 50);
  assert.deepEqual(actions, []);
  db.close();
  db = new DatabaseSync(dir + "/app.db");
  repo = sqliteRules(db);
  await check("a", 11);
  await check("a", 11);
  const second = structuredClone(rule);
  second.id = "two";
  second.nodes[2].data.action = "read";
  repo.save(1, second, true);
  await check("a", 12);
  await check("a", 13);
  await check("b", 51);
  await check("b", 90, "2");
  assert.deepEqual(actions, [["a",9,["star"]],["a",10,["star"]],["a",11,["star"]],
    ["a",12,["star","read"]],["b",50,["star"]]]);
  assert.equal(closed, 8);
  assert.equal(repo.history(1, "one").lines.length, 5);
  assert.equal(repo.history(1, "two").lines.length, 1);
  assert.match(repo.history(1, "two").lines[0], /UID 12.*subject filter → true.*Mark as read .done./);
  assert.equal(repo.history(2, "one"), undefined);
  assert.equal(repo.logLimit(), 1000);
  repo.record(1, Array.from({ length: 1002 }, (_, i) => ({ rule: "one", text: "row " + i })));
  const first = repo.history(1, "one");
  assert.equal(first.lines.length, 25);
  assert.equal(first.lines[0], "row 1001");
  repo.record(1, [{ rule: "one", text: "new" }]);
  const older = repo.history(1, "one", first.next);
  assert.equal(older.lines[0], "row 976");
  assert.equal(db.prepare("SELECT count(*) n FROM rule_logs WHERE rule='one'").get().n, 1000);
  repo.setLogLimit(2);
  assert.deepEqual(repo.history(1, "one"), { lines: ["new", "row 1001"], next: null });
  assert.equal(repo.history(1, "two").lines.length, 1);
  repo.remove(1, "two");
  assert.equal(db.prepare("SELECT count(*) n FROM rule_logs WHERE rule='two'").get().n, 0);
  repo.setLogLimit(0);
  repo.record(1, [{ rule: "one", text: "disabled" }]);
  assert.deepEqual(repo.history(1, "one").lines, []);
  repo.save(1, { ...rule, active: false }, false);
  assert.deepEqual(repo.targets(), []);
  repo.save(1, rule, false);
  await check("a", 20);
  assert.equal(actions.length, 5);
});

test("later filters see the destination of a previous move", async () => {
  const move = structuredClone(rule);
  move.nodes[2].data = { kind: "action", action: "move", folder: "Archive" };
  const filter = structuredClone(rule);
  filter.nodes[1].data.field = "folder";
  filter.nodes[1].data.text = "archive";
  assert.deepEqual((await plan([move, filter], mail)).map(a => a.action), ["move", "star"]);
});

test("failed AI evaluation leaves the UID pending until a successful retry", async () => {
  const draft = structuredClone(rule);
  draft.nodes[1].data = { kind: "noul", attribute: "is_news", statement: "Is this news?", minimum: 0.8 };
  let next = 1;
  let applied = 0;
  const logs = [];
  const repo = {
    record: (_, entries) => logs.push(...entries),
    start: () => next,
    eligible: () => [draft],
    claim: () => { next++; return true; },
  };
  const box = {
    validity: "1", next: 2, search: async () => [1], read: async () => mail,
    apply: async (_, actions, completed) => { actions.forEach(completed); applied++; }, close() {},
  };
  const check = judge => poll(repo, { owner: 1, inbox: "a" }, box, () => true, judge);
  await assert.rejects(check(async () => { throw new Error("offline"); }), /AI evaluation failed/);
  assert.equal(next, 1);
  assert.equal(applied, 0);
  await check(async () => ({kind:"noul",probability:1}));
  assert.equal(next, 2);
  assert.equal(applied, 1);
  assert.match(logs[0].text, /noul evaluation failed.*Pending retry/);
  assert.match(logs[1].text, /Noul is_news → true.*Star .done./);
});

test("logs distinguish successful, failed and unattempted actions, and omit skipped rules", async () => {
  const logs = [];
  const repo = {
    start: () => 1,
    eligible: () => ["one", "two", "three"].map(id => ({ ...structuredClone(rule), id })),
    claim: () => true,
    record: (_, entries) => logs.push(...entries),
  };
  const box = {
    validity: "1", next: 2, search: async () => [1],
    read: async () => ({ ...mail, inbox: ["Work"], subject: ["Private news"] }),
    apply: async (_, actions, done) => { done(actions[0]); throw new Error("sensitive details"); },
    close() {},
  };
  const check = () => poll(repo, { owner: 1, inbox: "a" }, box, () => true);
  await assert.rejects(check(), /sensitive/);
  assert.match(logs[0].text, /Work.*UID 1.*Star \(done\)/);
  assert.match(logs[1].text, /Star \(failed\)/);
  assert.match(logs[2].text, /Star \(not run\)/);
  assert.doesNotMatch(JSON.stringify(logs), /Private|sensitive/);
  box.read = async () => ({ ...mail, subject: ["Other"] });
  await check();
  assert.equal(logs.length, 4);
  assert.match(logs[3].text, /filter → false.*Stopped processing/);
});

test("mailbox errors reach only affected active rules and unexpected errors are sanitized", async () => {
  const logs = [];
  const repo = {
    start: () => 1,
    list: () => [rule, { ...rule, active: false }, { ...rule, inboxIds: ["b"] }],
    record: (_, entries) => logs.push(...entries),
    eligible: () => [rule],
    claim: () => { throw new TypeError("private contents"); },
  };
  const box = {
    validity: "1", next: 2, search: async () => [1],
    read: async () => { throw Object.assign(new Error("private contents"), { code: "ECONNRESET" }); },
    close() {},
  };
  const check = () => poll(repo, { owner: 1, inbox: "a", inboxName: "Work" }, box, () => true);
  await assert.rejects(check());
  assert.equal(logs.length, 1);
  assert.match(logs[0].text, /Work.*Reading UID 1 failed.*ECONNRESET/);
  box.read = async () => mail;
  await assert.rejects(check());
  assert.equal(logs.length, 2);
  assert.match(logs[1].text, /Saving progress failed.*Unexpected TypeError/);
  assert.doesNotMatch(JSON.stringify(logs), /private contents/);
});
