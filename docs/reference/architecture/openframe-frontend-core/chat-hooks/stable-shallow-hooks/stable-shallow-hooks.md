# Stable Shallow Hooks

The Stable Shallow Hooks module provides reference-stabilization utilities for React code in the OpenFrame chat stack. Its hooks preserve an earlier object or array reference when the current value is shallowly unchanged, preventing unnecessary `useMemo` recalculation and downstream renders caused only by freshly allocated inline values.

The module is implemented in the OpenFrame Frontend Core library and consumed by applications in the OpenFrame frontend ecosystem. It contains two related hooks:

- `useStableShallow`, a generic hook for objects, arrays, and `undefined`.
- `useStableSources`, a chat-specific adapter that extracts source parts from a message and stabilizes the resulting array.

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Module | Stable Shallow Hooks |
| Runtime library | `@flamingo-stack/openframe-frontend-core` |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [`use-stable-shallow.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-stable-shallow.ts) |
| Consuming application | OpenFrame OSS Frontend, `apps/web` |
| Package reference | `@flamingo-stack/openframe-frontend-core@0.0.977` |

The source file is marked `'use client'`, so these hooks are intended for client-side React execution rather than server-only rendering.

## Responsibilities

The module addresses a specific performance problem: values derived during render often receive a new reference even when their contents have not changed. React dependency arrays compare references, so a newly allocated object or array can invalidate memoized work on every render.

Stable Shallow Hooks provides the following behavior:

1. Compare the current value with the value cached by the hook.
2. Reuse the cached reference when the values are shallowly equivalent.
3. Replace the cached reference when keys or element values change.
4. Return the current value immediately on the render that detects a change, avoiding a stale result.

It intentionally does not perform deep comparison. Nested objects and functions are compared by identity, which keeps the operation predictable and inexpensive.

## Architecture Overview

```mermaid
flowchart TD
    Host["Chat host or component"] --> Input["Object or array created during render"]
    Input --> Stable["useStableShallow"]
    Stable --> Compare["Own keys and Object.is values"]
    Compare --> Reuse["Reuse cached reference"]
    Compare --> Replace["Cache and return current reference"]
    Reuse --> Memo["Stable dependency for memoized work"]
    Replace --> Memo
    Parts["ChatPart array"] --> Sources["parts.filter(isSourcePart)"]
    Sources --> StableSources["useStableSources"]
    StableSources --> Memo
```

`useStableSources` is a specialized path through the generic hook. It first selects source parts and then asks `useStableShallow` to stabilize the filtered array.

## Core Components

### `useStableShallow`

```typescript
export function useStableShallow<T extends object | undefined>(value: T): T
```

`useStableShallow` accepts any object-like value or `undefined` and returns a value with the same TypeScript type. Arrays are supported because they are objects in JavaScript and are compared through their enumerable index keys.

The hook stores the previously accepted value in React state. On each render it calculates whether the cached and current values are equivalent:

- If both references are identical, the value is unchanged.
- If either value is `undefined` while the other is not, the value changed.
- If both values are defined, their own enumerable keys and corresponding values are compared shallowly.
- If the comparison succeeds, the cached reference is returned.
- If the comparison fails, the hook schedules the current value into state and returns the current value for the present render.

Returning the current value immediately after a change is important. The state update makes the stabilized reference durable for the next render, but callers do not have to wait for that extra render to observe the new value.

### `useStableSources`

```typescript
export function useStableSources(parts: readonly ChatPart[]): ChatSourcePart[]
```

`useStableSources` is designed for chat messages whose parts may contain source or citation data. It performs two operations:

1. Filter the read-only `ChatPart` array with the chat protocol's `isSourcePart` predicate.
2. Stabilize the resulting `ChatSourcePart[]` with `useStableShallow`.

A reducer that updates only message text can preserve the object identity of existing parts through copy-on-write behavior. In that situation, the filtered source array is newly allocated by `filter`, but its elements are unchanged. Shallow stabilization lets consumers retain the previous filtered-array reference instead of re-rendering once per text delta.

## Comparison Semantics

The private `shallowEqual` helper defines the module's equality contract:

- It compares the number of own enumerable keys first.
- It requires every key from the first value to exist in the second value.
- It compares values with `Object.is`.
- It distinguishes an explicitly present key whose value is `undefined` from a missing key.
- It does not recursively inspect nested objects, arrays, or functions.

This means the following categories are treated as changes:

| Change | Result |
| --- | --- |
| Add or remove an own enumerable key | New reference is returned |
| Reorder object construction without changing keys and values | Cached reference is reused |
| Replace a primitive with a different primitive | New reference is returned |
| Replace a nested object with an equivalent-looking object | New reference is returned because the nested reference changed |
| Recreate a callback function | New reference is returned because the function reference changed |
| Change an array length or indexed element | New reference is returned |
| Keep the same array elements but allocate a new array | Cached array reference is reused |
| Switch between `undefined` and a defined value | New value is returned |

`Object.is` also preserves JavaScript's precise edge-case behavior, including treating `NaN` as equal to itself and distinguishing `0` from `-0`.

## Render and State Flow

```mermaid
flowchart TD
    Start["Render with current value"] --> Cached["Read cached value from state"]
    Cached --> Identity{{"Same reference?"}}
    Identity -->|"Yes"| ReturnCached["Return cached reference"]
    Identity -->|"No"| Defined{{"Both values defined?"}}
    Defined -->|"No"| Changed["Value changed"]
    Defined -->|"Yes"| Shallow["Compare own keys and Object.is values"]
    Shallow --> Equal{{"Shallowly equal?"}}
    Equal -->|"Yes"| ReturnCached
    Equal -->|"No"| Changed
    Changed --> Store["Schedule current value in state"]
    Store --> ReturnCurrent["Return current value now"]
    ReturnCached --> End["Stable result for consumers"]
    ReturnCurrent --> End
```

The state update during render is deliberate and guarded. The next render sees the stored value and takes the early-return path. This follows the documented React pattern for deriving state from an input while ensuring that the hook does not expose an obsolete object for the render in which a change is detected.

## Chat Source Flow

```mermaid
sequenceDiagram
    participant Reducer as Chat reducer
    participant Hook as useStableSources
    participant Filter as isSourcePart filter
    participant Shallow as useStableShallow
    participant Consumer as Chat consumer
    Reducer->>Hook: Provide current ChatPart array
    Hook->>Filter: Select source parts
    Filter-->>Hook: Newly allocated source array
    Hook->>Shallow: Compare source array with cached array
    alt Source elements unchanged
        Shallow-->>Hook: Return previous array reference
        Hook-->>Consumer: Stable source collection
    else Source membership or element identity changed
        Shallow-->>Hook: Store and return current array
        Hook-->>Consumer: Updated source collection
    end
```

The source-specific optimization depends on identity preservation upstream. If the producer recreates every source-part object on every update, shallow comparison correctly treats those objects as changed and cannot prevent churn.

## Usage Pattern

Use `useStableShallow` when a value is logically unchanged but is recreated by the surrounding render code:

```tsx
import { useMemo } from 'react';
import { useStableShallow } from '@flamingo-stack/openframe-frontend-core';

function MessageView({ message }: { message: Message }) {
  const citationNumbers = useStableShallow({
    first: message.firstCitation,
    last: message.lastCitation,
  });

  const citationSummary = useMemo(
    () => buildCitationSummary(citationNumbers),
    [citationNumbers],
  );

  return <CitationSummary value={citationSummary} />;
}
```

Use `useStableSources` when the input is a chat-part collection and the consumer needs only source parts:

```tsx
import { useStableSources } from '@flamingo-stack/openframe-frontend-core';

function SourceList({ parts }: { parts: readonly ChatPart[] }) {
  const sources = useStableSources(parts);

  return <SourceItems sources={sources} />;
}
```

The examples illustrate the intended dependency-array use. The hook is most valuable when a stabilized value feeds `useMemo`, `useCallback`, a memoized child, or another hook whose work is keyed by reference identity.

## Dependency Relationships

```mermaid
flowchart LR
    Stable["Stable Shallow Hooks"] --> React["React useState"]
    Stable --> Protocol["Chat protocol types"]
    Stable --> Predicate["isSourcePart"]
    StableSources["useStableSources"] --> Stable
    StableSources --> Parts["ChatPart"]
    StableSources --> SourceParts["ChatSourcePart"]
```

The module has a deliberately small dependency surface:

- React supplies `useState` for the cached reference and render-time update.
- The chat protocol supplies `ChatPart`, `ChatSourcePart`, and `isSourcePart`.
- `useStableSources` composes the protocol predicate with the generic stabilization hook.

No network requests, browser APIs, timers, subscriptions, or persistent storage are involved.

## Performance Characteristics

For a value with `n` own enumerable keys, the shallow comparison is linear in `n` in the unchanged case. It allocates no deep clone and does not traverse nested values. `useStableSources` still allocates the temporary result of `filter` on each render, but it can prevent that temporary allocation from propagating as a changed dependency to downstream memoized work.

The optimization is most effective when:

- A parent renders frequently because streaming text or another volatile field changes.
- The object or array passed to a dependency array is reconstructed on each render.
- Its top-level keys and values remain unchanged for many renders.
- Nested data already has useful structural sharing.

The optimization is less effective when callbacks, nested objects, or source-part objects are recreated frequently. Those references are intentionally visible to the comparison.

## Correctness and Constraints

### Do Not Expect Deep Equality

A new nested object with the same contents is a change under this hook. Deep comparison would increase cost and could obscure meaningful identity changes. Callers that need deep stabilization should first establish structural sharing or provide a purpose-built domain-level representation.

### Preserve Upstream Identity When Possible

`useStableSources` assumes that unchanged chat parts retain their identity. Copy-on-write updates are therefore preferable to rebuilding every part for each token or message delta.

### Use Stable Values as Dependencies, Not as Mutation Containers

The hook preserves references; it does not freeze values or protect them from mutation. Inputs should be treated as immutable. Mutating an object in place can make a value appear unchanged while changing what consumers observe through the retained reference.

### Respect Hook Rules

Both exports are React hooks and must be called unconditionally at the top level of a function component or another custom hook. They should not be called inside loops, conditions, event handlers, or ordinary utility functions.

### Client-Side Context

Because the source module is a client module and depends on React state, use it in client-rendered component paths. It is not a replacement for server-side memoization or serialization logic.

## Testing Considerations

Tests for this module should verify observable reference behavior rather than only value equality:

1. The initial value is returned unchanged.
2. A newly allocated object with the same own keys and `Object.is`-equal values returns the prior reference.
3. Adding, removing, or changing an own key returns the new reference.
4. An explicitly `undefined` property differs from a missing property.
5. Nested-reference changes are detected, while equal-looking nested objects are not treated as equal.
6. Transitions to and from `undefined` work correctly.
7. `useStableSources` reuses the source-array reference when filtered source elements are unchanged.
8. `useStableSources` returns a new reference when source membership or source-part identity changes.
9. The changed value is visible immediately on the render that detects the change, rather than one render later.

These tests should use a React hook/component test harness capable of observing both rendered values and object identity across rerenders.

## Operational Boundaries

Stable Shallow Hooks is a local rendering optimization. It does not:

- Fetch or transform chat data beyond source-part filtering.
- Deduplicate source parts by citation ID or URL.
- Sort or normalize source parts.
- Prevent upstream state updates.
- Guarantee that a component will not render when its parent renders.
- Hide instability caused by recreated callbacks or nested values.

Its contract is narrower: preserve a previous top-level reference when the current top-level value is shallowly equivalent.

## Summary

Stable Shallow Hooks gives OpenFrame chat components a small, explicit mechanism for controlling referential churn. `useStableShallow` handles generic object and array values, while `useStableSources` applies the same policy to filtered chat source parts. Together they reduce avoidable memo invalidation during high-frequency updates such as streamed message text, without introducing deep comparison, hidden network behavior, or domain-specific mutation.
