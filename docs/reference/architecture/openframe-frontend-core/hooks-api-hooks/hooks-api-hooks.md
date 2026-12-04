# Hooks Api Hooks

The Hooks Api Hooks module provides a stable hook-level interface for category, vendor, and subcategory summary data in the OpenFrame frontend. It is currently a deliberately minimal stub: each hook returns an immediate, non-loading result without performing network requests. The exported shapes allow consuming applications to connect call sites before the backing API implementation is introduced.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by this repository's web application.

## Module Scope

Hooks Api Hooks contains three exported functions:

| Hook | Returned data | Loading state | Error state |
| --- | --- | --- | --- |
| `useCategories` | Frozen empty `categories` array | Always `false` | Always `null` |
| `useVendors` | Frozen empty `vendors` array | Always `false` | Always `null` |
| `useSubcategoryCountByCategory` | Empty `data` object | Always `false` | No error field |

The implementation does not accept arguments, does not issue requests, and does not expose mutation or refetch operations.

## Architecture Overview

Hooks Api Hooks sits at the boundary between application components and the shared frontend-core package. Consumers can render from the returned contract now, while a later implementation can add API retrieval behind the same exports.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] -->|"imports hooks"| Package["OpenFrame Frontend Core"]
    Package -->|"exports"| ApiHooks["Hooks Api Hooks"]
    ApiHooks --> Categories["useCategories"]
    ApiHooks --> Vendors["useVendors"]
    ApiHooks --> Counts["useSubcategoryCountByCategory"]
    Categories --> EmptyCategories["Frozen Empty Categories"]
    Vendors --> EmptyVendors["Frozen Empty Vendors"]
    Counts --> EmptyCounts["Empty Count Map"]
```

### Ownership And Source

The implementation is defined in the OpenFrame OSS Library rather than in this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: [`api-hooks.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/api-hooks.ts)
- Consuming application: `apps/web` in OpenFrame OSS Frontend

The repository ecosystem records this package dependency at the pinned preview version `0.0.977`.

## Exported Hooks

### `useCategories`

`useCategories` returns a category collection state object:

```typescript
const { categories, loading, error } = useCategories();
```

Current behavior:

- `categories` is the module-level `NO_CATEGORIES` constant.
- `NO_CATEGORIES` is an immutable, frozen empty array.
- `loading` is always `false`.
- `error` is always `null`.
- The hook has no parameters and performs no fetching.

The frozen shared value prevents consumers from accidentally mutating the placeholder collection. Since the array is empty, consumers should treat an empty result as the current stub behavior, not as evidence that the eventual category API has no records.

### `useVendors`

`useVendors` returns a vendor collection state object:

```typescript
const { vendors, loading, error } = useVendors();
```

Current behavior:

- `vendors` is the module-level `NO_VENDORS` constant.
- `NO_VENDORS` is an immutable, frozen empty array.
- `loading` is always `false`.
- `error` is always `null`.
- The hook has no parameters and performs no fetching.

As with `useCategories`, the returned empty collection is a placeholder contract. A consuming component should still support loading, error, and populated states when the implementation becomes data-backed.

### `useSubcategoryCountByCategory`

`useSubcategoryCountByCategory` returns a count-map state object:

```typescript
const { data, loading } = useSubcategoryCountByCategory();
```

Current behavior:

- `data` is a new empty object created by the hook on each invocation.
- `loading` is always `false`.
- The return value has no `error` field.
- The hook has no parameters and performs no fetching.

The intended shape is a mapping from category identity to a subcategory count, but the current source does not declare a public type or establish the key format. Consumers should therefore avoid assuming a particular identifier type until the real API contract is published.

## Shared Placeholder Constants

The two collection hooks use module-level constants:

```typescript
const NO_CATEGORIES: readonly never[] = Object.freeze([]);
const NO_VENDORS: readonly never[] = Object.freeze([]);
```

This design has two relevant properties:

1. The constants are shared across calls, avoiding repeated allocation for the collection placeholders.
2. `Object.freeze` prevents mutation of the arrays at runtime.

The count hook does not use a shared constant. It returns `data: {}` directly, so each call receives a distinct empty object.

## Data Flow

The current data flow ends at the stub. No HTTP client, GraphQL client, cache, authentication layer, or retry mechanism is involved.

