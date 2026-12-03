# Hooks Use Image Fallback

The Hooks Use Image Fallback module provides a small React hook for rendering an ordered fallback chain of image URLs. It tracks failed URLs as React state, exposes the first candidate that has not failed, and supplies an `onError` callback that can be attached to an image or picture element.

The implementation belongs to the OpenFrame Frontend Core library and is consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The source file is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-image-fallback.ts).

## Purpose and Scope

Image URLs can fail for several normal reasons: an unavailable remote asset, an expired URL, a deleted image, or an image host that cannot be reached. The Hooks Use Image Fallback module gives image-producing components a predictable way to move through alternative URLs without directly mutating the DOM.

The hook is intentionally presentation-agnostic. It does not render an image, choose a placeholder, or supply initials. Instead, it returns either the current URL or `null`, allowing the consuming component to decide what to display when every candidate has failed.

Typical consumers include avatar, entity-image, chat-message, and entity-card cover surfaces. These consumers assemble candidate URLs and wire the returned callback to the rendered image's error event.

## Architecture Overview

The module contains two related public definitions:

- `ImageFallback` describes the hook result.
- `useImageFallback` manages failed candidates and derives the active source.

```mermaid
flowchart TD
    Candidates["Ordered image candidates"] --> Hook["useImageFallback"]
    Hook --> Failed["Failed URL set"]
    Hook --> Current["First usable source"]
    Current --> Image["Rendered image"]
    Image -->|"Load error"| Error["onError callback"]
    Error --> Hook
    Current -->|"No usable source"| Placeholder["Consumer-owned fallback"]
```

The module is a library-level hook rather than an application service. It has no network client, cache, browser storage, API endpoint, or application-specific placeholder dependency. Image loading remains the responsibility of the browser and the consuming component.

## Public API

### ImageFallback

`ImageFallback` is the return shape of `useImageFallback`:

| Property | Type | Description |
| --- | --- | --- |
| `src` | `string \| null` | The first non-empty candidate that has not failed. It is `null` when no usable candidate remains. |
| `onError` | `() => void` | A stable callback intended for the rendered image's error handler. |

The `src` value is derived from the current candidate list and the set of failed URLs. It is not independently stored, so changing the candidate list automatically participates in the next render.

### useImageFallback

```typescript
useImageFallback(...candidates: (string | null | undefined)[]): ImageFallback
```

Arguments are ordered from highest to lowest preference. `null`, `undefined`, and empty strings are ignored when selecting a source.

The returned `src` is selected using the following rules:

1. Inspect candidates from left to right.
2. Ignore falsy candidates.
3. Ignore candidates recorded as failed.
4. Return the first remaining URL.
5. Return `null` if none remain.

## State Model

The hook stores only failed URLs:

```typescript
const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
```

The active source is calculated from that set rather than stored separately. This design gives the hook several useful properties:

- A newly supplied URL is immediately eligible because it is not in the failed set.
- A URL that failed earlier is not retried while it remains in the hook instance's state.
- Reordering candidates changes preference without requiring an explicit reset effect.
- The hook does not need to synchronize duplicate state for both the candidate list and the active source.

The state is scoped to the component instance. Unmounting the component discards the failed set; mounting it again starts with all candidates eligible.

## Fallback Selection Flow

```mermaid
flowchart TD
    Start["Render with candidates"] --> Inspect["Inspect candidates in order"]
    Inspect --> Valid{{"Candidate is non-empty and not failed?"}}
    Valid -->|"Yes"| Select["Return candidate as src"]
    Valid -->|"No"| More{{"More candidates remain?"}}
    More -->|"Yes"| Inspect
    More -->|"No"| Empty["Return src as null"]
    Select --> Browser["Browser attempts image load"]
    Browser --> Loaded["Image loads successfully"]
    Browser --> FailedLoad["Image emits error"]
    FailedLoad --> Record["Add current src to failed set"]
    Record --> Start
    Empty --> Consumer["Consumer renders its own fallback"]
```

When the active image fails, `onError` captures the source selected during that render. It adds that URL to a new `Set`, which causes a re-render and advances selection to the next eligible candidate.

## Error Handling Behavior

The callback is deliberately guarded:

- If `src` is `null`, `onError` does nothing.
- If `src` is a URL, that exact URL is added to the failed set.
- Adding a URL that is already in the set is harmless because `Set` deduplicates values.
- The callback does not throw, perform a retry, modify the DOM, or emit a notification.

The callback closes over the current `src` and is memoized with `useCallback`. As a result, it changes when the active source changes and remains stable across renders where the active source is unchanged.

## Component Interaction

The consuming component owns the visual contract. The hook owns only source selection and failure tracking.

```mermaid
sequenceDiagram
    participant Component as "Image component"
    participant Hook as "useImageFallback"
    participant Browser as "Browser"
    Component->>Hook: Provide ordered candidates
    Hook-->>Component: Return src and onError
    Component->>Browser: Render image with src
    Browser-->>Component: Load succeeds or fails
    Component->>Hook: Invoke onError after failure
    Hook->>Hook: Record current URL as failed
    Hook-->>Component: Re-render with next source or fallback state
```

