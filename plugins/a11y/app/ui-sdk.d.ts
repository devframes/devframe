import type { ButtonEvents } from '@ui-sdk/web/events'
import type { JSX as SolidJSX } from 'solid-js'
import '@ui-sdk/web/events'

type UiElementTag = Extract<keyof HTMLElementTagNameMap, `ui-${string}`>

type UiElementProps<T extends HTMLElement> = SolidJSX.HTMLAttributes<T> & {
  [K in keyof T as K extends keyof HTMLElement ? never : `prop:${string & K}`]?: T[K]
} & {
  value?: string
}

type UiIntrinsicElements = {
  [K in UiElementTag]: UiElementProps<HTMLElementTagNameMap[K]>
}

declare module 'solid-js' {
  namespace JSX {
    interface CustomEvents {
      action: ButtonEvents['action']
      valuechange: CustomEvent<{ value: unknown, reason: string, source: string, event?: Event }>
      openchange: CustomEvent<{ value: boolean, reason: string, source: string, event?: Event }>
      checkedchange: CustomEvent<{ value: boolean | 'indeterminate', reason: string, source: string, event?: Event }>
      pressedchange: CustomEvent<{ value: boolean, reason: string, source: string, event?: Event }>
    }

    interface IntrinsicElements extends UiIntrinsicElements {}
  }
}
