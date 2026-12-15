<script setup lang="ts">
import { validAiName } from "#shared/rules";

const criteria = defineModel<Record<string, string>>({ required: true });
const emit = defineEmits<{ rename: [from: string, to: string]; remove: [name: string] }>();
const error = ref("");

function rename(name: string, input: HTMLInputElement) {
  const next = input.value.trim();
  error.value = "";
  if (name === next) return;
  if (!validAiName(next) || Object.hasOwn(criteria.value, next)) {
    input.value = name;
    error.value = "Use a unique name starting with a letter. Use letters, digits, underscores or hyphens. Unsure is reserved.";
    return;
  }
  criteria.value = Object.fromEntries(Object.entries(criteria.value).map(([key, value]) => [key === name ? next : key, value]));
  emit("rename", name, next);
}

function add() {
  let index = Object.keys(criteria.value).length + 1;
  while (Object.hasOwn(criteria.value, "option_" + index)) index++;
  criteria.value = { ...criteria.value, ["option_" + index]: "" };
}
function remove(name: string) {
  const updated = { ...criteria.value };
  delete updated[name];
  criteria.value = updated;
  emit("remove", name);
}
</script>

<template>
  <fieldset class="grid gap-3">
    <legend class="mb-2 font-semibold">Options</legend>
    <div v-for="(value, key, index) in criteria" :key="key" class="grid gap-2 rounded-box bg-base-200 p-3">
      <div class="flex gap-2">
        <input :value="key" :aria-label="'Option ' + (index + 1) + ' name'" class="input w-full min-w-0" maxlength="64"
          @change="rename(key, $event.target as HTMLInputElement)">
        <button class="btn btn-ghost btn-square" :disabled="Object.keys(criteria).length <= 2"
          :aria-label="'Remove ' + key" @click="remove(key)">×</button>
      </div>
      <textarea v-model="criteria[key]" :aria-label="'Description for ' + key" class="textarea w-full" rows="2"
        placeholder="What fits this option?" maxlength="2048" />
    </div>
    <p v-if="error" role="alert" class="text-error text-sm">{{ error }}</p>
    <button class="btn btn-sm" :disabled="Object.keys(criteria).length >= 255" @click="add">+ Add option</button>
  </fieldset>
</template>
