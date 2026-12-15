<script setup lang="ts">
const { account } = useAccount();
const busy = ref(false);
const failed = ref(false);
useHead({ titleTemplate: "%s · Rulemap" });

async function logout() {
  busy.value = true;
  failed.value = false;
  try {
    await $fetch("/api/account/logout", { method: "POST", body: {} });
    await navigateTo("/login");
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen bg-base-200">
    <header class="border-b border-base-300 bg-base-100">
      <div class="navbar mx-auto max-w-5xl flex-wrap gap-2 px-5 py-3">
        <div class="mr-auto flex items-center gap-2 font-bold text-xl tracking-tight">
          <svg class="size-8 rounded-lg bg-primary p-1.5 text-primary-content" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 7 9 6 9-6"/>
          </svg>
          Rulemap
        </div>
        <template v-if="account?.user">
          <NuxtLink to="/inboxes" class="btn btn-ghost btn-sm" active-class="btn-active">Inboxes</NuxtLink>
          <NuxtLink to="/rules" class="btn btn-ghost btn-sm" active-class="btn-active">Rules</NuxtLink>
          <NuxtLink v-if="account.user.role === 'admin'" to="/users" class="btn btn-ghost btn-sm" active-class="btn-active">Users</NuxtLink>
          <NuxtLink to="/settings" class="btn btn-ghost btn-sm" active-class="btn-active">Settings</NuxtLink>
          <button class="btn btn-outline btn-sm" :disabled="busy" @click="logout">Sign out</button>
        </template>
      </div>
    </header>
    <p v-if="failed" role="alert" class="alert alert-error">Could not sign out. Please try again.</p>
    <NuxtPage />
  </div>
</template>
