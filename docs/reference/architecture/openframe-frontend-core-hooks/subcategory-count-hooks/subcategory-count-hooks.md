# Subcategory Count Hooks

The Subcategory Count Hooks module provides the `useSubcategoryCountByCategory` React hook. It is consumed by the OpenFrame OSS Frontend application through the `@flamingo-stack/openframe-frontend-core` library and is intended to expose the number of subcategories associated with a category.

The current implementation is a deliberate stub: it returns a zero count immediately, reports no loading state, and reports no error. It does not make a network request or inspect the supplied category identifier.

## Module Location And Ownership

The hook is implemented in the OpenFrame OSS Library rather than directly in this repository:

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [`use-subcategory-count.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-subcategory-count.ts)
- **Exported hook:** `useSubcategoryCountByCategory`
- **Consumed by:** OpenFrame OSS Frontend applications, through the frontend-core package

This module is part of the frontend hooks area represented in the module tree as `openframe-frontend-core-hooks` and its `subcategory-count-hooks` child.

## Purpose And Scope

The hook establishes a stable interface for category subcategory counts:

| Field | Current value | Meaning |
| --- | --- | --- |
| `data` | `0` | Placeholder subcategory count |
| `isLoading` | `false` | No asynchronous operation is running |
| `error` | `null` | No error was produced |

The category identifier is accepted as a string, but the current implementation intentionally ignores it. Consequently, every invocation has the same result regardless of category.

## Architecture Overview

The module is a thin application-facing adapter around a library-owned hook. At runtime, the application imports the hook from the frontend-core artifact, React invokes it during component rendering, and the hook returns a synchronous result object.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend App"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> CountHook["useSubcategoryCountByCategory"]
    CountHook --> Result["data: 0, isLoading: false, error: null"]
```

The published dependency is the frontend-core package from the OpenFrame OSS Library. The repository ecosystem records the package at the pinned prerelease URL version `0.0.1124`.

## Component Contract

### `useSubcategoryCountByCategory`

```typescript
export function useSubcategoryCountByCategory(_categoryId: string) {
  return {
    data: 0,
    isLoading: false,
    error: null,
  };
}
```

#### Input

- `_categoryId: string` — Identifier of the category whose subcategory count would normally be requested.
- The leading underscore reflects that the parameter is currently unused.

#### Return Value

The hook returns an object with three properties:

- `data` — A numeric count. It is always `0` in the current implementation.
- `isLoading` — A boolean indicating whether count retrieval is pending. It is always `false`.
- `error` — An error value when retrieval fails. It is always `null`.

No separate result type is declared in the source file, so consumers should treat the returned shape as the effective contract until a typed API is introduced.

## Data Flow

Because the current implementation has no external side effects, data flow stops at the hook boundary. The category identifier enters the hook but is not used to derive the result.

```mermaid
flowchart TD
    CategoryId["Category identifier"] --> Hook["useSubcategoryCountByCategory"]
    Hook --> Count["Zero count"]
    Hook --> Loading["Not loading"]
    Hook --> ErrorState["No error"]
    Count --> Consumer["Calling component"]
    Loading --> Consumer
    ErrorState --> Consumer
```

There is no request, cache lookup, subscription, retry policy, or state transition in this implementation.

## Component Interaction

A consuming component can use the hook to render a count-shaped value without implementing its own fallback logic. The hook does not prescribe how the result is displayed.

```mermaid
sequenceDiagram
    participant Component as Calling component
    participant Hook as Subcategory count hook
    Component->>Hook: Invoke with category identifier
    Hook-->>Component: Return count result
    Component->>Component: Render using data, isLoading, and error
```

The interaction is synchronous. Since `isLoading` is always `false`, a consumer will not observe a loading phase from this implementation. Since `error` is always `null`, a consumer will not observe an error phase either.

## Runtime Process

The current process is intentionally minimal:

```mermaid
flowchart TD
    Start["Component renders"] --> Invoke["Invoke hook with category identifier"]
    Invoke --> Ignore["Category identifier is unused"]
    Ignore --> Build["Build static result object"]
    Build --> ReturnResult["Return zero count result"]
    ReturnResult --> Render["Component renders its view"]
```

There are no conditional branches, asynchronous transitions, or cleanup operations.

## Dependency And Integration Boundaries

### OpenFrame Frontend Core

The hook belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. This repository consumes that artifact as a frontend dependency. The library owns the source implementation and therefore owns changes to the hook’s behavior.

### Category Data

The hook accepts a category identifier but currently has no dependency on category records, category types, an API client, GraphQL, or a cache. Any integration with category or subcategory data remains outside the current implementation.

### Application Components

Application components are responsible for deciding whether a zero value is meaningful, whether a placeholder should be shown, and how future loading or error states should be presented. The hook currently provides a stable shape for those decisions but does not provide live data.

## State Model

The observable state space currently contains one state:

| State | `data` | `isLoading` | `error` | Description |
| --- | ---: | --- | --- | --- |
| Static result | `0` | `false` | `null` | Returned for every category identifier |

The intended production-oriented state model would normally include loading, success, and failure states, but those states are not implemented here and should not be inferred from the current return values.

## Limitations And Operational Implications

- **No category filtering:** Different category identifiers produce the same result.
- **No live count:** The returned value does not represent backend or persisted data.
- **No loading lifecycle:** Consumers cannot use this hook to detect an in-flight request.
- **No error reporting:** Failures cannot be surfaced because no operation can fail in the current code.
- **No caching or invalidation:** The hook does not retain or refresh data.
- **No side effects:** It does not perform network, storage, event, or subscription work.

A UI that displays the returned value should therefore treat it as a placeholder rather than as authoritative category metadata.

## Testing Considerations

Tests for the current implementation should verify the observable contract rather than hypothetical backend behavior:

1. Invoke the hook with an arbitrary category identifier.
2. Verify that `data` is `0`.
3. Verify that `isLoading` is `false`.
4. Verify that `error` is `null`.
5. Optionally invoke it with different identifiers and verify that the result remains unchanged.

When live retrieval is implemented, tests should be expanded to cover request parameters, loading transitions, successful counts, failures, retries if introduced, and behavior when the category identifier is empty or invalid.

## Extension Guidance

A future implementation that retrieves live counts should preserve the existing result shape where practical. The likely flow would be:

1. Validate or normalize the category identifier.
2. Request the count for that category through the application’s established data-access layer.
3. Set `isLoading` while the request is pending.
4. Store the returned count in `data` on success.
5. Expose a normalized error in `error` on failure.
6. Define refresh and cache behavior if counts can change during a session.

Those behaviors are recommendations for a future implementation, not capabilities of the current stub.

## Summary

Subcategory Count Hooks currently supplies one library-owned hook with a stable, synchronous result shape. Its purpose is to provide the frontend integration point for category subcategory counts, while its present behavior is limited to returning a static zero count. Any component relying on live or category-specific values will require a future implementation backed by the appropriate data source.
