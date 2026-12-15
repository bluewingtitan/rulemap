<script setup lang="ts">
import type { AiInput } from "#shared/ai";

const form = defineModel<AiInput>({ required: true });
const props = defineProps<{ savedUrl?: string }>();
const needsKey = computed(() => !props.savedUrl || form.value.baseUrl.replace(/\/+$/, "") !== props.savedUrl);
</script>

<template>
  <fieldset class="grid gap-4">
    <legend class="card-title mb-2">AI provider</legend>
    <p class="text-sm opacity-70">These settings apply to all users on this instance.</p>
    <label class="grid gap-2">Base URL
      <input v-model.trim="form.baseUrl" type="url" required maxlength="2048" class="input w-full" autocapitalize="none" spellcheck="false">
    </label>
    <label class="grid gap-2">Model slug
      <input v-model.trim="form.model" required maxlength="255" class="input w-full" autocapitalize="none" spellcheck="false">
    </label>
    <label class="grid gap-2">API key
      <input v-model="form.apiKey" type="password" :required="needsKey" maxlength="4096" class="input w-full" autocomplete="new-password">
      <span class="text-xs opacity-70">{{ !needsKey ? "Leave blank to keep the saved key." :
        savedUrl ? "Enter the key for the new base URL." : "Required. You can replace this key later." }}</span>
    </label>
  </fieldset>
</template>
