# effect/ui hydration repro

This project shows three cases where `HtmlHydrate` does not keep the server nodes. Each case has a control that keeps them.

## Versions

- effect 4.2.0 (`effect/ui`, `HtmlServer`, `HtmlHydrate`)
- vite 8.4.1
- playwright-core 1.56.1 (Chromium build 1194, WebKit build 2215)
- Node 24 (it runs the `.ts` files with type stripping), pnpm

## Command

```sh
pnpm install
pnpm browsers
pnpm repro
```

Run `pnpm browsers` only when Playwright has no Chromium and no WebKit yet.

`pnpm repro` builds the client with Vite. It starts a small Node server on port 4517 (`PORT` changes it). The server renders each case with `HtmlServer.renderToHtml`. The client hydrates it with `HtmlHydrate.hydrateEffect` and waits for `root.adopted`. Playwright opens each page and waits 500 ms more. Then it prints:

- `new elements`: elements in `#app` that the server did not send;
- `removed server elements`: server elements that are no longer in `#app`;
- `fallbacks drawn`: each fallback that hydration added to the page;
- `articles`: the number of `<article>` elements (the lazy page has one).

An inline script records the server elements before the client module runs. The command exits with 1 when a run does not give its expected result.

To see a page in a browser, run `pnpm build && pnpm serve`. Then open `http://127.0.0.1:4517/case1`. The other paths are `/case2`, `/case2control`, `/case3`, `/case3control`, `/case3layer` and `/case3places`. These queries change a run:

- `?preload`: the client loads the lazy modules before hydration;
- `?delay=300`: each lazy module arrives 300 ms later;
- `?work=600`: the CPU work of each step of the case 1 Layer.

## Expected output

```
case 1: lazy child in a Feature place, root Layer late at 6x CPU
  chromium, CPU 6x /case1
  new elements: 3, removed server elements: 3, fallbacks drawn: [place, page], articles: 1
case 1 control: the same page at 1x CPU
  chromium /case1
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 1
case 1 variant: 6x CPU, lazy module loaded before hydration (case 2 stays)
  chromium, CPU 6x /case1?preload
  new elements: 3, removed server elements: 3, fallbacks drawn: [place], articles: 1
case 2: Feature place in a component whose provided Layer yields
  webkit /case2
  new elements: 4, removed server elements: 4, fallbacks drawn: [place], articles: 0
case 2 in Chromium: the same DOM result
  chromium /case2
  new elements: 4, removed server elements: 4, fallbacks drawn: [place], articles: 0
case 2 control: the same component, Layer.succeed
  webkit /case2control
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 0
case 3: empty child, then a lazy child with a Layer
  chromium /case3
  new elements: 3, removed server elements: 0, fallbacks drawn: [], articles: 2
case 3 control: no empty child before it
  chromium /case3control
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 1
case 3 control: lazy module loaded before hydration
  chromium /case3?preload
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 1
case 3 variant: a Layer on the parent does not help
  chromium /case3layer
  new elements: 3, removed server elements: 0, fallbacks drawn: [], articles: 2
case 3 variant: an empty Feature place, then a Feature place with the lazy child
  chromium /case3places
  new elements: 3, removed server elements: 0, fallbacks drawn: [], articles: 2

All runs as expected.
```

## The cases

The line numbers refer to `node_modules/effect/src/ui`, effect 4.2.0.

### Case 2: a Feature place under a Layer that is not ready in the first pass

`/case2`: the root provides `Panel`, a `Feature.Service`. Its child `PanelSection` pipes through `Component.provide(ThemeLater)`. `ThemeLater` is `Layer.effect(Theme, Effect.as(Effect.yieldNow, ...))`. The view of `PanelSection` renders `Panel.render(h, ...)`.

The place draws its fallback over the server `<ul>`. Then it draws a new `<ul>`. WebKit paints the empty frame. Chromium gives the same DOM result, but it usually paints only the end state.

Cause:

