# Hooks Ui Use Memoized Callback

The Hooks Ui Use Memoized Callback module provides one React hook, `useMemoizedCallback`, for components that need a callback reference that remains stable while the callback implementation tracks the latest committed render. The hook is supplied by the OpenFrame Frontend Core library and is consumed by applications such as the OpenFrame OSS Frontend web app.

## Module Overview

The module implements the latest-ref callback pattern:

- The returned function is created once and keeps the same identity.
- The callback supplied by the caller is copied into a ref after each committed render.
- Invoking the returned function forwards arguments to the latest callback stored in that ref.
- The optional dependency argument is retained for API compatibility but is intentionally ignored.

The implementation is located in the `@flamingo-stack/openframe-frontend-core` artifact. The repository consumes that artifact from the OpenFrame OSS Library at the pinned prerelease reference recorded for the application.

## Architecture Overview

Hooks Ui Use Memoized Callback is a small library-level adapter between React component code and a stable callback boundary. It has no network, storage, routing, or application-state responsibilities.

```mermaid
flowchart LR
    App["OpenFrame application component"] --> Hook["useMemoizedCallback"]
    Hook --> Ref["Callback ref"]
    Hook --> Stable["Stable callback function"]
    Ref --> Stable
    React["React useEffect and useCallback"] --> Hook
    Library["OpenFrame Frontend Core library"] --> Hook
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useMemoizedCallback` | Exposes a stable function that delegates to the newest committed callback. |
| Callback ref | Stores the callback selected by the most recently committed render. |
| Stable callback | Preserves function identity and forwards invocation arguments. |
| React `useEffect` | Updates the callback ref only after a render commits. |
| React `useCallback` | Creates the stable delegating function with an empty dependency list. |

## Core Component

### `useMemoizedCallback`

