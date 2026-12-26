<script setup lang="ts">
import type { ChangeDetails } from '@ui-sdk/core'
import type { DialogOpenChangeReason } from '@ui-sdk/vue/dialog'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/vue/dialog'
import { t } from '../../i18n'
import { ConfirmPromise } from '../../state/confirm'

function onOpenChange(
  resolve: (value: boolean) => void,
  open: boolean,
  details: ChangeDetails<DialogOpenChangeReason> & { returnValue?: string },
) {
  if (!open)
    resolve(details.returnValue === 'confirm')
}
</script>

<template>
  <ConfirmPromise v-slot="{ resolve, args: [options] }">
    <Dialog
      default-open
      modal="trap-focus"
      @open-change="(open, details) => onOpenChange(resolve, open, details)"
    >
      <DialogBackdrop
        class="devframes-confirm fixed inset-0 z-dock-confirm bg-black/30 dark:bg-black/45 backdrop-blur-1 transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0"
      />
      <DialogContent
        initial-focus="[data-confirm-action]"
        :aria-label="options.title ? undefined : options.message"
        class="devframes-confirm fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-dock-confirm w-[calc(100vw-2rem)] max-w-96 bg-base color-base border border-base rounded-lg shadow-xl p-5 outline-none transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95"
      >
        <DialogTitle v-if="options.title" class="text-sm font-medium leading-5">
          {{ options.title }}
        </DialogTitle>
        <DialogDescription
          class="text-xs op60 leading-5"
          :class="options.title ? 'mt-1.5' : ''"
        >
          {{ options.message }}
        </DialogDescription>

        <div class="flex items-center justify-end gap-2 mt-6">
          <DialogClose class="inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1 text-sm op75 hover:op100 hover:bg-active transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40">
            {{ options.cancelText ?? t('common.cancel') }}
          </DialogClose>
          <DialogClose
            value="confirm"
            data-confirm-action
            :data-agent-confirm="options.message"
            class="btn-primary text-sm px-2.5! py-1! cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          >
            {{ options.confirmText ?? t('common.ok') }}
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  </ConfirmPromise>
</template>
