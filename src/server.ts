import { readFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { extname, join } from "node:path"
import * as Effect from "effect/Effect"
import * as HtmlServer from "effect/ui/html/HtmlServer"
import { cases, type CaseName } from "./cases.ts"

const dist = new URL("../dist/", import.meta.url).pathname

const watch = `
window.reproServer = [...document.querySelectorAll("#app *")];
window.reproFallbacks = [];
new MutationObserver((records) => {
  for (const record of records) for (const node of record.addedNodes) {
    if (node.nodeType !== 1) continue;
    for (const shown of [node, ...node.querySelectorAll("[data-fallback]")])
      if (shown.matches("[data-fallback]")) window.reproFallbacks.push(shown.getAttribute("data-fallback"));
  }
}).observe(document.getElementById("app"), { childList: true, subtree: true });`

const template = (entry: string) =>
  `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"><!--app-html--></div><script>${watch}</script><script type="module" src="/${entry}"></script></body></html>`

const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css" }

export const start = async (port: number): Promise<Server> => {
  const manifest = JSON.parse(await readFile(join(dist, ".vite/manifest.json"), "utf8"))
  const entry: string = manifest["src/client.ts"].file
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname
    if (path.startsWith("/assets/")) {
      const body = await readFile(join(dist, path)).catch(() => undefined)
      response.writeHead(body === undefined ? 404 : 200, { "content-type": types[extname(path)] ?? "text/plain" })
      return response.end(body)
    }
    const name = path.slice(1)
    if (!Object.hasOwn(cases, name)) {
      response.writeHead(404)
      return response.end(`No case ${name}. Cases: ${Object.keys(cases).join(", ")}`)
    }
    const rendered = await Effect.runPromise(HtmlServer.renderToHtml(cases[name as CaseName], {}))
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    response.end(HtmlServer.document(template(entry), rendered))
  })
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve))
  return server
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4517)
  await start(port)
  console.log(`http://127.0.0.1:${port}/case1`)
}
