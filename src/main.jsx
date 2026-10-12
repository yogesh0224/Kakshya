import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import LiveClassErrorBoundary from './components/LiveClassErrorBoundary'
import './index.css'
import { applyDocumentSettings } from './lib/localSettings'

applyDocumentSettings('account')

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LiveClassErrorBoundary><App /></LiveClassErrorBoundary>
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
