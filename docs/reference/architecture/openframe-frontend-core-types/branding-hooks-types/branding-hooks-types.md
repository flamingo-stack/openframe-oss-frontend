# Branding Hooks Types

## Overview

The Branding Hooks Types module defines the GraphQL-facing brand record and the client-side read, update, and refresh contract for tenant branding. It is implemented by the `use-branding.ts` hook module and is catalogued under the frontend type modules because its exported `BrandingGql` interface is the boundary type used by branding queries and mutations.

The module keeps the server representation separate from the application representation. GraphQL responses contain a record identifier and nullable brand fields keyed by the supported icon names; consumers receive a normalized `Branding` value with a nested `icons` object instead.

[View the implementation on GitHub](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/branding/hooks/use-branding.ts)

## Responsibilities

- Describe the raw GraphQL branding record with `BrandingGql`.
- Convert nullable GraphQL fields into the shared `Branding` model with `toBranding`.
- Read the current tenant brand through the GraphQL endpoint.
- Expose a TanStack Query key and query options for cache-aware reads.
- Provide `useBranding` with an enabled gate, query state, normalized data, and an explicit refetch function.
- Update the product name, including the empty-string operation that clears it.
- Preserve useful API and GraphQL error messages while supplying a fallback message when the request fails without a reason.
- Re-read a saved brand until the returned revision or content satisfies a caller-supplied freshness predicate.

## Position in the Frontend

Branding Hooks Types sits between the branding UI and the shared API and type layers. The UI does not need to know the GraphQL envelope shape, the `/chat/graphql` transport, or the eventual-consistency behavior of the backing store.

```mermaid
flowchart LR
    BrandingUI["Branding settings UI"] --> BrandingHook["Branding Hooks Types"]
    BrandingHook --> QueryState["TanStack Query cache"]
    BrandingHook --> ApiClient["apiClient"]
    ApiClient --> GraphQL["/chat/graphql"]
    GraphQL --> BrandingQueries["Branding query and mutation documents"]
    BrandingHook --> BrandingModel["Branding application model"]
```

The module consumes these local concerns:

- `apiClient` provides the HTTP request abstraction and transport-level error information.
- `extractGraphQlData` unwraps successful GraphQL responses.
- `queryState` translates TanStack Query state into the application query-state contract.
- The branding query module supplies `GET_BRANDING_QUERY` and `UPDATE_BRANDING_MUTATION`.
- The branding type module supplies `BrandIconKey`, `BrandImage`, and `Branding`.
- The AI settings GraphQL type module supplies the reusable `GraphqlResponse` envelope type.

The implementation imports these dependencies directly; their internal behavior is outside this module’s contract.

## Core Type: `BrandingGql`

`BrandingGql` is an internal transport type. It extends `Record<BrandIconKey, BrandImage | null>`, so every supported brand icon key is present in the GraphQL record and each icon may be absent as `null`.

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Server-side branding record identifier. |
| `productName` | `string \| null` | Tenant-specific product name, or no custom name. |
| `revision` | `string` | Version marker used by callers to determine whether a read reflects a recent save. |
| Brand icon keys | `BrandImage \| null` | Raw icon values for each key in `BrandIconKey`, including the supported app, Windows tray, and macOS menu-bar icons. |

`BrandingGql` is not returned directly to UI consumers. Keeping it private prevents GraphQL field layout from becoming a presentation contract.

## Normalization Boundary

`toBranding` creates the public application value:

```typescript
function toBranding(raw: BrandingGql): Branding {
  return {
    productName: raw.productName ?? null,
    icons: {
      appIcon: raw.appIcon ?? null,
      trayIconWindows: raw.trayIconWindows ?? null,
      menuBarIconMacos: raw.menuBarIconMacos ?? null,
    },
    revision: raw.revision,
  };
}
```

The conversion has three important properties:

1. `productName` remains explicitly nullable rather than leaking an undefined value.
2. Icon fields are grouped under `icons`, which is easier for presentation and upload code to consume.
3. The `revision` is retained so a caller can distinguish a current read from a stale replica response.

