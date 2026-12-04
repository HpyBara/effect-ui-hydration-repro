import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as Html from "effect/ui/html/Html"
import type * as View from "effect/ui/View"
import {
  Empty,
  fallback,
  LazyProvidedPage,
  Nothing,
  Outlet,
  OutletLive,
  Panel,
  PanelLive,
  PageOutlet,
  PlacesLive,
  type Theme,
  ThemeBusy,
  ThemeLater,
  ThemeNow
} from "./parts.ts"

type Body<R> = (h: Html.H<never>) => ReadonlyArray<View.Content<never, R>>

const root = <R, RL>(name: string, body: Body<R>, layer: Layer.Layer<RL>) =>
  Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) => h.main(h.h1(name), ...body(h))
  }).pipe(Component.provide(layer))

const section = <R>(name: string, body: Body<R>) =>
  Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) => h.section(h.h2(name), ...body(h))
  })

const outletPlace: Body<Outlet> = (h) => [Outlet.render(h, { key: "outlet", fallback: () => fallback(h, "place") })]
const panelPlace: Body<Panel> = (h) => [Panel.render(h, { key: "panel", fallback: () => fallback(h, "place") })]

const PanelSection = (layer: Layer.Layer<Theme>) => section("PanelSection", panelPlace).pipe(Component.provide(layer))
const PanelLater = PanelSection(ThemeLater)
const PanelNow = PanelSection(ThemeNow)

const lazyAfter = (empty: boolean): Body<never> => (h) => [
  ...(empty ? [Empty(h, {})] : []),
  LazyProvidedPage(h, { key: "page", fallback: () => fallback(h, "page") })
]
const PageAfterEmpty = section("PageSection", lazyAfter(true))
const PageAlone = section("PageSection", lazyAfter(false))
const placesAfterEmpty: Body<Nothing | PageOutlet> = (h) => [
  Nothing.render(h, { key: "nothing", fallback: () => fallback(h, "place") }),
  PageOutlet.render(h, { key: "outlet", fallback: () => fallback(h, "place") })
]
const PlacesSection = section("PlacesSection", placesAfterEmpty)
const PageAfterEmptyWithLayer = PageAfterEmpty.pipe(Component.provide(ThemeNow))

export const cases = {
  case1: root("Case1", outletPlace, Layer.merge(ThemeBusy, OutletLive)),
  case2: root("Case2", (h) => [PanelLater(h, {})], PanelLive),
  case2control: root("Case2Control", (h) => [PanelNow(h, {})], PanelLive),
  case3: root("Case3", (h) => [PageAfterEmpty(h, {})], Layer.empty),
  case3control: root("Case3Control", (h) => [PageAlone(h, {})], Layer.empty),
  case3layer: root("Case3Layer", (h) => [PageAfterEmptyWithLayer(h, {})], Layer.empty),
  case3places: root("Case3Places", (h) => [PlacesSection(h, {})], PlacesLive)
} as const

export type CaseName = keyof typeof cases
