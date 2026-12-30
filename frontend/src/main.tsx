import '@fontsource-variable/overpass/wght.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

if (import.meta.env.DEV && import.meta.env.VITE_MOCK === '1') {
  const { installMockApi } = await import('./mocks/install')
  installMockApi()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
