# Mobile Action Bar Ui

The Mobile Action Bar Ui module provides the coordination hooks that let a page-level mobile action bar report its rendered height and let surrounding interface chrome respond to that bar. It is implemented by the `openframe-frontend-core` library and is consumed by applications in this repository through the pinned frontend-core package.

The module does not render an action bar. Instead, it supplies a small module-level external store for two pieces of layout state:

- The tallest currently mounted mobile action bar.
- Whether one or more overlaid surfaces currently cover the bar.

Source implementation: [mobile-action-bar.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/mobile-action-bar.ts).

## Purpose and Scope

Mobile action bars are pinned to the bottom of the window on phone and tablet layouts and are hidden from the `md` breakpoint upward. Other interface elements, such as a floating chat button, need to know how much bottom space the bar occupies. An overlaid surface, such as a chat sheet, may also need to temporarily cover the bar while preserving the page layout beneath its scrim.

Mobile Action Bar Ui addresses these coordination problems without introducing React context or requiring the bar and its consumers to share a component subtree. The bar reports itself by DOM reference, while layout chrome reads the resulting state through external-store hooks.

## Architecture Overview

The implementation consists of one private store and four public hooks. The store tracks measurements by element, derives the maximum height, tracks the number of active covers, and notifies subscribed React consumers when either value changes.

```mermaid
flowchart LR
    Bar["Rendered mobile action bar"] -->|"DOM ref"| Reporter["useReportMobileActionBar"]
    Reporter -->|"ResizeObserver measurement"| Heights["Element height map"]
    Heights -->|"Maximum height"| Store["Module external store"]
    Cover["Overlay surface"] -->|"active state"| CoverHook["useCoverMobileActionBar"]
    CoverHook -->|"Cover count"| Store
    Store -->|"Snapshot"| HeightHook["useMobileActionBarHeight"]
    Store -->|"Snapshot"| CoveredHook["useMobileActionBarCovered"]
    HeightHook --> Chrome["Surrounding layout chrome"]
    CoveredHook --> Surface["Overlay layout behavior"]
```

### Store Responsibilities

The module-level store uses four pieces of state:

- `heights`: a `Map<Element, number>` containing the latest measured height for each reporting element.
- `listeners`: a set of subscriber callbacks used by `useSyncExternalStore`.
- `tallest`: the published maximum height across all registered elements.
- `covers`: a counter representing the number of active overlay surfaces covering the bar.

The store is deliberately module-scoped. This allows a bar rendered inside a page to communicate with layout chrome rendered around that page without adding a provider or context boundary.

## Public Hooks

### `useReportMobileActionBar`

`useReportMobileActionBar(ref)` reports the bar associated with a React `RefObject<HTMLElement | null>`.

Behavior:

1. When the effect runs, it reads the current element from the supplied ref.
2. If there is no element, or if `ResizeObserver` is unavailable, it does nothing.
3. For a valid element, it creates a `ResizeObserver` and observes the element.
4. On each resize notification, it stores `element.getBoundingClientRect().height` and republishes the maximum height.
5. On cleanup, it disconnects the observer, removes the element from the height map, and republishes the remaining maximum.

A hidden or otherwise zero-height bar reports `0` through its measured bounding rectangle. When no bar remains registered, the derived height is also `0`.

### `useMobileActionBarHeight`

`useMobileActionBarHeight()` returns the current tallest reported action-bar height. It subscribes to the module store using `useSyncExternalStore`.

The height is useful for reserving bottom space around the bar, for example when positioning a floating control that must not overlap page actions. If multiple bars are mounted, the hook returns the largest measured height rather than the sum of their heights.

The server snapshot is `0`, which keeps server-rendered output deterministic before browser measurements are available.

### `useCoverMobileActionBar`

`useCoverMobileActionBar(active)` marks the page action bar as covered while `active` is true.

When activated, the hook increments the cover counter and notifies subscribers. When deactivated or unmounted, it decrements the counter and notifies subscribers again. The counter supports nested or concurrent covering surfaces: the bar remains covered until all active covers have been released.

The hook does not remove the bar from layout measurement. Its intended behavior is for an overlaid surface to step in front of the bar while the underlying page retains its original geometry.

### `useMobileActionBarCovered`

`useMobileActionBarCovered()` returns `true` when the cover counter is greater than zero. It also uses `useSyncExternalStore`, with a server snapshot of `false`.

Consumers can use this value to coordinate visual layering, overlay composition, or controls that should avoid competing with the covered bar.

## Measurement And Publication Flow

The measurement path is driven by browser resize notifications rather than by a fixed CSS value. This accommodates content changes, responsive sizing, and multiple simultaneously mounted bars.

```mermaid
flowchart TD
    Mount["Bar mounts"] --> Ref["Ref resolves to an element"]
    Ref --> Capability{{"ResizeObserver available?"}}
    Capability -->|"No"| NoMeasure["No observer is created"]
    Capability -->|"Yes"| Observe["Observe the element"]
    Observe --> Resize["Element resizes"]
    Resize --> Measure["Read bounding-rectangle height"]
    Measure --> Map["Update element height"]
    Map --> Max["Compute maximum registered height"]
    Max --> Changed{{"Maximum changed?"}}
    Changed -->|"No"| Stable["Keep current snapshot"]
    Changed -->|"Yes"| Publish["Update tallest and notify listeners"]
    Mount --> Unmount["Bar unmounts"]
    Unmount --> Disconnect["Disconnect observer and remove height"]
    Disconnect --> Max
```

