import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startErrorReports } from './monitoring'
import { startNet } from './net'
import { registerPwa } from './pwa'

registerPwa()
startNet()
startErrorReports()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
