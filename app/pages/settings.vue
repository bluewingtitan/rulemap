<script setup lang="ts">
useHead({ title: "Settings" });
const { account } = useAccount();
const form = reactive({ currentPassword: "", password: "" });

async function save() {
  await $fetch("/api/account/password", { method: "POST", body: form });
  await navigateTo("/login?changed=1", { replace: true });
}
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-12 md:py-20">
    <h1 class="text-3xl font-semibold tracking-tight">Settings</h1>
    <p class="mt-2 mb-7 text-base-content/70">Signed in as {{ account.user?.username }}</p>
    <AccountForm :on-save="save" label="Update password">
      <h2 class="card-title">Change password</h2>
      <label class="grid gap-2">Current password
        <input v-model="form.currentPassword" type="password" class="input w-full" required autocomplete="current-password">
      </label>
      <label class="grid gap-2">New password
        <input v-model="form.password" type="password" class="input w-full" required minlength="12" maxlength="256" autocomplete="new-password">
        <span class="text-xs opacity-70">At least 12 characters.</span>
      </label>
      <p class="text-sm opacity-70">Changing your password signs you out on all devices.</p>
    </AccountForm>
    <AiSettingsForm v-if="account.ai" class="mt-6" :settings="account.ai" />
    <LogSettings v-if="account.user?.role === 'admin'" class="mt-6" />
  </main>
</template>
