import '@ui-sdk/web/switch'

interface SwitchProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function Switch(props: SwitchProps) {
  return (
    <label class="inline-flex items-center gap-2 cursor-pointer select-none">
      <ui-switch
        prop:checked={props.checked}
        aria-label={props.label}
        on:checkedchange={e => props.onChange(e.detail.value === true)}
        class="relative inline-flex w-8 h-[18px] shrink-0 items-center rounded-full bg-secondary border border-base transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 data-[checked]:bg-primary-500/40 data-[checked]:border-primary-500"
      >
        <ui-switch-thumb class="block size-3 translate-x-0.5 rounded-full bg-neutral-400 pointer-events-none transition data-[checked]:translate-x-4 data-[checked]:bg-primary-500" />
      </ui-switch>
      <span class="text-xs color-muted">{props.label}</span>
    </label>
  )
}
