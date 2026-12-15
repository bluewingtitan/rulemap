import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sqliteAi } from "../server/adapters/ai.ts";

test("AI settings encrypt credentials and configure the SDK without making requests", () => {
  const db = new DatabaseSync(":memory:");
  const ai = sqliteAi(db, Buffer.alloc(32));
  const { baseUrl, model, configured } = ai.settings();
  assert.equal(configured, false);
  assert.throws(() => ai.client());
  const apiKey = "synthetic-key";
  ai.save({ baseUrl, model, apiKey });
  const secret = () => db.prepare("SELECT secret FROM ai_settings").get().secret;
  const before = secret();
  assert.ok(!Buffer.from(before).includes(apiKey));
  assert.equal(ai.client().baseURL, baseUrl);
  assert.equal(ai.client().defaultModel, model);
  ai.save({ baseUrl, model: "another-model", apiKey: "" });
  assert.deepEqual(secret(), before);
  assert.equal(ai.client().defaultModel, "another-model");
  ai.save({ baseUrl, model, apiKey: "replacement" });
  assert.notDeepEqual(secret(), before);
  db.close();
});

import { TypeSafeClient } from "@typesafe-ai/sdk";
import { typeSafeJudge } from "../server/adapters/typesafe.ts";
import { aiOutput, plan } from "../server/application/rules.ts";
import { ruleProblem } from "../shared/rules.ts";

const noul = { kind: "noul", attribute: "is_invoice", statement: "Is this an invoice?", minimum: 0.8 };
const choice = { kind: "choice", question: "Which department sent this?",
  criteria: { sales: "Sales team", support: "Support team" }, minimum: 0.6 };
const mail = { sender: ["sales@example.org"], receiver: ["me@example.org"], subject: ["Invoice"],
  body: ["Payment is due."], headers: ["Private header"], inbox: ["Private account"], folder: ["INBOX"] };
const nodes = [{kind:"entry"}, noul, choice, {kind:"action",action:"star"}, {kind:"action",action:"stop"}];
const rule = {
  id: "ai", name: "AI", active: true, inboxIds: ["one"],
  nodes: nodes.map((data, i) => ({ id: String(i), data, position: { x: 0, y: i } })),
  links: [["0","next","1"],["1","true","2"],["1","false","4"],["2","sales","3"],["2","unsure","4"]]
    .map(([source,output,target]) => ({source, output, target})),
};

test("AI graph validation checks thresholds, criteria and output labels", () => {
  assert.equal(ruleProblem(rule), undefined);
  for (const patch of [{ minimum: 1.1 }, { minimum: null }, { question: "" },
    { criteria: { sales: "a" } }, { criteria: { sales: "a", unsure: "b" } },
    { criteria: { sales: "", support: "b" } }, { criteria: { other: "a", support: "b" } }]) {
    const draft = structuredClone(rule);
    Object.assign(draft.nodes[2].data, patch);
    assert.ok(ruleProblem(draft));
  }
});

test("Noul and Choice respect thresholds, ties and malformed responses", () => {
  const binary = probability => aiOutput(noul, { kind: "noul", probability });
  assert.equal(binary(0.8), "true");
  assert.equal(binary(0.2), "false");
  assert.equal(binary(0.79), "unsure");
  assert.equal(binary(0.5), "unsure");
  assert.throws(() => binary(NaN));
  const select = (probabilities, minimum = 0.6) => aiOutput({ ...choice, minimum }, { kind: "choice", probabilities });
  assert.equal(select({ sales: 0.6, support: 0.4 }), "sales");
  assert.equal(select({ sales: 0.3, support: 0.7 }, 0.2), "support");
  assert.equal(select({ sales: 0.45, support: 0.55 }), "unsure");
  assert.equal(select({ sales: 0.5, support: 0.5 }, 0.4), "unsure");
  assert.throws(() => select({ support: 1 }));
});

test("installed SDK serializes reached nodes only and routes by probability", async () => {
  const calls = [];
  let probability = 0.9;
  const client = new TypeSafeClient({
    apiKey: "test", baseURL: "https://example.invalid/api", defaultModel: "synthetic",
    compression: false, retry: { maxRetries: 0 },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      const answers = body.questions.is_invoice
        ? { is_invoice: { type: "noul", noul: probability } }
        : { category: { type: "choice", choice: "sales", confidence: 0.1, probabilities: { sales: 0.9, support: 0.1 } } };
      return Response.json({ answers });
    },
  });
  const judge = typeSafeJudge(() => client);
  assert.deepEqual(await plan([rule], mail, judge), [nodes[3]]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, "synthetic");
  assert.equal(calls[0].questions.is_invoice.type, "noul");
  assert.deepEqual(calls[1].questions.category.criteria, choice.criteria);
  assert.deepEqual(calls[0].state, { sender: mail.sender, recipients: mail.receiver, subject: "Invoice", body: "Payment is due." });
  probability = 0.05;
  assert.deepEqual(await plan([rule, rule], mail, judge), []);
  assert.equal(calls.length, 3);
  await assert.rejects(plan([rule], mail, async () => { throw new Error("offline"); }), /AI evaluation failed/);
});

test("AI traces show the selected probability and explain unsure branches", async () => {
  async function trace(yes, scores) {
    const runs = [];
    await plan([rule], mail, async step => step.kind === "noul"
      ? { kind: "noul", probability: yes }
      : { kind: "choice", probabilities: scores }, runs);
    return runs[0].steps.join(" ");
  }
  assert.match(await trace(0.06), /Noul is_invoice → false \(94%, minimum 80%\)/);
  assert.match(await trace(0.65), /unsure \(true at 65% below threshold, minimum 80%\)/);
  assert.match(await trace(0.5), /tie at 50% between true, false/);
  const successful = await trace(0.91, { sales: 0.875, support: 0.125 });
  assert.match(successful, /true \(91%, minimum 80%\)/);
  assert.match(successful, /Choice → sales \(87.5%, minimum 60%\)/);
  assert.match(await trace(1, { sales: 0.45, support: 0.55 }), /unsure \(support at 55% below threshold/);
  assert.match(await trace(1, { sales: 0.5, support: 0.5 }), /tie at 50% between sales, support/);
});

test("SDK failures surface the HTTP status without response bodies or credentials", async () => {
  const client = new TypeSafeClient({
    apiKey: "synthetic-key", baseURL: "https://example.invalid", retry: { maxRetries: 0 },
    fetch: async () => Response.json({ error: "private content" }, { status: 429 }),
  });
  const runs = [];
  await assert.rejects(plan([rule], mail, typeSafeJudge(() => client), runs), /AI evaluation failed/);
  assert.match(runs[0].steps[0], /HTTP 429 \(rate limit exceeded\)/);
  assert.doesNotMatch(JSON.stringify(runs), /private content|synthetic-key/);
});
