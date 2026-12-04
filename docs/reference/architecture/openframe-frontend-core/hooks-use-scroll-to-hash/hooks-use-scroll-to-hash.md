# Hooks Use Scroll To Hash

The Hooks Use Scroll To Hash module provides a client-side React hook for deep-link navigation within a page. It reads the current URL fragment, waits for the page to become ready, resolves the matching element, and scrolls that element into view while accounting for sticky page chrome.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package. The documented source is [use-scroll-to-hash.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-scroll-to-hash.ts).

## Purpose And Scope

Hooks Use Scroll To Hash addresses a common single-page application problem: a URL can contain a fragment before the corresponding content exists in the DOM. This occurs when content is rendered by a Radix accordion, loaded by SWR, or mounted after another readiness condition changes.

The hook coordinates four concerns:

- Reading and normalizing `window.location.hash`.
- Distinguishing navigation hashes from hashes written by scroll-position synchronization.
- Polling with `requestAnimationFrame` until a lazily mounted target is available.
- Delegating scrolling to the shared `scrollElementIntoView` utility with an optional header offset.

It performs no data fetching and does not render UI. Its observable effect is a scroll operation and the associated browser event handling.

## Position In The Frontend Architecture

Hooks Use Scroll To Hash is a small orchestration layer in the frontend-core artifact. The application supplies a readiness dependency; the hook coordinates browser location events and shared hash and scrolling utilities.

```mermaid
flowchart LR
    Page["Page Or Component"] --> Hook["useScrollToHash"]
    Page --> Ready["Readiness Dependency"]
    Hook --> Location["Window Location Hash"]
    Hook --> Hash["Hash Navigation Utilities"]
    Hook --> Scroll["Scroll Into View Utility"]
    Scroll --> Target["Resolved DOM Element"]
```

The application repository consumes the hook as part of the `@flamingo-stack/openframe-frontend-core` npm artifact. The artifact version recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Core Components

### `UseScrollToHashOptions`

`UseScrollToHashOptions` configures the scroll position:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `headerOffset` | `number` | `0` | Number of pixels to subtract for sticky headers or other fixed chrome. |

The option is read on every effect evaluation. A changed offset therefore causes the hook effect to clean up and establish a new listener and polling context.

### `useScrollToHash`

```typescript
useScrollToHash(readyDep?: unknown, options?: UseScrollToHashOptions): void
```

Parameters:

- `readyDep`: Any value that controls when the target is expected to be available. The default is `true`, which runs the initial check on mount. `null` and `false` explicitly disable the effect.
- `options`: Optional scroll configuration, currently supporting `headerOffset`.

Return value:

- `void`. The hook exposes no state, ref, callback, or status object.

## Processing Flow

The effect runs when `readyDep` or the resolved `headerOffset` changes. It first performs an immediate attempt, then subscribes to `hashchange` so browser history navigation and same-page hash navigation can trigger another attempt.

```mermaid
flowchart TD
    Start["Effect Starts"] --> Browser["Confirm Browser Environment"]
    Browser --> Enabled{{"Ready Dependency Enabled?"}}
    Enabled -->|"No"| Stop["Do Nothing"]
    Enabled -->|"Yes"| Attempt["Try To Resolve Hash"]
    Attempt --> Synced{{"Scroll-Synced Hash?"}}
    Synced -->|"Yes"| WaitEvent["Wait For Hash Change Or Dependency Change"]
    Synced -->|"No"| Normalize["Normalize Fragment"]
    Normalize --> Empty{{"Fragment Present?"}}
    Empty -->|"No"| WaitEvent
    Empty -->|"Yes"| Poll["Poll With requestAnimationFrame"]
    Poll --> Found{{"Target Element Found?"}}
    Found -->|"Yes"| Scroll["Scroll With Header Offset"]
    Found -->|"No"| Limit{{"Polling Limit Reached?"}}
    Limit -->|"No"| Poll
    Limit -->|"Yes"| WaitEvent
    Scroll --> WaitEvent
```

### Effect Activation

