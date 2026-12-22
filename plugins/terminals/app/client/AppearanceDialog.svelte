<script lang="ts">
  import type { TerminalAppearance } from './appearance'
  import { Button } from '@ui-sdk/svelte/button'
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogTitle,
    DialogTrigger,
  } from '@ui-sdk/svelte/dialog'
  import { Field, FieldDescription, FieldLabel } from '@ui-sdk/svelte/field'
  import { Input } from '@ui-sdk/svelte/input'
  import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/svelte/tooltip'
  import { DEFAULT_APPEARANCE, isFontSize, MAX_FONT_SIZE, MIN_FONT_SIZE } from './appearance'
  import { button, iconButton, input, modalBackdrop, modalCard, tooltip } from './design'

  interface Props {
    appearance: TerminalAppearance
    onApply: (next: TerminalAppearance) => void
  }

  const { appearance, onApply }: Props = $props()

  let open = $state(false)
  let draftFamily = $state(DEFAULT_APPEARANCE.fontFamily)
  let draftSize = $state(String(DEFAULT_APPEARANCE.fontSize))

  function handleOpenChange(nextOpen: boolean): void {
    if (nextOpen) {
      draftFamily = appearance.fontFamily
      draftSize = String(appearance.fontSize)
    }
  }

  function reset(): void {
    draftFamily = DEFAULT_APPEARANCE.fontFamily
    draftSize = String(DEFAULT_APPEARANCE.fontSize)
  }

  function apply(event: SubmitEvent): void {
    event.preventDefault()
    const parsedSize = Number(draftSize)
    if (!draftSize.trim() || !isFontSize(parsedSize))
      return

    onApply({ fontFamily: draftFamily.trim(), fontSize: parsedSize })
    open = false
  }
</script>

<Dialog bind:open onOpenChange={handleOpenChange}>
  <Tooltip>
    <TooltipTrigger>
      {#snippet render({ props: triggerProps })}
        <DialogTrigger
          {...triggerProps}
          class={iconButton({ variant: 'ghost', size: 'sm', class: 'shrink-0' })}
          aria-label="Terminal appearance"
        >
          <span class="i-ph-text-aa-duotone" aria-hidden="true"></span>
        </DialogTrigger>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent class={tooltip()}>Terminal appearance</TooltipContent>
  </Tooltip>

  <DialogBackdrop class={modalBackdrop()} />
  <DialogContent class={modalCard('fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2')}>
    <form class="flex flex-col gap-3" onsubmit={apply}>
      <DialogTitle class="text-sm font-semibold color-base">Terminal appearance</DialogTitle>

      <Field class="flex flex-col gap-1">
        <FieldLabel class="text-sm color-base">Font family</FieldLabel>
        <Input
          class={input('font-mono')}
          bind:value={draftFamily}
          placeholder="JetBrains Mono, Symbols Nerd Font"
          autocomplete="off"
          spellcheck={false}
        />
        <FieldDescription class="text-xs color-muted">
          Leave empty for the default stack. Separate fallback fonts with commas.
        </FieldDescription>
      </Field>

      <Field class="flex flex-col gap-1">
        <FieldLabel class="text-sm color-base">Font size (px)</FieldLabel>
        <Input
          class={input('font-mono tabular-nums')}
          type="number"
          min={MIN_FONT_SIZE}
          max={MAX_FONT_SIZE}
          step="1"
          required
          bind:value={draftSize}
        />
      </Field>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button class={button({ variant: 'link', size: 'sm' })} onclick={reset}>Reset to defaults</Button>
        <div class="flex gap-2">
          <DialogClose class={button({ variant: 'outline', size: 'sm' })}>Cancel</DialogClose>
          <Button type="submit" class={button({ variant: 'primary', size: 'sm' })}>Apply</Button>
        </div>
      </div>
    </form>
  </DialogContent>
</Dialog>
