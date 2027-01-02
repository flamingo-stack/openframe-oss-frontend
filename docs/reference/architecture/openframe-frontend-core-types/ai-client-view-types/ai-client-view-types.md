# Ai Client View Types

The Ai Client View Types module defines the client-side data contracts and React Query hooks for configuring the appearance of the customer-facing AI assistant. It reads and writes a tenant-wide client view or an organization-specific override through the chat GraphQL endpoint, normalizes GraphQL responses into application types, and exposes cache-aware operations for loading, updating, and resetting the configuration.

The module is implemented in `apps/web/src/app/(app)/settings/ai-settings/hooks/use-client-view.ts`. Its two public type contracts are `ClientViewGql` and `UseClientViewOptions`; the same file also contains the query-key factory, query options, response mapper, and three hooks used by the AI settings screens.

## Responsibilities

Ai Client View Types has four closely related responsibilities:

- Represent the GraphQL shape returned by the chat backend with `ClientViewGql`.
- Convert nullable GraphQL fields into the application-level `ClientView` shape.
- Provide a read path for the tenant default or an organization override.
- Provide update and reset mutations with consistent error handling and React Query invalidation.

It is a settings integration layer rather than a visual component. The module does not render the assistant, upload avatar media, or own toast feedback. Callers coordinate those concerns around the mutation results.

## Position in the AI Settings Architecture

The module sits between AI settings screens and the shared chat GraphQL service. The settings type definitions provide `ClientView` and `ClientViewInput`, while the AI settings query definitions provide the GraphQL documents. The API client transports requests to `/chat/graphql`, and React Query owns request state and cache lifetime.

```mermaid
flowchart LR
    SettingsScreen["AI Settings Screen"] --> ClientHook["Ai Client View Types"]
    ClientHook --> SettingsTypes["AI Settings Types"]
    ClientHook --> QueryDocuments["AI Settings Query Documents"]
    ClientHook --> ReactQuery["React Query Cache"]
    ClientHook --> ApiClient["API Client"]
    ApiClient --> ChatGraphql["Chat GraphQL Endpoint"]
    ChatGraphql --> ClientHook
```

The module belongs to the broader AI settings area alongside the AI agent configuration, organization configuration, supported-model, and guardrail contracts. Those modules are separate concerns: this module specifically owns customer-facing assistant appearance.

## Core Contracts

### ClientViewGql

`ClientViewGql` describes the response object expected from GraphQL:

- `id`: Persistent identifier for the client view.
- `organizationId`: Organization owning the override, or `null` for the tenant-wide default.
- `assistantName`: Display name of the assistant.
- `assistantAvatar`: Nullable avatar object containing `imageUrl` and an optional `hash`.
- `accentColor`: Accent color used by the client experience.
- `createdAt`: Creation timestamp represented as a string.
- `updatedAt`: Nullable last-update timestamp.

The avatar itself is nullable, and its `hash` is also nullable. This mirrors the backend response before normalization.

### UseClientViewOptions

`UseClientViewOptions` currently contains one optional property:

- `enabled`: Controls whether the read query is active. It defaults to `true`.

When `enabled` is `false`, the hook returns a closed query state while preserving the stable return shape expected by callers.

### Application-Level Client View

The hook imports `ClientView` and `ClientViewInput` from the AI settings types module. The mapper converts the GraphQL contract into `ClientView` by preserving the view identity and appearance fields while normalizing nullable values:

- A missing `organizationId` remains `null`.
- A missing `assistantAvatar` becomes `null`.
- A missing avatar hash becomes `undefined` inside an existing avatar object.
- A missing `updatedAt` becomes `null`.

This prevents consumers from having to handle backend-specific nullable representations directly.

## Query Identity and Tenant Scope

The query-key factory has two levels:

```typescript
const clientViewQueryKeys = {
  all: ['client-view'] as const,
  detail: (organizationId: string | null) =>
    [...clientViewQueryKeys.all, { organizationId }] as const,
};
```

The `organizationId` value is part of the cache identity. Consequently, the tenant-wide default and each organization override are cached independently.

The scope rules are:

- `organizationId === null`: load or mutate the tenant-wide default.
- A non-null `organizationId`: load or mutate that organization's override.
- A missing record: return `null`, which is a valid result rather than an error.

The distinction between a missing record and a failed request is important. A successful GraphQL read with no `clientView` record resolves to `null`; transport, GraphQL, or extraction failures reject the query.

## Read Path

