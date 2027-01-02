# Api Hooks

The Api Hooks module is a small compatibility layer in the OpenFrame Frontend Core library. It exposes React-style hooks for category data, vendor data, and subcategory counts so consuming applications can integrate their call sites before the backing API implementation is available.

The current implementation is deliberately non-networked. Each hook returns an immutable empty result, reports that loading has finished, and does not expose an error. The module therefore provides stable contracts for callers without making claims about API availability or data completeness.

## Module Ownership And Location

Api Hooks is implemented by the `openframe-frontend-core` package in the OpenFrame OSS Library and consumed at runtime by applications in this repository.

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`api-hooks.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/api-hooks.ts)
- **Implementation style:** Synchronous stub hooks
- **External effects:** None
- **Network requests:** None
- **Published package version used by this repository:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Responsibilities

Api Hooks has three responsibilities:

1. Provide a category hook with a stable `{ categories, loading, error }` result.
2. Provide a vendor hook with a stable `{ vendors, loading, error }` result.
3. Provide a subcategory-count hook with a stable `{ data, loading }` result.

The module does not currently define request parameters, response interfaces, retry behavior, cache policy, authentication behavior, or mutation operations. Those concerns must be added when the real API implementation lands.

## Architecture Overview

Api Hooks sits between application components and a future API integration. Today, the application-facing boundary is active, but the transport and server-data layers are intentionally absent.

```mermaid
flowchart LR
    Consumers["Consuming Application Components"] --> Hooks["Api Hooks"]
    Hooks --> CategoryResult["Category Result"]
    Hooks --> VendorResult["Vendor Result"]
    Hooks --> CountResult["Subcategory Count Result"]
    Hooks -.-> FutureApi["Future API Implementation"]
```

The dotted dependency indicates planned integration rather than a current runtime call. No fetch client, GraphQL client, cache, or server endpoint is referenced by the source file.

## Exported Hooks

### `useCategories`

`useCategories` returns an empty category collection and a completed, error-free status.

```typescript
const result = useCategories()

result.categories
result.loading
result.error
```

Current behavior:

- `categories` is the shared frozen `NO_CATEGORIES` array.
- `loading` is always `false`.
- `error` is always `null`.
- The hook accepts no arguments.
- The hook performs no asynchronous work.

The array is typed as `readonly never[]`, which communicates that the stub does not yet commit to a category model. Consumers should avoid assuming fields or mutating the returned collection until the production contract is defined.

### `useVendors`

`useVendors` returns an empty vendor collection and a completed, error-free status.

```typescript
const result = useVendors()

result.vendors
result.loading
result.error
```

Current behavior:

- `vendors` is the shared frozen `NO_VENDORS` array.
- `loading` is always `false`.
- `error` is always `null`.
- The hook accepts no arguments.
- The hook performs no asynchronous work.

Like `useCategories`, the collection is typed as `readonly never[]`. This is a placeholder contract, not a declaration that vendor records have no fields.

### `useSubcategoryCountByCategory`

`useSubcategoryCountByCategory` returns an empty object representing the absence of count data.

```typescript
const result = useSubcategoryCountByCategory()

result.data
result.loading
```

Current behavior:

- `data` is a new empty object returned by the function.
- `loading` is always `false`.
- The hook accepts no arguments.
- The hook performs no asynchronous work.
- No error field is exposed by this hook.

The current object does not specify whether keys should be category identifiers, category names, or another domain key. Consumers should treat the shape as provisional until the backing API contract is implemented.

## Result Contracts

The implementation currently exposes the following effective result shapes:

| Hook | Result fields | Current value | Mutability or shape note |
|---|---|---|---|
| `useCategories` | `categories` | Frozen empty array | `readonly never[]` |
| `useCategories` | `loading` | `false` | Synchronous completion state |
| `useCategories` | `error` | `null` | No error can currently be produced |
| `useVendors` | `vendors` | Frozen empty array | `readonly never[]` |
| `useVendors` | `loading` | `false` | Synchronous completion state |
| `useVendors` | `error` | `null` | No error can currently be produced |
| `useSubcategoryCountByCategory` | `data` | Empty object | Key and value types are not yet defined |
| `useSubcategoryCountByCategory` | `loading` | `false` | Synchronous completion state |

These are inferred from the implementation rather than exported named TypeScript interfaces. A future implementation may need explicit types to preserve compatibility as real records and errors are introduced.

## Shared Empty Values

The module defines two module-level constants:

```typescript
const NO_CATEGORIES: readonly never[] = Object.freeze([])
const NO_VENDORS: readonly never[] = Object.freeze([])
```

They provide two useful properties:

- **Stable identity:** every call to `useCategories` receives the same category array, and every call to `useVendors` receives the same vendor array.
- **Mutation protection:** `Object.freeze` prevents consumers from changing the shared arrays at runtime in standard JavaScript environments.

`useSubcategoryCountByCategory` does not use a shared constant. It returns a fresh empty object on each invocation, so the object identity is not stable across calls.

## Runtime Data Flow

The current data flow is intentionally short-circuited. Calls terminate inside the hook module and do not continue to a transport layer.

```mermaid
flowchart TD
    Start["Component Calls Hook"] --> Select["Select Hook Result"]
    Select --> Category["useCategories Returns Frozen Empty Array"]
    Select --> Vendor["useVendors Returns Frozen Empty Array"]
    Select --> Count["useSubcategoryCountByCategory Returns Empty Object"]
    Category --> Ready["loading false, error null"]
    Vendor --> Ready
    Count --> CountReady["loading false"]
