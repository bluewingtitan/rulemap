<script setup lang="ts">
import { FetchError } from "ofetch";

const props = defineProps<{ onSave: () => Promise<void>; label: string }>();
const { account } = useAccount();
const busy = ref(false);
const error = ref("");

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    await props.onSave();
  } catch (e) {
    if (e instanceof FetchError && e.status === 401 && account.value.user)
      await navigateTo("/login");
    else
      error.value = e instanceof FetchError && e.data?.message
        ? e.data.message : "Request failed. Please try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="card card-body gap-5 bg-base-100 shadow-sm" @submit.prevent="submit">
    <slot />
    <p v-if="error" role="alert" class="alert alert-error alert-soft">{{ error }}</p>
    <button class="btn btn-primary" :disabled="busy">{{ label }}</button>
  </form>
</template>