## Read Path

`readBranding` posts `GET_BRANDING_QUERY` to `/chat/graphql` using `apiClient`. It extracts the `branding` field from the GraphQL data payload and returns either a normalized `Branding` value or `null` when the server has no branding record.

The `null` result is meaningful. It represents the initial state in which no tenant branding has been configured, rather than an unresolved request or a transport failure.

```mermaid
sequenceDiagram
    participant UI as Branding UI
    participant Hook as Branding Hook
    participant Cache as Query Cache
    participant API as apiClient
    participant Server as GraphQL Endpoint
    UI->>Hook: useBranding()
    Hook->>Cache: Read branding query key
    Cache->>API: POST /chat/graphql with GET_BRANDING_QUERY
    API->>Server: Send GraphQL request
    Server-->>API: branding record or null
    API-->>Hook: Typed GraphQL response
    Hook->>Hook: Extract data and normalize record
    Hook-->>Cache: Cache Branding or null
    Cache-->>UI: Data and query state
```

## Query Contract

The module exports one domain key:

```typescript
export const brandingQueryKeys = { all: ['branding'] as const };
```

`brandingQueryOptions` pairs that key with `readBranding`. `useBranding` uses the options with TanStack Query and accepts an optional `enabled` flag.

```typescript
useBranding({ enabled?: boolean }): {
  branding: Branding | null;
  refetch: () => unknown;
  // Plus the normalized query-state fields returned by queryState.
}
```

Behavioral details:

- The default is enabled, so a normal call reads the tenant brand.
- A disabled call does not start the query and reports the closed query state through `queryState`.
- `result.data ?? null` ensures the public `branding` property is never undefined.
- `refetch` is exposed for workflows that need an explicit read after an upload or external change.
- All branding reads share the same cache entry, allowing separate branding surfaces to observe one value.

## Product Name Update

`updateProductName(productName)` sends `UPDATE_BRANDING_MUTATION` with an input containing the supplied string. An empty string is intentionally supported and clears the configured product name.

```mermaid
flowchart TD
    Start["Caller supplies product name"] --> Send["POST update mutation"]
    Send --> Transport["Transport response available"]
    Transport -->|"HTTP or body failure"| RequestError["Throw useful request error"]
    Transport -->|"GraphQL errors"| GraphQLError["Throw joined GraphQL messages"]
    Transport -->|"User errors"| UserError["Throw joined validation messages"]
    Transport -->|"No branding payload"| EmptyResult["Return null"]
    Transport -->|"Branding payload"| Normalize["Normalize BrandingGql"]
    Normalize --> Saved["Return Branding"]
```

Error precedence is deliberate:

1. A non-OK response or missing response data is converted to an error. When the API supplied a meaningful error, that message is preserved; otherwise the fallback says that the name could not be saved.
2. Top-level GraphQL errors are joined and thrown.
3. Mutation-level `userErrors` are joined and thrown.
4. A successful payload with no branding record returns `null`.
5. A successful branding payload is normalized through the same `toBranding` boundary used by reads.

The function does not silently convert failures into a null result. Callers should surface rejected updates through the application’s normal user-feedback path and should not treat a rejected promise as a successful save.

## Freshness-Aware Refresh

A write response does not include a hash that can prove that a later read is current. In addition, a read can be served by a Mongo secondary that has not caught up with the write. `refreshBranding` handles that consistency gap without overwriting a newer cached value with an older read.

Its contract is:

```typescript
refreshBranding(
  queryClient: QueryClient,
  isCurrent: (branding: Branding | null) => boolean,
): Promise<void>
```

The process is:

1. Capture the query’s `dataUpdatedAt` timestamp before refreshing.
2. Attempt up to five reads.
3. Wait one second before each retry after the first attempt.
4. Ignore a failed read for that attempt and continue retrying.
5. Stop if another writer updated the cache while this refresh was running.
6. Cache a read only when `isCurrent` accepts it.
7. If no current value is observed, invalidate the query without immediately starting another refetch.

