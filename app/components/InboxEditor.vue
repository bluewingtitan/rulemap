<script setup lang="ts">
import type { Inbox } from "#shared/inbox";

const props = defineProps<{ inbox: Inbox | null }>();
const emit = defineEmits(["cancel", "saved"]);
const form = reactive({
  name: "", host: "", port: 993, security: "tls", username: "",
  ...props.inbox, password: "",
});
const needsPassword = computed(() => !props.inbox ||
  props.inbox.host !== form.host.trim().toLowerCase() ||
  props.inbox.port !== form.port || props.inbox.security !== form.security);

async function save() {
  if (props.inbox)
    await $fetch("/api/inboxes/" + props.inbox.id, { method: "PUT", body: form });
  else
    await $fetch("/api/inboxes", { method: "POST", body: form });
  form.password = "";
  emit("saved");
}
</script>

<template>
  <AccountForm :on-save="save" :label="inbox ? 'Save changes' : 'Add inbox'">
    <div class="flex items-center justify-between">
      <h2 class="card-title">{{ inbox ? "Edit inbox" : "New inbox" }}</h2>
      <button type="button" class="btn btn-ghost btn-sm" @click="emit('cancel')">Cancel</button>
    </div>
    <label class="grid gap-2">Inbox name
      <input v-model.trim="form.name" required maxlength="255" class="input w-full" placeholder="Work">
    </label>
    <label class="grid gap-2">IMAP server
      <input v-model.trim="form.host" required maxlength="253" class="input w-full" placeholder="imap.example.com" autocapitalize="none">
    </label>
    <div class="grid grid-cols-[1fr_7rem] gap-3">
      <label class="grid gap-2">Security
        <select v-model="form.security" class="select w-full" @change="form.port = form.security === 'tls' ? 993 : 143">
          <option value="tls">TLS</option>
          <option value="starttls">STARTTLS</option>
        </select>
      </label>
      <label class="grid gap-2">Port
        <input v-model.number="form.port" type="number" min="1" max="65535" required class="input w-full">
      </label>
    </div>
    <label class="grid gap-2">IMAP username
      <input v-model.trim="form.username" required maxlength="255" class="input w-full" autocomplete="off" autocapitalize="none">
    </label>
    <label class="grid gap-2">IMAP password
      <input v-model="form.password" type="password" :required="needsPassword" maxlength="1024" class="input w-full" autocomplete="new-password">
      <span class="text-xs opacity-70">{{ !needsPassword ? "Leave blank to keep the saved password." :
        inbox ? "Re-enter the password for the new server settings." : "Use an app password if your provider requires one." }}</span>
    </label>
  </AccountForm>
</template>
