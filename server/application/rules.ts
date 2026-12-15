import type { Action, Field, Filter, Rule } from "../../shared/rules";

export type Mail = Record<Field, string[]>;

function matches(filter: Filter, mail: Mail) {
  const needle = filter.text.toLowerCase();
  const found = mail[filter.field].some(value => filter.operator === "contain"
    ? value.toLowerCase().includes(needle) : value.toLowerCase() === needle);
  return found !== filter.negate;
}

export function plan(rules: Rule[], mail: Mail): Action[] {
  const actions: Action[] = [];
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
      if (step.kind === "filter") output = String(matches(step, mail));
      else if (step.kind === "action") {
        if (step.action === "stop") return actions;
        actions.push(step);
      } else if (step.kind !== "entry") throw new Error("Unsupported rule step");
      id = rule.links.find(link => link.source === id && link.output === output)?.target;
    }
  }
  return actions;
}
