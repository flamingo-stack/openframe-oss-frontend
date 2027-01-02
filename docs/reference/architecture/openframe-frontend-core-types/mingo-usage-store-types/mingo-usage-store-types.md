# Mingo Usage Store Types

The Mingo Usage Store Types module defines the state contract and Zustand store used to retain the latest company-level usage data displayed by Mingo's Usage panel. It provides a small, synchronous state boundary between the billing data reader and chat-oriented UI code.

The implementation is located in [`mingo-usage-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-usage-store.ts).

## Purpose And Scope

The module has two responsibilities:

- Define `MingoUsageState`, the shape of the usage store.
- Export `useMingoUsageStore`, a Zustand hook that stores the current `CompanyUsage` value and exposes a setter.

It deliberately does not fetch billing data, transform usage records, render UI, or own chat state. The source comment identifies the intended boundary: billing usage is read through Relay, while chat state remains a plain hook that can be imported by shell tests.

## Architecture Overview

The store is a small adapter between the usage-panel hydration path and consumers that need to read company usage.

```mermaid
flowchart LR
    BillingRead["Billing usage read"] --> Hydrator["Mingo Usage Hydrator"]
    Hydrator -->|"setCompany(company)"| Store["Mingo Usage Store"]
    Store -->|"company"| UsagePanel["Mingo Usage Panel"]
    Store -->|"company"| OtherConsumer["Mingo Usage Consumers"]
    InitialState["UNREAD COMPANY USAGE"] --> Store
```

The store owns the in-memory snapshot after hydration. The billing read and the presentation components remain outside this module.

## Core Contract

### `MingoUsageState`

`MingoUsageState` is an internal interface describing the store state:

| Member | Type | Meaning |
| --- | --- | --- |
| `company` | `CompanyUsage` | The most recently stored company usage snapshot. |
| `setCompany` | `(company: CompanyUsage) => void` | Replaces the stored company usage snapshot. |

The interface is not exported from the file, but it is supplied as the generic state type to Zustand. This keeps the public store hook strongly typed without introducing a second runtime abstraction.

### `useMingoUsageStore`

`useMingoUsageStore` is the exported Zustand store hook. Consumers can use it as a React hook to subscribe to `company`, or access the store API where an imperative read or update is appropriate.

The store is created with Zustand's `create` function and is initialized with the following state:

- `company` is set to `UNREAD_COMPANY_USAGE`.
- `setCompany` replaces `company` with the supplied `CompanyUsage` value.

## State Lifecycle

The lifecycle is intentionally linear: an unread sentinel is replaced by the latest hydrated snapshot, and later hydration passes replace that snapshot again.

```mermaid
stateDiagram-v2
    [*] --> Unread
    Unread --> Hydrated: setCompany(company)
    Hydrated --> Hydrated: setCompany(newCompany)
    Hydrated --> [*]
```

### Initial State

`UNREAD_COMPANY_USAGE` represents the condition in which no company usage snapshot has been read by the usage hydrator. Keeping this value in the store avoids inventing a partial `CompanyUsage` object and gives consumers a domain-defined initial value.

### Hydration Update

When the usage hydration path has a `CompanyUsage` value, it calls `setCompany`. Zustand applies a partial state update containing only `company`:

```typescript
setCompany(company: CompanyUsage): void
```

The setter does not merge fields within `CompanyUsage`; it replaces the complete company snapshot. This makes each stored value an atomic representation of the latest read.

### Subsequent Updates

A later call to `setCompany` replaces the previous snapshot. The store does not keep historical values, calculate deltas, or expose an explicit loading or error state.

## Data Flow

The expected runtime flow is:

1. A billing usage reader obtains company usage data.
2. The Mingo Usage Hydrator receives or derives a `CompanyUsage` value.
3. The hydrator calls `useMingoUsageStore.getState().setCompany(...)`, or invokes the setter through a subscribed consumer.
4. Zustand publishes the new `company` value to subscribed consumers.
5. The Usage panel renders the latest snapshot.

```mermaid
sequenceDiagram
    participant Billing as Billing Read
    participant Hydrator as Mingo Usage Hydrator
    participant Store as Mingo Usage Store
    participant Panel as Usage Panel
    Billing->>Hydrator: Return company usage
    Hydrator->>Store: setCompany(company)
    Store-->>Panel: Notify subscribers
    Panel->>Store: Read current company usage
```

The store does not initiate the billing read. It is a state handoff point, not a data-access service.

## Dependency Boundaries

### Zustand

The module depends on Zustand's `create` factory for state creation and subscription behavior. Zustand supplies the store mechanics; the module supplies the domain-specific state shape and update operation.

### Usage Data Contract

`CompanyUsage` and `UNREAD_COMPANY_USAGE` are imported from `mingo-usage-panel-data`. They define the value accepted by the store and the initial unread state. Because those definitions are outside the supplied module, this document treats them as the authoritative usage-data contract rather than duplicating their fields.

```mermaid
flowchart TD
    UsageData["Usage panel data contract"] -->|"CompanyUsage"| StoreTypes["Mingo Usage State"]
    UsageData -->|"Unread sentinel"| InitialValue["Initial company value"]
    StoreTypes --> Zustand["Zustand store"]
    Zustand --> Consumers["Mingo consumers"]
```

## Consistency And Replacement Semantics

The setter uses Zustand's `set` function with `{ company }`. This has several important consequences:

- The update is synchronous from the store's perspective.
- Only the `company` property is changed by the setter.
- The complete `CompanyUsage` object is treated as the replacement snapshot.
- Existing subscribers can react to the new reference according to their selected Zustand slice.
- No persistence, cache invalidation, retry, or server synchronization is performed here.

Callers should therefore pass a complete, valid `CompanyUsage` value and should not rely on the store to merge incomplete updates.

## Consumer Guidance

### Subscribing In React Components

A component should select only the state it needs. Selecting `company` directly keeps the subscription focused on changes to the usage snapshot.

```typescript
const companyUsage = useMingoUsageStore(state => state.company);
```

A component that needs to publish hydrated data can select the setter:

```typescript
const setCompany = useMingoUsageStore(state => state.setCompany);
```

### Imperative Access

Non-rendering orchestration code can use Zustand's store API when it needs to update the snapshot without creating a component subscription:

```typescript
useMingoUsageStore.getState().setCompany(companyUsage);
```

The exact integration point should remain in the usage hydration path. Presentation components should generally read state rather than reproduce the billing read.

## Error And Loading Behavior

This module has no explicit error or loading fields. Its observable states are limited to:

- The initial `UNREAD_COMPANY_USAGE` value.
- A successfully supplied `CompanyUsage` snapshot.

Errors from the billing read or hydration process must be handled by the code that performs that work. They are not converted into store state by this module. Consumers must use the semantics of `UNREAD_COMPANY_USAGE` to distinguish an unread store from a hydrated store.

## Testing Considerations

Tests for this module should focus on the state contract and replacement behavior:

1. A newly created store contains `UNREAD_COMPANY_USAGE`.
2. Calling `setCompany` stores the exact supplied `CompanyUsage` value.
3. Calling `setCompany` a second time replaces the first value rather than merging with it.
4. The setter does not alter unrelated store members.
5. Subscribers observe the updated company snapshot.

Because the store is module-level state, tests should reset or recreate the store between cases when test isolation requires it. The implementation itself contains no network or billing logic, so those concerns belong in tests for the hydrator and billing integration.

## Design Rationale

The module keeps usage state separate from chat state for three reasons:

- **Data-source separation:** billing usage is read through Relay, while chat state has different ownership and lifecycle requirements.
- **Testability:** shell and chat tests can import a small state hook without importing the billing query machinery.
- **Simple synchronization:** the hydrator publishes one complete snapshot, and consumers subscribe to one stable domain value.

This narrow design also prevents the store from becoming a second billing cache or an implicit coordinator for unrelated Mingo state.

## Maintenance Notes

When changing this module:

- Preserve `CompanyUsage` as the single value contract unless the usage-panel data module changes with it.
- Keep the unread sentinel meaningful and compatible with its consumers.
- Prefer replacing the complete snapshot over adding field-level mutation methods.
- Add explicit loading or error state only if consumers require those states and the hydration contract is updated accordingly.
- Keep billing reads and transformation logic outside the store.
