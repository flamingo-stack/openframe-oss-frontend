# Ui Memoized Callback Hooks

The Ui Memoized Callback Hooks module provides `useMemoizedCallback`, a React hook for exposing a callback whose function identity remains stable while its implementation is updated after committed renders. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web applications.

The hook is intended for cases where a component needs to pass a callback to memoized children, event handlers, subscriptions, or other APIs that benefit from a stable reference, while still ensuring that invocation uses the newest callback supplied by the component.

## Module Location And Ownership

- **Published artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`use-memoized-callback.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-memoized-callback.ts)
- **Exported symbol:** `useMemoizedCallback`
- **Runtime framework:** React
- **Local role:** Shared UI hook used by application code that needs stable callback references

This module has no child modules in the supplied module tree. Its implementation is supplied by the upstream OpenFrame Frontend Core dependency rather than defined directly in this application repository.

## Purpose And Guarantees

`useMemoizedCallback` separates two properties that are often coupled by ordinary callback memoization:

1. **Reference stability:** the returned function is created once and retains the same identity across renders.
2. **Implementation freshness:** after a render commits, invoking that function delegates to the most recently committed `callback`.

The optional `dependencies` parameter remains part of the public signature for compatibility, but the current implementation deliberately ignores it. The hook is therefore not a dependency-driven replacement for `useCallback`. If callback identity should change when dependencies change, callers should use React's `useCallback` directly.

## Architecture Overview

The hook uses three React primitives with distinct responsibilities:

- `useRef` stores the callback implementation without causing rerenders.
- `useEffect` updates that ref only after the render commits.
- `useCallback` creates the stable forwarding function with an empty dependency array.

```mermaid
flowchart TD
    Caller["Component or Consumer"] --> Hook["useMemoizedCallback"]
    Hook --> CallbackRef["Callback Ref"]
    Hook --> StableForwarder["Stable Forwarding Function"]
    CallbackRef -->|"Updated after commit"| LatestCallback["Latest Committed Callback"]
    StableForwarder -->|"Reads at invocation time"| CallbackRef
    StableForwarder --> Consumer["Event Handler, Child, or Subscription"]
```

The forwarding function does not capture a render-specific callback in its closure. Instead, each invocation reads `callbackRef.current`, allowing the stable function to use the latest committed implementation.

## Public API

### `useMemoizedCallback`

```typescript
function useMemoizedCallback<T extends (...args: never[]) => unknown>(
  callback: T,
  _dependencies?: readonly unknown[],
): T
```

#### Parameters

- `callback`: The function to invoke when the returned stable callback is called.
- `_dependencies`: An optional compatibility parameter. It is intentionally ignored by the current implementation.

#### Return Value

The hook returns a function with the same TypeScript function type as `callback`. The returned function has stable identity for the lifetime of the mounted hook instance and forwards its arguments to the latest callback from a committed render.

#### Type Preservation

The generic type `T` preserves the callback's parameter and return shape at the call site. The implementation constructs a forwarding function internally and casts it back to `T`, so callers can invoke the returned function using the same arguments and expected result type as the original callback.

## Runtime Data Flow

The callback reference and the stable wrapper follow different lifecycle paths:

```mermaid
sequenceDiagram
    participant Render as Component Render
    participant Hook as useMemoizedCallback
    participant React as React Commit Phase
    participant Consumer as Callback Consumer
    Render->>Hook: Provide callback and optional dependencies
    Hook->>Hook: Keep callbackRef and create stable wrapper once
    Hook-->>Render: Return stable wrapper
    Render->>React: Render commits
    React->>Hook: Run effect
    Hook->>Hook: Store latest callback in callbackRef
    Consumer->>Hook: Invoke stable wrapper with arguments
    Hook->>Hook: Read callbackRef.current
    Hook-->>Consumer: Invoke latest committed callback
```

A callback from a render that React abandons is not installed by the effect for that render. This commit-aware update is the key safety property of the current implementation.

## Component Interaction

The hook's internal interaction can be summarized as follows:

```mermaid
flowchart LR
    NewRender["New Render"] -->|"callback value"| Effect["Commit-Time Effect"]
    Effect -->|"assign after commit"| Ref["callbackRef.current"]
    Mount["Initial Mount"] -->|"empty dependency array"| Wrapper["Stable Wrapper"]
    Wrapper -->|"each invocation"| Ref
    Ref --> Invoke["Invoke Latest Callback"]
```

The wrapper is created using `useCallback` with `[]`, so later changes to the callback value do not recreate the wrapper. The effect has no dependency array, causing it to run after every committed render and replace the ref with the newest committed callback.

## Render And Commit Process

The lifecycle behavior is intentionally different from a render-time ref assignment:

```mermaid
flowchart TD
    Start["Render Begins"] --> CreateOrReuse["Create Or Reuse Stable Wrapper"]
    CreateOrReuse --> RenderResult["Return Wrapper From Render"]
    RenderResult --> Decision{{"Does Render Commit?"}}
    Decision -->|"No"| Discard["Discard Render Callback"]
    Decision -->|"Yes"| RunEffect["Run Effect"]
    RunEffect --> UpdateRef["Update Callback Ref"]
    UpdateRef --> Ready["Future Calls Use New Callback"]
