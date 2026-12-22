import { createAgent, registerTools } from '@ui-sdk/vue/agent'
import { createApp } from 'vue'
import { applyPanelBranding } from '../../../design/panel-theme'
import App from './app/app.vue'
import '@ui-sdk/core/layer.css'
import 'virtual:uno.css'
import '@antfu/design/styles.css'
import './app/assets/main.css'
import '../../../design/primary-ramp.css'

const agent = createAgent({
  allow: step => !step.confirm,
})
const unregisterTools = typeof document !== 'undefined'
  ? registerTools(agent, {
      allow: step => !step.confirm,
    })
  : () => {}

const media = window.matchMedia('(prefers-color-scheme: dark)')
function applyScheme(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.classList.toggle('light', !dark)
}
applyScheme(media.matches)
media.addEventListener('change', event => applyScheme(event.matches))

createApp(App).mount('#app')

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(() => {
  stopPanelTheme()
  unregisterTools()
})
