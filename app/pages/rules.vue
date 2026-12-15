<script setup lang="ts">
import type { Inbox } from "#shared/inbox";
import { FetchError } from "ofetch";
import type { Rule } from "#shared/rules";

useHead({ title: "Rules" });
const { account } = useAccount();
const user = account.value.user!.id;
const { data: rules, error, refresh } = await useFetch<Rule[]>("/api/rules", { key: "rules-" + user });
const { data: inboxes, error: inboxError } = await useFetch<Inbox[]>("/api/inboxes", { key: "inboxes-" + user });
const editing = ref<Rule | null>();
const deleting = ref("");
const busy = ref(false);
const failure = ref("");

async function update(rule: Rule, remove = false) {
  busy.value = true;
  failure.value = "";
  try {
    const path = "/api/rules/" + rule.id;
    if (remove) await $fetch(path, { method: "DELETE" });
    else if (rule.id) await $fetch(path, { method: "PUT", body: rule });
    else await $fetch("/api/rules", { method: "POST", body: rule });
    editing.value = undefined;
    deleting.value = "";
    await refresh();
  } catch (e) {
    if (e instanceof FetchError && e.status === 401) return navigateTo("/login");
    failure.value = e instanceof FetchError && e.data?.message || "Could not update rule.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="mx-auto px-5 py-10" :class="editing === undefined ? 'max-w-5xl' : 'max-w-screen-2xl'">
    <p v-if="error || inboxError" class="alert alert-error">Could not load rules and inboxes.</p>
    <template v-else-if="editing === undefined">
      <div class="flex flex-wrap items-center justify-between gap-4 mb-7">
        <div>
          <h1 class="text-3xl font-semibold tracking-tight">Rules</h1>
          <p class="mt-2 text-base-content/70">Active rules run from top to bottom on new mail.</p>
        </div>
        <button v-if="inboxes?.length" class="btn btn-primary" :disabled="busy" @click="editing = null; failure = ''; deleting = ''">+ New rule</button>
      </div>
      <div v-if="!inboxes?.length" class="alert">Connect an inbox to create rules. <NuxtLink class="link" to="/inboxes">Manage inboxes</NuxtLink></div>
      <div v-else-if="!rules?.length" class="rounded-box border border-dashed border-base-content/25 p-12 text-center">
        <h2 class="text-lg font-semibold">No rules yet</h2>
        <p class="mt-2 text-sm opacity-70">Start with a filter, then choose what happens to matching mail.</p>
      </div>
      <ol v-else class="divide-y divide-base-300 rounded-box bg-base-100 shadow-sm">
        <li v-for="(rule, i) in rules" :key="rule.id" class="flex flex-wrap items-center gap-4 p-5">
          <span class="font-mono text-sm opacity-60">{{ i + 1 }}</span>
          <div class="mr-auto min-w-0 break-words">
            <h2 class="font-semibold">{{ rule.name }}</h2>
            <p class="text-sm opacity-70">{{ inboxes.filter(item => rule.inboxIds.includes(item.id)).map(item => item.name).join(", ") }}</p>
          </div>
          <template v-if="deleting === rule.id">
            <button class="btn btn-sm" :disabled="busy" @click="deleting = ''">Cancel</button>
            <button class="btn btn-sm btn-error" :disabled="busy" @click="update(rule, true)">Confirm delete</button>
          </template>
          <template v-else>
            <label class="flex items-center gap-2 text-sm">
              <input type="checkbox" class="toggle toggle-sm toggle-success" :checked="rule.active" :disabled="busy"
                @change="update({ ...rule, active: !rule.active })">
              {{ rule.active ? "Active" : "Paused" }}
            </label>
            <button class="btn btn-sm" :disabled="busy" @click="editing = rule; failure = ''; deleting = ''">Edit</button>
            <button class="btn btn-sm btn-ghost text-error" :disabled="busy" @click="deleting = rule.id">Delete</button>
          </template>
        </li>
      </ol>
    </template>
    <RuleEditor v-else :rule="editing" :inboxes="inboxes ?? []" :busy="busy" @save="update" @cancel="editing = undefined; failure = ''" />
    <p v-if="failure" class="alert alert-error mt-4" role="alert">{{ failure }}</p>
  </main>
</template>
