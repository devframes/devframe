'use client'

import type { DevframeConnectionStatus } from 'devframe/client'
import { connectionBody, connectionDetail, connectionGlyph, connectionPanel, connectionState, connectionTitle } from '../lib/design'
import { Button } from './ui/button'
import { Icon } from './ui/icon'

export function ConnectionState({ status, error }: { status: DevframeConnectionStatus, error?: string | null }) {
  const copy = connectionState(status)
  if (!copy)
    return null
  return (
    <div className={connectionPanel('h-svh w-full')}>
      <Icon name={copy.icon} className={connectionGlyph(copy.spin)} />
      <div className="flex flex-col gap-1">
        <p className={connectionTitle()}>{copy.title}</p>
        <p className={connectionBody()}>{copy.body}</p>
        {error && status === 'error' && (
          <p className={connectionDetail()}>{error}</p>
        )}
      </div>
      {copy.reloadable && (
        <Button variant="primary" size="sm" onClick={() => location.reload()}>
          <Icon name="i-ph-arrow-clockwise" className="size-4" />
          Reload
        </Button>
      )}
    </div>
  )
}
