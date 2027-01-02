# Ui Site Header Top Hooks

The Ui Site Header Top Hooks module provides a viewport-aware measurement of the top edge of the site header. Its single hook, `useSiteHeaderTop`, is intended for full-screen surfaces that must align exactly with a header whose position changes as the page scrolls, an announcement bar is dismissed or wraps, or the browser viewport is resized.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this repository's web application. The source is [`use-site-header-top.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-site-header-top.ts).

## Module Scope

Ui Site Header Top Hooks contains one public hook:

- `useSiteHeaderTop(): number` returns the current top coordinate of the site header in CSS pixels.
- The value is clamped to zero and rounded to the nearest whole pixel.
- It uses the same site-header selector as the related header-height implementation in the OpenFrame OSS Library.
- It is a client-side hook with a server-rendering fallback of `0`.

The module measures position rather than height. This distinction is important: a header may retain its height while its top edge moves off-screen after scrolling.

## Architectural Role

The hook sits between the browser layout system and overlay components. It does not render markup, own header state, or perform navigation. Instead, it subscribes to layout changes and exposes a React-friendly snapshot that consumers can use for positioning.

```mermaid
flowchart LR
    Browser["Browser Layout"] --> Header["Site Header"]
    Browser --> Body["Document Body"]
    Header --> Geometry["getBoundingClientRect()"]
    Body --> Resize["ResizeObserver"]
    Browser --> WindowResize["Window Resize Event"]
    Geometry --> Hook["useSiteHeaderTop"]
    Resize --> Hook
    WindowResize --> Hook
    Hook --> Surface["Full-Screen Surface"]
```

### Responsibilities

The module is responsible for:

1. Subscribing to changes that can affect header position.
2. Reading the header's current top edge from the DOM.
3. Normalizing the measurement to a non-negative integer.
4. Integrating the external measurement with React through `useSyncExternalStore`.
5. Providing a deterministic server snapshot.

The module is not responsible for:

- Rendering the header or announcement bar.
- Deciding whether the header is sticky or hidden.
- Measuring the header's height.
- Applying styles to an overlay.
- Managing scroll state directly.

## Core API

### `useSiteHeaderTop`

```typescript
useSiteHeaderTop(): number
```

The hook returns the top coordinate of the element selected by `SITE_HEADER_SELECTOR`:

- When the header is at the top of the viewport, the result is normally `0`.
- Before a page has scrolled past an announcement bar, the result can represent the announcement bar's visible height.
- When the header has moved above the viewport, the result is clamped back to `0`.
- When the header cannot be found, the DOM measurement also resolves to `0`.

The returned integer is suitable for use as a pixel offset in a surface or positioning calculation. Consumers should still account for their own stacking context, safe areas, and overlay dimensions.

## Measurement Algorithm

The measurement is intentionally small and synchronous:

1. Query the document using `SITE_HEADER_SELECTOR`.
2. Call `getBoundingClientRect()` on the matched element when it exists.
3. Read its `top` coordinate.
4. Use `0` when no matching element exists.
5. Round the result with `Math.round`.
6. Clamp negative values with `Math.max(0, ...)`.

```mermaid
flowchart TD
    Start["Read Header Top"] --> Query["Query SITE_HEADER_SELECTOR"]
    Query --> Found{{"Header Found?"}}
    Found -->|"No"| Zero["Use 0"]
    Found -->|"Yes"| Rect["Read Bounding Client Rect"]
    Rect --> Round["Round top Coordinate"]
    Round --> Clamp["Clamp to Minimum 0"]
    Zero --> Result["Return Integer Pixel Offset"]
    Clamp --> Result
```

This algorithm prevents negative offsets from placing an overlay above the viewport. It also makes the missing-header case safe during mounting, route transitions, or partial rendering.

## React External Store Integration

`useSiteHeaderTop` uses React's `useSyncExternalStore` rather than storing the measurement in component-local state. The browser DOM is the source of truth, and the hook supplies three pieces of the external-store contract:

- `subscribe`: registers and unregisters layout-change listeners.
- `readTop`: reads the current DOM snapshot.
- `() => 0`: supplies the server snapshot used during server rendering.

```mermaid
sequenceDiagram
    participant Consumer as "Overlay Component"
    participant React as "React"
    participant Hook as "useSiteHeaderTop"
    participant DOM as "Browser DOM"
    participant Observer as "ResizeObserver"

    Consumer->>React: "Render hook"
    React->>Hook: "Subscribe and read snapshot"
    Hook->>DOM: "Query header and read top"
    DOM-->>Hook: "Top coordinate"
    Hook-->>React: "Rounded non-negative value"
    React-->>Consumer: "Render with offset"
    Observer-->>Hook: "Body size changed"
    React->>Hook: "Read fresh snapshot"
    Hook->>DOM: "Measure header again"
    DOM-->>React: "Updated top coordinate"
    React-->>Consumer: "Re-render with new offset"
```

Using the external-store contract helps React coordinate reads with updates and avoids treating a DOM measurement as an ordinary one-time render value.

## Subscription Lifecycle

The `subscribe` function creates a `ResizeObserver` and observes `document.body`. It also listens for the global `resize` event. Both sources invoke the same `onChange` callback supplied by React.

### Subscription Setup

A subscription is established when React needs to observe the hook's external snapshot. The observer watches the body because changes to content above the header, including announcement-bar wrapping or dismissal, can alter the header's position without changing the header element itself.

### Change Sources

The hook reacts to:

- Body resize notifications, which cover layout changes that affect the vertical arrangement.
- Window resize events, which cover viewport changes and responsive layout transitions.

