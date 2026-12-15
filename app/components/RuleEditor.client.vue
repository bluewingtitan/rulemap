<script setup lang="ts">
import { VueFlow, Background, Controls, Handle, Position, type ConnectEndEvent, type Connection, type Edge, type Node, type VueFlowInstance } from "@xyflow/vue";
import "@xyflow/vue/style.css";
import { actions, fields, outputs, ruleProblem, type Rule, type Step } from "#shared/rules";
import { newStep, nodeWidth, type NodeKind } from "~/utils/ruleNodes";
import type { Inbox } from "#shared/inbox";

const props = defineProps<{ rule: Rule | null; inboxes: Inbox[]; busy: boolean }>();
const emit = defineEmits<{ save: [rule: Rule]; cancel: [] }>();
const name = ref(props.rule?.name ?? "");
const active = ref(props.rule?.active ?? false);
const targets = ref(props.rule?.inboxIds.slice() ?? (props.inboxes.length === 1 ? [props.inboxes[0]!.id] : []));
const initial = props.rule?.nodes ?? [{ id: "entry", position: { x: 0, y: 0 }, data: { kind: "entry" as const } }];
const nodes = ref<Node<Step>[]>(initial.map(node => ({
  id: node.id, position: { ...node.position }, type: "step", data: reactive(structuredClone(toRaw(node.data))), deletable: node.data.kind !== "entry",
})));
const edges = ref<Edge[]>((props.rule?.links ?? []).map(link => ({
  id: JSON.stringify([link.source, link.output]), source: link.source, sourceHandle: link.output, target: link.target,
})));
let flow: VueFlowInstance | undefined;
const selected = ref(initial.find(node => node.data.kind === "entry")!.id);
const current = computed(() => nodes.value.find(n => n.id === selected.value));
const step = computed(() => current.value?.data);
const problem = ref("");

function describe(data: Step) {
  if (data.kind === "entry") return "On new mail received";
  if (data.kind === "action") return actions[data.action] + (["move", "copy"].includes(data.action) ? " " + (data.folder ?? "") : "");
  if (data.kind === "filter") return [data.field, data.negate ? "does not" : "does", data.operator, data.text || "…"].join(" ");
  if (data.kind === "noul") return data.statement || data.attribute || "New statement";
  return data.question || "New question";
}
function target(source: string, output: string) {
  return edges.value.find(edge => edge.source === source && edge.sourceHandle === output)?.target ?? "";
}
function link(source: string, output: string, destination: string) {
  if (source === destination || nodes.value.find(node => node.id === destination)?.data.kind === "entry") return;
  edges.value = edges.value.filter(edge => edge.source !== source || edge.sourceHandle !== output);
  if (destination) edges.value.push({ id: JSON.stringify([source, output]), source, sourceHandle: output, target: destination });
}
function updateCriteria(criteria: Record<string, string>) {
  const node = current.value;
  if (node?.data.kind !== "choice") return;
  const data = reactive({ ...node.data, criteria });
  nodes.value = nodes.value.map(item => item.id === node.id ? { ...item, data } : item);
}
function renameOutput(from: string, to: string) {
  const destination = target(selected.value, from);
  link(selected.value, from, "");
  if (destination) link(selected.value, to, destination);
}
function connect(connection: Connection) {
  link(connection.source, connection.sourceHandle ?? "next", connection.target);
}
const drop = ref<{ source: string; output: string; screen: { x: number; y: number }; position: { x: number; y: number } }>();

function endConnection({ event, connectionState }: ConnectEndEvent) {
  const { fromHandle, toHandle, isValid } = connectionState;
  if (!flow || isValid || toHandle || fromHandle?.type !== "source" || !fromHandle.id) return;
  const point = "changedTouches" in event ? event.changedTouches[0] : event;
  if (!point || event.type === "touchcancel") return;
  const screen = { x: point.clientX, y: point.clientY };
  const element = document.elementFromPoint(screen.x, screen.y);
  if (!element?.matches(".vue-flow__pane")) return;
  drop.value = { source: fromHandle.nodeId, output: fromHandle.id, screen, position: flow.screenToFlowPosition(screen) };
}

