// Fonts are served from this site (no third-party requests).
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/plus-jakarta-sans'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { getLanguage } from './i18n'
import App from './ui/App'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { initNativeApp } from './ui/nativeApp'
import { SceneBackdrop } from './ui/SceneBackdrop'
import { openLastProfile } from './ui/kids/profile'
import { initPhoneLayout } from './ui/phone/phoneLayout'
import { openSharedVideo } from './ui/sharedVideo'
import { applyTheme } from './ui/theme'

document.documentElement.lang = getLanguage()
openLastProfile()
initPhoneLayout()
applyTheme()
void initNativeApp()
void openSharedVideo()

// When a new PWA service worker takes over an already-controlled page, reload once so
// browsers like Brave immediately show the latest deployed UI instead of a stale cache.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  })
}

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <SceneBackdrop />
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
