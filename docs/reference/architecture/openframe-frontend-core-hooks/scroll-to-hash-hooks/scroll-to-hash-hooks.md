# Scroll To Hash Hooks

The Scroll To Hash Hooks module provides the `useScrollToHash` React hook from the `@flamingo-stack/openframe-frontend-core` artifact. It coordinates browser hash navigation with asynchronously rendered page content, scrolling to the element identified by `window.location.hash` after the page is ready.

The hook is designed for pages where the target may appear after hydration, a data fetch, or an expandable component mounts. It also avoids fighting with hashes that a scroll spy writes only to mirror the reader's current position.

## Module Scope

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`use-scroll-to-hash.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-scroll-to-hash.ts)
- **Consumed by:** OpenFrame OSS Frontend applications through the pinned frontend-core package.

The module contains one public options interface and one public hook. Its behavior is implemented by composing browser lifecycle APIs with hash-navigation and scrolling utilities from the same library.

## Architecture Overview

```mermaid
flowchart TD
    BrowserHash["Browser location hash"] --> Hook["useScrollToHash"]
    Ready["readyDep becomes usable"] --> Hook
    HashChange["hashchange event"] --> Hook
    Hook --> Synced["isScrollSyncedHash"]
    Hook --> Normalize["normalizeHashFragment"]
    Normalize --> Lookup["getHashTargetElement"]
    Lookup --> Scroll["scrollElementIntoView"]
    Scroll --> Target["Hash target element"]
```

`useScrollToHash` is an orchestration hook rather than a navigation-state store. It owns the effect, event listener, animation-frame polling, and cleanup. The utility functions own hash interpretation, target lookup, and viewport scrolling.

## Public API

### `UseScrollToHashOptions`

`UseScrollToHashOptions` currently supports one optional property:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `headerOffset` | `number` | `0` | Number of pixels to subtract for sticky page chrome when the target is scrolled into view. |

### `useScrollToHash`

```typescript
useScrollToHash(readyDep?: unknown, options?: UseScrollToHashOptions): void
```

#### `readyDep`

The first argument controls whether the hook should attempt navigation:

- It defaults to `true`, so pages with server-rendered targets can run immediately on mount.
- `null` and `false` skip the effect entirely.
- Any other value enables the effect.
- A reference or value change causes the effect to clean up and run again. This makes a data-readiness value useful for pages whose target is mounted after an asynchronous operation.

The hook does not interpret the value beyond the `null` and `false` skip conditions. A truthy object, number, string, or boolean enables the attempt.

#### `options`

The hook reads `options?.headerOffset` on each render and uses `0` when it is absent. Because the resolved offset is an effect dependency, changing it reinitializes the listener and any active poll with the new value.

## Processing Flow

```mermaid
flowchart TD
    Start["Effect starts"] --> Browser["Is a browser environment?"]
    Browser -->|"No"| Stop["Return without work"]
    Browser -->|"Yes"| ReadyCheck["Is readyDep null or false?"]
    ReadyCheck -->|"Yes"| Stop
    ReadyCheck -->|"No"| Attempt["Attempt hash navigation"]
    Attempt --> SyncedCheck{{"Is the hash scroll-synced?"}}
    SyncedCheck -->|"Yes"| Wait["Leave browser-restored position alone"]
    SyncedCheck -->|"No"| Normalize["Normalize the location hash"]
    Normalize --> HasHash{{"Does the hash identify a value?"}}
    HasHash -->|"No"| Wait
    HasHash -->|"Yes"| Poll["Start target lookup"]
    Poll --> Found{{"Target exists?"}}
    Found -->|"Yes"| Scroll["Scroll with header offset"]
    Found -->|"No"| Frames{{"At most 60 frames elapsed?"}}
    Frames -->|"Yes"| PollAgain["Request the next animation frame"]
    PollAgain --> Poll
    Frames -->|"No"| Wait
```

The initial attempt runs synchronously inside the effect. If the target is not present, the hook retries on successive `requestAnimationFrame` callbacks for up to approximately one second at 60 frames per second. The poll ends as soon as the target is found or the frame budget is exhausted.

## Hash Navigation Behavior

### Normalization

The hook obtains `window.location.hash`, passes it to `normalizeHashFragment`, and removes the leading `#` before lookup. This allows malformed multi-fragment input to be repaired before target resolution. An empty normalized fragment produces no scroll attempt.

### Target Lookup

`getHashTargetElement` resolves the normalized identifier. The hook's source comments document a raw-then-decoded lookup strategy, allowing encoded URL fragments to match the unencoded IDs rendered by rows or other page elements.

### Scroll-Synced Hashes

Before normal navigation, the hook calls `isScrollSyncedHash`. A scroll spy can write the current section into the URL with a history-preserving hash replacement. That hash is a mirror of the reader's position, not a request to move the reader. Ignoring it prevents a reload or browser back/forward restoration from being overridden by a second programmatic scroll.

This distinction produces two behaviors:

1. A genuine deep link scrolls to its target when the target becomes available.
2. A hash that represents a restored scroll position is left to the browser, avoiding scroll jumps.

## Event And Lifecycle Management

