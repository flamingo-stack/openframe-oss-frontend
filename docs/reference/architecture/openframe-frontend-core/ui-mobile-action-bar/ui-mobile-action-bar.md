# Ui Mobile Action Bar

The Ui Mobile Action Bar module provides the shared coordination layer for page-level actions that are pinned to the bottom of phone and tablet viewports. It does not render the action bar itself. Instead, it lets the rendered bar publish its measured height and lets surrounding layout elements respond when an overlaid surface temporarily covers the bar.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by applications in this repository. Its implementation is available in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/mobile-action-bar.ts).

## Purpose And Scope

Ui Mobile Action Bar solves two layout-coordination problems:

1. **Clearance:** floating controls, such as a chat button, can reserve space above the window-pinned action bar.
2. **Overlay coordination:** a surface such as a chat sheet can temporarily cover the action bar without moving the underlying page content.

The module uses a small module-level external store rather than React context. This is intentional: the action bar is rendered inside a page, while consumers that need its dimensions or coverage state may live elsewhere in the surrounding layout.

## Architecture Overview

The module has four public hooks and four internal store concepts:

```mermaid
flowchart TD
    Bar["Rendered Mobile Action Bar"] -->|"ResizeObserver measurements"| Report["useReportMobileActionBar"]
    Report --> Heights["Element-to-height map"]
    Heights --> Publish["publish()"]
    Publish --> Tallest["Tallest reported height"]
    Cover["Overlay Surface"] -->|"active state"| CoverHook["useCoverMobileActionBar"]
    CoverHook --> Covers["Active cover count"]
    Tallest --> Store["External store notifications"]
    Covers --> Store
    Store --> HeightHook["useMobileActionBarHeight"]
    Store --> CoveredHook["useMobileActionBarCovered"]
    HeightHook --> Layout["Clearance-aware layout"]
    CoveredHook --> Overlay["Overlay and composer layout"]
```

### Store State

The module keeps state in module scope:

- `heights` maps every currently observed action-bar element to its measured height.
- `tallest` stores the maximum height across all observed bars.
- `covers` counts active surfaces that cover the action bar.
- `listeners` contains subscriptions created by `useSyncExternalStore`.

The map and maximum support multiple mounted surfaces. If more than one page action bar is observed during a transition, the published height remains large enough for the tallest bar. When an observed element unmounts, its entry is removed and the maximum is recalculated.

## Public Hooks

### `useReportMobileActionBar`

`useReportMobileActionBar(ref)` connects a mounted action-bar element to the module store.

Behavior:

- Reads the element from the supplied `RefObject` after the component mounts.
- Does nothing when the ref is empty.
- Does nothing when `ResizeObserver` is unavailable.
- Observes size changes with `ResizeObserver`.
- Publishes `getBoundingClientRect().height` whenever the element is resized.
- Removes the element from the store and republishes the height during cleanup.

A hidden responsive action bar is expected to measure as zero. This allows the same hook to work across breakpoints without requiring a separate visibility protocol.

### `useMobileActionBarHeight`

`useMobileActionBarHeight()` returns the tallest currently reported action-bar height.

It is intended for elements that must avoid being obscured by the bar, for example:

- floating chat or help controls;
- bottom-aligned notifications;
- page content that needs dynamic bottom padding;
- controls positioned relative to the viewport rather than the page flow.

The client snapshot is the current `tallest` value. The server snapshot is always `0`, which keeps server rendering deterministic and avoids assuming a browser viewport during hydration.

### `useCoverMobileActionBar`

`useCoverMobileActionBar(active)` marks an overlaid surface as covering the page action bar while `active` is true.

The hook uses a reference count rather than a boolean assignment. This permits multiple independently mounted surfaces to cover the bar safely: the bar remains covered until the final active surface cleans up.

Coverage does not remove the bar's measured height. The page keeps its existing layout room while the overlay is active, so content beneath the scrim does not shift. Consumers use the coverage signal to adjust the overlay or composer presentation instead.

### `useMobileActionBarCovered`

`useMobileActionBarCovered()` returns `true` when at least one active surface has called `useCoverMobileActionBar(true)`.

Like the height hook, it subscribes through `useSyncExternalStore`. Its server snapshot is `false`, so server-rendered markup assumes that no overlay currently covers the action bar.

## Runtime Data Flow

The normal measurement path begins when a page renders its action bar. The overlay path is independent and can run concurrently.

```mermaid
sequenceDiagram
    participant Page as Page
    participant Bar as Action Bar
    participant Observer as ResizeObserver
    participant Store as Module Store
    participant Consumer as Layout Consumer
    Page->>Bar: Mount with a ref
    Bar->>Observer: Register the element
    Observer->>Store: Report measured height
    Store->>Store: Recalculate tallest height
    Store-->>Consumer: Notify external-store subscribers
    Consumer->>Store: Read current height
    Consumer-->>Page: Reserve clearance above the bar
    Note over Bar,Store: Unmounting disconnects observation and removes the element
```

Coverage follows a separate lifecycle:

```mermaid
flowchart LR
    Surface["Overlay Surface Active"] --> Start["useCoverMobileActionBar(true)"]
    Start --> Increment["Increment cover count"]
    Increment --> Notify["Notify subscribers"]
    Notify --> Covered["useMobileActionBarCovered returns true"]
    Surface --> Stop["Overlay Surface Unmounts or Deactivates"]
    Stop --> Decrement["Decrement cover count"]
    Decrement --> Recheck{"Any covering surfaces remain?"}
    Recheck -->|"Yes"| Covered
    Recheck -->|"No"| Uncovered["useMobileActionBarCovered returns false"]
```

