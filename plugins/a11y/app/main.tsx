/// <reference types="vite/client" />

/* @refresh reload */

import { createAgent, registerTools } from '@ui-sdk/web/agent'
import { render } from 'solid-js/web'
import { applyPanelBranding } from '../../../design/panel-theme'
import { App } from './app.tsx'
import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './styles.css'
import '../../../design/primary-ramp.css'

const mq = window.matchMedia('(prefers-color-scheme: dark)')
function applyScheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('light', !dark)
}
applyScheme(mq.matches)
mq.addEventListener('change', e => applyScheme(e.matches))

const agent = typeof document !== 'undefined'
  ? createAgent({
      allow: step => !step.confirm,
    })
  : null
const unregisterTools = agent
  ? registerTools(agent, {
      allow: () => true,
    })
  : undefined

const root = document.getElementById('app')
if (!root)
  throw new Error('#app mount node missing from index.html')

const disposeApp = render(() => <App />, root)

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(() => {
  unregisterTools?.()
  disposeApp()
  stopPanelTheme()
})