## Usage Pattern

A component normally passes its preferred source first and progressively less preferred sources afterward:

```tsx
import { useImageFallback } from '@flamingo-stack/openframe-frontend-core'

function ProfileImage({
  primaryUrl,
  secondaryUrl,
  name,
}: {
  primaryUrl?: string | null
  secondaryUrl?: string | null
  name: string
}) {
  const { src, onError } = useImageFallback(primaryUrl, secondaryUrl)

  if (!src) {
    return <span aria-label={name}>{name.slice(0, 1)}</span>
  }

  return <img src={src} alt={name} onError={onError} />
}
```

The example demonstrates the intended separation of concerns: the hook determines whether an image source is usable, while the component decides whether the no-source state should be initials, a placeholder, an empty state, or no image at all.

When using a `picture` element, attach `onError` to the image element that actually reports the failed resource. The hook does not inspect or alter source elements itself.

## Candidate Ordering and URL Identity

Candidate order is significant. The first eligible URL always wins, so callers should order candidates by preference and reliability. For example, an authenticated or tenant-specific image can precede a generic image, which can precede a generated placeholder URL.

Failure tracking uses the URL string as the identity key. Two strings that resolve to the same resource but differ textually are treated as different candidates. Callers that want one failure to suppress equivalent URLs should normalize or deduplicate them before passing them to the hook.

The same URL is not retried in a loop after it fails. If a URL becomes valid later, the consuming component must create a new hook instance or otherwise provide an application-level reset strategy; this hook does not expose a reset operation.

## Lifecycle and Prop Changes

The derived-source design handles common prop changes without a reset effect:

- **A new URL appears:** It is eligible immediately unless it has already been supplied and failed in the same mounted hook instance.
- **The active URL is removed:** Selection moves to the next candidate during the next render.
- **Candidate order changes:** The first eligible URL in the new order becomes active.
- **All candidates fail:** `src` becomes `null` and the component can render its own fallback.
- **The component remounts:** The failed set is recreated as empty.

Because there is no separate reset effect, the hook avoids an intermediate render where stale source state might be displayed after the candidate list changes.

## Integration Boundaries

The module integrates with the surrounding frontend through ordinary React rendering:

| Boundary | Responsibility |
| --- | --- |
| Candidate-producing component | Builds and orders possible image URLs. |
| `useImageFallback` | Tracks failed URL strings and derives the active source. |
| Browser image loader | Attempts to fetch and decode the selected image. |
| Image component | Attaches `onError` and renders the returned `src`. |
| Consumer fallback UI | Decides what to show when `src` is `null`. |

The hook does not replace authenticated-image retrieval, image proxying, URL normalization, or image placeholder generation. Those concerns remain in the relevant caller or supporting library module.

## Correctness Considerations

### Avoid Direct DOM Mutation

Consumers should not implement fallback behavior by hiding an element or changing its `src` directly inside an error handler. React owns the rendered output, and direct DOM writes can survive longer than the URL state that caused them. Passing the hook's `onError` callback keeps the failed-source decision in React state.

### Avoid Unstable Candidate Construction When Possible

The hook accepts variadic values and derives `src` on every render. Callers should avoid unnecessary candidate churn, especially when URLs are assembled from objects or transient values. Stable, meaningful candidate strings make selection easier to reason about and prevent accidental changes in image preference.

### Handle the Null State Explicitly

`src: null` is an expected terminal state, not an exception. Every consumer should define the visual behavior for it. Rendering an image with a null source is not the responsibility of this hook and may produce inconsistent browser behavior.

## Testing Guidance

Tests for consumers or the hook should cover the following cases:

1. The first valid candidate is returned initially.
2. Falsy candidates are skipped.
3. Calling `onError` advances to the next candidate.
4. Multiple failures eventually produce `src: null`.
5. A failed URL is not selected again during the same mounted instance.
6. Candidate reordering selects the first eligible URL in the new order.
7. A newly introduced URL can be selected when it has not failed.
8. Calling `onError` when `src` is `null` is a no-op.
9. The consumer renders its own placeholder or initials when no source remains.

Tests should assert observable hook output and rendered behavior rather than implementation details such as the internal `Set` instance.

## Operational Characteristics

The module is local and synchronous from the component's perspective:

- It performs no fetch itself.
- It does not introduce timers or retries.
- It stores at most one entry per failed URL for the lifetime of the mounted component.
- It has no external configuration.
- It works with optional candidate values without requiring callers to pre-filter them.

The browser may still issue a request for each candidate that is rendered, but the hook prevents a URL already marked as failed from being selected again by that hook instance.

## Summary

Hooks Use Image Fallback is a focused React state utility for ordered image recovery. `useImageFallback` returns the first candidate that has not failed, records failures through a React callback, and delegates the final fallback presentation to the caller. Its URL-keyed state model supports prop changes naturally while preventing repeated attempts against the same failed source.
