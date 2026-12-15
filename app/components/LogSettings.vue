<script setup lang="ts">
const { account } = useAccount();
const limit = ref(account.value.logLimit);
const saved = ref(false);

async function save() {
  saved.value = false;
  const result = await $fetch<{ limit: number }>("/api/account/log-limit", {
    method: "POST", body: { limit: limit.value },
  });
  account.value.logLimit = result.limit;
  saved.value = true;
}
</script>

<template>
  <AccountForm :on-save="save" label="Save log settings">
    <h2 class="card-title">Rule logs</h2>
    <label class="grid gap-2">Runs to keep per rule
      <input v-model.number="limit" class="input w-full" type="number" min="0" step="1" required @input="saved = false">
    </label>
    <p class="text-sm opacity-70">Applies to all users. Lowering the limit immediately removes older entries. Zero clears all logs and disables logging.</p>
    <p v-if="saved" role="status" class="alert alert-success alert-soft">Log settings saved.</p>
  </AccountForm>
</template>
