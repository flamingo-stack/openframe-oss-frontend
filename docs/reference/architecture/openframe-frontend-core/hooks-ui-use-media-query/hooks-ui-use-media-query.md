# Hooks Ui Use Media Query

The Hooks Ui Use Media Query module provides React hooks for observing viewport width through the browser `matchMedia` API. It supplies reusable breakpoint expressions and boolean-or-undefined results that remain safe during server-side rendering, hydration, and test environments without media-query support.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. The source file is [use-media-query.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-media-query.ts).

## Purpose and Scope

Hooks Ui Use Media Query centralizes responsive viewport detection for UI code that needs JavaScript-level knowledge of the current layout range. CSS remains responsible for visual styling; these hooks are intended for behavior such as choosing a navigation mode, mounting desktop-only behavior, or selecting an interaction pattern based on available width.

The module contains two documented breakpoint hooks:

- `useSmUp`, a deprecated compatibility alias for the medium breakpoint hook.
- `useLgUp`, which reports whether the viewport is at least the large breakpoint.

The source file also contains the underlying `useMediaQuery` hook, the `useMdUp` medium-breakpoint hook, and the `breakpoints` map. These are implementation and shared-breakpoint primitives for the exported module surface.

## Module Architecture

The module is a small client-side adapter around three layers:

1. **Breakpoint definitions** derive media-query strings from shared layout tokens.
2. **Media-query state** creates a `MediaQueryList`, reads its initial value, and subscribes to changes.
3. **Named hooks** expose common breakpoint decisions to consuming components.

```mermaid
flowchart TD
    LayoutSteps["Shared Layout Steps"] --> Breakpoints["Breakpoint Query Map"]
    Breakpoints --> MediaHook["useMediaQuery"]
    MediaHook --> MatchMedia["window.matchMedia"]
    MatchMedia --> State["React Match State"]
    State --> MdHook["useMdUp"]
    State --> LgHook["useLgUp"]
    MdHook --> SmAlias["useSmUp Compatibility Alias"]
```

## Core Components

### useMediaQuery

`useMediaQuery(query: string): boolean | undefined` is the general-purpose implementation hook. It accepts a CSS media-query string and returns:

- `true` when the query currently matches.
- `false` when the query currently does not match.
- `undefined` before the client-side effect has established a result, during server rendering, or when the runtime does not provide a usable `window.matchMedia` function.

The hook uses an isomorphic layout effect so it can participate in client layout timing without requiring browser-only APIs during server rendering. The query is included in the effect dependency list, so changing the query replaces the tracked `MediaQueryList` and its listener.

### breakpoints

`breakpoints` contains the standard viewport queries used by the named hooks:

| Key | Query Meaning | Layout Role |
| --- | --- | --- |
| `md` | `min-width` at `LAYOUT_STEPS.md.viewport` pixels | Tablet and larger |
| `lg` | `min-width` at `LAYOUT_STEPS.lg.viewport` pixels | Desktop and larger |
| `xl` | `min-width` at `LAYOUT_STEPS.xl.viewport` pixels | Wide desktop and larger |

The values are assembled from the shared `LAYOUT_STEPS` design token rather than duplicating pixel values in this module. This keeps JavaScript breakpoint decisions aligned with the application's layout system.

### useMdUp

`useMdUp(): boolean | undefined` evaluates `breakpoints.md` through `useMediaQuery`. It is the canonical medium-and-up hook used by the deprecated `useSmUp` alias.

### useLgUp

`useLgUp(): boolean | undefined` evaluates `breakpoints.lg` through `useMediaQuery`. It is the canonical desktop-and-up hook exposed by the module's core component list.

### useSmUp

`useSmUp(): boolean | undefined` delegates directly to `useMdUp`. It is marked deprecated and should not be selected for new code. Existing consumers can migrate to `useMdUp` without changing the returned value or tri-state behavior.

## Runtime Flow

On the client, the hook obtains the current match result immediately after the effect runs and then updates React state whenever the browser reports a media-query change.

```mermaid
sequenceDiagram
    participant Component
    participant Hook as useMediaQuery
    participant Browser as matchMedia
    participant React
    Component->>Hook: Render with query
    Hook-->>Component: undefined during initial render
    Hook->>Browser: Create MediaQueryList
    Hook->>Browser: Read current matches value
    Browser-->>Hook: true or false
    Hook->>React: Store current match
    React-->>Component: Re-render with boolean result
    Browser-->>Hook: change event after viewport resize
    Hook->>React: Store updated match
    React-->>Component: Re-render with new result
    Component->>Hook: Unmount or change query
    Hook->>Browser: Remove change listener
```

## State and Lifecycle Behavior

### Initial Render

The state is initialized to `undefined`. This is intentional: the server cannot safely evaluate a browser media query, and the first render must not assume that a browser viewport is available. Consumers should treat `undefined` as an indeterminate state rather than as equivalent to `false`.

### Client Initialization

When the isomorphic layout effect runs in a browser, the hook checks for `window.matchMedia`. If the API exists, it creates a `MediaQueryList`, reads `matches`, and stores that value before subscribing to the query's `change` event.

If `matchMedia` is unavailable, the hook leaves the state as `undefined`. This behavior is particularly relevant to jsdom-based tests and other non-browser environments.

### Viewport Changes

The listener calls `setMatches` with the current `MediaQueryList.matches` value whenever the browser emits a change event. The hook therefore reacts to threshold crossings without polling or manually reading `window.innerWidth`.

### Cleanup

The effect removes the change listener when the component unmounts or when the query argument changes. This prevents stale subscriptions and ensures that a component tracks only its current query.

