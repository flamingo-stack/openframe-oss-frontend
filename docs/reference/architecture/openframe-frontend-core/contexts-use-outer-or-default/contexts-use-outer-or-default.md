# Contexts Use Outer Or Default

The Contexts Use Outer Or Default module provides a small React hook for runtime contexts that need a default value while still allowing an enclosing provider to override it. It is implemented in the OpenFrame Frontend Core library and consumed by applications such as the OpenFrame web app.

The hook keeps the provider tree stable: the hub provider remains mounted in the same position whether or not an embedder supplies an outer value. This prevents consumers from remounting when integration-level providers are added or removed.

## Module Scope

The module contains one exported component:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `useOuterOrDefault` | React hook | Return the nearest non-null context value, or a memoized factory result when no outer value is available. |

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/use-outer-or-default.ts).

## Architectural Role

Contexts Use Outer Or Default sits between React context resolution and runtime-specific providers. A hub provider calls the hook with a context, a fallback factory, and optionally reactive dependencies. The hook first checks the context visible above the hub provider. If that context contains a value, the outer value is returned. Otherwise, the hub-generated fallback is returned.

```mermaid
flowchart TD
    Embedder["Embedder Provider"] --> Outer["Outer Context Value"]
    Outer --> Hook["useOuterOrDefault"]
    Hub["Hub Provider"] --> Hook
    Factory["Fallback Factory"] --> Hook
    Hook --> Runtime["Stable Runtime Value"]
    Runtime --> Consumer["Runtime Consumers"]
```

This pattern supports runtime composition without requiring separate provider branches. The provider element can remain structurally constant while the value source changes according to the surrounding tree.

## Dependencies and Consumers

The module is part of the OpenFrame Frontend Core library, which the OpenFrame OSS Frontend application consumes through the pinned preview package version recorded for the repository. The hook itself depends only on React's `useContext`, `useMemo`, and the `Context` type.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["useOuterOrDefault"]
    Hook --> Chat["Chat Runtime Providers"]
    Hook --> Endpoints["Endpoints Runtime Providers"]
```

The source comment identifies two runtime families that use this provider pattern:

- Chat runtime providers, where an embedder may provide an outer chat runtime.
- Endpoints runtime providers, where an embedder may provide outer endpoint behavior.

The available module tree identifies the neighboring runtime context modules in the same library, including Assistant Runtime Context, Chat Runtime Context, Endpoints Runtime Context, and Page Topics Context. This module does not define those contexts; it supplies the reusable precedence and memoization behavior that provider implementations can use.

## API Reference

### `useOuterOrDefault`

```typescript
useOuterOrDefault<T>(
  context: Context<T | null>,
  factory: () => T,
  deps: ReadonlyArray<unknown> = [],
): T
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `context` | `Context<T \| null>` | React context to inspect. A non-null value is treated as the outer provider's override. |
| `factory` | `() => T` | Creates the default value when no outer value is present. |
| `deps` | `ReadonlyArray<unknown>` | Controls when the fallback factory is recomputed. It defaults to an empty array. |

#### Return Value

The hook returns either the nearest outer context value or the memoized fallback value produced by `factory`. Because the fallback is memoized, the returned reference remains stable until the dependency array changes or an outer value replaces it.

## Resolution Semantics

The hook performs two independent operations on every render:

1. `useContext(context)` reads the value supplied by the nearest matching provider above the calling component.
2. `useMemo(factory, deps)` creates or reuses the fallback value.
3. The nullish-coalescing operation returns the outer value when it is not `null` or `undefined`; otherwise it returns the fallback.

```mermaid
flowchart TD
    Start["Hook Render"] --> Read["Read Context"]
    Read --> Memo["Read or Create Memoized Fallback"]
    Memo --> Decision{{"Outer Value Present?"}}
    Decision -->|"Yes"| UseOuter["Return Outer Value"]
    Decision -->|"No"| UseFallback["Return Fallback"]
    UseOuter --> Finish["Expose Runtime Value"]
    UseFallback --> Finish
```

The implementation uses `outer ?? fallback`, not a truthiness check. Therefore, any defined outer value is preserved, including values that are otherwise falsy. Only `null` and `undefined` select the fallback.

## Memoization and Identity

Reference identity is part of the hook's contract. Downstream runtime consumers may use the returned object in their own `useMemo` calls or dependency arrays. Recreating the fallback object on every render would cause those consumers to recompute unnecessarily.

The `deps` argument has two supported modes:

### Empty Dependency Array

With the default empty array, the factory runs once for each mount. This is appropriate when the factory closes over module-scope constants or other values that do not change during the component's lifetime.

