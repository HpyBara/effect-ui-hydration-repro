import * as Effect from "effect/Effect"
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate"
import type * as Renderer from "effect/ui/Renderer"
import { type CaseName, cases } from "./cases.ts"
import { LazyPage, LazyProvidedPage } from "./parts.ts"

const url = new URL(location.href)
const knobs = globalThis as { reproDelay?: number; reproWork?: number; reproAdopted?: boolean }
if (url.searchParams.has("delay")) knobs.reproDelay = Number(url.searchParams.get("delay"))
if (url.searchParams.has("work")) knobs.reproWork = Number(url.searchParams.get("work"))
const name = url.pathname.slice(1) as CaseName
const container = document.getElementById("app")!
const state = JSON.parse(document.getElementById("state")!.textContent!) as Renderer.State

Effect.gen(function*() {
  if (url.searchParams.has("preload")) {
    yield* Effect.promise(() => Promise.all([LazyPage.preload(), LazyProvidedPage.preload()]))
  }
  const root = yield* HtmlHydrate.hydrateEffect(cases[name], {}, container, state)
  yield* root.adopted
  knobs.reproAdopted = true
  yield* Effect.never
}).pipe(Effect.scoped, Effect.runFork)
