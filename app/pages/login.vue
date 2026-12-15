<script setup lang="ts">
useHead({ title: "Sign in" });
const { query } = useRoute();
const form = reactive({ username: "", password: "" });

async function save() {
  await $fetch("/api/account/login", { method: "POST", body: form });
  await navigateTo("/", { replace: true });
}
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-12 md:py-20">
    <h1 class="text-3xl font-semibold tracking-tight">Sign in</h1>
    <p class="mt-2 mb-7 text-base-content/70">Enter your Rulemap account details.</p>
    <AccountForm :on-save="save" label="Sign in">
      <label class="grid gap-2">Username
        <input v-model.trim="form.username" class="input w-full" required minlength="3" maxlength="48" autocomplete="username">
      </label>
      <label class="grid gap-2">Password
        <input v-model="form.password" type="password" class="input w-full" required maxlength="256" autocomplete="current-password">
      </label>
      <p v-if="query.changed" role="status" class="alert alert-success alert-soft">Password updated. Sign in again.</p>
      <p v-else-if="query.created" role="status" class="alert alert-success alert-soft">Administrator created. Sign in to continue.</p>
    </AccountForm>
  </main>
</template>