The callback does not calculate a value directly. It signals React to read the snapshot again through `readTop`, keeping measurement logic in one place.

### Cleanup

The subscription returns a cleanup function that:

1. Disconnects the `ResizeObserver`.
2. Removes the window resize listener.

This prevents observers and global listeners from remaining active after the consuming component is unmounted or the subscription is replaced.

```mermaid
stateDiagram-v2
    [*] --> Unsubscribed
    Unsubscribed --> Subscribed: "React calls subscribe"
    Subscribed --> SnapshotInvalidated: "Body resize or window resize"
    SnapshotInvalidated --> Subscribed: "React reads readTop"
    Subscribed --> Unsubscribed: "Cleanup disconnects observer and listener"
```

## Server Rendering and Hydration

The hook is marked as a client module and reads browser globals only from the subscription and snapshot functions used in the browser. The server snapshot passed to `useSyncExternalStore` always returns `0`.

This behavior provides a deterministic first server render when the document does not exist. After hydration, React can subscribe to the browser DOM and replace the fallback with the measured coordinate. Consumers should therefore tolerate a first value of `0` and avoid depending on the measurement for server-only output.

```mermaid
flowchart LR
    Server["Server Render"] --> ServerSnapshot["Server Snapshot: 0"]
    ServerSnapshot --> Markup["Hydratable Markup"]
    Markup --> Hydrate["Client Hydration"]
    Hydrate --> Subscribe["Attach Resize Observer and Window Listener"]
    Subscribe --> ClientSnapshot["Read Live Header Top"]
    ClientSnapshot --> Update["Update Overlay Position"]
```

## Relationship to Header Height Measurement

The hook imports `SITE_HEADER_SELECTOR` from the OpenFrame OSS Library's header-height hook. Sharing that selector is a contract: both hooks identify the same site-header element even though they measure different properties.

- Header-height logic answers how much vertical space the header and announcement bar occupy.
- Ui Site Header Top Hooks answers where the header's top edge currently appears in the viewport.

The top measurement is especially useful for a full-screen surface that must overlap the header precisely. A height measurement alone cannot distinguish a header that is fully visible from one translated above the viewport.

## Runtime Data Flow

```mermaid
flowchart TD
    Layout["Page Layout Changes"] --> BodyResize["Body Resize Notification"]
    Viewport["Viewport Changes"] --> WindowResize["Window Resize Event"]
    BodyResize --> Signal["External Store Change Signal"]
    WindowResize --> Signal
    Signal --> Read["readTop Snapshot Reader"]
    Read --> Selector["Locate Site Header"]
    Selector --> Geometry["Read Header Top Geometry"]
    Geometry --> Normalize["Round and Clamp"]
    Normalize --> ReactSnapshot["React Snapshot"]
    ReactSnapshot --> Overlay["Overlay Uses Pixel Offset"]
```

## Usage Guidance

A consumer can use the hook as a positioning input for a client-side overlay:

```tsx
'use client';

import { useSiteHeaderTop } from '@flamingo-stack/openframe-frontend-core';

export function FullScreenSurface() {
  const headerTop = useSiteHeaderTop();

  return (
    <div
      style={{ top: `${headerTop}px` }}
      aria-label="Full-screen surface"
    />
  );
}
```

The example demonstrates the intended data flow: the surface owns its rendering and styling, while Ui Site Header Top Hooks supplies only the current offset. The exact import path may vary by the consuming application's package-export configuration; use the package's configured public entry point rather than reaching into an internal source path.

## Edge Cases and Behavioral Guarantees

| Situation | Returned behavior | Reason |
| --- | --- | --- |
| Header is aligned with the viewport top | `0` | The header's top coordinate is zero. |
| Announcement bar is visible above the header | Positive pixel offset | The header's top edge begins below the bar. |
| Header moves above the viewport | `0` | Negative coordinates are clamped. |
| Header is temporarily absent | `0` | The query fallback is zero. |
| Header or body layout changes | Fresh measurement after notification | The observer invalidates the external snapshot. |
| Browser viewport changes size | Fresh measurement after resize event | Responsive layout can move the header. |
| Server render | `0` | The server snapshot has no DOM dependency. |
| Consumer unmounts | Observers and listeners are removed | The subscription cleanup releases resources. |

## Performance Considerations

The hook performs a synchronous geometry read only when React reads the external snapshot after a change notification. The observer callback itself does not perform layout work beyond notifying React. This keeps the subscription mechanism simple and centralizes DOM measurement in `readTop`.

Consumers should avoid creating additional window resize listeners solely to duplicate this measurement. If several overlay elements need the same value, prefer reading the hook once in their shared parent and passing the result down as a prop when that better matches the component structure.

## Testing Considerations

Tests for consumers or the hook should cover:

- A matching header whose rectangle has a zero top coordinate.
- A positive top coordinate caused by content above the header.
- A negative top coordinate that must become zero.
- No matching header element.
- A body resize notification causing React to request a new snapshot.
- A window resize event causing React to request a new snapshot.
- Cleanup disconnecting the observer and removing the window listener.
- The server snapshot returning zero without accessing the DOM.

When testing in a DOM simulator, provide compatible mocks for `ResizeObserver`, `window.addEventListener`, `window.removeEventListener`, and `getBoundingClientRect`. The selector used by the test fixture should match the shared `SITE_HEADER_SELECTOR` contract.

## Operational Summary

Ui Site Header Top Hooks is a focused layout adapter. It turns the live site-header geometry into a stable React snapshot, observes the layout boundaries most likely to move the header, and safely falls back to zero during server rendering or when the header is unavailable. Its narrow API lets full-screen surfaces align with the header without coupling those surfaces to header implementation details.
