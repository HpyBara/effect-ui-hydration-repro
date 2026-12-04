# effect/ui hydration repro

Three cases where `HtmlHydrate` does not keep the server nodes. Each case has a control that shows no drift.

## Versions

- effect 4.2.0 (`effect/ui`, `HtmlServer`, `HtmlHydrate`)
- vite 8.4.1
- playwright-core 1.56.1 (Chromium build 1194, WebKit build 2215)
- Node 24 (it runs the `.ts` files with type stripping), pnpm

## Command

```sh
pnpm install
pnpm browsers   # only when Playwright has no Chromium and WebKit yet
pnpm repro
```

`pnpm repro` builds the client with Vite and starts a small Node server on port 4517 (set `PORT` to change it). The server renders each case with `HtmlServer.renderToHtml`. The client hydrates it with `HtmlHydrate.hydrateEffect` and waits for `root.adopted`. Playwright opens each page, waits 500 ms more, and prints:

- `new elements`: elements in `#app` that the server did not send;
- `removed server elements`: server elements that are no longer in `#app`;
- `fallbacks drawn`: each fallback that was added to the page during hydration;
- `articles`: the number of `<article>` elements (the lazy page has one).

An inline script records the server elements before the client module runs. The script exits with 1 if a run does not match its expected result.

To see a page in a browser, run `pnpm build && pnpm serve` and open `http://127.0.0.1:4517/case1`. The paths are `/case1`, `/case2`, `/case2control`, `/case3`, `/case3control` and `/case3layer`. The query `?preload` loads the lazy modules before hydration. `?delay=300` delays each lazy module by 300 ms. `?work=600` sets the CPU work of the case 1 Layer.

## Expected output

```
case 1: lazy child in a Feature place, root Layer late at 6x CPU
  chromium, CPU 6x /case1
  new elements: 3, removed server elements: 3, fallbacks drawn: [place, page], articles: 1
case 1 control: the same page at 1x CPU
  chromium /case1
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 1
case 1 control: 6x CPU, lazy module loaded before hydrate
  chromium, CPU 6x /case1?preload
  new elements: 3, removed server elements: 3, fallbacks drawn: [place], articles: 1
case 2: Feature place in a component whose provided Layer yields
  webkit /case2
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
case 3 control: lazy module loaded before hydrate
  chromium /case3?preload
  new elements: 0, removed server elements: 0, fallbacks drawn: [], articles: 1
case 3 variant: a Layer on the parent does not help
  chromium /case3layer
  new elements: 3, removed server elements: 0, fallbacks drawn: [], articles: 2

All runs as expected.
```

## The cases

The line numbers are in `node_modules/effect/src/ui`, effect 4.2.0.

### Case 2: a Feature place under a Layer that is not ready in the first pass

`/case2`: the root provides `Panel` (a `Feature.Service`). Its child `PanelSection` is piped through `Component.provide(ThemeLater)`. `ThemeLater` is `Layer.effect(Theme, Effect.as(Effect.yieldNow, ...))`. The view of `PanelSection` renders `Panel.render(h, ...)`.

What happens: the place draws its fallback over the server `<ul>`, then a new `<ul>`. WebKit paints the empty frame. Chromium gives the same DOM result, but it usually paints only the end state.

Cause:

1. `internal/layerRun.ts:118`: the Layer build fiber runs on the tree scheduler. A Layer that yields is ready only in a later task.
2. `internal/kernel.ts:1402-1409` (`mountChild`): a Feature child whose owner has no `env.ctx` yet gets `showFallback` and waits on `env.waiting`. Nothing holds its server nodes.
3. `internal/hydrateRun.ts:164-167` (`serves`): after the first pass, a path is served only during a resume or for a held place. `internal/hydrateRun.ts:405`: so the Feature child that starts later is not adopted, and it builds new nodes.

Control `/case2control`: the same component with `Component.provide(ThemeNow)` (`Layer.succeed`). The Layer is ready in the first pass: no drift. So `Component.provide` alone is not the cause; a Layer that is not ready in the first pass is.

### Case 1: a lazy child that the view reaches after the first pass

`/case1`: the root provides `Outlet` (a `Feature.Service`) and `ThemeBusy`. `ThemeBusy` is a Layer of 100 small CPU steps. The implementation of `Outlet` renders `Component.lazy("Page", ...)`. The client does not load the lazy module before hydration.

What happens at 6x CPU (CDP `Emulation.setCPUThrottlingRate`): the root Layer is not ready in the first pass, so the place draws its fallback (case 2). When the Layer is ready, the place starts its implementation after the first pass. The lazy child is then not served, so it draws its fallback too. Then the page draws again with new nodes. At 1x and 4x the Layer is ready in the first pass: no drift. We saw 7 of 7 runs fail at 6x and 4 of 4 pass at 4x on an Apple silicon Mac mini. On a faster or slower machine, change the CPU work with `?work=`.

Cause: `internal/hydrateRun.ts:240-244` (`host.hold`): `if (pending && !served) return false`. A lazy child whose module still loads keeps the server nodes only while hydration serves its path. The `Component.lazy` docs say that a child the server rendered keeps its server nodes while the module loads.

Controls: `/case1` at 1x CPU has no drift. `/case1?preload` at 6x CPU loads the module first: the `page` fallback goes away, but the `place` fallback of case 2 stays.

### Case 3: an empty child before a lazy child with a Layer

`/case3`: a section renders `Empty` (a component whose view is `View.text("")`), then `Component.lazy("ProvidedPage", ...)`. `ProvidedPage` is piped through `Component.provide(ThemeNow)`, so the server writes its range markers. The client does not load the lazy module before hydration.

What happens in Chromium and WebKit: the page shows twice. The server `<article>` stays, a new `<article>` comes after it, and a lone close marker `<!--]/Case3/PageSection[]/ProvidedPage[page]-->` stays in the DOM.

Cause:

1. `html/HtmlHydrate.ts:594-602` (`insert`): to place the new empty text of `Empty`, it skips the comments after `list.last` and adds each comment that is not in `kept` to `passed`. This includes the open marker of the next range, `<!--[/Case3/PageSection[]/ProvidedPage[page]-->`, because `hold` has not kept it yet.
2. `html/HtmlHydrate.ts:649-671` (`hold`): then it keeps that range, but the marker is already in `passed`.
3. `html/HtmlHydrate.ts:680` (`done`): it removes each node in `passed`, also the kept marker.
4. `html/HtmlHydrate.ts:709-710` (`resume`): when the module arrives, `held.first.parentNode` is `null`, so `resume` returns `undefined`. The lazy child builds new nodes, and the server nodes stay.

A check: with `for (const node of passed) if (!kept.has(node)) node.parentNode?.removeChild(node)` at line 680, `/case3` and `/case3layer` show one article and no drift. We changed this only in a local copy of `node_modules` and then put the file back.

Controls: `/case3control` (no `Empty` before the lazy child) and `/case3?preload` (the module loads before hydration) have no drift. `/case3layer` puts a Layer on the section: the doubling stays, so the missing boundary marker of a component with no Layer (`internal/serialize.ts:115`) is not the cause. A lazy child with no Layer of its own has no range markers, and we did not see the doubling with it. An empty text node directly in the section (not in a component) also did not cause it.
