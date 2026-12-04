// Build-time entry: renders the page to static HTML so search engines and AI crawlers that
// don't run JavaScript still see the full content. Used by scripts/prerender.mjs.
import { StrictMode } from "react"
import { renderToString } from "react-dom/server"
import App from "./App"

export function render() {
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
