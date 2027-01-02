# Image Fallback Hooks

The Image Fallback Hooks module provides a small, React-native state machine for displaying the first usable image from an ordered list of candidates. It tracks failed URLs by value, derives the currently selected source during render, and exposes an error callback that advances the chain without directly mutating the DOM.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository's `apps/web` application. The consumed package is pinned to the preview version `0.0.1124` in the repository ecosystem metadata.

## Purpose And Scope

The module solves a common UI problem: a component may have several image candidates, such as a preferred asset followed by a generated or vendor-provided alternative. A candidate can be syntactically valid but unavailable at request time. `useImageFallback` turns that failure into a deterministic transition to the next candidate.

The module is deliberately narrow. It does not fetch images itself, inspect response status codes, generate placeholder artwork, or decide how a fallback should look after every candidate fails. Instead, it returns `null` when no candidate remains so the consuming component can render initials, a placeholder, an empty state, or another presentation appropriate to its context.

## Module Contents

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ImageFallback` | TypeScript interface | Describes the selected source and the error handler returned by the hook. |
| `useImageFallback` | React hook | Selects the first non-failed candidate and records failures by URL. |

## Architecture Overview

The hook sits between a presentation component and the browser image element. Presentation code owns the candidate order and the visual fallback. The hook owns only failure state and source selection.

```mermaid
flowchart LR
    Consumer["Image Consumer"] --> Hook["useImageFallback"]
    Hook --> Selection["Derived Source Selection"]
    Selection --> Image["Picture or Image Element"]
    Image -->|"onError"| Handler["Returned Error Handler"]
    Handler --> Failed["Failed URL Set"]
    Failed --> Hook
    Hook --> Empty["Consumer-Owned Placeholder"]
```

The hook is implemented in the OpenFrame OSS Library rather than in this application repository. The verified source is [use-image-fallback.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-image-fallback.ts).

## Dependencies And Integration Boundary

### Runtime Dependencies

The source file imports only two React APIs:

- `useState` stores the set of URLs that have failed.
- `useCallback` provides a stable error callback for the currently selected source.

The hook has no dependency on networking clients, image proxy services, authentication state, CSS, routing, or application-specific image components.

### Consumed Artifact

This repository consumes the hook through the `@flamingo-stack/openframe-frontend-core` package. The library is the ownership boundary for the implementation, while application components supply candidate URLs and decide how to render the result.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Library["OpenFrame OSS Library"]
    Library --> Hook["Image Fallback Hooks"]
    Hook --> Components["Avatar, Entity, Chat, and Cover Consumers"]
```

## Public Contract

### `ImageFallback`

```typescript
interface ImageFallback {
  src: string | null;
  onError: () => void;
}
```

The fields have the following semantics:

| Field | Meaning |
| --- | --- |
| `src` | The first candidate that is truthy and has not previously failed. It is `null` when no usable candidate remains. |
| `onError` | A callback intended for the rendered image's `onError` prop. It records the currently selected source as failed. |

### `useImageFallback`

```typescript
function useImageFallback(
  ...candidates: (string | null | undefined)[]
): ImageFallback;
```

Candidates are positional and ordered. `null`, `undefined`, and empty strings are ignored during selection. Duplicate URLs are treated as the same candidate because failures are keyed by URL rather than by array position.

## Selection Algorithm

On every render, the hook evaluates candidates from left to right and returns the first candidate that satisfies both conditions:

1. The candidate is truthy.
2. The candidate is not in the failed URL set.

If no candidate satisfies both conditions, `src` is `null`.

The algorithm is intentionally derived from state instead of storing a separate current index. This means a changed candidate list naturally participates in the next render: a new URL is not in the failed set and can be selected without a reset effect.

```mermaid
flowchart TD
    Start["Render Hook"] --> Read["Read Ordered Candidates"]
    Read --> Candidate["Inspect Next Candidate"]
    Candidate --> Valid{{"Truthy and Not Failed?"}}
    Valid -->|"Yes"| Selected["Return Candidate as src"]
    Valid -->|"No"| More{{"More Candidates?"}}
    More -->|"Yes"| Candidate
    More -->|"No"| Null["Return null"]
```

## Failure State Model

The hook initializes an empty `ReadonlySet<string>`. When the selected image reports an error, the callback:

1. Returns immediately if there is no selected source.
2. Copies the previous set into a new `Set`.
3. Adds the selected source to the new set.
4. Stores the new set with React state.
5. Causes a render in which selection advances to the next eligible candidate.

The previous set is not mutated. This preserves React state immutability and makes the transition explicit.

```mermaid
stateDiagram-v2
    [*] --> CandidateSelected
    CandidateSelected --> CandidateSelected: "Render with eligible src"
    CandidateSelected --> CandidateFailed: "Image emits onError"
    CandidateFailed --> CandidateSelected: "Next candidate exists"
    CandidateFailed --> NoCandidate: "No candidate remains"
    NoCandidate --> CandidateSelected: "A new candidate is supplied"
```

