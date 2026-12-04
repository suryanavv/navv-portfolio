import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { inject } from '@vercel/analytics'
import '@fontsource-variable/geist'
import './index.css'
import App from './App.tsx'

// Vercel Analytics only exists on the deployed site; locally its script would 404.
if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) inject()

const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)

// Production HTML is pre-rendered (scripts/prerender.mjs): attach to it. In dev it's empty: render.
if (root.hasChildNodes()) hydrateRoot(root, app)
else createRoot(root).render(app)
