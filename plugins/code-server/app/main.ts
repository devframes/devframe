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

const agent = createAgent({
  allow: step => !step.confirm,
})
const unregisterTools = typeof document !== 'undefined'
  ? registerTools(agent, {
      allow: step => !step.confirm,
    })
  : () => {}

// Mirror the OS preference onto <html> so @antfu/design tokens flip on .dark.
const mq = window.matchMedia('(prefers-color-scheme: dark)')
function applyScheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('light', !dark)
}
applyScheme(mq.matches)
mq.addEventListener('change', e => applyScheme(e.matches))

createApp(App).mount('#app')

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(() => {
  stopPanelTheme()
  unregisterTools()
})