A URL that has failed remains failed for the lifetime of that hook instance. This prevents a browser error from creating a retry loop. When a different URL is supplied, it is evaluated independently because failure identity is the URL string itself.

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Image Consumer
    participant Hook as useImageFallback
    participant Browser as Browser Image Element
    participant State as Failed URL Set
    Consumer->>Hook: Pass ordered candidate URLs
    Hook-->>Consumer: Return first eligible src and onError
    Consumer->>Browser: Render image with src
    alt Image loads
        Browser-->>Consumer: Display image
    else Image fails
        Browser->>Consumer: Invoke onError
        Consumer->>Hook: Run returned error callback
        Hook->>State: Add selected URL to copied set
        State-->>Hook: Trigger render
        Hook-->>Consumer: Return next eligible src or null
        Consumer->>Browser: Render next image or consumer fallback
    end
```

## Component Interaction Pattern

The intended integration is declarative. The consumer passes the returned `src` and `onError` to its image element and handles the `null` case in normal render logic.

```typescript
function FallbackImage({
  primary,
  secondary,
}: {
  primary?: string | null;
  secondary?: string | null;
}) {
  const { src, onError } = useImageFallback(primary, secondary);

  if (!src) {
    return <InitialsOrPlaceholder />;
  }

  return <img src={src} onError={onError} alt="" />;
}
```

The example illustrates the contract rather than prescribing a particular component, accessibility policy, or placeholder. Consumers should provide the appropriate `alt` text and use the image primitive required by their rendering system.

## Process Flows

### Initial Render

1. The consumer builds an ordered candidate list.
2. The hook initializes its failed set if this is the first render.
3. The hook finds the first truthy URL that is not failed.
4. The consumer renders that URL, or its own fallback when the result is `null`.

### Image Failure

1. The browser invokes the supplied `onError` callback.
2. The callback captures the current `src` through its dependency list.
3. The current URL is added to a copied failure set.
4. React schedules a render.
5. Selection skips the failed URL and returns the next eligible candidate.
6. If there is no next candidate, the consumer receives `null`.

### Candidate Replacement

1. The parent supplies a new URL or changes the candidate ordering.
2. The hook re-evaluates the candidates during render.
3. Any new URL is eligible unless it is already present in the failed set.
4. No effect-based reset is required.

## Behavioral Invariants

- **Order is significant:** the first eligible candidate always wins.
- **Failure is URL-based:** a failed URL is skipped wherever it appears in the candidate list.
- **Failures are monotonic:** the failed set only grows during a hook instance.
- **No DOM mutation:** the error handler updates React state instead of hiding or rewriting the image element.
- **No retry loop:** a failed URL is not immediately selected again.
- **Null is a valid result:** exhaustion is represented by `src: null`, not by an exception.
- **New URLs are naturally eligible:** candidate changes are handled by derived selection.
- **The callback follows the selected source:** `useCallback` is keyed by `src`, preventing an old callback from recording a different rendered URL.

## Consumer Responsibilities

Consumers integrating the hook should:

- Pass candidates in the desired priority order.
- Wire `onError` to the actual image or picture element that uses `src`.
- Render a deliberate fallback when `src` is `null`.
- Preserve suitable alternative text and loading behavior.
- Avoid adding an independent DOM mutation in the error handler.
- Decide whether a changed business entity should create a new hook instance or whether the existing failed history is appropriate.

The hook does not distinguish between authorization failures, missing files, malformed URLs, or transient network errors. All of these arrive through the browser's image error event and are treated as a failed URL.

## Error And Edge-Case Behavior

| Situation | Result |
| --- | --- |
| All candidates are `null` or `undefined` | `src` is `null`; `onError` does nothing. |
| Candidate is an empty string | It is skipped as falsy. |
| First candidate fails | The next eligible candidate is selected after state updates. |
| Last candidate fails | `src` becomes `null`. |
| Same failed URL appears more than once | All occurrences are skipped because the set is keyed by URL. |
| A previously failed URL is reintroduced | It remains skipped for that hook instance. |
| A new URL is introduced | It can be selected immediately if it is the first eligible candidate. |
| Error callback runs after no source is selected | The callback returns without changing state. |

## Testing And Verification Guidance

Tests for consumers or the library should verify observable behavior rather than implementation details. Useful cases include:

1. The first valid candidate is returned initially.
2. Nullish and empty candidates are skipped.
3. Calling `onError` advances to the next candidate.
4. Calling `onError` for the final candidate returns `null`.
5. A failed URL is not retried when it appears again.
6. Introducing a new URL makes it eligible without an explicit reset.
7. Invoking `onError` when `src` is `null` does not cause an unnecessary state transition.
8. The selected URL is the URL recorded when the corresponding callback is invoked.

When debugging an image that does not appear, inspect the candidate order, the rendered `src`, and whether the error callback is wired to the element that actually loads the image. The hook itself does not expose the failed set, so diagnostics should be added at the consumer boundary rather than by mutating hook internals.

## Design Rationale

An index-based implementation would require synchronization when candidates change and could accidentally retry a URL after reordering. A DOM-oriented implementation could hide an element permanently even after its props change. The set-of-failed-URLs design avoids both problems:

- State records the durable fact that a URL failed.
- Render derives the source from current inputs and recorded failures.
- React remains the source of truth for the rendered element.
- Candidate replacement works without an effect that attempts to reset state.

This makes the hook reusable across avatars, entity images, chat message media, and cover images while leaving presentation decisions to each consumer.

## Source Ownership

The implementation documented here is owned by the OpenFrame OSS Library. This repository consumes the published frontend-core artifact; it does not define a second local implementation of the hook. Refer to the verified source file for exact implementation details and changes over time: [use-image-fallback.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-image-fallback.ts).
