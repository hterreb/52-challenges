import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startErrorReports } from './monitoring'
import { startNet } from './net'
import { takeSignIn } from './net/drive'
import { registerPwa } from './pwa'

// First, so that the code from Google is gone from the address before anything else reads it.
const signedIn = takeSignIn()
registerPwa()
startNet()
startErrorReports()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App sheet={signedIn ? 'drive' : undefined} />
  </StrictMode>,
)