```mermaid
flowchart TD
    Consumer["Consuming Component"] -->|"calls hook"| Hook["Hooks Api Hooks"]
    Hook --> Decision{{"Which hook?"}}
    Decision -->|"categories"| CategoryResult["categories: frozen empty array"]
    Decision -->|"vendors"| VendorResult["vendors: frozen empty array"]
    Decision -->|"subcategory counts"| CountResult["data: empty object"]
    CategoryResult --> Ready["loading: false"]
    VendorResult --> Ready
    CountResult --> Ready
    Ready --> Render["Consumer renders current state"]
```

There is intentionally no downstream API request in this flow. In particular, `loading: false` means that the current function has no asynchronous operation in progress; it does not indicate that a remote data source was queried successfully.

## Component Interaction

The hooks expose plain objects rather than contexts or observable stores. A component reads the returned fields during render and decides how to present them.

```mermaid
sequenceDiagram
    participant Component as Consuming Component
    participant Hook as Hooks Api Hooks
    participant Result as Placeholder Result
    Component->>Hook: Call useCategories, useVendors, or useSubcategoryCountByCategory
    Hook->>Result: Construct or return empty state
    Result-->>Hook: Data with loading false
    Hook-->>Component: Return state object
    Component->>Component: Render from returned state
```

Because the functions contain no React state or effects, they do not trigger a later update. A component will not receive populated data unless a future implementation changes the hook internals or the consuming application replaces the integration.

## Lifecycle And State Semantics

The current state model is synchronous and terminal for each invocation:

1. The consumer calls a hook.
2. The hook returns immediately.
3. The returned loading flag is `false`.
4. The returned collection or map is empty.
5. No subsequent success, failure, or refresh transition occurs.

The two collection hooks include `error: null`, which gives consumers an explicit error slot. The subcategory count hook does not include an error slot, so consumers must not destructure or depend on one as part of the current contract.

## Integration Guidance

### Rendering Placeholder Results

Consumers should render empty-state behavior for the current results and keep their presentation resilient to future asynchronous states. For example, a component can branch on the collection length without mutating the returned array.

```typescript
function CategorySummary() {
  const { categories, loading, error } = useCategories();

  if (loading) return <LoadingState />;
  if (error) return <ErrorState />;
  if (categories.length === 0) return <EmptyState />;

  return <CategoryList categories={categories} />;
}
```

The example describes the hook contract; the concrete UI components are application-owned and are not part of Hooks Api Hooks.

### Do Not Mutate Returned Collections

Although the collection values are empty today, they are frozen by design. Consumers should use derived values instead of mutating the hook result:

```typescript
const visibleCategories = categories.filter((category) => isVisible(category));
```

When real records are introduced, preserving this read-only usage will avoid coupling consumers to the placeholder implementation.

### Treat Empty Data As Stub State

Do not use the current empty values to make product decisions such as disabling a feature permanently or concluding that a tenant has no categories, vendors, or subcategories. The source explicitly identifies these hooks as stubs awaiting fetching.

## Extensibility Boundary

The module is designed as a call-site-first seam. A future implementation can add retrieval behind the same hook names, but the following contract details should remain stable unless the consuming application is updated together with the library:

- Hook names and zero-argument signatures.
- Category and vendor result fields.
- `loading` state fields.
- `error` on category and vendor results.
- Read-only semantics for placeholder collection values.

A data-backed implementation will likely need to define the domain types, request source, error behavior, caching policy, and count-map key format. None of those details are present in the current source and should not be inferred from this module alone.

## Testing And Verification Considerations

The current implementation can be verified with synchronous contract checks:

- `useCategories()` returns an empty array, `loading: false`, and `error: null`.
- The category array is frozen.
- `useVendors()` returns an empty array, `loading: false`, and `error: null`.
- The vendor array is frozen.
- `useSubcategoryCountByCategory()` returns an empty object and `loading: false`.
- No hook requires arguments.
- No hook performs an observable network request.

Tests should avoid asserting undocumented domain element types or API behavior. Those belong to the future implementation contract.

## Limitations

Hooks Api Hooks currently has the following limitations:

- It does not fetch categories.
- It does not fetch vendors.
- It does not calculate or retrieve subcategory counts.
- It does not expose request errors for subcategory counts.
- It does not expose refetch, pagination, mutation, or cache controls.
- It does not define public TypeScript result interfaces in the source file.
- It does not distinguish an empty backend response from an unavailable backend because no backend is contacted.

## Summary

Hooks Api Hooks is a small compatibility layer in `@flamingo-stack/openframe-frontend-core`. Its three synchronous exports establish preliminary read contracts for categories, vendors, and subcategory counts while returning safe empty placeholders. The module is useful for wiring OpenFrame application call sites, but it should not be treated as an implemented API integration until fetching, domain types, asynchronous state transitions, and error semantics are added.
