import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as Feature from "effect/ui/Feature"
import * as Html from "effect/ui/html/Html"
import * as View from "effect/ui/View"

export class Theme extends Context.Service<Theme, { readonly name: string }>()("repro/Theme") {}

export const ThemeNow = Layer.succeed(Theme, { name: "now" })

export const ThemeLater = Layer.effect(Theme, Effect.as(Effect.yieldNow, { name: "later" }))

let sink = 0
const work = () => (globalThis as { reproWork?: number }).reproWork ?? 600
export const ThemeBusy = Layer.effect(
  Theme,
  Effect.forEach(
    Array.from({ length: 100 }),
    () =>
      Effect.sync(() => {
        for (let index = 0; index < work(); index++) sink += Math.sqrt(index)
      }),
    { discard: true }
  ).pipe(Effect.as({ name: `busy ${sink >= 0}` }))
)

export const fallback = (h: Html.H<never>, name: string) =>
  h.p.attr("data-fallback", name).children(`Loading ${name}`)

export const later = () =>
  new Promise<void>((resolve) => setTimeout(resolve, (globalThis as { reproDelay?: number }).reproDelay ?? 0))

export const LazyPage = Component.lazy("Page", () => later().then(() => import("./page.ts")).then((module) => module.Page))

export const LazyProvidedPage = Component.lazy(
  "ProvidedPage",
  () => later().then(() => import("./page.ts")).then((module) => module.ProvidedPage)
)

export class Panel extends Feature.Service<Panel>()("Panel", { props: Schema.Struct({}) }) {}

export const PanelLive = Panel.toLayer(
  Html.component({ name: "PanelView", props: Panel.props, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) => h.ul(h.li("one"), h.li("two"), h.li("three"))
  })
)

export class Outlet extends Feature.Service<Outlet>()("Outlet", { props: Schema.Struct({}) }) {}

export const OutletLive = Outlet.toLayer(
  Html.component({ name: "OutletView", props: Outlet.props, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) => LazyPage(h, { key: "page", fallback: () => fallback(h, "page") })
  })
)

export const Empty = Html.component({ name: "Empty", model: Schema.Struct({}), message: Schema.Never }).make({
  init: () => ({}),
  update: ($) => $.model,
  view: () => View.text("")
})

export class Nothing extends Feature.Service<Nothing>()("Nothing", { props: Schema.Struct({}) }) {}

export class PageOutlet extends Feature.Service<PageOutlet>()("PageOutlet", { props: Schema.Struct({}) }) {}

export const PlacesLive = Layer.mergeAll(
  Nothing.toLayer(
    Html.component({ name: "NothingView", props: Nothing.props, model: Schema.Struct({}), message: Schema.Never }).make({
      init: () => ({}),
      update: ($) => $.model,
      view: () => View.text("")
    })
  ),
  PageOutlet.toLayer(
    Html.component({ name: "PageOutletView", props: PageOutlet.props, model: Schema.Struct({}), message: Schema.Never })
      .make({
        init: () => ({}),
        update: ($) => $.model,
        view: (h) => LazyProvidedPage(h, { key: "page", fallback: () => fallback(h, "page") })
      })
  )
)