```mermaid
sequenceDiagram
    participant Component as "React component"
    participant Hook as "useScrollToHash"
    participant Window as "Browser window"
    participant DOM as "Rendered DOM"

    Component->>Hook: Render with readyDep and options
    Hook->>Window: Attempt current hash
    Hook->>DOM: Look up target
    alt Target is not mounted
        Hook->>Window: Request animation frame
        Window-->>Hook: Frame callback
        Hook->>DOM: Retry target lookup
    else Target is mounted
        Hook->>DOM: Scroll target into view
    end
    Window-->>Hook: hashchange
    Hook->>Window: Cancel prior poll
    Hook->>DOM: Attempt the new hash
    Component->>Hook: Unmount or dependencies change
    Hook->>Window: Remove hashchange listener
    Hook->>Window: Cancel outstanding animation frame
```

The effect performs these lifecycle operations:

1. It returns without accessing browser globals during server rendering.
2. It performs an immediate hash attempt.
3. It registers `tryScrollToHash` for `hashchange`, covering browser back/forward and synthetic same-page hash navigation that dispatches the event.
4. It removes the event listener during cleanup.
5. It cancels any outstanding animation-frame request during cleanup.
6. Before starting a new poll, it cancels an older poll so concurrent ticks cannot invoke scrolling twice.

## Dependency Responsibilities

| Dependency | Responsibility in the flow |
| --- | --- |
| `normalizeHashFragment` | Converts the browser hash into the canonical fragment form used for lookup. |
| `isScrollSyncedHash` | Identifies hashes that mirror an existing scroll position and must not trigger navigation. |
| `getHashTargetElement` | Finds the element corresponding to the normalized fragment, including encoded-fragment handling described by the hook. |
| `scrollElementIntoView` | Performs the actual scrolling and receives `headerOffset`. |

The scroll utility also accounts for the target's scrollable ancestor and declared scroll-margin behavior. The hook therefore supplies the navigation decision and timing while the utility supplies viewport-specific scrolling behavior.

## Timing And Readiness Model

The hook intentionally uses animation-frame polling instead of a single delayed timeout:

- It checks immediately, which supports targets already present in the initial render.
- It retries in sync with browser painting, giving lazy-mounted content an opportunity to enter the DOM.
- Its 60-frame cap is approximately one second at 60 FPS.
- It does not keep polling forever when a hash target is invalid or never mounts.
- A new readiness change or hash event cancels the previous poll before beginning another attempt.

This model is appropriate for content revealed by accordions, data-backed lists, and other UI that becomes available shortly after the initial page render.

## Integration Example

A page that waits for fetched content can enable the hook with a readiness value. The exact value is application-defined; the hook only requires that it be `null` or `false` while navigation should be suppressed.

```tsx
'use client';

import { useScrollToHash } from '@flamingo-stack/openframe-frontend-core';

interface ArticlePageProps {
  sectionsReady: boolean;
}

export function ArticlePage({ sectionsReady }: ArticlePageProps) {
  useScrollToHash(sectionsReady, { headerOffset: 72 });

  return <main>{/* Render elements whose IDs match the URL fragment. */}</main>;
}
```

For pages whose hash target is part of the initial render, the default is sufficient:

```tsx
useScrollToHash();
```

For a page that should defer navigation until data has loaded, pass the loading result or a derived boolean:

```tsx
useScrollToHash(data !== null, { headerOffset: 64 });
```

The target elements must render IDs compatible with the URL fragment. The hook does not create targets, mutate the hash, or fetch missing content.

## Edge Cases And Failure Modes

### Server Rendering

The hook checks for `window` inside the effect and exits when it is unavailable. It is marked `'use client'`, and browser-dependent work remains inside `useEffect`.

### Missing Hash

If the normalized hash is empty, the hook does nothing. It also does nothing after the polling budget expires without finding a target.

### Missing Target During Initial Attempt

A target that is not yet mounted is not treated as a permanent failure immediately. The hook retries until the target appears or 60 frames have elapsed.

### Invalid Or Encoded Fragments

Normalization and target lookup are delegated to the shared hash utilities. This keeps fragment parsing and encoded-ID matching consistent with the rest of the library's same-page navigation behavior.

### Hash Changes During A Poll

The new attempt cancels the prior animation-frame request before starting its own lookup cycle. Cleanup also cancels the current request when the component unmounts or its dependencies change.

### Scroll Restoration

Scroll-synced hashes are deliberately skipped. This protects browser-restored positions and avoids fighting a scroll spy that records, rather than commands, the current section.

## Maintenance Notes

- Keep the `readyDep` skip semantics aligned with callers that use `null` or `false` to defer navigation.
- Preserve cancellation before starting a new poll; without it, multiple frame loops could race to scroll the same page.
- If the maximum poll duration changes, update the explanatory comment and this documentation together.
- Changes to hash normalization, encoded lookup, or scroll-margin handling belong in the shared utilities, not in the hook's orchestration logic.
- When changing the public API, verify the exported `UseScrollToHashOptions` shape and all application call sites in the consuming frontend.

## Summary

Scroll To Hash Hooks provides a small, lifecycle-safe bridge between URL fragments and asynchronously rendered frontend content. It waits for readiness, normalizes and resolves the fragment, polls briefly for lazy targets, applies sticky-header compensation, responds to hash changes, and cleans up every browser resource it creates. By recognizing scroll-synced hashes, it supports deep links without disrupting normal browser scroll restoration.