```typescript
const runtime = useOuterOrDefault(RuntimeContext, () => createStaticRuntime())
```

The factory identity is intentionally ignored by the hook. Changing the function object itself does not trigger recomputation when `deps` is empty.

### Reactive Dependencies

When the factory closes over callbacks or other reactive values, pass those values through `deps`. The fallback is then recomputed when one of those dependencies changes.

```typescript
const runtime = useOuterOrDefault(
  ChatRuntimeContext,
  () => createChatRuntime(navigate, decideNewTab),
  [navigate, decideNewTab],
)
```

Callers should memoize callback dependencies, typically with `useCallback`, so that the fallback is not recreated solely because an inline callback acquired a new identity.

```mermaid
flowchart LR
    Stable["Stable Dependencies"] --> Reuse["Reuse Fallback Reference"]
    Changed["Changed Dependencies"] --> Recompute["Run Factory Again"]
    Recompute --> New["New Fallback Reference"]
    Reuse --> Consumer["Downstream useMemo Consumers"]
    New --> Consumer
```

## Provider Composition

The intended composition has an outer integration provider above a hub provider. The hub provider always renders its normal provider element and uses the hook to select the value exposed to descendants.

```mermaid
sequenceDiagram
    participant Embedder
    participant OuterProvider
    participant HubProvider
    participant Hook
    participant Consumer
    Embedder->>OuterProvider: Optionally supplies runtime value
    OuterProvider->>HubProvider: Renders above hub provider
    HubProvider->>Hook: Passes context, factory, and dependencies
    Hook->>Hook: Reads outer value and memoizes fallback
    Hook-->>HubProvider: Returns selected runtime value
    HubProvider->>Consumer: Provides selected value
    Consumer->>Consumer: Reads stable runtime value
```

When the outer provider is present, its value wins. When it is absent, the hub provider's factory supplies the default. Keeping the hub provider in the same tree position avoids a conditional provider branch and protects consumers from avoidable unmount and remount cycles.

## Usage Guidance

Use Contexts Use Outer Or Default when all of the following are true:

- A provider needs a usable default runtime value.
- An embedding application may supply a more authoritative value through an outer React provider.
- Consumers should see one stable provider boundary regardless of embedding mode.
- The fallback value can be created synchronously by a factory.

Choose dependencies deliberately:

- Use the default `[]` only for factories that do not capture changing values.
- Include callbacks, router state, document navigation state, or other reactive inputs when the fallback depends on them.
- Stabilize dependency callbacks before passing them to the hook.
- Avoid using a factory that performs side effects; the factory should construct or derive the fallback value.

## Behavioral Guarantees

The implementation provides these guarantees:

1. **Outer precedence:** A non-null outer context value overrides the local default.
2. **Fallback availability:** A missing outer value does not leave consumers without a runtime value.
3. **Stable fallback identity:** The fallback is reused until its dependencies change.
4. **Stable provider structure:** The hook enables callers to keep the provider element mounted at a constant tree position.
5. **Generic typing:** The type parameter `T` preserves the runtime value's type from factory to return value.

## Edge Cases

- If the context value is `null` or `undefined`, the factory result is returned.
- If the context value is `false`, `0`, an empty string, or another defined falsy value, that value is returned because resolution is nullish rather than truthy-based.
- If a dependency changes, the fallback may be replaced even when no outer provider exists.
- If an outer value changes identity, the hook returns the new outer reference; fallback memoization does not override an active outer provider.
- If an outer provider is removed, the hook falls back to the most recently memoized fallback for the current dependency set.

## Testing Considerations

Tests for integrations using this hook should verify both branches of the precedence rule and the identity behavior:

- Render without an outer provider and assert that the factory-created value is exposed.
- Render with an outer provider and assert that the outer value is exposed.
- Change the outer value and assert that consumers observe the replacement.
- Remove the outer provider and assert that the fallback is restored.
- Re-render with unchanged dependencies and assert that the fallback reference is stable.
- Change a reactive dependency and assert that the factory runs again.
- Verify that defined falsy outer values are not replaced by the fallback.

## Maintenance Notes

The hook is intentionally small, but its dependency-array behavior is significant. Do not add `factory` to the memoization dependencies without revisiting the documented contract: the current implementation deliberately lets callers control factory recreation through `deps`. Changes to this behavior could cause runtime objects to be recreated more often and may trigger unnecessary downstream updates.

When changing the hook, preserve the source-level relationship to the OpenFrame Frontend Core library and update consumers that rely on stable runtime identity. The canonical implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/use-outer-or-default.ts).
