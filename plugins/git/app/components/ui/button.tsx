'use client'

import type * as React from 'react'
import type {
  ButtonSize,
  ButtonVariant,
  IconButtonSize,
  IconButtonVariant,
} from '../../lib/design'
import { Button as UiButton } from '@ui-sdk/react/button'
import { button as buttonClass, iconButton as iconButtonClass } from '../../lib/design'
import { cn } from '../../lib/utils'

function Button({
  className,
  variant = 'primary',
  size = 'md',
  ...props
}: React.ComponentProps<typeof UiButton> & {
  variant?: ButtonVariant
  size?: ButtonSize
}) {
  return (
    <UiButton
      className={cn(buttonClass({ variant, size }), className)}
      {...props}
    />
  )
}

function IconButton({
  className,
  variant = 'outline',
  size = 'md',
  ...props
}: React.ComponentProps<typeof UiButton> & {
  variant?: IconButtonVariant
  size?: IconButtonSize
}) {
  return (
    <UiButton
      className={cn(iconButtonClass({ variant, size }), className)}
      {...props}
    />
  )
}

export { Button, IconButton }
