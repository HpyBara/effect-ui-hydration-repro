import { type Browser, type BrowserType, chromium, webkit } from "playwright-core"
import { start } from "./server.ts"

interface Run {
  readonly label: string
  readonly path: string
  readonly browser: "chromium" | "webkit"
  readonly cpu?: number
  readonly drift: boolean
}

const PORT = Number(process.env.PORT ?? 4517)
const DEADLINE_MS = 15_000
const SETTLE_MS = 500

const runs: ReadonlyArray<Run> = [
  { label: "case 1: lazy child in a Feature place, root Layer late at 6x CPU", path: "/case1", browser: "chromium", cpu: 6, drift: true },
  { label: "case 1 control: the same page at 1x CPU", path: "/case1", browser: "chromium", drift: false },
  { label: "case 1 variant: 6x CPU, lazy module loaded before hydration (case 2 stays)", path: "/case1?preload", browser: "chromium", cpu: 6, drift: true },
  { label: "case 2: Feature place in a component whose provided Layer yields", path: "/case2", browser: "webkit", drift: true },
  { label: "case 2 in Chromium: the same DOM result", path: "/case2", browser: "chromium", drift: true },
  { label: "case 2 control: the same component, Layer.succeed", path: "/case2control", browser: "webkit", drift: false },
  { label: "case 3: empty child, then a lazy child with a Layer", path: "/case3", browser: "chromium", drift: true },
  { label: "case 3 control: no empty child before it", path: "/case3control", browser: "chromium", drift: false },
  { label: "case 3 control: lazy module loaded before hydration", path: "/case3?preload", browser: "chromium", drift: false },
  { label: "case 3 variant: a Layer on the parent does not help", path: "/case3layer", browser: "chromium", drift: true },
  { label: "case 3 variant: an empty Feature place, then a Feature place with the lazy child", path: "/case3places", browser: "chromium", drift: true }
]

const measure = () => {
  const w = window as unknown as { reproServer: Element[]; reproFallbacks: string[] }
  const server = new Set(w.reproServer)
  const now = [...document.querySelectorAll("#app *")]
  const kept = new Set(now)
  return {
    added: now.filter((element) => !server.has(element)).length,
    removed: [...server].filter((element) => !kept.has(element)).length,
    fallbacks: w.reproFallbacks,
    articles: document.querySelectorAll("#app article").length
  }
}

const openAndMeasure = async (browser: Browser, run: Run) => {
  const page = await browser.newPage()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  if (run.cpu !== undefined) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: run.cpu })
  }
  await page.goto(`http://127.0.0.1:${PORT}${run.path}`)
  await page.waitForFunction(() => (window as { reproAdopted?: boolean }).reproAdopted === true, undefined, {
    timeout: DEADLINE_MS
  })
  await page.waitForTimeout(SETTLE_MS)
  const result = await page.evaluate(measure)
  await page.close()
  return { ...result, errors }
}

const launchers: Record<Run["browser"], BrowserType> = { chromium, webkit }
const server = await start(PORT)
const open = new Map<Run["browser"], Browser>()
let unexpected = 0
try {
  for (const run of runs) {
    const browser = open.get(run.browser) ?? (await launchers[run.browser].launch())
    open.set(run.browser, browser)
    const { added, removed, fallbacks, articles, errors } = await openAndMeasure(browser, run)
    const drift = added > 0 || removed > 0
    if (drift !== run.drift) unexpected++
    const cpu = run.cpu === undefined ? "" : `, CPU ${run.cpu}x`
    console.log(`${run.label}\n  ${run.browser}${cpu} ${run.path}`)
    console.log(
      `  new elements: ${added}, removed server elements: ${removed}, fallbacks drawn: [${fallbacks.join(", ")}], articles: ${articles}` +
        (drift === run.drift ? "" : `  <- expected ${run.drift ? "drift" : "no drift"}`)
    )
    for (const error of errors) console.log(`  error: ${error}`)
  }
} finally {
  for (const browser of open.values()) await browser.close()
  server.close()
}
console.log(unexpected === 0 ? "\nAll runs as expected." : `\n${unexpected} runs not as expected.`)
process.exitCode = unexpected === 0 ? 0 : 1
