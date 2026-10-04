import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { applyDocumentSettings } from './lib/localSettings'

ReactDOM.const bootRole = window.location.pathname.startsWith('/student') ? 'student' : 'teacher'
applyDocumentSettings(bootRole)

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)


if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const { ensureSeedOfflineFiles } = await import('./lib/offlineResourceCache')
      await ensureSeedOfflineFiles()
    } catch {
      // Kakshya still works online if offline caching is unavailable.
    }
  })
}
