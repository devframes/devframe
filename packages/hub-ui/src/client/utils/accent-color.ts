import type { CSSProperties } from 'vue'

/** Override `--devframe-primary` on a group container so its subtree inherits the accent color. */
export function accentVarStyle(color: string | undefined): CSSProperties | undefined {
  return color
    ? ({ '--devframe-primary': color } as CSSProperties)
    : undefined
}