`clientViewQueryOptions` is the reusable read definition. It is intended both for `useClientView` and for callers that need to obtain a fresh value directly through `queryClient.fetchQuery`.

The query function performs the following steps:

1. Posts `GET_CLIENT_VIEW_QUERY` to `/chat/graphql`.
2. Sends `{ organizationId }` as the GraphQL variables object.
3. Passes the response through `extractGraphQlData`.
4. Reads the `clientView` field from the extracted data.
5. Returns `null` when no record exists.
6. Maps a returned `ClientViewGql` object to `ClientView` with `toClientView`.

`useClientView` wraps these options in `useQuery` and returns:

- `view`: The normalized client view, or `null` before a record exists.
- Query-state fields supplied by `queryState`.
- `refetch`: The React Query refetch function.

The hook defaults to the tenant-wide view when no organization ID is supplied.

```mermaid
sequenceDiagram
    participant Screen as Settings Screen
    participant Hook as Client View Hook
    participant Cache as React Query
    participant Api as API Client
    participant Graphql as Chat GraphQL
    Screen->>Hook: useClientView(organizationId)
    Hook->>Cache: Resolve scoped query key
    Cache->>Api: POST GET_CLIENT_VIEW_QUERY
    Api->>Graphql: organizationId variable
    Graphql-->>Api: ClientViewGql or null
    Api-->>Cache: GraphQL response
    Cache-->>Hook: Normalize with toClientView
    Hook-->>Screen: view and query state
```

## Update Path

`useUpdateClientView` exposes an `update` function backed by `mutateAsync`. The asynchronous return value lets the caller coordinate related work, such as attaching an uploaded avatar after the backend has returned the saved view.

The mutation sends `UPDATE_CLIENT_VIEW_MUTATION` with:

```typescript
{
  organizationId,
  input,
}
```

On success, the mutation returns the normalized saved view when the backend includes one, or `null` when it does not.

### Create-Time Theme Compatibility

`withClientViewCreateFields` adds `applicationTheme: 'DARK'` only when `isNewView` is true. The client no longer selects theme mode per customer, but the backend still requires the field when a save creates a view and retains the stored value on later partial updates. Existing views therefore receive the input unchanged.

This helper is a compatibility boundary and should be removed when the backend no longer requires `applicationTheme` during creation.

### Update Validation and Errors

The mutation rejects when any of the following occurs:

- The API response is not successful or has no response data.
- The top-level GraphQL response contains errors.
- The mutation payload contains user errors.

Multiple GraphQL or user error messages are joined with `, ` before being placed in the thrown `Error`. Feedback is intentionally owned by the caller; the hook exposes state but does not display a toast.

### Update Invalidation

By default, a successful update invalidates cached data:

- Tenant-wide update: invalidates the complete `client-view` query family because every organization without an override may inherit the new default.
- Organization update: invalidates only that organization's detail key.

Callers can pass `{ invalidateOnSuccess: false }` when they need to perform follow-up work before refetching. The documented customer screen uses this for avatar attachment so that an automatic refetch does not briefly restore the pre-upload avatar or flicker the preview.

## Reset Path

`useResetClientView` accepts a required organization ID and exposes `reset` through `mutateAsync`. It calls `RESET_CLIENT_VIEW_MUTATION` with the organization ID.

Reset is specifically for deleting an organization-level appearance override. After a successful reset, the organization falls back to the tenant-wide default. The mutation invalidates only the reset organization's detail key, allowing the next read to resolve the effective configuration.

Reset errors follow the same validation sequence as update errors:

1. Reject unsuccessful or missing API responses.
2. Reject top-level GraphQL errors.
3. Reject backend `userErrors`.
4. Join multiple messages into one thrown error.

The hook returns `reset` and `isPending`; caller-owned feedback remains outside the module.

## Mutation Flow

```mermaid
flowchart TD
    Start["Caller starts save or reset"] --> Mutation["React Query mutation"]
    Mutation --> Request["POST chat GraphQL request"]
    Request --> Response{"Response valid?"}
    Response -->|"No"| Throw["Throw combined error"]
    Response -->|"Yes"| UserErrors{"User errors present?"}
    UserErrors -->|"Yes"| Throw
    UserErrors -->|"No"| Saved["Normalize saved view when applicable"]
    Saved --> Invalidate{"Invalidate on success?"}
    Invalidate -->|"No"| Return["Return mutation result"]
    Invalidate -->|"Yes"| Scope{"Tenant default or organization override?"}
    Scope -->|"Tenant default"| Family["Invalidate client-view query family"]
    Scope -->|"Organization override"| Detail["Invalidate organization detail key"]
    Family --> Return
    Detail --> Return
```

