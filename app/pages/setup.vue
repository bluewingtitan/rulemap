<script setup lang="ts">
import { aiDefaults } from "#shared/ai";
useHead({ title: "Create your administrator" });
const form = reactive({ username: "", password: "", ai: { ...aiDefaults, apiKey: "" } });

async function save() {
  await $fetch("/api/account/setup", { method: "POST", body: form });
  await navigateTo("/login?created=1", { replace: true });
}
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-12 md:py-20">
    <h1 class="text-3xl font-semibold tracking-tight">Create your administrator</h1>
    <p class="mt-2 mb-7 text-base-content/70">Set up the first account for this Rulemap instance.</p>
    <AccountForm :on-save="save" label="Create administrator">
      <label class="grid gap-2">Username
        <input v-model.trim="form.username" class="input w-full" required minlength="3" maxlength="48" autocomplete="username">
      </label>
      <label class="grid gap-2">Password
        <input v-model="form.password" type="password" class="input w-full" required minlength="12" maxlength="256" autocomplete="new-password">
        <span class="text-xs opacity-70">At least 12 characters.</span>
      </label>
      <AiFields v-model="form.ai" class="border-t border-base-300 pt-3" />
    </AccountForm>
  </main>
</template>
