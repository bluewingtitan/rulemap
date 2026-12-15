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
    throw new Error("Invalid AI probability");
  return value;
}

export function aiOutput(step: AiStep, answer: Judgment): string {
  if (step.kind === "noul" && answer.kind === "noul") {
    const yes = probability(answer.probability);
    if (yes === 0.5 || Math.max(yes, 1 - yes) < step.minimum) return "unsure";
    return String(yes > 0.5);
  }
  if (step.kind === "choice" && answer.kind === "choice") {
    const scores = answer.probabilities;
    if (!scores || Object.keys(scores).length !== Object.keys(step.criteria).length)
      throw new Error("Invalid Choice options");
    let best = -1;
    let winner = "unsure";
    for (const label of Object.keys(step.criteria)) {
      const score = probability(scores[label]);
      if (score > best) {
        best = score;
        winner = label;
      } else if (score === best) winner = "unsure";
    }
    return best >= step.minimum ? winner : "unsure";
  }
  throw new Error("Unexpected AI answer");
}

export class JudgmentError extends Error {
  constructor(ruleId: string, options: ErrorOptions) {
    super("AI evaluation failed for rule " + ruleId, options);
  }
}

export async function plan(rules: Rule[], mail: Mail, judge?: Judge): Promise<Action[]> {
  const actions: Action[] = [];
  let folder = mail.folder;
  for (const rule of rules) {
    if (!rule.active) continue;
    const steps = new Map(rule.nodes.map(node => [node.id, node.data]));
    let id = rule.nodes.find(node => node.data.kind === "entry")?.id;
    const seen = new Set<string>();
    while (id) {
      if (seen.has(id)) throw new Error("Rule cycle");
      seen.add(id);
      const step = steps.get(id)!;
      let output = "next";
      if (step.kind === "filter") output = String(matches(step, { ...mail, folder }));
      else if (step.kind === "noul" || step.kind === "choice") {
        try {
          if (!judge) throw new Error("AI is not configured");
          output = aiOutput(step, await judge(step, { ...mail, folder }));
        } catch (cause) {
          throw new JudgmentError(rule.id, { cause });
        }
      } else if (step.kind === "action") {
        if (step.action === "stop") return actions;
        if (step.action !== "move" || folder[0] !== step.folder) actions.push(step);
        if (step.action === "move") folder = [step.folder!];
      } else if (step.kind !== "entry") throw new Error("Unsupported rule step");
      id = rule.links.find(link => link.source === id && link.output === output)?.target;
    }
  }
  return actions;
}
