# Hooks Ui Use Header Height

The Hooks Ui Use Header Height module provides the `useHeaderHeight` React hook. It measures the vertical space occupied by the site header and, when present, the announcement bar so fixed or absolutely positioned UI can avoid overlapping global navigation. It also supports a sticky-header-only mode for content that remains directly below a header after scrolling.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. The pinned dependency is `@flamingo-stack/openframe-frontend-core` at `0.0.977` from the package preview registry.

## Module Scope

This module contains one core component:

| Component | Responsibility |
| --- | --- |
| `useHeaderHeight` | Returns a live pixel height for the global header region or the visible sticky header edge. |

The implementation is in the upstream library source: [`use-header-height.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-header-height.ts).

## Architecture Overview

`useHeaderHeight` is a client-side measurement adapter between global layout DOM elements and React consumers such as overlays, drawers, and fixed panels. It does not own or render the header. Instead, it discovers elements by semantic selectors, measures their rendered heights, and updates React state when layout-relevant changes occur.

```mermaid
flowchart LR
    Consumer["Fixed or absolute-positioned consumer"] --> Hook["useHeaderHeight"]
    Hook --> Mode{"Measurement mode"}
    Mode --> Combined["Combined header and announcement height"]
    Mode --> Stuck["Visible sticky header height"]
    Combined --> Layout["Overlay or panel offset"]
    Stuck --> Layout
    Header["Site header DOM"] --> Hook
    Announcement["Announcement bar DOM"] --> Hook
    Resize["ResizeObserver"] --> Hook
    Mutation["MutationObserver"] --> Hook
```

## Component Details

### `useHeaderHeight`

`useHeaderHeight` accepts an optional fallback height and an options object, then returns a number of pixels.

```typescript
useHeaderHeight(
  defaultHeight?: number,
  options?: {
    enabled?: boolean;
    stuckOnly?: boolean;
  },
): number
```

#### Parameters

| Parameter | Default | Description |
| --- | ---: | --- |
| `defaultHeight` | `72` | First-paint and unavailable-DOM fallback in pixels. The default represents the unified top-navigation `big` bar. |
| `options.enabled` | `true` | Attaches observers and performs measurement when enabled. When false, the hook returns the fallback and performs no DOM observation. |
| `options.stuckOnly` | `false` | Selects sticky-header-only measurement. When true, the announcement bar is excluded and the result is zero while the header is translated out of view. |

The returned value is always numeric. The hook initially returns `defaultHeight`, then replaces it with a live measurement after the client effect runs.

## Measurement Modes

### Combined Mode

Combined mode is the default and answers: “How much vertical space does the page header region occupy?” The hook measures:

1. The first `header` element in the document.
2. The element marked with `data-announcement-bar`, when it is an `HTMLElement`.
3. The sum of those two rendered `offsetHeight` values.

If neither element contributes a positive height, the hook preserves the configured fallback instead of returning zero. This makes the initial layout resilient while the global shell is mounting.

```mermaid
flowchart TD
    Start["Run combined measurement"] --> FindHeader["Find first header element"]
    FindHeader --> AddHeader["Add header offsetHeight when present"]
    AddHeader --> FindBar["Find announcement bar"]
    FindBar --> AddBar["Add announcement bar offsetHeight when present"]
    AddBar --> HasHeight{"Total height is positive?"}
    HasHeight -->|"Yes"| ReturnMeasured["Store measured total"]
    HasHeight -->|"No"| ReturnDefault["Store default height"]
```

This mode is appropriate for a fixed overlay that should begin below both the site header and a visible announcement bar.

### Sticky-Only Mode

With `stuckOnly: true`, the hook answers a different layout question: “Where is the bottom edge of the header that remains sticky after scrolling?” It measures only the element marked with `data-site-header`.

The hook returns:

- The header's `offsetHeight` while the header is visible.
- `0` when the header's inline transform contains `-100%`, which represents the header translating itself upward by its own height.
- The fallback only until a matching header is found and measured; after the header is found, the visible or hidden state is measured directly.

The announcement bar is intentionally excluded because it scrolls away. Including it would leave an empty gap below the sticky header.

```mermaid
flowchart TD
    Start["Run sticky-only setup"] --> FindSiteHeader{"Site header exists?"}
    FindSiteHeader -->|"No"| WatchArrival["Observe document for header arrival"]
    WatchArrival --> FindSiteHeader
    FindSiteHeader -->|"Yes"| ReadTransform["Read header transform"]
    ReadTransform --> Hidden{"Transform contains -100%?"}
    Hidden -->|"Yes"| Zero["Store 0 pixels"]
    Hidden -->|"No"| ReadHeight["Store header offsetHeight"]
    Zero --> Observe["Observe resize and style changes"]
    ReadHeight --> Observe
```

## Update And Cleanup Flow

The hook uses browser observers only inside `useEffect`, so DOM access occurs after client mounting. Observer setup and teardown depend on `defaultHeight`, `enabled`, and `stuckOnly`.

```mermaid
sequenceDiagram
    participant React
    participant Hook as useHeaderHeight
    participant DOM
    participant Observers as Browser observers
    React->>Hook: Render with fallback and options
    Hook-->>React: Return current height
    React->>Hook: Run client effect
    Hook->>DOM: Locate header and announcement elements
    Hook->>DOM: Measure rendered heights
    DOM-->>Hook: Return offsetHeight values
    Hook-->>React: Update height state
    Observers-->>Hook: Report resize or relevant DOM mutation
    Hook->>DOM: Re-measure affected layout
    Hook-->>React: Publish updated height
    React->>Hook: Run cleanup or change dependencies
    Hook->>Observers: Disconnect observers
```

### Combined-Mode Observers

Combined mode creates a `ResizeObserver` and observes the existing header and announcement bar. A `MutationObserver` watches the document body for:

- Child-list changes, which can add or remove shell elements.
- Attribute changes involving `data-announcement-bar`, which can change announcement-bar presence or identity.

After a relevant mutation, the hook re-measures and observes a newly discovered announcement bar if necessary. Cleanup disconnects both observers.

### Sticky-Only Observers

Sticky-only mode has two possible setup paths:

- If the site header already exists, it observes that element for size changes and `style` attribute mutations.
- If it does not exist yet, it observes the document body until the `[data-site-header]` element mounts, then switches to element-level observation.

The element-level observers are disconnected when the effect is cleaned up. If the header arrived through the body observer, that arrival observer is also disconnected immediately after the header is found.

## Data And DOM Contracts

The hook relies on these DOM contracts rather than React props or a shared context:

| Selector or attribute | Meaning | Used by |
| --- | --- | --- |
| `header` | Global header candidate in combined mode | Combined measurement |
| `[data-announcement-bar]` | Announcement-bar element whose height contributes to the combined total | Combined measurement |
| `[data-site-header]` | The specific site-header element used by sticky-only mode | Sticky-only measurement |
| `style` transform containing `-100%` | Header is translated out of view | Sticky-only visibility decision |

Because measurement uses `offsetHeight`, the result is an integer CSS-pixel layout height and includes the element's rendered border-box height according to browser layout rules.

## Usage Pattern

Use the returned number as an offset for a panel or overlay that must begin below global navigation. The hook itself does not apply CSS or position any element.

```tsx
function OverlayPanel() {
  const headerHeight = useHeaderHeight();

  return (
    <section
      style={{ top: headerHeight }}
      aria-label="Overlay panel"
    >
      Panel content
    </section>
  );
}
```

For a panel that tracks only the header remaining stuck after scrolling, request sticky-only mode:

```tsx
function StickyPanel() {
  const stickyHeaderHeight = useHeaderHeight(72, { stuckOnly: true });

  return (
    <aside style={{ top: stickyHeaderHeight }}>
      Sticky content
    </aside>
  );
}
```

When a component stays mounted throughout the application but needs the value only while an overlay is active, disable observation until it is needed:

```tsx
function ConditionalOverlay({ open }: { open: boolean }) {
  const headerHeight = useHeaderHeight(72, { enabled: open });

  if (!open) return null;

  return <div style={{ top: headerHeight }}>Overlay content</div>;
}
```

The examples show the hook's runtime contract. Import it from the public entry point used by the application for the pinned OpenFrame Frontend Core package; the upstream source file is provided for implementation reference.

## Lifecycle And Edge Cases

### Initial Render

The hook initializes state with `defaultHeight`. This avoids an undefined layout value during the first render and provides a stable first-paint estimate before the browser can measure the shell.

### Header Mounts Late

Sticky-only mode explicitly supports a header that is mounted after the consumer. A body-level child-list observer waits for `[data-site-header]`, then installs the header-specific observers.

Combined mode measures immediately and also reacts to body mutations, allowing a later header or announcement bar to be detected on a subsequent mutation-driven measurement.

### Header Or Announcement Bar Resizes

A `ResizeObserver` causes the hook to recalculate when observed elements change size. This covers responsive layout changes, font loading effects, and content changes that alter rendered height.

### Header Hides Or Reappears

Sticky-only mode watches the header's `style` attribute. When the header's transform changes to or from a value containing `-100%`, the hook publishes `0` or the current `offsetHeight` respectively.

### Observation Disabled

When `enabled` is false, the effect exits before attaching observers and the current state remains the fallback initialized for that hook instance. This is useful for reducing document-wide observation overhead, especially for always-mounted consumers.

### Server Rendering

The module is marked as client-side code and performs all DOM work in `useEffect`. Consumers should still treat the initial fallback as the server-compatible value and avoid assuming that the live measurement is available during the first render.

## Performance Considerations

- Prefer `enabled: false` while a measurement-dependent surface is closed.
- Use `stuckOnly: true` when an overlay needs only the persistent header edge; this avoids incorporating a bar that scrolls away.
- The hook intentionally observes only the relevant elements for resize changes, while the combined mode uses a body-level mutation observer to discover shell changes.
- Cleanup is important when options change or a consumer unmounts; the hook disconnects all observers created by the active mode.

## Testing And Troubleshooting

When testing a consumer, provide browser-like implementations for `ResizeObserver`, `MutationObserver`, `document.querySelector`, and `HTMLElement.offsetHeight` if the test environment does not supply them. Verify at least these scenarios:

1. The fallback is returned before live measurement.
2. Header-only measurement returns the header height.
3. Combined measurement sums header and announcement-bar heights.
4. A missing shell preserves the fallback in combined mode.
5. Sticky-only mode returns zero when the header transform contains `-100%`.
6. Resize and relevant mutation callbacks update the returned value.
7. Disabled observation does not attach observers.
8. Cleanup disconnects observers.

If the measured value is unexpectedly the fallback, check that the application shell uses the expected `header`, `data-announcement-bar`, and `data-site-header` contracts. If a sticky panel has a gap while scrolled, ensure it uses `stuckOnly: true` rather than adding the announcement bar height.

## Dependency And Integration Context

The Hooks Ui Use Header Height module is not implemented in the application repository itself. It is assembled at runtime from the OpenFrame Frontend Core library, which this application consumes as its frontend-core npm dependency. The hook is a layout utility within that library and has no NATS, GraphQL, or network-service dependency.

Its integration boundary is the rendered DOM produced by the site's navigation and announcement surfaces. Consumers depend on the numeric result; the hook depends on those surfaces preserving the documented selectors and transform convention.