The `publish` operation avoids unnecessary notifications when the derived maximum has not changed. Height updates from a shorter bar therefore do not cause a store update while a taller bar still determines the published value.

## Covering Flow

Covering is independent of measurement. A surface can cover the bar without changing its measured height, allowing the page beneath the surface to remain spatially stable.

```mermaid
sequenceDiagram
    participant Page as Page action bar
    participant Overlay as Overlay surface
    participant Store as Mobile Action Bar store
    participant Consumer as Layout consumer
    Overlay->>Store: Activate cover hook
    Store->>Store: Increment cover count
    Store-->>Consumer: Notify subscribers
    Consumer->>Store: Read covered snapshot
    Store-->>Consumer: Return true
    Note over Page,Consumer: The bar keeps its measured space while the overlay is active
    Overlay->>Store: Deactivate cover hook or unmount
    Store->>Store: Decrement cover count
    Store-->>Consumer: Notify subscribers
    Consumer->>Store: Read covered snapshot
    Store-->>Consumer: Return false when no covers remain
```

## Component Relationships

The public hooks form two related pairs:

| Hook | State written or read | Typical responsibility |
| --- | --- | --- |
| `useReportMobileActionBar` | Writes an element measurement | Attach to the rendered mobile action bar |
| `useMobileActionBarHeight` | Reads the tallest measurement | Offset or position surrounding chrome |
| `useCoverMobileActionBar` | Writes the active cover count | Register an overlay that covers the bar |
| `useMobileActionBarCovered` | Reads whether the count is nonzero | Adapt overlay-aware presentation |

The reporting and reading hooks are intentionally decoupled. A reporting component needs only a DOM ref, and a consumer needs only the hook; neither needs to import or wrap the other component.

## Lifecycle And Cleanup

### Reporting Lifecycle

- The observer is created inside an effect, so browser-only measurement is not attempted during server rendering.
- The observer is disconnected when the ref changes or the component unmounts.
- The element is removed from `heights` during cleanup.
- The maximum is recomputed after removal, ensuring stale bar heights do not remain published.

### Cover Lifecycle

- A cover is registered only when `active` is truthy.
- Each active effect instance contributes one count.
- Cleanup always removes that contribution.
- Multiple active covers are represented safely by the counter rather than a boolean assignment.

## Rendering And Server Behavior

The hooks use `useSyncExternalStore`, which provides a React-compatible subscription model for external mutable state and separate client and server snapshots.

| Hook | Client snapshot | Server snapshot |
| --- | --- | --- |
| `useMobileActionBarHeight` | Current `tallest` value | `0` |
| `useMobileActionBarCovered` | Whether `covers > 0` | `false` |

As a result, server-rendered pages start with no reserved mobile action-bar height and no active cover. Browser effects establish measurements and cover state after hydration.

## Dependency And Runtime Context

This module is supplied by the `@flamingo-stack/openframe-frontend-core` package. In this repository, that package is consumed from the pinned package preview version `0.0.1124`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"npm package 0.0.1124"| Core["openframe-frontend-core"]
    Core --> Module["Mobile Action Bar Ui"]
    Module --> React["React external-store APIs"]
    Module --> Browser["ResizeObserver and DOM measurements"]
```

The module itself does not make network requests, persist data, or depend on NATS. Its runtime inputs are React lifecycle events, DOM measurements, and the `active` value supplied to the covering hook.

## Usage Pattern

A page action bar can report its DOM element, while a nearby layout control reads the resulting height. An overlaid surface can register a cover for the duration of its visible state.

```tsx
import { useRef } from 'react';
import {
  useCoverMobileActionBar,
  useMobileActionBarCovered,
  useMobileActionBarHeight,
  useReportMobileActionBar,
} from '@flamingo-stack/openframe-frontend-core';

function PageActionBar() {
  const barRef = useRef<HTMLElement | null>(null);
  useReportMobileActionBar(barRef);

  return <footer ref={barRef}>Page actions</footer>;
}

function FloatingControl() {
  const actionBarHeight = useMobileActionBarHeight();

  return (
    <button style={{ bottom: actionBarHeight }}>
      Open chat
    </button>
  );
}

function ChatSheet({ open }: { open: boolean }) {
  useCoverMobileActionBar(open);
  const actionBarCovered = useMobileActionBarCovered();

  return <section data-action-bar-covered={actionBarCovered}>Chat</section>;
}
```

The example illustrates the coordination contract rather than a required visual implementation. The action bar element, floating control, and overlay may be rendered by separate parts of the application.

## Operational Considerations

### Multiple Bars

The store supports multiple registered elements. It publishes the maximum measured height, which prevents a consumer from underestimating the clearance needed when bars with different sizes are mounted simultaneously.

### Browser Support

If `ResizeObserver` is unavailable, the reporting hook does not establish a measurement. Consumers consequently see the current published value, normally `0` unless another bar has reported successfully.

### Hidden Responsive Bars

A responsive bar that is hidden reports a zero bounding-rectangle height. When all bars are hidden or unmounted, `useMobileActionBarHeight` returns `0`, matching the desktop layout where the mobile action bar is not displayed.

### Overlay Stability

Covering changes only the covered snapshot. It does not delete the measured height or alter the page's reserved space. This is important for surfaces that visually cover the bar while keeping the underlying page from jumping.

### Subscription Efficiency

The store notifies listeners only when a measurement changes the published maximum or when the cover count changes. Subscribers are removed through the cleanup function returned by `subscribe`.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library:

- [Mobile Action Bar Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/mobile-action-bar.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)
