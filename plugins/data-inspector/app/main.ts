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
const unregisterAgentTools = typeof document !== 'undefined'
  ? registerTools(agent, {
      allow: () => true,
    })
  : () => {}

createApp(App).mount('#app')

const stopPanelTheme = applyPanelBranding()
import.meta.hot?.dispose(() => {
  unregisterAgentTools()
  stopPanelTheme()
})
