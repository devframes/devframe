<script setup lang="ts">
import {
  createOTPInputController,
  OTPInput,
  OTPInputGroup,
  OTPInputSlot,
} from '@ui-sdk/vue/otp-input'
import { nextTick } from 'vue'
import { t } from '../../i18n'

const props = withDefaults(defineProps<{
  /** The current code (controlled). */
  modelValue: string
  /** Number of digits. */
  length?: number
  disabled?: boolean
  /** Error state that paints the boxes red and shakes them. */
  invalid?: boolean
  /** Focus the input on mount. */
  autofocus?: boolean
  /** Accessible label for the code input. */
  label?: string
}>(), {
  length: 6,
  disabled: false,
  invalid: false,
  autofocus: true,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  /** Emitted once every slot is filled. */
  (e: 'complete', value: string): void
}>()

const otpController = createOTPInputController()

function onValueChange(value: string): void {
  if (value !== props.modelValue)
    emit('update:modelValue', value)
}

defineExpose({
  focus() {
    // Callers can clear the model or re-enable the input right before calling
    // `focus()`, so wait for the re-render before moving focus.
    nextTick(() => {
      otpController.focus()
    })
  },
})
</script>

<template>
  <OTPInput
    :value="modelValue"
    :max-length="length"
    pattern="digits"
    input-mode="numeric"
    auto-complete="one-time-code"
    :disabled="disabled"
    :autofocus="autofocus"
    :aria-label="label ?? t('auth.otpGroupLabel')"
    :aria-invalid="invalid || undefined"
    :controller="otpController"
    class="inline-flex justify-center"
    :class="invalid ? 'devframes-shake' : ''"
    @value-change="onValueChange"
    @value-commit="value => emit('complete', value)"
  >
    <OTPInputGroup class="flex items-center justify-center gap-2 sm:gap-2.5">
      <OTPInputSlot
        v-for="i in length"
        :key="i - 1"
        v-slot="{ state }"
        :index="i - 1"
        class="relative flex items-center justify-center w-11 h-14 text-2xl font-mono tabular-nums font-medium rounded-xl border bg-base color-base transition-all duration-150 select-none data-[filled]:border-primary-400/60 dark:data-[filled]:border-primary-400/50 data-[active]:border-primary-500 data-[active]:ring-3 data-[active]:ring-primary-500/25 data-[disabled]:op40 data-[disabled]:pointer-events-none"
        :class="invalid ? 'border-red-500/70 text-red-500' : 'border-base'"
      >
        <span v-if="state.char">{{ state.char }}</span>
        <span
          v-else-if="state.hasFakeCaret"
          aria-hidden="true"
          class="devframes-otp-caret w-0.5 h-6 bg-primary-500 rounded-full"
        />
      </OTPInputSlot>
    </OTPInputGroup>
  </OTPInput>
</template>