function insert(data: Step, position: { x: number; y: number }, source?: string, output?: string) {
  const id = "step-" + Date.now();
  nodes.value = [...nodes.value, { id, position, type: "step", data: reactive(data) }];
  if (source && output) link(source, output, id);
  selected.value = id;
}
function choose(kind: NodeKind) {
  if (!drop.value) return;
  const { source, output, position } = drop.value;
  drop.value = undefined;
  const data = newStep(kind);
  insert(data, { x: position.x - nodeWidth(data) / 2, y: position.y }, source, output);
}
async function add(kind: NodeKind) {
  const parent = current.value;
  const output = parent && outputs(parent.data).find(key => !target(parent.id, key));
  const x = (parent?.position.x ?? 0) + (output === "true" ? -150 : output === "false" ? 150 : 0);
  let y = (parent?.position.y ?? 0) + 175;
  while (nodes.value.some(n => Math.abs(n.position.x - x) < 245 && Math.abs(n.position.y - y) < 135)) y += 175;
  insert(newStep(kind), { x, y }, parent?.id, output);
  await nextTick();
  await flow?.fitView({ maxZoom: 1, padding: 0.2 });
}
function remove() {
  nodes.value = nodes.value.filter(node => node.id !== selected.value);
  edges.value = edges.value.filter(edge => edge.source !== selected.value && edge.target !== selected.value);
  selected.value = nodes.value.find(node => node.data.kind === "entry")!.id;
}
function save() {
  const rule: Rule = {
    id: props.rule?.id ?? "", name: name.value.trim(), active: active.value, inboxIds: targets.value,
    nodes: nodes.value.map(({ id, position, data }) => ({ id, position, data })),
    links: edges.value.map(({ source, sourceHandle, target }) => ({ source, output: sourceHandle!, target })),
  };
  problem.value = ruleProblem(rule) ?? "";
  if (!problem.value) emit("save", rule);
}
</script>

