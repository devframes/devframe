<script lang="ts">
  import type { TerminalAppearance } from './appearance'
  import { DEFAULT_APPEARANCE, isFontSize, MAX_FONT_SIZE, MIN_FONT_SIZE } from './appearance'
  import { button, iconButton, input, modalCard } from './design'

  const { appearance, onApply } = $props<{
    appearance: TerminalAppearance
    onApply: (next: TerminalAppearance) => void
  }>()

  let dialog: HTMLDialogElement
  let draftFamily = $state(DEFAULT_APPEARANCE.fontFamily)
  let draftSize = $state<number | undefined>(DEFAULT_APPEARANCE.fontSize)

  function open(): void {
    draftFamily = appearance.fontFamily
    draftSize = appearance.fontSize
    dialog.showModal()
  }

  function reset(): void {
    draftFamily = DEFAULT_APPEARANCE.fontFamily
    draftSize = DEFAULT_APPEARANCE.fontSize
  }

  function apply(event: SubmitEvent): void {
    event.preventDefault()
    if (!isFontSize(draftSize))
      return

    onApply({ fontFamily: draftFamily.trim(), fontSize: draftSize })
    dialog.close()
  }

  function onDialogClick(event: MouseEvent): void {
    if (event.target === dialog)
      dialog.close()
  }
</script>

<button
  type="button"
  class={iconButton({ variant: 'ghost', size: 'sm', class: 'shrink-0' })}
  aria-label="Terminal appearance"
  aria-haspopup="dialog"
  title="Terminal appearance"
  onclick={open}
>
  <div class="i-ph-text-aa-duotone"></div>
</button>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-label="Terminal appearance"
  class="m-auto w-full max-w-sm border-0 bg-transparent p-4 color-base backdrop:bg-black/40 backdrop:backdrop-blur-sm"
  onclick={onDialogClick}
>
  <form class={modalCard()} onsubmit={apply}>
    <h2 class="text-sm font-semibold">Terminal appearance</h2>

    <label class="flex flex-col gap-1 text-sm">
      Font family
      <input
        class={input('font-mono')}
        bind:value={draftFamily}
        placeholder="JetBrains Mono, Symbols Nerd Font"
        autocomplete="off"
        spellcheck={false}
      />
      <span class="text-xs color-muted">Leave empty for the default stack. Separate fallback fonts with commas.</span>
    </label>

    <label class="flex flex-col gap-1 text-sm">
      Font size (px)
      <input
        class={input('font-mono tabular-nums')}
        type="number"
        min={MIN_FONT_SIZE}
        max={MAX_FONT_SIZE}
        step="1"
        required
        bind:value={draftSize}
      />
    </label>

    <div class="flex flex-wrap justify-between gap-2">
      <button type="button" class={button({ variant: 'link', size: 'sm' })} onclick={reset}>Reset to defaults</button>
      <div class="flex gap-2">
        <button type="button" class={button({ variant: 'outline', size: 'sm' })} onclick={() => dialog.close()}>Cancel</button>
        <button type="submit" class={button({ variant: 'primary', size: 'sm' })}>Apply</button>
      </div>
    </div>
  </form>
</dialog>