```

This process prevents speculative renders from changing the implementation observed by an already published stable callback. It is particularly relevant to React environments that can render, suspend, retry, or discard work before committing it.

## Behavior Compared With `useCallback`

| Concern | `useMemoizedCallback` | React `useCallback` |
|---|---|---|
| Returned function identity | Stable for the hook instance | Changes when dependencies change |
| Callback implementation | Latest committed callback | Callback captured by the memoized function |
| Dependency parameter | Accepted for compatibility and ignored | Controls memoization behavior |
| Primary use | Stable references with fresh behavior | Dependency-aware memoization |
| Update timing | After commit through an effect | Determined by dependency comparison |

Use `useMemoizedCallback` when reference stability is the requirement. Use `useCallback` when the callback's identity should represent a dependency set.

## Important Semantics

### Latest Committed Callback

The effect assigns the incoming callback to `callbackRef.current` after commit. Calls made after that commit use the new function. The hook does not promise that an uncommitted render's callback will be visible.

### Stable Identity

The forwarding function is memoized with an empty dependency array. Dependency changes do not cause the wrapper to be replaced, and the optional dependency argument cannot be used to opt into identity changes.

### No Deep Comparison

The implementation does not compare dependencies, deeply or shallowly. The dependency parameter is unused. Documentation and call sites should not rely on dependency comparison, change detection, or dependency-triggered wrapper replacement.

### Ref Updates Do Not Render

Writing the callback into a ref does not trigger a component rerender. The hook is intended to publish the latest callback to future invocations, not to represent callback state in the rendered output.

## Usage Pattern

The following example demonstrates the intended shape: a stable handler can be passed to a consumer while the handler body tracks the latest render values.

```tsx
import { useMemoizedCallback } from '@flamingo-stack/openframe-frontend-core';

function Example({ recordId }: { recordId: string }) {
  const handleSelect = useMemoizedCallback((selectedId: string) => {
    console.log(`Select ${selectedId} for record ${recordId}`);
  });

  return <MemoizedRow onSelect={handleSelect} />;
}
```

The example uses the hook for stable identity, while `recordId` is read by the newest committed callback body when `handleSelect` is invoked.

## Usage Guidance

- Use the hook when a downstream consumer benefits from receiving one function reference over time.
- Keep the callback body explicit about the values it reads; the hook does not provide snapshot isolation across asynchronous work.
- Do not expect `_dependencies` to control updates or identity.
- Use `useCallback` when dependency-based identity is part of the contract.
- Avoid using this hook merely to suppress rerenders without measuring the relevant component or consumer behavior.
- Treat callback side effects according to the lifecycle of the consumer. The hook only controls callback selection and function identity.

## Edge Cases And Operational Notes

### Callback Replacement Before Invocation

If several renders commit before the callback is invoked, the ref points to the callback from the latest committed render. The stable wrapper consequently uses that latest implementation.

### Aborted Or Suspended Renders

A callback supplied by a render that does not commit is not written by that render's effect. Existing consumers continue to use the last committed callback.

### Unmounting

The hook does not define custom cleanup behavior. Consumers that register the returned function with external systems remain responsible for unregistering it according to those systems' APIs.

### Function Signature Changes

The generic return type follows the supplied callback's TypeScript signature. Callers should keep the callback signature stable for a given usage site and should not use the hook to disguise incompatible function contracts.

## Dependency And Repository Context

OpenFrame OSS Frontend consumes this hook through the `@flamingo-stack/openframe-frontend-core` artifact. The module is part of the frontend-core UI hook family, alongside hooks for focus management, media queries, viewport behavior, scrolling, motion, and other presentation concerns. No additional local application module is required to implement the hook.

The repository also consumes other upstream libraries, including the Rust NATS client and OpenFrame common code, but those dependencies are unrelated to this hook's callback lifecycle. The hook itself is a client-side React utility and does not establish network connections, persist data, or perform API requests.

## Testing And Verification Considerations

Tests or manual verification for this hook should cover the following observable properties:

1. The returned function is referentially equal across rerenders.
2. The returned function invokes the newest callback after a committed rerender.
3. Arguments and return values are forwarded unchanged.
4. A render that is abandoned does not replace the callback used by the stable wrapper.
5. Changes to the optional dependency argument do not change the returned function identity.
6. The hook does not require callers to provide a dependency array.

Because the supplied component inventory identifies the exported hook but does not identify dedicated test components, repository-specific test file names and coverage should be verified separately before adding links or relying on them.

## Source Reference

For the authoritative implementation and its rationale, see [`use-memoized-callback.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-memoized-callback.ts).