```mermaid
stateDiagram-v2
    [*] --> CaptureTimestamp
    CaptureTimestamp --> ReadBranding
    ReadBranding --> CheckConcurrentWrite
    CheckConcurrentWrite --> Done: Cache timestamp changed
    CheckConcurrentWrite --> CheckCurrent: Timestamp unchanged
    CheckCurrent --> CacheCurrent: Predicate accepts value
    CacheCurrent --> Done
    CheckCurrent --> WaitBeforeRetry: Value stale, missing, or read failed
    WaitBeforeRetry --> ReadBranding: Attempts remain
    WaitBeforeRetry --> InvalidateQuietly: Attempts exhausted
    InvalidateQuietly --> Done
    Done --> [*]
```

This strategy protects two invariants:

- A stale replica response must not replace the value that the save operation already placed in the cache.
- A concurrent, newer save must win over an older refresh operation.

If all attempts fail or remain stale, the function leaves the existing cached brand in place and invalidates the query with `refetchType: 'none'`. The next normal visit or explicit refetch can obtain a fresh value.

## Data and Error States

Consumers should distinguish the following states rather than treating all falsy values alike:

| State | Meaning | Expected handling |
| --- | --- | --- |
| Query disabled | The caller intentionally gated the read. | Do not show a failed or empty brand state solely because the query is closed. |
| Query pending | No settled answer is available yet. | Render the branding surface’s loading form according to the host UI conventions. |
| Settled `branding === null` | No custom brand has ever been configured. | Use the platform default branding, described by the hook as OpenFrame. |
| Settled `Branding` | A custom or partially customized brand exists. | Render the product name and available icons. |
| Read failure | The request could not produce a valid answer. | Use query error handling; do not reinterpret it as an unconfigured brand. |
| Update rejection | The save failed or was rejected by GraphQL. | Preserve and display the thrown reason through the caller’s feedback mechanism. |
| Refresh exhaustion | No current read was observed within the retry window. | Keep the cached value and allow a later read to recover. |

## Integration Guidance

### Reading Branding

Use `useBranding` from a client component that renders branding settings or branding-dependent chrome. Prefer the shared query key and query options rather than creating a second branding cache entry.

### Saving a Product Name

Call `updateProductName` with the exact desired value. Pass an empty string to clear the name. After a successful save, use the returned `Branding` value when available and invoke `refreshBranding` when the caller must verify that a subsequent read reflects the save.

The freshness predicate should compare the returned value with the value or revision expected from the save workflow. The hook deliberately leaves that comparison to the caller because upload and name-edit flows may have different notions of what constitutes “current.”

### Handling Icons

Treat icon fields as optional. A tenant can have a product name while one or more icon slots remain null. Consumers should fall back per icon rather than assuming all icon fields are populated together.

### Avoiding Transport Leakage

UI code should consume `Branding`, not `BrandingGql`. Query documents, GraphQL envelope details, API error normalization, replica retry behavior, and cache timestamps belong in this boundary module.

## Operational Considerations

- The read and update paths use the shared `apiClient`; do not replace it with a direct browser request.
- The module uses one stable query key, `['branding']`, for the tenant’s current brand.
- Refresh polling is bounded: five attempts with a one-second delay between attempts.
- Refresh failure is intentionally quiet after the retry budget is exhausted because retaining the last known saved value is preferable to replacing it with stale data or showing a false empty state.
- The `id` field is required in the GraphQL transport type but is not exposed by the normalized `Branding` model. Consumers should use `revision` for freshness checks and leave record identity inside the transport boundary.

## Source Summary

| Concern | Implementation |
| --- | --- |
| GraphQL transport type | `BrandingGql` in `use-branding.ts` |
| Normalization | `toBranding` |
| Read operation | `readBranding` |
| Query cache | `brandingQueryKeys` and `brandingQueryOptions` |
| React hook | `useBranding` |
| Name mutation | `updateProductName` |
| Consistency repair | `refreshBranding` |
| Fallback save error | `NAME_NOT_SAVED` |
| Refresh budget | `REFRESH_ATTEMPTS = 5`, `REFRESH_DELAY_MS = 1000` |
