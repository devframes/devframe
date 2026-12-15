'use client'

import type * as React from 'react'
import {
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
  ScrollArea as UiScrollArea,
} from '@ui-sdk/react/scroll-area'
import { cn } from '../../lib/utils'

function ScrollArea({
  className,
  children,
  viewportRef,
  ...props
}: React.ComponentProps<typeof UiScrollArea> & {
  viewportRef?: React.Ref<HTMLDivElement>
}) {
  return (
    <UiScrollArea
      className={cn('relative overflow-hidden', className)}
      {...props}
    >
      <ScrollAreaViewport
        ref={viewportRef}
        className="focus-visible:ring-primary-500/40 size-full rounded-[inherit] outline-none focus-visible:ring-2"
      >
        <ScrollAreaContent>{children}</ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar
        orientation="vertical"
        className="flex w-2 touch-none p-0.5 opacity-0 transition-opacity select-none data-[visible]:opacity-100"
      >
        <ScrollAreaThumb className="bg-[#8882] hover:bg-[#8884] rounded-full" />
      </ScrollAreaScrollbar>
      <ScrollAreaCorner />
    </UiScrollArea>
  )
}

export { ScrollArea }