The hook is client-only and guards against a missing `window`. Although the source file is marked `'use client'`, the runtime guard also makes the effect safe when evaluated in environments that do not expose browser globals.

The effect is skipped when either of these conditions is true:

- `readyDep === null`
- `readyDep === false`

All other values, including `undefined`, zero, an empty string, and other falsy values, allow the effect to run. This is intentional because the contract specifically treats only `null` and `false` as disabled states.

### Hash Normalization And Filtering

Before looking up an element, the hook checks `isScrollSyncedHash()`. A scroll-synchronized hash represents a position already restored by the browser and mirrored into the URL by a scroll spy. Treating it as a fresh navigation could cause an unnecessary jump after reload or history navigation.

For navigation hashes, `normalizeHashFragment` is applied and the leading `#` is removed. An empty normalized fragment ends the attempt without scheduling a poll. Normalization also heals malformed multi-fragment values so the target lookup can succeed for deep links that did not pass through the application's same-page navigation helper.

### Target Resolution And Polling

The target is resolved by `getHashTargetElement`. The lookup supports raw and decoded forms of the fragment, allowing encoded URL fragments to match the unencoded IDs rendered by page rows.

If the element is not immediately available, the hook schedules another check using `requestAnimationFrame`. The poll allows approximately one second at 60 frames per second, capped by `MAX_POLL_FRAMES` at 60 frames. This gives lazy content time to mount without leaving an indefinite animation-frame loop active.

When a target is found, the hook calls `scrollElementIntoView` with:

```typescript
{ headerOffset }
```

The shared utility owns the actual scroll behavior and any scrollable-ancestor handling. Hooks Use Scroll To Hash only decides when and what to scroll to.

## Event And Cleanup Lifecycle

```mermaid
sequenceDiagram
    participant Page as Page Component
    participant Hook as useScrollToHash
    participant Window as Browser Window
    participant DOM as Document
    participant Scroll as Scroll Utility

    Page->>Hook: Render with readyDep
    Hook->>Window: Read location.hash
    Hook->>DOM: Resolve target element
    alt Target is available
        Hook->>Scroll: Scroll target with headerOffset
    else Target is not available
        Hook->>Window: Schedule requestAnimationFrame polling
        Window-->>Hook: Target becomes available
        Hook->>DOM: Resolve target element
        Hook->>Scroll: Scroll target with headerOffset
    end
    Hook->>Window: Listen for hashchange
    Window-->>Hook: hashchange event
    Hook->>DOM: Retry hash resolution
    Page-->>Hook: Dependency or unmount cleanup
    Hook->>Window: Remove hashchange listener
    Hook->>Window: Cancel pending animation frame
```

Each effect instance owns its listener and animation-frame ID. Cleanup:

1. Removes the `hashchange` listener.
2. Cancels any pending animation frame.
3. Clears the stored frame ID.

When a new attempt starts, any poll from a previous attempt is canceled first. This prevents overlapping polling loops from invoking the scroll utility twice.

## Why The Readiness Dependency Exists

A fragment can be present in the URL while its target is not yet present in the DOM. A consuming page can pass a data or rendering milestone as `readyDep` so the hook retries after that milestone changes.

Typical readiness sources include:

- A loaded collection that renders the target row.
- An expanded accordion state that mounts the target content.
- A page-level initialization flag.
- A stable value that becomes available after client hydration.

For a target that is present in the initial server-rendered markup, the default `readyDep = true` is sufficient.

## Usage Pattern

The following example shows a page that waits for content before resolving a fragment and reserves space for a sticky header:

```tsx
import { useScrollToHash } from '@flamingo-stack/openframe-frontend-core';

export function KnowledgePage({ sections }: { sections: unknown[] | null }) {
  useScrollToHash(sections !== null, { headerOffset: 72 });

  return null;
}
```

The example uses `sections !== null` rather than relying on a generic falsy check. This matches the hook's explicit activation contract: `false` disables the hook, while any other value permits the effect to run.

## Behavioral Guarantees

