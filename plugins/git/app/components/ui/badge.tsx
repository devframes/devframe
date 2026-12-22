import type * as React from 'react'
import type { BadgeVariant } from '../../lib/design'
import { badge as badgeClass } from '../../lib/design'
import { cn } from '../../lib/utils'

function Badge({
  className,
  variant = 'secondary',
  ...props
}: React.ComponentProps<'span'> & {
  variant?: BadgeVariant
}) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeClass({ variant }), className)}
      {...props}
    />
  )
}

export { Badge }
