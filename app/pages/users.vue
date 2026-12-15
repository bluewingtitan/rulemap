<script setup lang="ts">
useHead({ title: "Users" });
const { account, refresh } = useAccount();
const message = ref("");
const form = reactive({ username: "", password: "", role: "user" });

async function save() {
  message.value = "";
  await $fetch("/api/account/users", { method: "POST", body: form });
  message.value = form.username + " created.";
  Object.assign(form, { username: "", password: "", role: "user" });
  await refresh();
}
</script>

<template>
  <main class="mx-auto max-w-5xl px-5 py-12 md:py-20">
    <h1 class="text-3xl font-semibold tracking-tight">Users</h1>
    <p class="mt-2 mb-7 text-base-content/70">Manage who can access Rulemap.</p>
    <div class="grid items-start gap-6 md:grid-cols-[1fr_21rem]">
      <section class="card bg-base-100 shadow-sm overflow-x-auto">
        <table class="table">
          <thead><tr><th>Username</th><th>Role</th></tr></thead>
          <tbody>
            <tr v-for="account in account.users" :key="account.id">
              <td class="break-all">{{ account.username }} <span v-if="account.id === account.user?.id" class="opacity-60">(you)</span></td>
              <td><span class="badge badge-sm" :class="account.role === 'admin' ? 'badge-primary badge-soft' : 'badge-neutral'">{{ account.role }}</span></td>
            </tr>
          </tbody>
        </table>
      </section>
      <AccountForm :on-save="save" label="Create user">
        <h2 class="card-title">New user</h2>
        <label class="grid gap-2">Username
          <input v-model.trim="form.username" class="input w-full" required minlength="3" maxlength="48" autocomplete="username">
        </label>
        <label class="grid gap-2">Password
          <input v-model="form.password" type="password" class="input w-full" required minlength="12" maxlength="256" autocomplete="new-password">
          <span class="text-xs opacity-70">At least 12 characters.</span>
        </label>
        <label class="grid gap-2">Role
          <select v-model="form.role" class="select w-full">
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <p v-if="message" role="status" class="alert alert-success alert-soft">{{ message }}</p>
      </AccountForm>
    </div>
  </main>
</template>