## Responsive Behavior

The action bar is described by the source implementation as visible below the `md` breakpoint and hidden from `md` upward. The module itself does not evaluate the breakpoint. It relies on the rendered element's actual dimensions:

- visible mobile or tablet bar: its measured height is published;
- hidden bar: its measured height is zero;
- no mounted bar: the published height is zero;
- desktop layout: consumers receive zero when the responsive bar is hidden.

This keeps breakpoint behavior in the component that owns presentation while keeping this module focused on measurement and coordination.

## Integration Pattern

A page action-bar component supplies a ref to the rendered bar and calls the reporting hook. A separate floating control reads the published height.

```tsx
import { useRef } from 'react';
import {
  useMobileActionBarHeight,
  useReportMobileActionBar,
} from '@flamingo-stack/openframe-frontend-core';

export function PageActionsAndFloatingControl() {
  const actionBarRef = useRef<HTMLElement | null>(null);
  const actionBarHeight = useMobileActionBarHeight();

  useReportMobileActionBar(actionBarRef);

  return (
    <>
      <nav ref={actionBarRef} aria-label="Page actions">
        {/* Responsive page actions render here. */}
      </nav>
      <button
        type="button"
        style={{ bottom: `calc(${actionBarHeight}px + 1rem)` }}
      >
        Open chat
      </button>
    </>
  );
}
```

An overlay surface reports coverage for its active lifetime and uses the coverage hook to coordinate its presentation.

```tsx
import {
  useCoverMobileActionBar,
  useMobileActionBarCovered,
} from '@flamingo-stack/openframe-frontend-core';

export function MobileChatSheet({ open }: { open: boolean }) {
  useCoverMobileActionBar(open);
  const actionBarCovered = useMobileActionBarCovered();

  if (!open) return null;

  return (
    <section
      aria-label="Chat"
      data-action-bar-covered={actionBarCovered}
    >
      {/* Chat messages and composer render here. */}
    </section>
  );
}
```

The examples show the coordination contract only. The module does not prescribe the action-bar markup, CSS, breakpoint implementation, chat sheet, or composer layout.

## Lifecycle And Cleanup

### Reporting Lifecycle

1. The reporting hook runs its effect after mount.
2. It obtains the current element from the ref.
3. It creates and attaches a `ResizeObserver`.
4. Each resize updates the element's entry and recalculates the maximum.
5. Cleanup disconnects the observer, deletes the element's entry, and recalculates the maximum.

The effect depends on the ref object. Consumers should provide a stable ref object so observation is not unnecessarily recreated.

### Coverage Lifecycle

1. An active overlay increments `covers` once when its effect runs.
2. The hook notifies subscribers immediately.
3. Deactivation or unmount cleanup decrements `covers`.
4. Cleanup notifies subscribers again.

Because coverage is reference-counted, every increment is paired with the cleanup from the same effect instance.

## External Store And Rendering Guarantees

`useSyncExternalStore` provides the React integration point for this module-level state:

- subscribers are notified only when the published height changes or coverage changes;
- height consumers read the current maximum height;
- coverage consumers derive a boolean from the cover count;
- server snapshots are stable and browser-independent;
- the store works without adding a provider to the component tree.

The height publisher avoids redundant height notifications: `publish()` recalculates the maximum and returns early when it has not changed. Coverage notifications are sent for every coverage lifecycle transition because the boolean may change when the count crosses zero.

## Edge Cases And Constraints

- **No `ResizeObserver`:** the reporting hook exits without registering the element. Height consumers remain at the current store value, normally zero.
- **Empty ref:** the reporting hook exits when `ref.current` is not available during the effect.
- **Multiple bars:** all observed elements contribute to the maximum height rather than replacing one another.
- **Bar removal:** cleanup removes the element and can reduce the published height.
- **Nested overlays:** multiple active covering surfaces are supported through the `covers` counter.
- **Server rendering:** height starts at `0` and coverage starts as `false` on the server.
- **Hidden responsive bar:** a bar that has no rendered height contributes zero.
- **Measurement source:** height is taken from `getBoundingClientRect().height`, so borders and layout effects reflected in the element's bounding box are part of the reported value.

## Testing And Maintenance Guidance

Changes to this module should preserve the following invariants:

1. An observed element is removed from `heights` when its reporting hook cleans up.
2. `tallest` never becomes negative and is recalculated after additions and removals.
3. `covers` returns to its previous value when an overlay deactivates or unmounts.
4. Server snapshots remain `0` for height and `false` for coverage.
5. A resize notification is not emitted when the maximum height is unchanged.
6. Consumers do not need a provider to subscribe to the store.

When testing the reporting hook, mock `ResizeObserver`, trigger resize callbacks, and verify both height updates and cleanup. When testing overlays, mount multiple active instances and verify that the covered state remains true until the final instance is removed.

## Dependency And Ownership Boundary

Ui Mobile Action Bar is a UI coordination utility from `@flamingo-stack/openframe-frontend-core`. It has no network, persistence, routing, or NATS responsibilities. Its runtime dependencies are React's effect and external-store APIs plus the browser's `ResizeObserver` and element measurement APIs.

The consuming application owns:

- the visual action-bar component;
- responsive visibility and styling;
- the floating controls that use the reported height;
- overlay and composer presentation;
- browser support policy and any `ResizeObserver` fallback.

The library module owns only the shared measurement, notification, and coverage state described above.

## Source Reference

- [OpenFrame Frontend Core `mobile-action-bar.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/mobile-action-bar.ts)
