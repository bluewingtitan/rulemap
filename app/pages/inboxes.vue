<script setup lang="ts">
import { FetchError } from "ofetch";
import type { Inbox } from "#shared/inbox";

useHead({ title: "Inboxes" });
const { account } = useAccount();
const { data: inboxes, refresh, error } = await useFetch("/api/inboxes", {
  key: "inboxes-" + account.value.user!.id,
});
const editing = ref<Inbox | null>();
const deleting = ref<string>();
const busy = ref<string>();
const result = ref<{ id: string; ok: boolean; message: string }>();

async function saved() {
  editing.value = undefined;
  result.value = undefined;
  await refresh();
}

async function run(id: string, remove = false) {
  busy.value = id;
  result.value = undefined;
  const path = "/api/inboxes/" + id;
  try {
    if (remove) {
      await $fetch(path, { method: "DELETE" });
      deleting.value = undefined;
      await refresh();
    } else {
      await $fetch(path + "/test", { method: "POST", body: {} });
      result.value = { id, ok: true, message: "Connection successful" };
    }
  } catch (e) {
    if (e instanceof FetchError && e.status === 401) return navigateTo("/login");
    const message = e instanceof FetchError && e.data?.message || "Request failed. Please try again.";
    result.value = { id, ok: false, message };
  } finally {
    busy.value = undefined;
  }
}
</script>

<template>
  <main class="mx-auto max-w-5xl px-5 py-12 md:py-20">
    <div class="mb-7 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-3xl font-semibold tracking-tight">Inboxes</h1>
        <p class="mt-2 text-base-content/70">Manage your IMAP connections.</p>
      </div>
      <button v-if="editing === undefined" class="btn btn-primary" :disabled="!!busy" @click="editing = null; deleting = undefined">+ Add inbox</button>
    </div>
    <InboxEditor v-if="editing !== undefined" class="mx-auto max-w-lg" :inbox="editing" @cancel="editing = undefined" @saved="saved" />
    <div v-else-if="error" class="alert alert-error" role="alert">
      Could not load inboxes. <button class="btn btn-sm" @click="refresh()">Retry</button>
    </div>
    <div v-else-if="!inboxes?.length" class="rounded-box border border-dashed border-base-content/25 p-12 text-center">
      <h2 class="text-lg font-semibold">No inboxes yet</h2>
      <p class="mt-2 text-sm opacity-70">Add your first inbox, then test the connection.</p>
    </div>
    <ul v-else class="divide-y divide-base-300 rounded-box bg-base-100 shadow-sm">
      <li v-for="item in inboxes" :key="item.id" class="p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="min-w-0 break-all">
            <h2 class="font-semibold text-lg">{{ item.name }}</h2>
            <p class="text-sm">{{ item.username }}</p>
            <p class="mt-1 text-sm text-base-content/70">
              {{ item.host }}:{{ item.port }} <span class="badge badge-sm badge-soft">{{ item.security.toUpperCase() }}</span>
            </p>
          </div>
          <div v-if="deleting === item.id" class="flex flex-wrap items-center gap-2">
            <span class="text-sm">Remove this connection and its password?</span>
            <button class="btn btn-sm" :disabled="!!busy" @click="deleting = undefined">Cancel</button>
            <button class="btn btn-sm btn-error" :disabled="!!busy" @click="run(item.id, true)">Confirm delete</button>
          </div>
          <div v-else class="flex flex-wrap gap-2">
            <button class="btn btn-sm btn-outline" :disabled="!!busy" @click="run(item.id)">
              {{ busy === item.id ? "Testing…" : "Test connection" }}
            </button>
            <button class="btn btn-sm" :disabled="!!busy" @click="editing = item; deleting = undefined">Edit</button>
            <button class="btn btn-sm btn-ghost text-error" :disabled="!!busy" @click="deleting = item.id">Delete</button>
          </div>
        </div>
        <p v-if="result && result.id === item.id" role="status" class="mt-3 text-sm" :class="result.ok ? 'text-success' : 'text-error'">{{ result.message }}</p>
      </li>
    </ul>
  </main>
</template>
