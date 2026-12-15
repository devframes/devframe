import type { DockSessionStorage } from '@devframes/hub/client'
import { getDevframeRpcClient, setDevframeClientContext } from '@devframes/hub/client'
import { createAgent, registerTools } from '@ui-sdk/vue/agent'
import { useSessionStorage } from '@vueuse/core'
import { watchEffect } from 'vue'
import { acquireDocumentAgentTools } from '../../../../../design/agent-tools'
import { applyDocumentHead, applyPrimaryColor, setBranding, useBrandingBackground } from '../state/branding'
import { isDark } from '../state/color-mode'
import { DEFAULT_DOCK_SESSION_STORE } from '../state/docks'
import { setupLocale } from '../state/locale'
import { applyViewerBackground } from './viewer-background'

// Standalone owns the page, so register the ui-sdk agent bridge and WebMCP
// tools before mounting (embedded mode skips this to avoid colliding with a
// host app's own `document.modelContext`).
const agent = createAgent({
  allow: step => !step.confirm,
})
const releaseTools = acquireDocumentAgentTools(() => registerTools(agent, {
  allow: () => true,
}))
import.meta.hot?.dispose(() => {
  releaseTools()
})

// The standalone viewer: a vanilla shell served at the hub base itself
// (`DevframeHubUi.viewer`): resolve the shared connection, build the docks
// context, and hand the whole viewport to the DockStandalone element. The
// shell stays frameworkless on purpose; everything visual lives inside the
// custom element's shadow root.

// The standalone viewer runs in the light DOM, so mirror the color mode onto the
// document element; its background and foreground controls follow the
// Auto/Light/Dark choice, including when branding supplies a custom background.
const brandingBackground = useBrandingBackground(window.self !== window.top
  ? 'iframe'
  : 'standalone')

watchEffect(() => {
  const el = document.documentElement
  el.classList.toggle('dark', isDark.value)
  el.classList.toggle('light', !isDark.value)
  applyViewerBackground(el, brandingBackground.value)
})

async function main(): Promise<void> {
  // Served at the hub base with relative assets: `./__connection.json`
  // resolves against the page URL first, the module URL second. Read
  // import.meta.url through a variable so Vite's build doesn't rewrite the
  // literal `new URL('...', import.meta.url)` asset pattern into a data URL.
  const moduleUrl = import.meta.url
  const rpc = await getDevframeRpcClient({
    baseURL: ['./', new URL('./', moduleUrl).href],
    simpleAuth: false,
  })
  setupLocale(rpc)

  // Resolve branding before mount; the standalone page owns its own head, so
  // apply title/favicon/description here too. Read from
  // `ConnectionMeta.configs.ui.branding`, carried by the connection we just
  // established above.
  const branding = setBranding(rpc.connectionMeta.configs?.ui?.branding || {})
  applyDocumentHead(document, branding)

  // Per-tab session UI state (which dock is open + its route). `sessionStorage`
  // so a reload restores the selection after the auth handshake, per-tab.
  const session = useSessionStorage<DockSessionStorage>(
    'devframes-dock-session',
    DEFAULT_DOCK_SESSION_STORE(),
    { mergeDefaults: true },
  )

  const { createDocksContext } = await import('../state/context')
  const context = await createDocksContext('standalone', rpc, undefined, session)
  setDevframeClientContext(context)

  const { DockStandalone } = await import('../components/DockStandalone')
  const el = new DockStandalone({ context })
  applyPrimaryColor(el, branding.primaryColor)
  document.getElementById('app')!.appendChild(el)
}

void main()