The implementation provides these guarantees:

- It attempts the current hash immediately after the effect activates.
- It responds to `hashchange`, including browser back and forward navigation.
- It does not treat a scroll-spy-synchronized hash as a new navigation request.
- It tolerates targets that mount asynchronously for a bounded polling interval.
- It supports encoded fragments through raw-then-decoded target resolution.
- It applies a caller-provided sticky-header offset.
- It does not retain event listeners or animation frames after cleanup.
- It avoids competing polls when a new attempt supersedes an old one.

## Edge Cases And Failure Modes

### Missing Or Empty Hash

If the URL has no hash, or normalization produces an empty fragment, the hook exits without scrolling and waits for a later event or dependency change.

### Target Never Mounts

If no element matches the normalized fragment within the polling window, the hook stops polling. It does not throw, report an error, or retry indefinitely.

### Scroll-Synchronized Hash

A hash written by scroll-position synchronization is deliberately ignored by the navigation path. The browser's restored scroll position remains authoritative unless the scroll spy determines that the position and hash disagree.

### Multiple Effect Triggers

Changing `readyDep` or `headerOffset` recreates the effect. Cleanup from the prior instance removes its event listener and cancels its frame. The new attempt also cancels any frame it owns before starting another poll.

### Server Rendering

The hook performs no work when `window` is unavailable. Components can therefore include it in client-rendered page code without attempting DOM access during server rendering.

### Sticky Headers And Fixed Chrome

The offset is passed to the shared scroll utility rather than applied by changing the target's layout. Consumers should provide the measured height of fixed or sticky elements that would otherwise cover the target.

## Testing Considerations

Tests for consumers or the library should cover behavior rather than implementation timing alone:

- The default mount attempt uses the current hash.
- `null` and `false` readiness dependencies skip work.
- A target that appears during animation-frame polling is eventually scrolled to.
- A missing target stops after the bounded number of frames.
- The configured `headerOffset` reaches `scrollElementIntoView`.
- `hashchange` triggers a new attempt.
- Cleanup removes the event listener and cancels a pending frame.
- Scroll-synchronized hashes do not invoke the scroll utility.
- Encoded fragments resolve the corresponding rendered element.

When using fake timers or mocked animation frames, make the frame limit explicit in the test setup. The production implementation uses `requestAnimationFrame`, not a wall-clock timeout.

## Dependencies And Responsibilities

| Dependency | Responsibility in Hooks Use Scroll To Hash |
| --- | --- |
| React `useEffect` | Controls activation, dependency changes, browser event subscription, and cleanup. |
| `getHashTargetElement` | Resolves a raw or decoded fragment to a DOM element. |
| `isScrollSyncedHash` | Prevents scroll-spy state from being mistaken for a navigation request. |
| `normalizeHashFragment` | Produces the canonical fragment used for lookup. |
| `scrollElementIntoView` | Performs the actual scroll with the configured header offset. |
| Browser `hashchange` event | Signals fragment changes from navigation and history traversal. |
| Browser animation-frame API | Provides bounded polling while lazy content mounts. |

The hook intentionally does not duplicate the policies implemented by the shared hash-navigation and scrolling utilities. Changes to those utilities can therefore affect resolution or scroll positioning without changing the hook's public API.

## Maintenance Notes

When changing this module, preserve the following invariants:

1. Keep browser-only operations inside the effect and retain the `window` guard.
2. Keep cleanup symmetric with setup for both the event listener and animation frame.
3. Preserve the distinction between navigation hashes and scroll-synchronized hashes.
4. Keep polling bounded so a malformed or missing fragment cannot create an unbounded render-loop workload.
5. Pass the header offset to the shared scroll utility instead of implementing a second scrolling algorithm here.
6. Update tests when the activation contract or fragment normalization behavior changes.

The module is part of the OpenFrame Frontend Core artifact rather than an application-specific page. Application changes should generally consume the hook and provide an appropriate readiness dependency; changes to fragment semantics or scroll mechanics belong in the shared utilities or this library module where the behavior is centralized.
