# Ui Media Query Hooks

The Ui Media Query Hooks module provides responsive-layout hooks for React components in OpenFrame. It evaluates viewport media queries on the client, keeps the result synchronized with browser changes, and exposes layout-oriented helpers for medium and large viewports.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the web application. The frontend pins the package to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Module Scope

The module is implemented in the OpenFrame OSS Library source file [`use-media-query.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-media-query.ts).

Its public behavior includes:

- A generic `useMediaQuery` hook for evaluating an arbitrary CSS media query.
- Shared `breakpoints` for medium, large, and extra-large viewport thresholds.
- `useMdUp` for detecting medium-and-larger layouts.
- `useLgUp` for detecting large-and-larger layouts.
- `useSmUp` as a deprecated compatibility alias for `useMdUp`.

Although the module tree identifies `useLgUp` and `useSmUp` as its core components, the implementation also defines the generic hook, breakpoint constants, and `useMdUp`. These supporting exports explain the behavior of the listed hooks.

## Architecture Overview

The module is a small client-side adapter around the browser `matchMedia` API. The responsive helpers select a shared breakpoint query, while the generic hook owns state, initialization, change notifications, and cleanup.

```mermaid
flowchart LR
    Consumer["React component"] --> Helper["useMdUp or useLgUp"]
    Legacy["useSmUp"] --> Helper
    Helper --> MediaHook["useMediaQuery"]
    MediaHook --> Breakpoints["Shared breakpoint query"]
    MediaHook --> Browser["window.matchMedia"]
    Browser --> MediaState["Boolean match state"]
    MediaState --> Consumer
    LayoutSteps["LAYOUT_STEPS"] --> Breakpoints
```

The implementation imports `LAYOUT_STEPS` from the library's layout-style definitions and `useIsomorphicLayoutEffect` from the library's UI hooks. Those dependencies are part of the library implementation; their definitions were not included in the supplied component set, so this document describes only the contracts visible from `use-media-query.ts`.

## Public API

### `useMediaQuery(query)`

The generic hook accepts a CSS media-query string and returns `boolean | undefined`.

| Input or state | Meaning |
| --- | --- |
| `query: string` | The media query passed to `window.matchMedia`. |
| `undefined` | The query has not been evaluated yet, the code is rendering in an SSR context, or the environment does not provide a callable `matchMedia`. |
| `true` | The browser currently reports that the query matches. |
| `false` | The browser currently reports that the query does not match. |

The hook uses the query as an effect dependency. When the query changes, it creates a new `MediaQueryList`, initializes state from its current `matches` value, subscribes to future `change` events, and removes the listener during cleanup.

### `breakpoints`

The module exports three query strings derived from `LAYOUT_STEPS` viewport values:

| Key | Query shape | Intended layout |
| --- | --- | --- |
| `md` | `(min-width: LAYOUT_STEPS.md.viewport)` | Tablet and larger |
| `lg` | `(min-width: LAYOUT_STEPS.lg.viewport)` | Desktop and larger |
| `xl` | `(min-width: LAYOUT_STEPS.xl.viewport)` | Wide desktop and larger |

The exact pixel values are intentionally not duplicated here. They are read from the library's `LAYOUT_STEPS` configuration so that hooks and layout styling can share the same breakpoint source.

### `useMdUp()`

`useMdUp` evaluates `breakpoints.md` and returns whether the current viewport is at least the medium breakpoint. It preserves the generic hook's `undefined` state during initial or unavailable browser evaluation.

### `useLgUp()`

`useLgUp` evaluates `breakpoints.lg` and returns whether the current viewport is at least the large breakpoint. It is the recommended helper for desktop-only behavior.

### `useSmUp()`

`useSmUp` is deprecated and delegates directly to `useMdUp`. Existing callers receive the medium-breakpoint behavior, but new code should use `useMdUp` to match the current naming convention.

## Lifecycle And Data Flow

The hook deliberately avoids claiming a viewport value during server rendering or before the client-side layout effect runs. This prevents the hook from fabricating a browser result in environments where the browser API is unavailable.

```mermaid
flowchart TD
    Render["Initial render"] --> Unknown["Return undefined"]
    Unknown --> Effect["Run isomorphic layout effect"]
    Effect --> Available{{"matchMedia available?"}}
    Available -->|"No"| RemainUnknown["Remain undefined"]
    Available -->|"Yes"| CreateList["Create MediaQueryList"]
    CreateList --> ReadMatch["Read matches"]
    ReadMatch --> UpdateState["Update React state"]
    UpdateState --> Subscribe["Subscribe to change event"]
    Subscribe --> BrowserChange["Viewport or preference changes"]
    BrowserChange --> ReadMatch
    Unmount["Unmount or query change"] --> Cleanup["Remove change listener"]
    Subscribe --> Cleanup
```

The observable sequence is:

1. React initializes the result to `undefined`.
2. `useIsomorphicLayoutEffect` runs with the current query.
3. If `window.matchMedia` is not callable, the effect exits without setting a value.
4. Otherwise, the hook creates a `MediaQueryList` and immediately reads `matches`.
5. The hook subscribes to the `change` event and updates state whenever the browser reports a new result.
6. Cleanup removes the listener when the component unmounts or when the query dependency changes.

## Responsive Helper Interaction

The convenience hooks are intentionally thin. They do not maintain separate responsive state and do not define their own listeners. Both delegate to `useMediaQuery`, which ensures that browser integration and cleanup have one implementation.

```mermaid
sequenceDiagram
    participant Component as React component
    participant Helper as Responsive helper
    participant Hook as useMediaQuery
    participant Window as Browser matchMedia

    Component->>Helper: Render useLgUp or useMdUp
    Helper->>Hook: Pass shared breakpoint query
    Hook->>Window: Create MediaQueryList
    Window-->>Hook: Return current match result
    Hook-->>Component: Return boolean or undefined
    Window-->>Hook: Emit change event
    Hook-->>Component: Trigger state update
    Component->>Hook: Unmount or change query
    Hook->>Window: Remove change listener
```

## Server Rendering And Test Environments

The return type is nullable by design from a responsive perspective: `undefined` is a meaningful transitional or unavailable state, not an error.

- **Server rendering:** The hook does not attempt to access browser state during render. Consumers should account for `undefined` when rendering markup that must remain hydration-safe.
- **Initial client render:** The first render also returns `undefined`; the layout effect then establishes the browser value.
- **JSDOM or limited test environments:** If `window.matchMedia` is missing or not a function, the hook remains `undefined` throughout that environment. Tests that need responsive branches should provide a `matchMedia` mock.
- **Hydration-sensitive UI:** Consumers should avoid assuming that `false` means a confirmed narrow viewport when the hook has returned `undefined`.

A safe consumer pattern distinguishes all three states:

```typescript
const isLarge = useLgUp();

if (isLarge === undefined) {
  return <ResponsiveShell isReady={false} />;
}

return isLarge ? <DesktopLayout /> : <CompactLayout />;
```

## Event Subscription And Cleanup

Each evaluated query has one `MediaQueryList` and one `change` listener. The listener reads the list's current `matches` property rather than relying on an event payload. This keeps state synchronized with the browser's authoritative result.

Cleanup is essential when:

- A component unmounts.
- A caller changes the query string.
- A test rerenders a component with a different query.

The effect removes the listener with the same handler reference that was registered. This prevents stale subscriptions and avoids retaining component state after the hook is no longer observing a query.

## Design Characteristics

### Shared Breakpoint Source

The `md`, `lg`, and `xl` queries are built from `LAYOUT_STEPS`. Consumers should use the exported breakpoint helpers rather than repeating pixel values, because duplicated thresholds can cause JavaScript layout decisions to diverge from CSS layout rules.

### Single Generic Implementation

`useMdUp`, `useLgUp`, and the deprecated `useSmUp` all reuse `useMediaQuery`. Browser capability checks, initial state, event handling, and cleanup therefore remain consistent across helpers.

### Client-Only Browser Integration

The module is marked as a client module and performs browser API work inside an isomorphic layout effect. It does not perform `matchMedia` evaluation during render.

### Compatibility Alias

`useSmUp` remains available for existing integrations but maps to the medium breakpoint. The name should not be interpreted as a separate small-screen threshold.

## Usage Guidance

Use `useLgUp` when a component has a desktop-specific interaction or layout. Use `useMdUp` when tablet and desktop layouts share behavior. Use `useMediaQuery` directly when a component needs a query that is not one of the shared layout breakpoints.

Prefer explicit tri-state handling when the UI differs materially between server, loading, narrow, and wide states. If a component can safely render the same fallback for `undefined` and `false`, it may collapse those states, but it should do so intentionally.

```typescript
const isTabletOrLarger = useMdUp();
const showWideControls = isTabletOrLarger === true;

return <Toolbar showWideControls={showWideControls} />;
```

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| The result stays `undefined` in tests | `window.matchMedia` is absent or not callable | Install a `matchMedia` test stub before rendering the hook. |
| Layout behavior changes after a query prop changes | The caller supplied a new query and the hook is transitioning to the new `MediaQueryList` | Treat the interim `undefined` value as expected and verify listener cleanup. |
| A caller expects `useSmUp` to mean a small breakpoint | The deprecated alias is defined as `useMdUp` | Migrate the caller to `useMdUp` and use a custom query if a different threshold is required. |
| JavaScript and CSS switch layouts at different widths | A caller duplicated a pixel value rather than using `breakpoints` or shared layout configuration | Centralize the threshold in `LAYOUT_STEPS` and consume the exported breakpoint. |

## Source And Ownership

The implementation belongs to the OpenFrame OSS Library rather than the application repository. The source of truth is [`openframe-frontend-core/src/hooks/ui/use-media-query.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-media-query.ts). The OpenFrame OSS Frontend application consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package.

When changing this module, preserve the `undefined` SSR and unsupported-environment behavior, keep breakpoint values derived from `LAYOUT_STEPS`, and maintain listener cleanup for every query subscription.
