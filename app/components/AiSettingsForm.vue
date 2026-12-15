<script setup lang="ts">
import type { AiSettings } from "#shared/ai";

const props = defineProps<{ settings: AiSettings }>();
const { account } = useAccount();
const form = ref({ baseUrl: props.settings.baseUrl, model: props.settings.model, apiKey: "" });
const saved = ref(false);

async function save() {
  saved.value = false;
  const settings = await $fetch<AiSettings>("/api/account/ai", { method: "POST", body: form.value });
  account.value.ai = settings;
  form.value = { baseUrl: settings.baseUrl, model: settings.model, apiKey: "" };
  saved.value = true;
}
</script>

<template>
  <AccountForm :on-save="save" label="Save AI settings">
    <AiFields v-model="form" :saved-url="settings.configured ? settings.baseUrl : undefined" @input="saved = false" />
    <p v-if="saved" role="status" class="alert alert-success alert-soft">AI settings saved.</p>
  </AccountForm>
</template>