## Cache and Consistency Semantics

The cache strategy reflects inheritance between tenant defaults and organization overrides:

- A tenant-default save has broad impact and invalidates every client-view query.
- An organization-specific save affects only that organization's view.
- Resetting an organization override invalidates that organization so its effective inherited value is read again.
- A caller may defer invalidation when it has additional state transitions, such as avatar upload, to avoid displaying an intermediate result.

The module does not directly update cached data with `setQueryData`. It relies on invalidation and a subsequent read, which keeps the server response authoritative and avoids duplicating merge logic in the client.

## State and Return Values

The hooks expose a deliberately small interface:

| Hook | Arguments | Return values | Purpose |
| --- | --- | --- | --- |
| `useClientView` | Optional organization ID and `enabled` option | `view`, query-state fields, `refetch` | Read a tenant default or organization override |
| `useUpdateClientView` | Optional organization ID and `invalidateOnSuccess` | `update`, `isPending` | Create or update appearance settings |
| `useResetClientView` | Required organization ID | `reset`, `isPending` | Remove an organization override |

The module leaves presentation concerns to callers. In particular, it does not own toast messages, avatar uploads, form state, or combined AI configuration saves.

## Dependency Relationships

The implementation depends on the following local and external boundaries:

- TanStack React Query supplies `queryOptions`, `useQuery`, `useMutation`, and `useQueryClient`.
- The shared API client sends POST requests to the chat GraphQL endpoint.
- GraphQL extraction utilities unwrap successful response data.
- Query-state utilities translate React Query state into the settings screen's state model.
- AI settings query definitions supply the read, update, and reset documents.
- AI settings types supply `ClientView` and `ClientViewInput`.
- The chat GraphQL response contract supplies the common response envelope.

```mermaid
flowchart TD
    Types["ClientView and ClientViewInput"] --> Mapper["Response Mapper"]
    GraphqlTypes["GraphQL Response Envelope"] --> Read["Read and Mutation Functions"]
    QueryDocs["AI Settings Query Documents"] --> Read
    ApiClient["Shared API Client"] --> Read
    Read --> Mapper
    Mapper --> Hooks["Client View Hooks"]
    ReactQuery["TanStack React Query"] --> Hooks
    QueryState["Query State Utility"] --> Hooks
    Hooks --> Settings["AI Settings Consumers"]
```

## Operational Considerations

### Nullability

Treat `null` as a meaningful state. It means that the requested scope has no stored record, not that the request failed. A caller deciding whether to create or update a view should use the returned view presence to distinguish those cases.

### Scope Selection

Use `null` for tenant-wide operations and a concrete organization ID for an override. Do not use an arbitrary placeholder string for the tenant scope, because the query key and GraphQL variables intentionally distinguish `null` from an organization identifier.

### Follow-Up Work

When a save must be followed by another server operation, consider disabling automatic invalidation and invalidating after the follow-up completes. This is especially relevant when the follow-up changes an avatar or another field whose upload lifecycle is separate from the client-view mutation.

### Error Ownership

The hooks throw normalized errors and expose pending state, but callers own user-facing feedback. This keeps the hooks usable by settings screens that combine several saves into one interaction and one notification.

## Testing and Maintenance Guidance

Tests or future changes should preserve these invariants:

- Tenant and organization query keys remain distinct.
- A missing record resolves to `null` without throwing.
- GraphQL top-level errors and payload user errors both reject mutations.
- Multiple error messages remain readable after joining.
- Tenant-default updates invalidate the complete query family.
- Organization updates and resets invalidate only the relevant detail key.
- New records receive the compatibility theme field, while existing records do not have it injected.
- GraphQL nullability is normalized consistently by `toClientView`.

When backend contracts change, update `ClientViewGql`, the mapper, mutation payload handling, and the compatibility helper together. When UI behavior changes, keep toast, upload, and combined-save orchestration in the caller rather than expanding this type-and-hook module into a presentation layer.

## Summary

Ai Client View Types is the typed data-access boundary for customer-facing assistant appearance. It provides scoped reads, normalized client-view data, create and update mutations, organization override reset, and cache invalidation that respects tenant inheritance. Its design keeps backend compatibility and consistency rules centralized while leaving interaction feedback and presentation to the AI settings consumers.