<template>
  <NodePicker v-if="drop" v-bind="drop.screen" @choose="choose" @cancel="drop = undefined" />
  <div class="flex flex-wrap items-center gap-3">
    <h1 class="text-2xl font-semibold">{{ rule ? "Edit rule" : "New rule" }}</h1>
    <input v-model="name" class="input mr-auto" placeholder="Rule name" aria-label="Rule name" maxlength="255">
    <label class="flex gap-2 items-center"><input v-model="active" type="checkbox" class="toggle toggle-success">Active</label>
    <button class="btn btn-ghost" :disabled="busy" @click="emit('cancel')">Cancel</button>
    <button class="btn btn-primary" :disabled="busy" @click="save">Save rule</button>
  </div>
  <fieldset class="my-5 flex flex-wrap items-center gap-4">
    <legend class="mb-2 text-sm font-medium">Run on new mail in</legend>
    <label v-for="item in inboxes" :key="item.id" class="flex gap-2 items-center text-sm break-all">
      <input v-model="targets" :value="item.id" type="checkbox" class="checkbox checkbox-sm checkbox-primary">{{ item.name }}
    </label>
  </fieldset>
  <p v-if="problem" role="alert" class="alert alert-error alert-soft mb-3">{{ problem }}</p>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
    <section class="min-w-0 rounded-box bg-base-100 overflow-hidden">
      <div class="flex flex-wrap gap-2 p-3 border-b border-base-300">
        <button class="btn btn-sm btn-outline" @click="add('filter')">+ Filter</button>
        <button class="btn btn-sm btn-outline" @click="add('star')">+ Action</button>
        <button class="btn btn-sm btn-outline" @click="add('noul')">+ Noul</button>
        <button class="btn btn-sm btn-outline" @click="add('choice')">+ Choice</button>
      </div>
      <div class="h-[60vh] min-h-96">
        <VueFlow v-model:nodes="nodes" v-model:edges="edges" fit-view :fit-view-options="{ maxZoom: 1 }"
          :delete-key-code="null" @init="flow = $event" @connect="connect" @connect-end="endConnection" @node-click="selected = $event.node.id">
          <Background />
          <Controls class="text-black" />
          <template #node-step="{ id, data }">
            <div :style="{ width: nodeWidth(data) + 'px' }" class="rounded-xl border-2 bg-base-200 p-3 text-center shadow-md" :class="id === selected ? 'border-primary' : 'border-base-300'">
              <Handle v-if="data.kind !== 'entry'" type="target" :position="Position.Top" />
              <div class="text-xs uppercase tracking-wider text-primary">{{ data.kind }}</div>
              <p class="text-sm font-medium line-clamp-2 break-all my-1">{{ describe(data) }}</p>
              <div class="flex -mx-3 text-xs opacity-80">
                <span v-for="port in outputs(data)" :key="port" :title="port" class="flex-1 truncate px-1">{{ port }}</span>
              </div>
              <Handle v-for="(port, i) in outputs(data)" :id="port" :key="port" type="source" :position="Position.Bottom"
                :style="{ left: (i + 0.5) * 100 / outputs(data).length + '%' }" />
            </div>
          </template>
        </VueFlow>
      </div>
    </section>
    <aside v-if="step" class="card card-body bg-base-100 gap-4 self-start lg:max-h-[68vh] lg:overflow-y-auto">
      <h2 class="card-title capitalize">{{ step.kind }}</h2>
      <p v-if="step.kind === 'entry'">Add a node to start. Select a node to edit it or extend its first open output.</p>
      <template v-if="step.kind === 'noul' || step.kind === 'choice'">
        <p class="text-xs opacity-75">This node sends the sender, recipients, subject and message body to the configured AI provider.</p>
        <template v-if="step.kind === 'noul'">
          <label>Attribute name
            <input v-model.trim="step.attribute" class="input w-full" maxlength="64" placeholder="is_newsletter">
          </label>
          <label>Statement
            <textarea v-model="step.statement" class="textarea w-full" maxlength="2048" placeholder="Is this a newsletter?" />
          </label>
        </template>
        <template v-else>
          <label>Question
            <textarea v-model="step.question" class="textarea w-full" maxlength="2048" placeholder="What is the main topic of this email?" />
          </label>
          <ChoiceCriteria :key="selected" :model-value="step.criteria" @update:model-value="updateCriteria" @rename="renameOutput" @remove="link(selected, $event, '')" />
        </template>
        <label>Minimum probability
          <input v-model.number="step.minimum" type="number" min="0" max="1" step="0.01" class="input w-full">
        </label>
        <p class="text-xs opacity-75">Ties and results below the minimum follow the unsure branch.</p>
      </template>
      <template v-if="step.kind === 'filter'">
        <label>Field
          <select v-model="step.field" class="select w-full capitalize"><option v-for="f in fields" :key="f" :value="f">{{ f }}</option></select>
        </label>
        <select v-model="step.negate" class="select w-full" aria-label="Condition">
          <option :value="false">Does</option><option :value="true">Does not</option>
        </select>
        <select v-model="step.operator" class="select w-full" aria-label="Comparison">
          <option value="contain">Contain</option><option value="match">Match exactly</option>
        </select>
        <input v-model="step.text" class="input w-full" aria-label="Filter text" placeholder="Text to compare" maxlength="2048">
        <p class="text-xs opacity-70">Comparisons ignore case.</p>
      </template>
      <template v-if="step.kind === 'action'">
        <select v-model="step.action" class="select w-full" aria-label="Action" @change="step.action === 'stop' && link(selected, 'next', '')">
          <option v-for="(label, key) in actions" :key="key" :value="key">{{ label }}</option>
        </select>
        <input v-if="['move','copy'].includes(step.action)" v-model.trim="step.folder" class="input w-full" aria-label="Destination folder" placeholder="Existing folder path">
        <p v-if="step.action === 'stop'">Skip all remaining rules for this message.</p>
      </template>
      <label v-for="port in outputs(step)" :key="port" class="break-all">{{ port }}
        <select class="select w-full" :value="target(selected, port)" @change="link(selected, port, ($event.target as HTMLSelectElement).value)">
          <option value="">End this rule</option>
          <option v-for="node in nodes.filter(n => n.id !== selected && n.data.kind !== 'entry')" :key="node.id" :value="node.id">{{ describe(node.data) }}</option>
        </select>
      </label>
      <button v-if="step.kind !== 'entry'" class="btn btn-ghost text-error" @click="remove">Remove node</button>
    </aside>
  </div>
  <RuleLogs v-if="rule?.id" :key="rule.id" :rule-id="rule.id" />
</template>

<style>
.vue-flow .vue-flow__handle { width: 14px; height: 14px; background: var(--color-primary); border: 2px solid var(--color-base-100); }
.vue-flow .vue-flow__edge-path { stroke: var(--color-primary); stroke-width: 2; }
</style>
