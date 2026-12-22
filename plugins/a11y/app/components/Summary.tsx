import type { Impact } from '../../src/shared/protocol.ts'
import { For } from 'solid-js'
import { IMPACT_COLOR, IMPACT_LABEL } from '../lib/impact.ts'
import '@ui-sdk/web/toggle'

interface SummaryProps {
  counts: Record<Impact, number>
  active: Impact | null
  onToggle: (impact: Impact) => void
  onHover?: (impact: Impact | null) => void
}

const IMPACTS: Impact[] = [
  'critical',
  'serious',
  'moderate',
  'minor',
]

export function Summary(props: SummaryProps) {
  return (
    <ui-toggle-group
      aria-label="Filter by severity"
      class="grid grid-cols-4 gap-1.5"
      prop:value={props.active
        ? [props.active]
        : []}
      on:valuechange={(e) => {
        const nextList = Array.isArray(e.detail.value)
          ? e.detail.value
          : []
        const next = (nextList[0] as Impact | undefined) ?? null
        if (next)
          props.onToggle(next)
        else if (props.active)
          props.onToggle(props.active)
      }}
    >
      <For each={IMPACTS}>
        {(impact) => {
          const count = () => props.counts[impact]
          return (
            <ui-toggle value={impact}>
              <button
                type="button"
                class="flex items-baseline gap-1.5 px-3 py-2 text-left bg-secondary border border-base border-l-3 border-l-[color:var(--impact)] cursor-pointer transition hover:bg-active outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[pressed]:bg-[color-mix(in_srgb,var(--impact)_16%,transparent)]! data-[pressed]:border-[color:var(--impact)]!"
                classList={{
                  'color-[var(--impact)]': count() > 0,
                  'color-muted': count() === 0,
                }}
                style={{ '--impact': IMPACT_COLOR[impact] }}
                aria-label={`Filter ${IMPACT_LABEL[impact]} issues (${count()})`}
                onMouseEnter={() => props.onHover?.(impact)}
                onMouseLeave={() => props.onHover?.(null)}
                onFocus={() => props.onHover?.(impact)}
                onBlur={() => props.onHover?.(null)}
              >
                <span class="text-lg font-bold tabular-nums leading-none">
                  {count()}
                </span>
                <span class="text-xs font-semibold tracking-wide uppercase">
                  {IMPACT_LABEL[impact]}
                </span>
              </button>
            </ui-toggle>
          )
        }}
      </For>
    </ui-toggle-group>
  )
}
