import { errorDetail, RunError } from "./runErrors.ts";
import type { Judge, Judgment } from "./ports/rules";
import type { Action, AiStep, Field, Filter, Rule } from "../../shared/rules";

export type Mail = Record<Field, string[]>;

function matches(filter: Filter, mail: Mail) {
  const needle = filter.text.toLowerCase();
  const found = mail[filter.field].some(value => filter.operator === "contain"
    ? value.toLowerCase().includes(needle) : value.toLowerCase() === needle);
  return found !== filter.negate;
}

function probability(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
    throw new RunError("Invalid AI probability");
  return value;
}

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 });

function aiDecision(step: AiStep, answer: Judgment) {
  let best = -1;
  let leaders: string[] = [];
  if (step.kind === "noul" && answer.kind === "noul") {
    const yes = probability(answer.probability);
    best = Math.max(yes, 1 - yes);
    leaders = yes === 0.5 ? ["true", "false"] : [String(yes > 0.5)];
  } else if (step.kind === "choice" && answer.kind === "choice") {
    const scores = answer.probabilities;
    if (!scores || Object.keys(scores).length !== Object.keys(step.criteria).length)
      throw new RunError("Invalid Choice options");
    for (const label of Object.keys(step.criteria)) {
      const score = probability(scores[label]);
      if (score > best) {
        best = score;
        leaders = [label];
      } else if (score === best) leaders.push(label);
    }
  } else throw new RunError("Unexpected AI answer");

  const tied = leaders.length > 1;
  const output = tied || best < step.minimum ? "unsure" : leaders[0]!;
  const score = percent.format(best);
  const minimum = percent.format(step.minimum);
  const detail = tied ? `tie at ${score} between ${leaders.join(", ")}`
    : output === "unsure" ? `${leaders[0]} at ${score} below threshold` : score;
  return { output, description: `${output} (${detail}, minimum ${minimum})` };
}

export function aiOutput(step: AiStep, answer: Judgment) {
  return aiDecision(step, answer).output;
}

export class JudgmentError extends Error {
  constructor(ruleId: string, options: ErrorOptions) {
    super("AI evaluation failed for rule " + ruleId, options);
  }
}

export interface RuleRun {
  rule: string;
  steps: (string | Action)[];
}

export async function plan(rules: Rule[], mail: Mail, judge?: Judge, runs: RuleRun[] = []): Promise<Action[]> {
  const actions: Action[] = [];
  let folder = mail.folder;
  for (const rule of rules) {
    if (!rule.active) continue;
    const trace: RuleRun["steps"] = [];
    runs.push({ rule: rule.id, steps: trace });
    const steps = new Map(rule.nodes.map(node => [node.id, node.data]));
    let id = rule.nodes.find(node => node.data.kind === "entry")?.id;
    const seen = new Set<string>();
    while (id) {
      if (seen.has(id)) throw new RunError("Rule cycle");
      seen.add(id);
      const step = steps.get(id)!;
      let output = "next";
      if (step.kind === "filter") {
        output = String(matches(step, { ...mail, folder }));
        trace.push(step.field + " filter → " + output);
      } else if (step.kind === "noul" || step.kind === "choice") {
        try {
          if (!judge) throw new RunError("AI is not configured");
          const decision = aiDecision(step, await judge(step, { ...mail, folder }));
          output = decision.output;
          trace.push((step.kind === "noul" ? "Noul " + step.attribute : "Choice") + " → " + decision.description);
        } catch (cause) {
          trace.push(step.kind + " evaluation failed · " + errorDetail(cause));
          throw new JudgmentError(rule.id, { cause });
        }
      } else if (step.kind === "action") {
        if (step.action === "stop") {
          trace.push("Stopped processing");
          return actions;
        }
        if (step.action === "move" && folder[0] === step.folder) {
          trace.push("Move skipped (already in folder)");
        } else {
          actions.push(step);
          trace.push(step);
        }
        if (step.action === "move") folder = [step.folder!];
      } else if (step.kind !== "entry") throw new RunError("Unsupported rule step");
      id = rule.links.find(link => link.source === id && link.output === output)?.target;
    }
  }
  return actions;
}