```

There are no loading transitions, rejected promises, response transformations, or cache updates in the current flow.

## Component Interaction Pattern

A consuming component can render against the result shape without adding a loading branch for the current stub. It should still retain the branch if the hook is expected to become asynchronous, because the existing `loading` field establishes that state as part of the intended boundary.

```typescript
function CategoryFilter() {
  const { categories, loading, error } = useCategories()

  if (loading) {
    return <LoadingIndicator />
  }

  if (error) {
    return <ErrorMessage error={error} />
  }

  return <CategoryOptions categories={categories} />
}
```

The example reflects the result contract, but the concrete `CategoryOptions`, `LoadingIndicator`, and `ErrorMessage` components are outside this module and are not defined here.

## State Model

The current hooks expose only a settled state. The following diagram describes the state that exists today and the likely states that a future implementation would need to add.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Ready: Current stub invocation
    Ready --> Loading: Future request begins
    Loading --> Ready: Future request succeeds
    Loading --> Failed: Future request fails
    Failed --> Loading: Future retry
```

At present, `Loading` and `Failed` are conceptual future states. The implementation always returns `Ready`-equivalent values.

## Dependencies And Boundaries

Api Hooks has no imports and no visible runtime dependencies in the provided source. Its boundary is therefore defined by its exports rather than by internal collaboration.

```mermaid
flowchart TD
    ApiHooks["Api Hooks Module"] --> Categories["useCategories"]
    ApiHooks --> Vendors["useVendors"]
    ApiHooks --> SubcategoryCounts["useSubcategoryCountByCategory"]
    Categories --> CategoryConsumers["Category Consumers"]
    Vendors --> VendorConsumers["Vendor Consumers"]
    SubcategoryCounts --> CountConsumers["Count Consumers"]
```

The wider frontend library contains related API, state, type, and utility modules, but none are referenced by the supplied `api-hooks.ts` implementation. They should only become dependencies when the real data source and domain contracts are introduced.

## Error And Loading Semantics

The three hooks currently have deterministic status semantics:

- A hook never starts a request.
- A hook never remains loading.
- A hook never reports an error.
- Empty data is indistinguishable from a successfully fetched empty response.

This behavior is appropriate for wiring UI call sites, fixtures, or initial integration work. It is not sufficient for production data access because callers cannot distinguish unavailable data, an empty server response, and a failed request.

## Integration Guidance

When using Api Hooks in application code:

1. Treat returned collections as read-only.
2. Do not infer domain fields from `readonly never[]`.
3. Keep loading and error handling in call sites if the hook will later become asynchronous.
4. Avoid relying on `useSubcategoryCountByCategory` object identity for memoization.
5. Do not add request parameters to callers without coordinating a contract change in the library.
6. Do not assume that an empty result means the server has no categories, vendors, or subcategories.

## Future Implementation Considerations

A production implementation will likely need to define or import domain types, accept the identifiers required to query subcategory counts, and connect to the application’s chosen transport. Before replacing the stubs, maintainers should decide:

- The category and vendor record schemas.
- The key and value types for subcategory counts.
- Whether the hooks should expose `error` consistently.
- Whether loading should distinguish initial loading from background refreshes.
- Whether results should be cached and deduplicated.
- How authentication, tenant context, and request cancellation are handled.
- Whether an empty successful response differs from an unavailable response.
- Whether stable empty constants remain useful after real data is introduced.

The existing result fields should be preserved where possible so consuming components can transition without a broad API rewrite.

## Testing Considerations

Tests for the current implementation can remain focused and deterministic:

- `useCategories` returns the shared empty, frozen array and settled status.
- `useVendors` returns the shared empty, frozen array and settled status.
- `useSubcategoryCountByCategory` returns an empty object and `loading: false`.
- No hook performs a network request.
- The category and vendor arrays cannot be mutated through the returned values.

When network behavior is added, tests should additionally cover successful data, empty data, loading transitions, failures, retries, cancellation, and cache behavior.

## Summary

Api Hooks is a deliberately minimal API boundary supplied by `@flamingo-stack/openframe-frontend-core`. It exports `useCategories`, `useVendors`, and `useSubcategoryCountByCategory` as synchronous placeholders. The hooks make consuming call sites possible today while leaving transport, domain typing, error handling, and data-fetching policy for a future implementation.
