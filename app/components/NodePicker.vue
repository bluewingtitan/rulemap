<script setup lang="ts">
import { actions } from "#shared/rules";
import type { NodeKind } from "~/utils/ruleNodes";

const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ choose: [kind: NodeKind]; cancel: [] }>();
const items = [
  { kind: "filter", label: "Filter" },
  { kind: "noul", label: "Noul" },
  { kind: "choice", label: "Choice" },
  ...Object.entries(actions).map(([kind, label]) => ({ kind: kind as keyof typeof actions, label })),
] as const;
const query = ref("");
const active = ref(0);
const input = ref<HTMLInputElement>();
const list = ref<HTMLElement>();
const results = computed(() => {
  const words = query.value.toLowerCase().trim().split(/\s+/);
  return items.filter(({ kind, label }) => {
    const text = [kind, label, kind in actions ? "action" : ""].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
});
watch(query, () => {
  active.value = 0;
  if (list.value) list.value.scrollTop = 0;
});
onMounted(() => input.value?.focus({ preventScroll: true }));

function move(delta: number) {
  const count = results.value.length;
  if (!count) return;
  active.value = (active.value + delta + count) % count;
  list.value?.children[active.value]?.scrollIntoView({ block: "nearest" });
}
function confirm(event: KeyboardEvent) {
  const item = results.value[active.value];
  if (!event.isComposing && item) emit("choose", item.kind);
}
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50" @pointerdown.self="emit('cancel')" @keydown.esc.stop.prevent="emit('cancel')">
      <div class="absolute flex flex-col w-72 max-w-[calc(100vw-1rem)] max-h-[min(22rem,calc(100dvh-1rem))] rounded-box bg-base-200 border border-base-300 shadow-xl p-2"
        :style="{ left: `clamp(8px, ${props.x}px, 100vw - 18rem - 8px)`, top: `clamp(8px, ${props.y}px, 100dvh - 22rem - 8px)` }">
        <input ref="input" v-model="query" type="search" class="input w-full shrink-0" placeholder="Search nodes and actions"
          role="combobox" aria-label="Search nodes and actions" aria-expanded="true" aria-controls="node-options"
          :aria-activedescendant="results.length ? 'node-' + active : undefined" autocomplete="off"
          @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="confirm"
          @keydown.tab="emit('cancel')">
        <div id="node-options" ref="list" role="listbox" class="mt-2 overflow-y-auto overscroll-contain">
          <button v-for="(item, i) in results" :id="'node-' + i" :key="item.kind" role="option" type="button" tabindex="-1"
            :aria-selected="active === i" class="flex items-center justify-between w-full rounded-field px-3 py-2 text-sm cursor-pointer"
            :class="{ 'bg-primary text-primary-content': active === i }"
            @pointermove="active = i" @mousedown.prevent @click="emit('choose', item.kind)">
            {{ item.label }}
            <span class="text-xs opacity-70">{{ item.kind in actions ? "Action" : "Node" }}</span>
          </button>
        </div>
        <p v-if="!results.length" role="status" class="p-3 text-sm">No matching nodes</p>
      </div>
    </div>
  </Teleport>
</template>
