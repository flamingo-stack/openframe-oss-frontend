# Stable Shallow Hooks

The Stable Shallow Hooks module provides reference-stabilization hooks for React chat UI data. Its purpose is to preserve the previous object or array reference when the current value has the same shallow contents, preventing avoidable downstream memoization and rendering work.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by the frontend application. The documented source is [`use-stable-shallow.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-stable-shallow.ts).

## Module Scope

Stable Shallow Hooks contains two exported hooks:

- `useStableShallow` stabilizes the identity of an object, or preserves `undefined`, when its own enumerable properties remain shallowly equal.
- `useStableSources` specializes that behavior for chat message source parts by filtering source parts and stabilizing the resulting array.

The module does not perform deep comparison, mutate the supplied value, cache arbitrary historical values, or suppress changes caused by unstable nested values such as newly created callbacks.

## Architectural Role

Stable Shallow Hooks sits at the boundary between chat data derivation and React memoization. Host components may create object literals or filtered arrays during render. The hooks convert those freshly allocated values into stable references when their observable shallow contents have not changed.

```mermaid
flowchart LR
    Host["Chat host component"] --> Derived["Inline object or filtered array"]
    Derived --> Hook["Stable Shallow Hooks"]
    Hook --> State["React state cache"]
    Hook --> Memo["Memoized consumers"]
    Memo --> Render["Chat UI rendering"]
    Protocol["Chat message protocol"] --> Hook
```

The cache is held in React state rather than a mutable ref. This supports the hook's concurrent-rendering design: the cached value is updated through the documented render-time state-derivation pattern, and the current value is returned immediately on the pass that schedules the update.

## Public API

### `useStableShallow`

```typescript
function useStableShallow<T extends object | undefined>(value: T): T
```

`useStableShallow` accepts an object or `undefined` and returns a value of the same type. Its result follows these rules:

1. On the first render, it returns the supplied value.
2. If the next value is the identical reference, it returns the cached value.
3. If both values are defined objects with the same own enumerable keys and `Object.is`-equal values, it returns the previously cached reference.
4. If the shallow contents differ, it schedules the new value in state and returns the new value for the current render.
5. If one value is `undefined` and the other is an object, it treats them as different and returns the current value.

The generic constraint uses `object | undefined` rather than `Record<string, unknown>`. This allows interfaces without index signatures, including capability and props types, to be passed without an artificial index-signature requirement.

### `useStableSources`

```typescript
function useStableSources(parts: readonly ChatPart[]): ChatSourcePart[]
```

`useStableSources` derives source parts from a read-only chat-part sequence:

1. It calls `parts.filter(isSourcePart)`.
2. The filter produces a `ChatSourcePart[]` containing only source parts.
3. It passes that array to `useStableShallow`.
4. It returns the prior array reference when the source-part array has unchanged shallow contents.

This is particularly useful while a streamed message's text changes. If the source-part objects remain unchanged, consumers that depend only on sources can retain their memoized work rather than recomputing once per token.

## Comparison Semantics

The internal shallow comparison examines own enumerable keys on both objects. It first compares key counts, then verifies that every key from the first object exists in the second object and has an `Object.is`-equal value.

The explicit key-existence test matters for `undefined` values. A property whose value is explicitly `undefined` is not considered equal to a missing property.

```text
same reference                         equal
same keys and Object.is values         equal, previous reference retained
same values but different own keys     not equal
explicit undefined vs missing key      not equal
new nested object with same contents   not equal at the outer level
new callback with same behavior        not equal
```

`Object.is` also preserves JavaScript's precise identity semantics, including distinctions such as `-0` versus `0` and equality of `NaN` with itself.

## Render-Time State Flow

The hook keeps the last accepted value in a state cell. During render, it determines whether the cached value and current value are shallowly equal. If they differ, it schedules the current value with `setCached` and returns the current value immediately.

```mermaid
flowchart TD
    Start["Render with current value"] --> Read["Read cached state"]
    Read --> Identity{{"Same reference?"}}
    Identity -->|"Yes"| Previous["Return cached reference"]
    Identity -->|"No"| Defined{{"Both values defined?"}}
    Defined -->|"Yes"| Compare["Compare own keys and Object.is values"]
    Defined -->|"No"| Changed["Values differ"]
    Compare --> Equal{{"Shallowly equal?"}}
    Equal -->|"Yes"| Previous
    Equal -->|"No"| Changed
    Changed --> Schedule["Schedule cached value update"]
    Schedule --> Current["Return current value"]
```

Returning the current value on the update pass is important. A caller does not observe the previous object for one render while React catches up with the state cache. On the following render, the cached reference and current value are identical, so the guarded state update exits without another update.

## Source-Part Flow

`useStableSources` is an adapter for chat protocol data rather than a separate comparison algorithm. The source predicate comes from the chat-message protocol module, while the reference-stabilization behavior comes from `useStableShallow`.

```mermaid
sequenceDiagram
    participant Message as Chat message parts
    participant Sources as useStableSources
    participant Predicate as isSourcePart
    participant Stable as useStableShallow
    participant Consumer as Source consumer
    Message->>Sources: Receive readonly ChatPart array
    Sources->>Predicate: Filter each part
    Predicate-->>Sources: Keep ChatSourcePart values
    Sources->>Stable: Pass derived source array
    Stable-->>Sources: Reuse or accept array reference
    Sources-->>Consumer: Return stable ChatSourcePart array
```

## Dependency Relationships

The module has a small direct dependency surface:

- **React** supplies `useState`.
- **Chat message protocol types** supply `ChatPart` and `ChatSourcePart`.
- **Chat message protocol behavior** supplies `isSourcePart`.
- **OpenFrame Frontend Core** packages and exports the hooks for application consumers.

In this repository's ecosystem, the library is consumed as the pinned npm artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The source implementation belongs to the OpenFrame OSS Library, not to the application repository.

## Usage Pattern

Use `useStableShallow` when a value is reconstructed during render but downstream consumers only need to react to shallow changes.

```tsx
import { useStableShallow } from '@flamingo-stack/openframe-frontend-core'

function CitationPanel({ citationByNumber }: { citationByNumber: Record<string, string> }) {
  const stableCitations = useStableShallow(citationByNumber)

  return <MemoizedCitationList citations={stableCitations} />
}
```

Use `useStableSources` when a component needs the source parts from a chat message and should avoid replacing the filtered array on every render.

```tsx
import { useStableSources } from '@flamingo-stack/openframe-frontend-core'

function SourcesPanel({ parts }: { parts: readonly ChatPart[] }) {
  const sources = useStableSources(parts)

  return <MemoizedSources sources={sources} />
}
```

The examples assume that `MemoizedCitationList`, `MemoizedSources`, and the relevant chat protocol types are available in the consuming application. They illustrate the hook boundary rather than defining those components.

## Recommended Use Cases

Use the module when all of the following are true:

- A value is newly allocated during render.
- Consumers use reference-sensitive dependency arrays or memoization.
- Shallow changes are the intended invalidation boundary.
- The value contains stable nested references or primitive values under normal operation.

Typical cases include derived citation maps, filtered source-part arrays, and host-provided capability or props objects that are structurally stable but allocated inline.

## Non-Goals and Limitations

### It Is Not Deep Memoization

Nested objects and arrays are compared by reference. Two separately created nested objects with identical contents are different values to the shallow comparator.

### It Does Not Repair Unstable Inputs

If a host recreates a callback on every render, `Object.is` detects a new callback reference and the cached object is replaced. This makes the host's instability visible instead of hiding it behind an expensive deep comparison.

### It Does Not Freeze Values

The returned object or array remains mutable from JavaScript's perspective. The hook only stabilizes which reference it returns. Callers should treat inputs and outputs as immutable to preserve predictable comparison behavior.

### It Is Render-Phase Derivation

The implementation intentionally calls the state setter during render when the derived cache is stale. The update is guarded, and the current value is returned immediately. Callers should not copy this pattern into unrelated state transitions; it is specifically used here to derive cached state from the current input.

### It Does Not Preserve Removed Keys

A removed own enumerable key changes the shallow shape and causes the current value to replace the cached reference.

## Performance Characteristics

For a defined object, each non-identical render performs an own-key count and a linear scan over the first object's own enumerable keys. The comparison is therefore approximately `O(k)` for `k` enumerable keys, excluding the cost of producing the input value. An identical reference exits before the key scan.

For `useStableSources`, filtering the input parts is performed on every render before stabilization. The hook avoids downstream work when the resulting source entries are unchanged; it does not avoid the filter itself.

The optimization is most valuable when downstream consumers perform materially more work than the shallow comparison, such as rebuilding memoized selectors, recalculating derived chat presentation, or re-rendering source lists.

## Testing and Review Guidance

Tests or code reviews for this module should verify:

- The initial value is returned unchanged.
- An identical reference remains identical.
- A new object with equal own enumerable values returns the previous reference.
- A changed primitive property returns the new reference.
- Added and removed keys invalidate the cache.
- An explicitly `undefined` property differs from a missing property.
- `undefined` transitions to an object and back correctly.
- Nested reference changes invalidate the outer value.
- `useStableSources` excludes non-source parts.
- Stable source-part objects produce a stable array reference across unrelated message updates.
- A changed or reordered source-part entry produces a new array reference.

## Maintenance Considerations

Changes to the shallow comparator affect every caller of `useStableShallow`, including callers that rely on key presence semantics. Changes to `isSourcePart` or chat protocol part types affect `useStableSources` even though its implementation remains small.

When extending this module, preserve these contracts:

- Keep comparison shallow and based on own enumerable keys.
- Use `Object.is` for value comparison.
- Preserve the generic `object | undefined` shape so interface-based callers remain usable.
- Return the current value on the render that detects a difference.
- Keep source filtering delegated to the chat protocol predicate.

## Source Reference

The implementation and its inline rationale are maintained in the OpenFrame OSS Library:

- [`use-stable-shallow.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-stable-shallow.ts)
