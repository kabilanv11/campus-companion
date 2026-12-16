import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { dataVersion } from './data'
import { loadCachedReference } from './sync/engine'
import './styles/globals.css'

/** New data from the repo re-mounts the app, so every screen recomputes from it. */
function Root() {
  const version = useSyncExternalStore(dataVersion.subscribe, dataVersion.get)
  return <App key={version} />
}

// Open with the last downloaded data (works offline), falling back to the built-in copy.
loadCachedReference()
  .catch(() => {})
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Root />
      </StrictMode>,
    )
  })