```mermaid
flowchart TD
    Render["Initial Render"] --> Unknown["Return undefined"]
    Unknown --> Effect["Run Isomorphic Layout Effect"]
    Effect --> HasApi{{"matchMedia Available?"}}
    HasApi -->|"No"| RemainUnknown["Remain undefined"]
    HasApi -->|"Yes"| CreateList["Create MediaQueryList"]
    CreateList --> ReadValue["Read matches"]
    ReadValue --> Subscribe["Subscribe to change"]
    Subscribe --> BooleanState["Return true or false"]
    BooleanState --> Changed{{"Viewport Crosses Threshold?"}}
    Changed -->|"Yes"| Update["Update React State"]
    Update --> BooleanState
    Changed -->|"No"| Changed
    BooleanState --> Cleanup["Remove Listener on Cleanup"]
```

## Consuming the Hooks

A component should explicitly handle all three possible states when rendering or choosing behavior. The following example avoids treating the hydration and unsupported-environment state as a confirmed mobile layout.

```tsx
import { useLgUp } from '@flamingo-stack/openframe-frontend-core'

export function ResponsiveActionArea() {
  const isDesktop = useLgUp()

  if (isDesktop === undefined) {
    return <div>Preparing layout</div>
  }

  return isDesktop ? <DesktopActions /> : <CompactActions />
}
```

For medium-and-up behavior, use the non-deprecated hook name:

```tsx
import { useMdUp } from '@flamingo-stack/openframe-frontend-core'

export function NavigationMode() {
  const isMediumOrLarger = useMdUp()

  if (isMediumOrLarger === undefined) {
    return null
  }

  return isMediumOrLarger ? <ExpandedNavigation /> : <CompactNavigation />
}
```

The JSX components in these examples are illustrative consumer code. The module itself does not render UI and does not fetch data.

## Responsive Design Responsibilities

Hooks Ui Use Media Query should be used for behavior that cannot be expressed cleanly through CSS alone. Suitable uses include:

- Selecting between desktop and compact navigation interactions.
- Enabling or disabling expensive interaction behavior at a breakpoint.
- Choosing a viewport-appropriate data presentation when the component must render different structures.
- Coordinating JavaScript behavior with the shared layout breakpoint definitions.

Prefer CSS media queries for purely visual changes such as spacing, visibility, typography, and grid structure. Keeping visual responsiveness in CSS avoids unnecessary React renders and reduces the risk of server/client markup differences.

## Integration With Shared Layout Tokens

The breakpoint map imports `LAYOUT_STEPS` from the shared layout-step module in `openframe-frontend-core`. The dependency relationship is:

```mermaid
flowchart LR
    LayoutTokens["LAYOUT_STEPS"] -->|"viewport pixel values"| Queries["md, lg, xl Queries"]
    Queries --> NamedHooks["Named Responsive Hooks"]
    NamedHooks --> Consumers["Responsive Components"]
```

Because the breakpoint strings are generated from shared tokens, changing a layout-step viewport changes the behavior of the named hooks at the next build or package version. Consumers should not duplicate the numeric thresholds locally.

## Server Rendering and Hydration Considerations

The tri-state return value is the central SSR contract:

- Do not access the result as though it is always a boolean during the first render.
- Avoid rendering server markup that depends on a browser-only match unless the indeterminate state is handled consistently.
- Use a stable loading, neutral, or deferred state when `undefined` would otherwise produce a hydration mismatch.
- Do not replace the hook with direct `window.matchMedia` access in render code.

The hook intentionally does not infer a default viewport on the server. Any default would be a guess and could disagree with the actual client viewport.

## Testing Considerations

In environments such as jsdom where `window.matchMedia` is absent or incomplete, the hook remains `undefined`. Tests that need to exercise responsive branches should provide a `matchMedia` mock that supports the behavior under test, including:

- Returning a `matches` boolean for the requested query.
- Registering and removing `change` listeners.
- Invoking listeners when the mocked viewport changes.

Tests that do not require a browser match should assert the documented `undefined` behavior rather than assuming that the hook returns `false`.

## Performance and Correctness Notes

- The hook subscribes to one `MediaQueryList` per hook instance and does not poll the viewport.
- The effect depends on the query string; callers should keep dynamically constructed queries stable when possible.
- Listener cleanup is required behavior, not an optimization, because stale listeners can update unmounted or no-longer-relevant component state.
- Breakpoint decisions are based on CSS media-query semantics, not on an independently calculated `innerWidth` comparison.
- The `xl` breakpoint is defined for shared use even though this module does not expose a dedicated `useXlUp` function in the supplied implementation.

## API Summary

| Export | Signature | Status | Description |
| --- | --- | --- | --- |
| `useMediaQuery` | `useMediaQuery(query: string): boolean \| undefined` | General primitive | Tracks an arbitrary media query. |
| `breakpoints` | `{ md: string, lg: string, xl: string }` | Shared constant | Provides standard viewport query strings. |
| `useMdUp` | `useMdUp(): boolean \| undefined` | Recommended | Reports whether the viewport is medium or larger. |
| `useLgUp` | `useLgUp(): boolean \| undefined` | Recommended | Reports whether the viewport is large or larger. |
| `useSmUp` | `useSmUp(): boolean \| undefined` | Deprecated | Compatibility alias for `useMdUp`. |

## Maintenance Guidance

When modifying Hooks Ui Use Media Query:

1. Preserve the `undefined` state for SSR, initial render, and unsupported media-query environments.
2. Keep listener registration and cleanup paired in the same effect.
3. Update breakpoint consumers through shared layout tokens rather than introducing local pixel constants.
4. Preserve the deprecated `useSmUp` alias until all known consumers have migrated, unless a deliberate breaking change is planned.
5. Keep documentation and tests aligned with the browser API behavior, especially the `change` event and query replacement lifecycle.
