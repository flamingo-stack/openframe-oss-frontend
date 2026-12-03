# Hooks Use Subcategory Count

The Hooks Use Subcategory Count module provides the `useSubcategoryCountByCategory` hook used to obtain the number of subcategories associated with a category. The current implementation is a deliberately minimal stub supplied by the OpenFrame Frontend Core library. It accepts a category identifier but does not yet query a backend or derive a count from category data.

## Module Scope

The module contains one exported hook:

- `useSubcategoryCountByCategory` — returns a stable hook-shaped result containing a zero count, a non-loading state, and no error.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, the hook is run by the `apps/web` application rather than implemented locally.

## Architecture Overview

The module sits at the application boundary of the frontend-core library. A consuming component supplies a category identifier, and the hook returns the current placeholder state to the component. No request client, cache, GraphQL operation, or state store is involved in the current implementation.

```mermaid
flowchart LR
    Consumer["Web Application Consumer"] --> Hook["useSubcategoryCountByCategory"]
    Hook --> Result["Hook Result"]
    Result --> Count["data: 0"]
    Result --> Loading["isLoading: false"]
    Result --> Error["error: null"]
    Core["OpenFrame Frontend Core Library"] --> Hook
```

## Component Inventory

| Component | Kind | Responsibility | Source |
| --- | --- | --- | --- |
| `useSubcategoryCountByCategory` | React-style hook | Accepts a category identifier and returns the subcategory-count result shape | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-subcategory-count.ts) |

## Hook Contract

The hook accepts one positional argument:

```typescript
useSubcategoryCountByCategory(_categoryId: string)
```

The argument is named `_categoryId`, indicating that the current stub intentionally does not use it. The returned object has the following fields:

| Field | Current value | Meaning |
| --- | --- | --- |
| `data` | `0` | Placeholder subcategory count for every category identifier |
| `isLoading` | `false` | No asynchronous operation is running |
| `error` | `null` | No error is produced by the stub |

The result is created synchronously on each call. Consumers can render the count without waiting for a request, but they cannot distinguish an empty category from an unavailable or not-yet-implemented data source using this result alone.

## Runtime Data Flow

The current data flow is intentionally short. The category identifier enters the hook, but the implementation discards it and returns constant state.

```mermaid
flowchart TD
    Input["Category Identifier"] --> Hook["useSubcategoryCountByCategory"]
    Hook --> Ignore["Identifier Not Used"]
    Ignore --> Output["Return Result"]
    Output --> Count["data = 0"]
    Output --> Ready["isLoading = false"]
    Output --> NoError["error = null"]
```

There is no network or persistence edge in this flow:

- No API endpoint is called.
- No GraphQL query is executed.
- No NATS message is published or consumed.
- No cache is read or updated.
- No retry, invalidation, or polling behavior exists.

## Process Flow

The hook's execution can be summarized as follows:

```mermaid
flowchart TD
    Start["Consumer Calls Hook"] --> Accept["Accept categoryId"]
    Accept --> Build["Build Static Result"]
    Build --> Return["Return Result to Consumer"]
    Return --> Render["Consumer Renders Count"]
```

Because the result is synchronous and static, there are no loading or error transitions in the current process.

## Integration Behavior

A consumer may use the hook as a read-only source for a displayed count or conditional UI. The safe interpretation of `data: 0` is implementation-specific: it currently means that the library has no live subcategory-count lookup, not necessarily that the selected category has no subcategories.

Recommended consumer considerations:

1. Treat the count as provisional while this stub is active.
2. Avoid presenting the value as authoritative inventory data unless the consuming product explicitly intends to use the placeholder.
3. Keep loading and error branches compatible with the returned shape so a future asynchronous implementation can be adopted without changing the consumer contract.
4. Pass a stable category identifier when the hook is integrated into category-driven UI.

## Dependency Relationships

The module is part of the OpenFrame Frontend Core artifact consumed by OpenFrame OSS Frontend. The repository ecosystem records this dependency at the pinned preview package version `0.0.977`.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Artifact["@flamingo-stack/openframe-frontend-core"]
    Artifact --> Hook["useSubcategoryCountByCategory"]
    Hook --> Consumer["apps/web runtime"]
```

The hook itself has no additional runtime dependencies in the supplied source. Its only observable contract is the returned object described above.

## Implementation Notes

The implementation is equivalent to the following behavior:

```typescript
export function useSubcategoryCountByCategory(_categoryId: string) {
  return {
    data: 0,
    isLoading: false,
    error: null,
  };
}
```

Important characteristics:

- The leading underscore on `_categoryId` documents that the parameter is intentionally unused.
- The hook does not use React state or effects in the supplied implementation.
- The hook does not validate the category identifier.
- The hook does not distinguish `undefined`, empty, or otherwise invalid identifiers because all identifiers produce the same result.
- The returned object is not documented as a cacheable or shared value; callers should rely only on its fields.

## Testing And Verification Guidance

Tests for consumers should verify that the UI handles the result shape rather than assuming that a nonzero count will be returned. At minimum, consumer tests should cover:

- Rendering when `data` is `0`.
- The non-loading state represented by `isLoading: false`.
- The absence of an error represented by `error: null`.
- Compatibility with a future result in which loading and error states become meaningful.

The supplied module contains no test components, network fixtures, or error translators. Any integration-level verification must therefore be performed by the consuming application or by the upstream OpenFrame OSS Library.

## Future Implementation Considerations

If the stub is replaced with a live implementation, preserve the existing result fields unless a coordinated API change is intended. A production implementation will likely need to define the following behavior explicitly:

- Which service or endpoint owns category and subcategory counts.
- Whether `data` is a number, nullable number, or a richer response object.
- What happens when the category identifier is missing or invalid.
- Whether counts are fetched on mount, when the identifier changes, or through an invalidation event.
- How loading, request failures, retries, and stale results are represented.
- Whether counts are scoped by tenant, organization, or authenticated user.

Until those semantics are implemented and verified upstream, this module should be documented and consumed as a synchronous placeholder.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library at [`openframe-frontend-core/src/hooks/use-subcategory-count.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-subcategory-count.ts). This repository consumes the published frontend-core artifact; changes to the hook's implementation should be made and released in that library before they are adopted here.
