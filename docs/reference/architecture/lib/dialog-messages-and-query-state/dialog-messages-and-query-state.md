# Dialog Messages And Query State

The Dialog Messages And Query State module provides two complementary pieces of frontend infrastructure:

- A paginated reader for persisted dialog messages, scoped to a particular dialog and chat type.
- A shared interpretation of query lifecycle state so screens can distinguish loading, offline, terminal failure, stale data, and genuinely empty data.

Together, these utilities keep data-heavy surfaces honest: message history is read using the shared chat protocol, while query-driven UI does not report an empty tenant, overwrite settings, or offer an inert retry action merely because a request is paused or failed.

## Module Scope

The module is implemented in two files:

| File | Responsibility |
| --- | --- |
| `apps/web/src/lib/dialog-messages-page.ts` | Fetches one page of persisted dialog messages from the chat GraphQL endpoint and normalizes the response. |
| `apps/web/src/lib/query-state.ts` | Derives render-safe state from a React Query-like object and centralizes offline and retry messaging. |

The module does not own message persistence, GraphQL schema definitions, connectivity detection, or visual components. It consumes those concerns from the shared chat protocol, the application API client, and the query/runtime layers.

## Architecture Overview

```mermaid
flowchart LR
    Caller["History or remote-session caller"] --> MessageReader["fetchDialogMessagesPage"]
    MessageReader --> Variables["mingoMessagesVariables"]
    Variables --> GraphQL["POST /chat/graphql"]
    GraphQL --> Connection["MingoMessagesConnection"]
    Connection --> HistoryMapper["historicalMessageOfNode"]
    HistoryMapper --> MessagePage["DialogMessagesPage"]

    QueryConsumer["Data surface"] --> StateDeriver["queryState"]
    QueryConsumer --> ErrorProps["loadErrorProps"]
    StateDeriver --> RenderStates["Skeleton, offline, error, stale, or empty"]
    ErrorProps --> ErrorSurface["Inline or card error surface"]
```

## Core Responsibilities

### Persisted Dialog Message Pages

`fetchDialogMessagesPage` reads one page of persisted messages for a single dialog. The request requires:

- `dialogId`, identifying the dialog whose history is being read.
- `chatType`, limiting the result to the operator's Mingo chat or the end user's client chat.
- `limit`, controlling the requested page size.
- An optional `cursor`, allowing the caller to continue pagination.

The function posts the shared `MINGO_MESSAGES_QUERY` to `/chat/graphql`. It creates variables through `mingoMessagesVariables`, so this application uses the same query contract as the shared chat implementation rather than duplicating query construction locally.

A successful connection is normalized into `DialogMessagesPage`. Each edge node is converted with `historicalMessageOfNode`, preserving the shared `HistoricalMessage` shape, including message parts. The resulting page also exposes cursor metadata and both forward and backward pagination flags.

If the GraphQL response contains no message connection, the function returns a valid empty page with both pagination flags set to `false`. This is different from a failed request: transport failures, non-OK responses, and GraphQL errors are rejected with an `Error`.

### Query Lifecycle Interpretation

`queryState` translates the lower-level flags supplied by a React Query-like query into the states a screen actually needs to render. The returned `QueryState` contains:

- `isLoading`: an active first load or an expected-to-open query gate.
- `isOffline`: a pending query paused because connectivity is unavailable.
- `error`: a terminal failure when no data exists.
- `refreshError`: a failed refresh when earlier data remains available.
- `hasData`: whether the query produced data, including an empty collection.
- `canClaimEmpty`: whether the screen has earned the right to show an empty state.

The central invariant is `canClaimEmpty`. A screen may render “no results,” “not found,” or a form prefilled from query data only after data has arrived and neither an error nor offline state obscures it.

### Consistent Error Presentation

`loadErrorProps` centralizes the text and retry behavior for failed loads. When offline, it returns the shared offline message and omits `onRetry`, because a refetch cannot run while the connectivity manager reports that the application is offline. For other failures, it preserves the supplied message and optional retry callback.

This function returns props rather than a component so different surfaces can choose their own presentation while retaining the same behavior. For example, an inline error strip and a replacement error card can both apply the same offline rule.

### Relay-Compatible Offline Errors

`OfflineError` represents a request that gave up because there was no network link. Its user-facing message is the shared offline message, while its optional operation name remains available for logs without leaking into the message shown to users.

`isOfflineError` identifies the error through a marker property rather than relying only on `instanceof`. This allows the check to continue working across bundle boundaries and when an error has been re-created during propagation.

## Data Flow: Dialog Message Retrieval

```mermaid
sequenceDiagram
    participant Caller as "History caller"
    participant Reader as "Dialog message reader"
    participant Client as "API client"
    participant ChatCore as "Shared chat protocol"
    participant Server as "Chat GraphQL endpoint"

    Caller->>Reader: Request dialog page
    Reader->>ChatCore: Build query variables
    Reader->>Client: POST query and variables
    Client->>Server: Send MINGO_MESSAGES_QUERY
    Server-->>Client: Connection or GraphQL errors
    Client-->>Reader: HTTP and payload result
    alt Successful connection
        Reader->>ChatCore: Map each node to HistoricalMessage
        Reader-->>Caller: Messages and pageInfo
    else Empty connection
        Reader-->>Caller: Empty page with no next or previous page
    else Failed response
        Reader-->>Caller: Reject with request or GraphQL error
    end
```

## Data Flow: Query State Derivation

