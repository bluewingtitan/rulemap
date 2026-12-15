export const fields = ["headers", "subject", "body", "sender", "receiver", "inbox", "folder"] as const;
export type Field = typeof fields[number];
export const actions = {
  read: "Mark as read", unread: "Mark as unread", star: "Star", unstar: "Remove star",
  answered: "Mark as answered", unanswered: "Mark as unanswered",
  copy: "Copy to folder", move: "Move to folder", delete: "Mark for deletion",
  restore: "Remove deletion flag", stop: "Stop processing",
};
export type Action = { kind: "action"; action: keyof typeof actions; folder?: string };
export type Filter = {
  kind: "filter"; field: Field; negate: boolean; operator: "contain" | "match"; text: string;
};
export type AiStep =
  | { kind: "noul"; statement: string; attribute: string; minimum: number }
  | { kind: "choice"; question: string; criteria: Record<string, string>; minimum: number };
export type Step = { kind: "entry" } | Action | Filter | AiStep;
export interface RuleNode {
  id: string;
  position: { x: number; y: number };
  data: Step;
}
export interface Link { source: string; output: string; target: string }
export interface Rule {
  id: string;
  name: string;
  active: boolean;
  inboxIds: string[];
  nodes: RuleNode[];
  links: Link[];
}
export function outputs(step: Step): string[] {
  switch (step.kind) {
    case "filter": return ["true", "false"];
    case "noul": return ["true", "false", "unsure"];
    case "choice": return [...Object.keys(step.criteria), "unsure"];
    case "action": return step.action === "stop" ? [] : ["next"];
    default: return ["next"];
  }
}

export function validAiName(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value)
    && value.toLowerCase() !== "unsure" && !Object.hasOwn(Object.prototype, value);
}

function aiProblem(step: AiStep) {
  const prompt = (value: unknown) => typeof value === "string" && value.trim() && value.length <= 2048;
  if (!Number.isFinite(step.minimum) || step.minimum < 0 || step.minimum > 1)
    return "Minimum probability must be between 0 and 1.";
  if (step.kind === "noul") {
    if (!prompt(step.statement)) return "Enter a Noul statement.";
    if (!validAiName(step.attribute)) return "Give the Noul attribute a valid name.";
    return;
  }
  if (!prompt(step.question)) return "Enter a Choice question.";
  if (!step.criteria || typeof step.criteria !== "object" || Array.isArray(step.criteria) ||
      Object.keys(step.criteria).length < 2) return "Add at least two Choice criteria.";
  if (Object.keys(step.criteria).length > 255) return "Choice supports up to 255 options.";
  for (const [label, description] of Object.entries(step.criteria)) {
    if (!validAiName(label)) return "Use distinct option names. Unsure is reserved.";
    if (!prompt(description)) return "Describe every Choice option.";
  }
}

export function ruleProblem(rule: Rule): string | undefined {
  const text = (v: unknown, max = 255) => typeof v === "string" && v.trim() && v.length <= max && !/[\0\r\n]/.test(v);
  if (!rule || !text(rule.name) || typeof rule.active !== "boolean") return "Enter a rule name.";
  if (!Array.isArray(rule.inboxIds) || !rule.inboxIds.length || !rule.inboxIds.every(id => text(id)) ||
      new Set(rule.inboxIds).size !== rule.inboxIds.length) return "Select at least one inbox.";
  if (!Array.isArray(rule.nodes) || !Array.isArray(rule.links) || rule.nodes.length > 100 || rule.links.length > 200)
    return "Use at most 100 nodes.";
  const nodes = new Map<string, Step>();
  let entry = "";
  for (const node of rule.nodes) {
    if (!node || !text(node.id, 80) || nodes.has(node.id) || !Number.isFinite(node.position?.x) ||
        !Number.isFinite(node.position?.y)) return "Invalid node.";
    const step = node.data;
    switch (step?.kind) {
      case "entry":
        if (entry) return "Use only one entry node.";
        entry = node.id;
        break;
      case "filter":
        if (!fields.includes(step.field) || typeof step.negate !== "boolean" ||
            !["contain", "match"].includes(step.operator) || !text(step.text, 2048))
          return "Complete every filter.";
        break;
      case "action":
        if (typeof step.action !== "string" || !Object.hasOwn(actions, step.action)) return "Invalid action.";
        if (["move", "copy"].includes(step.action) && (!text(step.folder) || step.folder?.trim().toUpperCase() === "INBOX"))
          return "Choose a destination folder other than INBOX.";
        break;
      case "choice":
      case "noul": {
        const problem = aiProblem(step);
        if (problem) return problem;
        break;
      }
      default: return "Unsupported rule node.";
    }
    nodes.set(node.id, step);
  }
  if (!entry || nodes.size < 2) return "Connect a filter or action to the entry.";
  const edges = new Map<string, Map<string, string>>();
  for (const edge of rule.links) {
    const source = nodes.get(edge?.source);
    if (!source || !outputs(source).includes(edge.output) || !nodes.has(edge.target) || edge.target === entry)
      return "Invalid connection.";
    const next = edges.get(edge.source) ?? new Map<string, string>();
    if (next.has(edge.output)) return "Each output can only connect once.";
    next.set(edge.output, edge.target);
    edges.set(edge.source, next);
  }
  const visiting = new Set<string>(), done = new Set<string>();
  function visit(id: string): boolean {
    if (done.has(id)) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);
    for (const target of edges.get(id)?.values() ?? []) if (!visit(target)) return false;
    visiting.delete(id);
    done.add(id);
    return true;
  }
  if (!visit(entry)) return "Remove the loop in the rule.";
  if (done.size !== nodes.size) return "Connect every node to the entry path.";
}
