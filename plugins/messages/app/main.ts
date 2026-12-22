/// <reference types="vite/client" />

import type { MessagesHandle } from './client/index'
import { applyPanelBranding } from '../../../design/panel-theme'
import { mountMessages } from './client/index'
import '../../../design/primary-ramp.css'

const mq = window.matchMedia('(prefers-color-scheme: dark)')
function applyScheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('light', !dark)
}
applyScheme(mq.matches)
mq.addEventListener('change', e => applyScheme(e.matches))

const app = document.getElementById('app')
if (!app)
  throw new Error('#app mount node missing from index.html')

let handle: MessagesHandle | undefined
let disposed = false

mountMessages(app)
  .then((mounted) => {
    if (disposed) {
      mounted.dispose()
      return
    }
    handle = mounted
  })
  .catch((error) => {
    app.textContent = `Failed to connect: ${error instanceof Error
      ? error.message
      : String(error)}`
  })

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(() => {
  disposed = true
  handle?.dispose()
  stopPanelTheme()
})
