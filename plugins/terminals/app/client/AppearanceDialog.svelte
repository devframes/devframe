<script lang="ts">
  import type { TerminalAppearance } from './appearance'
  import { DEFAULT_APPEARANCE, isFontSize, MAX_FONT_SIZE, MIN_FONT_SIZE } from './appearance'
  import { button, input, modalCard } from './design'

  const { appearance, onApply } = $props<{
    appearance: TerminalAppearance
    onApply: (next: TerminalAppearance) => void
  }>()

  type LocalFontWindow = Window & { queryLocalFonts?: () => Promise<{ family: string }[]> }

  const fontWindow = typeof window !== 'undefined' && window.isSecureContext
    ? window as LocalFontWindow
    : undefined

  let dialog: HTMLDialogElement
  let draftFamily = $state(DEFAULT_APPEARANCE.fontFamily)
  let draftSize = $state<number | undefined>(DEFAULT_APPEARANCE.fontSize)
  let installedFonts = $state<string[]>([])
  let loadingFonts = $state(false)
  let fontMessage = $state('')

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

  async function browseFonts(): Promise<void> {
    if (!fontWindow?.queryLocalFonts)
      return

    loadingFonts = true
    fontMessage = ''
    try {
      const fonts = await fontWindow.queryLocalFonts()
      const names = fonts.map(font => font.family.trim()).filter(Boolean)
      installedFonts = Array.from(new Set(names)).sort((a, b) => a.localeCompare(b))
      if (!installedFonts.length)
        fontMessage = 'No installed fonts found. Enter a font family instead.'
    }
    catch {
      installedFonts = []
      fontMessage = 'Could not list installed fonts. Enter a font family instead.'
    }
    finally {
      loadingFonts = false
    }
  }
</script>

<button
  type="button"
  class={button({ variant: 'outline', size: 'sm', class: 'shrink-0' })}
  aria-label="Terminal appearance"
  aria-haspopup="dialog"
  title="Terminal appearance"
  onclick={open}
>
  Appearance
</button>

<dialog
  bind:this={dialog}
  aria-label="Terminal appearance"
  class="m-auto w-full max-w-sm border-0 bg-transparent p-3 color-base backdrop:backdrop-blur-sm"
>
  <form class={modalCard()} onsubmit={apply}>
    <h2 class="text-sm font-semibold">Terminal appearance</h2>

    <label class="flex flex-col gap-1 text-sm">
      Font family
      <input
        class={input('font-mono')}
        bind:value={draftFamily}
        placeholder="System monospace"
        autocomplete="off"
        spellcheck={false}
      />
    </label>

    {#if typeof fontWindow?.queryLocalFonts === 'function'}
      <div class="flex flex-col items-start gap-2">
        <button type="button" class={button({ variant: 'outline', size: 'sm' })} disabled={loadingFonts} onclick={browseFonts}>
          Browse installed fonts
        </button>
        {#if installedFonts.length}
          <label class="w-full flex flex-col gap-1 text-sm">
            Installed fonts
            <select
              class={input()}
              value={installedFonts.includes(draftFamily) ? draftFamily : ''}
              onchange={event => (draftFamily = event.currentTarget.value)}
            >
              <option value="" disabled>Choose an installed font</option>
              {#each installedFonts as family (family)}
                <option value={family}>{family}</option>
              {/each}
            </select>
          </label>
        {/if}
        <div class="empty:hidden text-sm color-muted" role="status">{loadingFonts ? 'Loading installed fonts…' : fontMessage}</div>
      </div>
    {/if}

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
