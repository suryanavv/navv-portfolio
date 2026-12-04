// Injects the server-rendered page into dist/index.html, then removes the temporary SSR bundle.
// Run after `vite build` and `vite build --ssr src/entry-server.tsx --outDir dist-ssr`.
import { readFile, rm, writeFile } from "node:fs/promises"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const indexPath = `${root}dist/index.html`
const { render } = await import(pathToFileURL(`${root}dist-ssr/entry-server.js`).href)

const html = await readFile(indexPath, "utf8")
const marker = '<div id="root"></div>'
if (!html.includes(marker)) throw new Error(`prerender: ${marker} not found in dist/index.html`)

const appHtml = render()
await writeFile(indexPath, html.replace(marker, `<div id="root">${appHtml}</div>`))
await rm(`${root}dist-ssr`, { recursive: true, force: true })
console.log(`prerender: injected ${(appHtml.length / 1024).toFixed(1)} KB of HTML into dist/index.html`)
