import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { initErrorMonitoring } from './utils/errorMonitoring'
// Auth UI is wrapped in @clerk/clerk-react inside AccountMenu/AdminProviders so initial render stays fast without unmounting App

initErrorMonitoring()

const clerkPublishableKey = String(
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
  'pk_test_d2VsY29tZS1za3lsYXJrLTE0LmNsZXJrLmFjY291bnRzLmRldiQ'
).trim()
const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false
const canEnableAuth = !isOffline && /^pk_(test|live)_/.test(clerkPublishableKey)

function RootShell() {
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    if (!canEnableAuth) return undefined
    const hasClerkCookie = typeof document !== 'undefined' && /__session|__clerk/.test(document.cookie || '')
    if (hasClerkCookie) {
      setAuthReady(true)
      return undefined
    }
    const onInteract = () => setAuthReady(true)
    window.addEventListener('pointerdown', onInteract, { once: true, passive: true })
    window.addEventListener('keydown', onInteract, { once: true, passive: true })
    return () => {
      window.removeEventListener('pointerdown', onInteract)
      window.removeEventListener('keydown', onInteract)
    }
  }, [])

  // Keep BrowserRouter & App at a stable tree depth so modals/inputs never unmount on lazy auth load
  return (
    <BrowserRouter>
      <App authEnabled={authReady} />
    </BrowserRouter>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootShell />
  </React.StrictMode>
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      navigator.serviceWorker.getRegistrations?.().then((registrations) => {
        registrations.forEach((registration) => registration.unregister())
      })
      return
    }

    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('TravelMate service worker registration failed:', error)
    })
  })
}
