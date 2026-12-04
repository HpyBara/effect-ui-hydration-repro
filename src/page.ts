import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as Html from "effect/ui/html/Html"
import { ThemeNow } from "./parts.ts"

export const Page = Html.component({
  name: "Page",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.article(h.h2("Lazy page"), h.p("Server text of the lazy page."))
})

export const ProvidedPage = Page.pipe(Component.provide(ThemeNow))