```mermaid
flowchart TD
    Start["React Query-like result"] --> Pending{"Pending?"}
    Pending -->|"No"| DataCheck{"Data exists?"}
    Pending -->|"Yes"| Paused{"Paused?"}
    Paused -->|"Yes"| Offline["isOffline: true"]
    Paused -->|"No"| Gate{"Query gate open?"}
    Gate -->|"Yes"| Loading["isLoading: true"]
    Gate -->|"No"| Gated["Not loading while gate is closed"]
    Offline --> DataCheck
    Loading --> DataCheck
    Gated --> DataCheck
    DataCheck -->|"Yes"| Refresh["Data present, failure becomes refreshError"]
    DataCheck -->|"No"| Failure["Failure becomes terminal error"]
    Refresh --> EmptyRule["canClaimEmpty only without error or offline"]
    Failure --> NoEmpty["Do not claim empty"]
```

## API Contracts

### `DialogMessagesPage`

`DialogMessagesPage` contains the normalized result of one history request:

- `messages`: newest-first `DialogHistoryMessage` values.
- `pageInfo.hasNextPage`: whether another page exists after the current page.
- `pageInfo.hasPreviousPage`: whether a page exists before the current page.
- `pageInfo.startCursor`: optional cursor for the first returned message.
- `pageInfo.endCursor`: optional cursor for the last returned message.

`DialogHistoryMessage` extends the shared `HistoricalMessage` with an optional `dialogMode`. The extension allows the application to retain dialog-specific mode information without replacing the shared message model.

### `QueryGate`

A query gate is either `open` or `closed`:

- `open` means a pending, non-paused query is expected to start or finish, so a skeleton is appropriate.
- `closed` means the query is intentionally disabled or cannot open under the current application mode, so it must not be presented as indefinitely loading.

The default gate is `open`, preserving the normal behavior for callers that do not have a separate enablement condition.

## State Semantics

| Condition | Derived state | Recommended UI behavior |
| --- | --- | --- |
| Pending and not paused, gate open | `isLoading` | Show a skeleton or initial loading state. |
| Pending and paused | `isOffline` | Show the shared offline message and hide Retry. |
| Error with no data | `error` | Replace or surround the content with a recoverable error surface. |
| Error with existing data | `refreshError` | Keep the existing data visible and show a stale or refresh warning beside it. |
| Data is defined, including an empty list | `hasData` | The request answered; downstream logic may inspect the result. |
| Data exists, with no error or offline condition | `canClaimEmpty` | Empty states, not-found states, and safe data-based prefills are allowed. |
| Gate closed without data | Neither loading nor empty | Avoid a skeleton and avoid claiming that the result is empty. |

A particularly important distinction is between `data === undefined` and an empty value such as `[]`. The former means that the query has not produced data; the latter is an answered query whose result may legitimately be empty.

## Error Handling Rules

### Message Page Errors

The message reader rejects when any of the following is true:

1. The API response is not OK.
2. The GraphQL payload contains one or more errors.
3. The response does not provide a usable message connection only when the request itself is otherwise successful; in that case the reader returns an empty page instead of throwing.

The first GraphQL error message takes precedence. If no GraphQL message is available, the API client's error is used, followed by a generic fallback.

### Query Errors

`queryState` separates errors based on whether data exists. This prevents a background refresh failure from replacing usable content with a full-page error and prevents an initial failure from being mislabeled as an empty result.

### Offline Errors

Offline is not treated as an ordinary server failure. A paused query must not show a skeleton that cannot resolve, and an offline error must not expose a Retry action that cannot succeed. The shared message communicates that recovery is automatic when connectivity returns.

## Integration Guidance

When consuming dialog history:

1. Pass the dialog identifier and the intended `MingoChatType` explicitly.
2. Use the returned cursor fields to drive pagination rather than reconstructing cursors from message data.
3. Treat a resolved empty page as an answered result, not as a transport failure.
4. Preserve the shared historical message shape so message parts remain available to renderers and downstream processing.

When consuming query state:

1. Use `canClaimEmpty` before rendering any empty, not-found, or data-prefill behavior.
2. Use `isLoading` for skeletons rather than deriving loading from `isPending` alone.
3. Render `isOffline` separately from terminal errors.
4. Keep existing content visible when `refreshError` is set.
5. Use `loadErrorProps` whenever a surface needs a failure message or retry callback.
6. Pass `gate: 'closed'` when a disabled query is intentionally not going to run under the current mode.
7. Use `isOfflineError` at error boundaries that need to distinguish connectivity failures from server failures.

## Dependencies and Boundaries

The Dialog Messages And Query State module depends on the shared `@flamingo-stack/openframe-frontend-core` package for the historical message model, chat query, chat type, connection shape, variable builder, and node conversion. That package is consumed by this repository through the pinned preview package reference recorded for the OpenFrame OSS Frontend application.

The message reader also depends on the local `apiClient` abstraction for transport and on the chat GraphQL endpoint. Query-state derivation is intentionally independent of visual components and can be used by surfaces backed by different UI primitives.

Connectivity behavior is supplied by the surrounding query and Relay environments. This module interprets their state; it does not establish the browser's network signal or configure React Query's `onlineManager`.

## Maintenance Notes

- Keep the message page adapter aligned with the shared `MINGO_MESSAGES_QUERY` response shape. A query-field change should be reflected in the shared protocol first, then consumed here.
- Preserve the distinction between a missing connection and a rejected request. Callers rely on a valid empty page for successful responses without messages.
- Do not simplify `canClaimEmpty` to a data-length check. An empty collection can be valid data, while missing data, offline state, and failure are not proof of tenant emptiness.
- Keep offline copy and retry suppression together in `loadErrorProps`; exporting only the message would allow callers to accidentally reintroduce an inert retry button.
- Keep `OfflineError.operation` separate from its user-facing message so diagnostics remain available without exposing internal operation names.
