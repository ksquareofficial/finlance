import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const root = createRoot(document.getElementById('root'))

window.addEventListener('vite:preloadError', event => {
  event.preventDefault()
  const now = Date.now()
  if (now - (history.state?.chunkRetryAt || 0) > 60_000) {
    history.replaceState({ ...history.state, chunkRetryAt: now }, '')
    window.location.reload()
    return
  }

  root.render(
    <main className="container">
      <h1>Page could not load</h1>
      <p>Check your connection and reload to try again.</p>
      <button className="btn" onClick={() => window.location.reload()}>Reload page</button>
    </main>,
  )
})

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
)
