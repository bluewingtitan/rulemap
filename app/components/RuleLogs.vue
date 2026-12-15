<script setup lang="ts">
const props = defineProps<{ ruleId: string }>();
const open = ref(false);
const busy = ref(false);
const error = ref(false);
const page = ref<{ lines: string[]; next: number | null }>();
const cursors = ref<number[]>([]);

async function load(path: number[]) {
  busy.value = true;
  error.value = false;
  try {
    page.value = await $fetch("/api/rules/" + props.ruleId + "/logs", {
      query: { before: path.at(-1) },
    });
    cursors.value = path;
  } catch {
    error.value = true;
  } finally {
    busy.value = false;
  }
}
function toggle() {
  open.value = !open.value;
  if (open.value && !busy.value) load([]);
}
</script>

<template>
  <section class="mt-5 rounded-box bg-base-100 p-4">
    <div class="flex items-center flex-wrap gap-2">
      <button class="btn btn-ghost btn-sm mr-auto" :aria-expanded="open" @click="toggle">
        <span aria-hidden="true">{{ open ? "▾" : "▸" }}</span> Run logs
      </button>
      <template v-if="open">
        <button class="btn btn-sm" :disabled="busy" @click="load([])">Refresh</button>
        <button class="btn btn-sm" :disabled="busy || !cursors.length" @click="load(cursors.slice(0, -1))">Newer</button>
        <button class="btn btn-sm" :disabled="busy || !page?.next" @click="page?.next && load([...cursors, page.next])">Older</button>
      </template>
    </div>
    <template v-if="open">
      <p v-if="busy" role="status" class="mt-3">Loading runs…</p>
      <p v-else-if="error" role="alert" class="mt-3 text-error">Could not load runs. Try refreshing.</p>
      <pre v-else-if="page?.lines.length" class="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{{ page.lines.join("\n") }}</pre>
      <p v-else class="mt-3 text-sm opacity-70">No runs recorded.</p>
    </template>
  </section>
</template>
