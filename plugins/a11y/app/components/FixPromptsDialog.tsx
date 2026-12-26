import type { SelectedItem } from '../lib/fix-prompt.ts'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { button, modalBackdrop } from '../design'
import { buildFixPrompt } from '../lib/fix-prompt.ts'
import '@ui-sdk/web/button'
import '@ui-sdk/web/dialog'
import '@ui-sdk/web/textarea'

export type { SelectedItem } from '../lib/fix-prompt.ts'

interface FixPromptsDialogProps {
  items: SelectedItem[]
  onClose: () => void
}

export function FixPromptsDialog(props: FixPromptsDialogProps) {
  const prompt = createMemo(() => buildFixPrompt(props.items))
  const ruleCount = () => props.items.length
  const [copied, setCopied] = createSignal(false)

  function copy() {
    void navigator.clipboard?.writeText(prompt()).then(() => {
      setCopied(true)
      setTimeout(setCopied, 1500, false)
    })
  }

  return (
    <ui-dialog
      prop:open={true}
      on:openchange={(e) => {
        if (!e.detail.value)
          props.onClose()
      }}
    >
      <ui-dialog-backdrop
        hidden
        class={modalBackdrop('bg-black/55')}
      />
      <ui-dialog-content
        hidden
        class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-modal-content flex flex-col gap-3 w-[min(680px,calc(100vw-3rem))] max-h-[calc(100vh-3rem)] p-4 bg-secondary border border-base rounded-xl shadow-2xl transition-[opacity,transform] duration-150 data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95"
      >
        <div class="flex items-start gap-2.5">
          <div>
            <ui-dialog-title class="block m-0 text-[15px] font-semibold color-base">Fix prompts</ui-dialog-title>
            <ui-dialog-description class="block mt-0.5 text-xs color-muted">
              {ruleCount()}
              {' '}
              {ruleCount() === 1
                ? 'violation'
                : 'violations'}
              {' '}
              selected. Copy the prompt into your AI assistant.
            </ui-dialog-description>
          </div>
          <ui-dialog-close>
            <button
              type="button"
              class="ml-auto inline-flex p-1.5 rounded color-muted cursor-pointer transition hover:bg-active hover:color-base outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
              aria-label="Close fix prompts dialog"
            >
              <span aria-hidden class="i-ph-x shrink-0" />
            </button>
          </ui-dialog-close>
        </div>

        <ui-textarea prop:value={prompt()}>
          <textarea
            class="flex-1 min-h-60 resize-none w-full p-3 bg-base border border-base rounded-lg font-mono text-[11.5px] leading-relaxed color-base ws-break-spaces overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
            readonly
            aria-label="Generated fix prompt"
            value={prompt()}
          />
        </ui-textarea>

        <div class="flex items-center gap-2.5">
          <span class="min-w-0 truncate text-[11px] color-faint">
            <For each={props.items}>
              {(item, i) => (
                <>
                  <Show when={i() > 0}>{', '}</Show>
                  <code class="font-mono">{item.violation.ruleId}</code>
                </>
              )}
            </For>
          </span>
          <span class="flex-1" />
          <ui-button on:action={copy}>
            <button
              type="button"
              aria-label="Copy fix prompt"
              class={button({ variant: 'primary', size: 'sm' })}
            >
              <span
                aria-hidden
                class={`shrink-0 ${copied()
                  ? 'i-ph-check'
                  : 'i-ph-copy'}`}
              />
              {copied()
                ? 'Copied'
                : 'Copy prompt'}
            </button>
          </ui-button>
        </div>
      </ui-dialog-content>
    </ui-dialog>
  )
}
