/// <reference types="vite/client" />

import { applyPanelBranding } from '../../../design/panel-theme'
import { mountTerminals } from './client/index'
import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './client/styles.css'
import '../../../design/primary-ramp.css'

const app = document.getElementById('app')
if (!app)
  throw new Error('#app mount node missing from index.html')

let handle: Awaited<ReturnType<typeof mountTerminals>> | undefined
let disposed = false

mountTerminals(app).then((mounted) => {
  if (disposed) {
    mounted.dispose()
    return
  }
  handle = mounted
}).catch((error) => {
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