**Source:** [`use-memoized-callback.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-memoized-callback.ts)

```typescript
useMemoizedCallback<T extends (...args: never[]) => unknown>(
  callback: T,
  _dependencies?: readonly unknown[],
): T
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `callback` | `T` | The callback implementation to invoke. The most recently committed value becomes the implementation used by the stable function. |
| `_dependencies` | `readonly unknown[]` (optional) | A retained, ignored parameter. It exists so existing callers do not need to change their signatures. |

#### Return Value

The hook returns a function typed as `T`. Its identity remains stable for the lifetime of the mounted hook instance, while each invocation delegates to the latest callback that has been committed by React.

## Internal Design

The hook uses two React primitives:

1. `useRef(callback)` initializes a mutable callback holder without causing rerenders when its value changes.
2. `useEffect` assigns the current callback to the holder after every committed render.
3. `useCallback` creates a delegating function with `[]`, so its identity does not change as the component rerenders.

The delegating function reads the ref at invocation time rather than closing over the callback from the render that created it. This separates **identity stability** from **implementation freshness**.

```mermaid
flowchart TD
    Render["Component render supplies callback"] --> Commit["React commits render"]
    Commit --> Effect["Effect stores callback in ref"]
    Effect --> Invoke["Consumer invokes stable function"]
    Invoke --> Read["Stable function reads ref"]
    Read --> Execute["Latest committed callback executes"]
```

## Render And Commit Semantics

Updating the ref in an effect is an important correctness property. React can evaluate a render and later discard it, for example during Strict Mode checks, suspended transitions, or other interrupted rendering paths. Because the ref is updated only after commit, a discarded render cannot replace the callback used by the stable function.

The behavior can be summarized as follows:

| Phase | Behavior |
| --- | --- |
| Initial render | Initializes the ref and creates the stable delegating function. |
| Committed rerender | Runs the effect and replaces the ref value with the new callback. |
| Discarded render | Does not update the ref because the effect does not run. |
| Callback invocation | Reads the current ref and invokes that callback with the original arguments. |
| Dependency-array change | Has no special effect because the optional dependency parameter is ignored. |

```mermaid
sequenceDiagram
    participant Component
    participant Hook
    participant React
    participant Consumer
    Component->>Hook: Provide callback for render
    Hook->>React: Register effect and stable callback
    React-->>Component: Commit render
    React->>Hook: Run effect
    Hook->>Hook: Store latest callback in ref
    Consumer->>Hook: Invoke stable callback
    Hook->>Hook: Read callback ref
    Hook-->>Consumer: Execute latest committed callback
```

## Why Dependencies Are Ignored

The hook's contract is stable identity plus latest callback behavior. A dependency list would be appropriate for React's `useCallback` when callers want function identity to change when selected values change. This hook deliberately provides a different contract:

- `_dependencies` is accepted only to preserve the existing public signature.
- The stable function is memoized with an empty dependency list.
- The function always reads the newest committed callback.
- Callers that require dependency-controlled identity should use React's `useCallback` directly instead.

This design avoids both stale closures and identity changes caused by dependency bookkeeping.

## Usage Pattern

The following example illustrates the intended pattern. The component can pass `onSelect` to a memoized child or register it with an event source without changing the function reference on every render.

```tsx
import { useMemoizedCallback } from '@flamingo-stack/openframe-frontend-core';

type Props = {
  onSelect: (id: string) => void;
};

function SelectionBoundary({ onSelect }: Props) {
  const handleSelect = useMemoizedCallback((id: string) => {
    onSelect(id);
  });

  return <SelectionControl onSelect={handleSelect} />;
}
```

The example relies on the hook's two guarantees: `handleSelect` remains referentially stable, and it uses the latest `onSelect` after the enclosing render commits.

## Integration Guidance

### Use It When

- A child component depends on callback identity for memoization or subscription management.
- An event listener, observer, timer, or imperative integration should be registered once but execute current component logic.
- A callback must avoid stale props or state captured by an older render.

### Prefer `useCallback` When

- The callback identity should intentionally change when dependencies change.
- The dependency list is part of the behavior being expressed.
- The callback is only passed to ordinary children and stable identity provides no concrete benefit.

### Lifecycle Considerations

- The callback ref is updated after commit, not during render.
- The stable function should not be used to make render-time decisions; it is an event or imperative callback boundary.
- As with other React hooks, the hook must be called unconditionally at the top level of a function component or custom hook.
- The callback's arguments and return value are forwarded transparently by the delegating function.

## Data Flow And Guarantees

```mermaid
flowchart TD
    Input["Callback and optional compatibility parameter"] --> Init["Initialize callback ref"]
    Init --> Stable["Create stable delegator once"]
    Input --> Commit["Committed render"]
    Commit --> Update["Effect updates callback ref"]
    Update --> Stable
    Stable --> Call["Invocation with arguments"]
    Call --> Forward["Read ref and forward arguments"]
    Forward --> Result["Return callback result"]
```

The optional compatibility parameter does not enter the update path. Only the callback from a committed render updates the ref, and only the stable delegator is exposed to consumers.

## Failure Modes Avoided

The current implementation specifically avoids three classes of bugs:

1. **Discarded-render leakage:** writing to refs during render could make an abandoned callback visible to later invocations. The effect-based update prevents that.
2. **Unstable identity:** deriving the memoization dependency from a changing boolean could make the function identity change more than once for a single dependency update. The delegator has an empty dependency list instead.
3. **Incorrect comparison claims:** the hook does not perform deep comparison or compare dependencies. Its dependency parameter is ignored, so documentation and behavior remain aligned.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- The returned function is strictly equal across rerenders.
- A callback supplied by a later committed render is used by a later invocation.
- A callback from a render that does not commit is not installed.
- Invocation arguments and callback return values are preserved.
- Passing different values in `_dependencies` does not change the returned function identity.

## Module Boundaries

Hooks Ui Use Memoized Callback is intentionally narrow. It does not define UI components, manage application data, perform side effects on its own, or communicate with backend services. Its runtime behavior comes from the React hook primitives and its distribution comes from the OpenFrame Frontend Core library.

For the exact implementation and versioned source context, refer to the linked OpenFrame OSS Library source file above.
