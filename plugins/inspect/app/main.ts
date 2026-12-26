/// <reference types="vite/client" />

import { createAgent, registerTools } from '@ui-sdk/vue/agent'
import { createApp } from 'vue'
import { applyPanelBranding } from '../../../design/panel-theme'
import App from './App.vue'
import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './style.css'
import '../../../design/primary-ramp.css'

const mq = window.matchMedia('(prefers-color-scheme: dark)')
function applyScheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('light', !dark)
}
applyScheme(mq.matches)
mq.addEventListener('change', e => applyScheme(e.matches))

const agent = createAgent({
  allow: step => !step.confirm,
})
const unregisterAgentTools = typeof document !== 'undefined'
  ? registerTools(agent, {
      allow: () => true,
    })
  : () => {}
import.meta.hot?.dispose(() => unregisterAgentTools())

createApp(App).mount('#app')

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(stopPanelTheme)