1. `internal/layerRun.ts:118`: the Layer build fiber runs on the tree scheduler. A Layer that yields is ready only in a later task.
2. `internal/kernel.ts:1402-1409` (`mountChild`): a Feature child whose owner has no `env.ctx` yet gets `showFallback`. It waits on `env.waiting`. Nothing holds its server nodes.
3. `internal/hydrateRun.ts:164-167` (`serves`): after the first pass, hydration serves a path only during a resume or for a held place.
4. `internal/hydrateRun.ts:405`: so hydration does not adopt the Feature child that starts later. The child builds new nodes.

Control `/case2control`: the same component with `Component.provide(ThemeNow)` (`Layer.succeed`). This Layer is ready in the first pass, and the place keeps its server nodes. So `Component.provide` alone is not the cause. A Layer that is not ready in the first pass is the cause.

### Case 1: a lazy child that the view reaches after the first pass

`/case1`: the root provides `Outlet` (a `Feature.Service`) and `ThemeBusy`. `ThemeBusy` is a Layer of 100 small CPU steps. The implementation of `Outlet` renders `Component.lazy("Page", ...)`. The client does not load the lazy module before hydration.

At 6x CPU (CDP `Emulation.setCPUThrottlingRate`), the root Layer is not ready in the first pass. So the place draws its fallback (case 2). When the Layer is ready, the place starts its implementation. This is after the first pass, so hydration does not serve the lazy child. The lazy child draws its fallback too. Then the page draws again with new nodes.

At 1x and 4x CPU, the Layer is ready in the first pass, and the page keeps its server nodes. On an Apple M6 Mac mini, 10 of 10 runs failed at 6x and 4 of 4 runs passed at 4x. On a faster or slower machine, change the CPU work with `?work=`.

Cause: `internal/hydrateRun.ts:240-244` (`host.hold`): `if (pending && !served) return false`. A lazy child whose module still loads keeps the server nodes only while hydration serves its path. The `Component.lazy` docs say that a server-rendered child keeps its server nodes while the module loads.

Control: `/case1` at 1x CPU keeps the server nodes. Variant: `/case1?preload` at 6x CPU loads the module first. The `page` fallback goes away, but the `place` fallback of case 2 stays. So case 1 follows from case 2 here.

### Case 3: an empty child before a lazy child with a Layer

`/case3`: a section renders `Empty`, a component whose view is `View.text("")`. Then it renders `Component.lazy("ProvidedPage", ...)`. `ProvidedPage` pipes through `Component.provide(ThemeNow)`, so the server writes its range markers. The client does not load the lazy module before hydration.

The page shows twice in Chromium and in WebKit. The server `<article>` stays, and a new `<article>` follows it. A lone close marker `<!--]/Case3/PageSection[]/ProvidedPage[page]-->` also stays in the DOM.

Cause:

1. `html/HtmlHydrate.ts:594-602` (`insert`): it places the new empty text of `Empty` after the comments that follow `list.last`. It adds each comment that is not in `kept` to `passed`. One of them is the open marker of the next range, because `hold` has not kept it yet.
2. `html/HtmlHydrate.ts:649-671` (`hold`): it then keeps that range. But the marker is already in `passed`.
3. `html/HtmlHydrate.ts:680` (`done`): it removes each node in `passed`, also the kept marker.
4. `html/HtmlHydrate.ts:709-710` (`resume`): when the module arrives, `held.first.parentNode` is `null`. So `resume` returns `undefined`, and the lazy child builds new nodes. The server nodes stay.

A check: we changed line 680 to `for (const node of passed) if (!kept.has(node)) node.parentNode?.removeChild(node)`. Then `/case3` and `/case3layer` kept their server nodes. We made this change only in a local copy of `node_modules`, and then we put the file back.

Controls: `/case3control` has no `Empty` before the lazy child. `/case3?preload` loads the module before hydration. Both keep their server nodes.

Variants: `/case3layer` puts a Layer on the section, and the page still shows twice. So the missing boundary marker of a component with no Layer (`internal/serialize.ts:115`) is not the cause. `/case3places` uses two Feature places: an empty one, then one whose implementation renders the lazy child. It gives the same result.

Not seen: a lazy child with no Layer of its own has no range markers, and it did not show twice. An empty text node directly in the section, not in a component, also did not cause it.
