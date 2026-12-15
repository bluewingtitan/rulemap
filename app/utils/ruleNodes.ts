import { actions, outputs, type Step } from "#shared/rules";

export type NodeKind = "filter" | "noul" | "choice" | keyof typeof actions;

export function newStep(kind: NodeKind): Step {
  switch (kind) {
    case "filter": return { kind, field: "subject", negate: false, operator: "contain", text: "" };
    case "noul": return { kind, statement: "", attribute: "", minimum: 0.8 };
    case "choice": return { kind, question: "", criteria: { option_1: "", option_2: "" }, minimum: 0.8 };
    default: return { kind: "action", action: kind };
  }
}

export function nodeWidth(step: Step) {
  return Math.max(224, outputs(step).length * 84);
}
