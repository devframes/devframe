<script setup lang="ts">
import type { DocksContext } from '@devframes/hub/client'
import { Button } from '@ui-sdk/vue/button'
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { t, tAround } from '../../i18n'
import { useBranding } from '../../state/branding'
import { useRpcConnectionFailure } from '../../utils/useRpcConnectionFailure'
import OtpInput from '../display/OtpInput.vue'
import BrandMark from '../icons/BrandMark.vue'

const props = defineProps<{
  context: DocksContext
}>()

const branding = useBranding()
const findCode = computed(() => tAround('auth.findCode', 'code'))

const CODE_LENGTH = 6

const code = ref('')
const error = ref('')
const hint = ref('')
const verifying = ref(false)
const otp = useTemplateRef<InstanceType<typeof OtpInput>>('otp')

function getErrorMessage(err: Error | null | undefined): string {
  if (!err)
    return ''
  return err.cause instanceof Error
    ? err.cause.message
    : err.message
}

// The transport failed, so no code can be printed and no trust round-trip can
// happen; show that instead of a code form that can never succeed.
const { failed: transportFailed, error: transportError } = useRpcConnectionFailure(props.context)
const requestError = ref<Error | null>(null)
const connectionFailed = computed(() => transportFailed.value || !!requestError.value)
const connectionDetail = computed(() => {
  const err = transportFailed.value
    ? (transportError.value ?? requestError.value)
    : requestError.value
  const message = getErrorMessage(err)
  return message
    ? t('auth.connectionDetail', { message })
    : ''
})

// Ask the server to print its code banner the moment this view is needed;
// the server dedupes per code, so re-opening the view doesn't spam the
// terminal, and an already-authorized page never mounts this view at all.
onMounted(() => {
  if (transportFailed.value)
    return
  props.context.rpc.requestAuthCode().catch((err) => {
    requestError.value = err instanceof Error
      ? err
      : new Error(String(err))
  })
})

async function reissue() {
  if (verifying.value)
    return
  error.value = ''
  hint.value = ''
  try {
    await props.context.rpc.requestAuthCode({ reissue: true })
    hint.value = t('auth.newCode')
    otp.value?.focus()
  }
  catch {
    error.value = t('auth.reissueFailed')
  }
}

// When a failed attempt clears the boxes we don't want that programmatic reset
// to also wipe the error message it just set, so skip the next change once.
let skipErrorClear = false

// Clear the error as soon as the user edits the code again.
watch(code, () => {
  hint.value = ''
  if (skipErrorClear) {
    skipErrorClear = false
    return
  }
  if (error.value)
    error.value = ''
})

async function submit() {
  const value = code.value
  if (value.length < CODE_LENGTH || verifying.value)
    return

  verifying.value = true
  error.value = ''
  try {
    const ok = await props.context.rpc.requestTrustWithCode(value)
    if (!ok) {
      // An expired code needs a re-issue, not a retry. Say so explicitly.
      error.value = props.context.rpc.lastAuthCodeFailure === 'expired'
        ? t('auth.expired')
        : t('auth.mismatch')
      skipErrorClear = true
      code.value = ''
      otp.value?.focus()
    }
    // On success the dock reacts to the trust event and swaps this view out.
  }
  catch {
    error.value = t('auth.failed')
  }
  finally {
    verifying.value = false
  }
}
</script>

<template>
  <div class="w-full h-full flex items-center justify-center p8 color-base overflow-auto">
    <div class="w-full max-w-108 flex flex-col items-center text-center">
      <div class="relative flex items-center justify-center">
        <div class="absolute w-24 h-24 rounded-full bg-primary-500/20 blur-2xl" aria-hidden="true" />
        <BrandMark class="relative w-16 h-16" />
      </div>

      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('auth.title', { productName: branding.productName }) }}
      </h1>
      <p class="mt2 text-sm op-fade leading-relaxed max-w-92">
        {{ t('auth.intro', { productName: branding.productName }) }}
      </p>

      <!-- Connection failure -->
      <div
        v-if="connectionFailed"
        class="mt6 w-full rounded-lg border border-base bg-base/60 shadow-sm p6 flex flex-col items-center gap-2"
        role="alert"
      >
        <div class="i-ph-warning-fill text-amber text-2xl" aria-hidden="true" />
        <p class="text-sm font-medium">
          {{ t('auth.connectionTitle') }}
        </p>
        <p class="text-sm op-fade leading-relaxed">
          {{ t('auth.connectionBody') }}
        </p>
        <p v-if="connectionDetail" class="text-xs op-mute font-mono break-all">
          {{ connectionDetail }}
        </p>
      </div>

      <div v-else class="mt6 w-full rounded-lg border border-base bg-base/60 shadow-sm p6 flex flex-col items-center gap-4">
        <div class="flex flex-col items-center gap-1">
          <p class="text-sm op-fade">
            {{ findCode[0] }}<span class="font-mono text-primary-600 dark:text-primary-300">{{ t('auth.sixDigitCode') }}</span>{{ findCode[1] }}
          </p>
        </div>

        <form class="flex flex-col items-center gap-4 w-full" autocomplete="off" @submit.prevent="submit">
          <OtpInput
            ref="otp"
            v-model="code"
            :length="CODE_LENGTH"
            :invalid="!!error"
            :disabled="verifying"
            :label="t('auth.otpLabel')"
            @complete="submit"
          />

          <Button
            type="submit"
            class="btn-primary w-full justify-center text-base py-2! cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[disabled]:pointer-events-none data-[disabled]:op40 data-[disabled]:saturate-0"
            :disabled="verifying || code.length < CODE_LENGTH"
            :aria-busy="verifying || undefined"
          >
            <span
              :class="verifying ? 'i-ph-spinner-gap-duotone animate-spin' : 'i-ph-shield-check-duotone'"
              class="w-4 h-4 shrink-0"
              aria-hidden="true"
            />
            {{ verifying ? t('auth.authorizing') : t('auth.authorize') }}
          </Button>

          <p
            v-if="error || verifying || hint"
            class="text-sm min-h-5 transition-colors"
            :class="error ? 'text-red-500' : 'op-mute'"
            role="alert"
            aria-live="assertive"
          >
            <template v-if="error">
              {{ error }}
            </template>
            <template v-else-if="verifying">
              {{ t('auth.authorizing') }}
            </template>
            <template v-else>
              {{ hint }}
            </template>
          </p>
        </form>

        <Button
          type="button"
          class="btn-action text-xs cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[disabled]:pointer-events-none data-[disabled]:op40"
          :disabled="verifying"
          @click="reissue"
        >
          <span class="i-ph-arrow-clockwise-duotone w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {{ t('auth.reissue') }}
        </Button>
      </div>

      <p v-if="!connectionFailed" class="mt4 text-xs op-mute max-w-92 leading-relaxed">
        {{ t('auth.magicLink') }}
      </p>
    </div>
  </div>
</template>
