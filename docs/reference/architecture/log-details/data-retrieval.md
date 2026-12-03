# Data Retrieval

The Data Retrieval module owns the client-side workflow for loading a single log entry for the log-details experience. It exposes a React hook that sends a typed GraphQL request, tracks request lifecycle state, stores the returned log entry, reports failures through both state and a toast notification, and supports resetting the view for a subsequent lookup.

The module is implemented in `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts` and contains two response contracts, `LogDetailsResponse` and `GraphQlResponse`, plus the `useLogDetails` hook.

## Purpose and Scope

Data Retrieval is the boundary between the log-details user interface and the GraphQL API. Its responsibilities are deliberately focused:

- Build and submit a request to `/api/graphql`.
- Use the shared `GET_LOG_DETAILS_QUERY` document.
- Pass the log identity and lookup metadata required by the query.
- Convert a successful GraphQL response into a `LogEntry | null` value.
- Distinguish loading, answered, empty, and failed request states.
- Surface failures through the returned `error` value and a destructive toast.
- Clear previously loaded data and restore the initial lookup state.

Payload interpretation and presentation are outside this module. The surrounding Log Details feature can pass the resulting `LogEntry` to payload processing and JSON presentation stages.

## Module Position

Data Retrieval sits below the Log Details feature and beside the payload-processing and JSON-presentation responsibilities described by the module tree. It depends on application API access, the shared toast hook, the log query document, and the `LogEntry` type.

```mermaid
flowchart TD
    LogDetailsPage["Log Details Feature"] --> DataRetrieval["Data Retrieval"]
    DataRetrieval --> ApiClient["Application API Client"]
    DataRetrieval --> GraphqlQuery["GET_LOG_DETAILS_QUERY"]
    DataRetrieval --> LogEntryType["LogEntry Type"]
    DataRetrieval --> ToastHook["Shared Toast Hook"]
    DataRetrieval --> PayloadProcessing["Payload Processing"]
    DataRetrieval --> JsonPresentation["JSON Presentation"]
```

The query document and `LogEntry` type are imported from the Logs Page area, while the API client is imported from the application-level library. The shared toast hook is supplied by `@flamingo-stack/openframe-frontend-core/hooks`.

## Core Contracts

### `LogDetailsResponse`

`LogDetailsResponse` models the data payload expected from the operation:

- `logDetails`: a `LogEntry` when a matching record is found.
- `logDetails`: `null` when the requested record does not exist, for example when a link is stale or the log was deleted.

The nullable result is an intentional domain outcome rather than automatically being treated as a transport failure.

### `GraphQlResponse<T>`

`GraphQlResponse<T>` is a lightweight envelope for the API response:

- `data` is optional and contains the operation payload when the server returns data.
- `errors` is optional and contains GraphQL errors with a message and optional extension data.

The hook validates this envelope before updating its log state. A response with GraphQL errors, no data envelope, or an unsuccessful API-client status is treated as a failed request.

## State Model

The hook maintains four pieces of state:

| State | Type | Meaning |
| --- | --- | --- |
| `logDetails` | `LogEntry \| null` | The most recently retrieved log entry, or no entry. |
| `isLoading` | `boolean` | A lookup is currently in progress. |
| `hasAnswered` | `boolean` | A request has completed with a log, no match, or an error. |
| `error` | `string \| null` | The latest user-facing request error, if any. |

`hasAnswered` is separate from `logDetails` because `null` is ambiguous before the first response: it can mean that the request has not completed, or that the server found no matching log. Consumers can therefore keep the page in a loading state until `hasAnswered` becomes true.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Loading: fetchLogDetailsById
    Loading --> Loaded: log returned
    Loading --> Empty: no matching log
    Loading --> Failed: request or GraphQL error
    Loaded --> Loading: fetchLogDetailsById
    Empty --> Loading: fetchLogDetailsById
    Failed --> Loading: fetchLogDetailsById
    Loaded --> Initial: clearLogDetails
    Empty --> Initial: clearLogDetails
    Failed --> Initial: clearLogDetails
```

## Request Flow

`fetchLogDetailsById` accepts five lookup values:

- `logId`: the log identifier.
- `ingestDay`: the ingestion partition or day associated with the log.
- `toolType`: the originating tool category.
- `eventType`: the event category.
- `timestamp`: the event timestamp.

These values are sent as GraphQL variables without transformation. The method posts the shared query to `/api/graphql` through `apiClient`.

```mermaid
sequenceDiagram
    participant View as Log Details View
    participant Hook as Data Retrieval Hook
    participant Client as API Client
    participant Api as GraphQL Endpoint
    participant Toast as Toast System
    View->>Hook: fetchLogDetailsById(lookup values)
    Hook->>Hook: Set loading and clear prior error
    Hook->>Client: POST query and variables
    Client->>Api: Send GraphQL request
    Api-->>Client: HTTP and GraphQL response
    Client-->>Hook: Return typed response
    alt HTTP or GraphQL failure
        Hook->>Hook: Store error and mark answered
        Hook->>Toast: Show destructive error toast
        Hook-->>View: Reject promise
    else Data envelope is missing
        Hook->>Hook: Store error and mark answered
        Hook->>Toast: Show destructive error toast
        Hook-->>View: Reject promise
    else Valid response
        Hook->>Hook: Store log or null and mark answered
        Hook-->>View: Resolve with log or null
    end
```

## Request Lifecycle

The request lifecycle is implemented in a predictable order:

1. Set `isLoading` to `true`.
2. Clear the previous `error`.
3. Submit the GraphQL request.
4. Reject unsuccessful API-client responses using the client error or HTTP status.
5. Reject GraphQL responses containing one or more errors.
6. Reject responses that do not contain a data envelope.
7. Store `data.logDetails` for valid responses.
8. On failure, normalize the thrown value into a message, log it to the console, update `error`, and display a destructive toast.
9. In `finally`, set `isLoading` to `false` and `hasAnswered` to `true`.

Because the final state updates occur in `finally`, both successful and failed requests transition out of the loading state and become answerable to the consuming view.

```mermaid
flowchart TD
    Start["Start Lookup"] --> Loading["Set isLoading true"]
    Loading --> ClearError["Clear Previous Error"]
    ClearError --> Send["Post GraphQL Query"]
    Send --> HttpCheck{{"HTTP Success?"}}
    HttpCheck -->|"No"| Failure["Normalize Failure"]
    HttpCheck -->|"Yes"| GraphqlCheck{{"GraphQL Errors?"}}
    GraphqlCheck -->|"Yes"| Failure
    GraphqlCheck -->|"No"| DataCheck{{"Data Envelope Present?"}}
    DataCheck -->|"No"| Failure
    DataCheck -->|"Yes"| Store["Store Log or Null"]
    Failure --> Notify["Set Error and Show Toast"]
    Store --> Finish["Set isLoading false and hasAnswered true"]
    Notify --> Finish
    Finish --> Complete["Resolve or Reject"]
```

## Error Handling

The hook recognizes three failure classes:

1. **Transport or API-client failure**: `response.ok` is false. The error supplied by the API client is preferred; otherwise the HTTP status is included.
2. **GraphQL failure**: the response contains at least one GraphQL error. The first error message is used.
3. **Malformed success response**: the response does not contain the expected `data` envelope.

Errors are handled consistently:

- `error` receives a string suitable for the view.
- `console.error` records the failure with the `Failed to fetch log details:` prefix.
- `useToast` displays `Error fetching log details` with a destructive variant.
- The original error is rethrown so callers can perform additional control flow if needed.

A valid response with `logDetails: null` is not an error. It resolves normally and allows the consuming view to present a missing-log or stale-link state.

## Public Hook API

`useLogDetails` returns the following interface:

| Member | Type | Description |
| --- | --- | --- |
| `logDetails` | `LogEntry \| null` | Current retrieved log details. |
| `isLoading` | `boolean` | Indicates an active lookup. |
| `hasAnswered` | `boolean` | Indicates that a lookup has completed. |
| `error` | `string \| null` | Latest normalized error message. |
| `fetchLogDetailsById` | Async function | Retrieves a log using the five lookup values. Resolves with `LogEntry \| null`; rejects on failure. |
| `clearLogDetails` | Function | Clears the result and error and resets `hasAnswered`. |

Both actions are memoized with `useCallback`. The fetch action depends on the toast function, and the clear action has no external dependencies.

## Reset Behavior

`clearLogDetails` performs a full view reset:

- Sets `logDetails` to `null`.
- Sets `error` to `null`.
- Sets `hasAnswered` to `false`.

It does not explicitly change `isLoading`. It is intended to reset completed or failed lookup state; callers should avoid using it as a cancellation mechanism while a request is active because the hook does not abort an in-flight request.

## Integration Guidance

Consumers should use the state values together rather than infer status from `logDetails` alone:

- Show an initial loading state while `hasAnswered` is false and `isLoading` is true.
- Show a missing-log state when `hasAnswered` is true, `isLoading` is false, and `logDetails` is null with no error.
- Show the retrieved log when `logDetails` is present.
- Show an error state when `error` is non-null.
- Use `isLoading` to disable duplicate lookup actions or display a refresh indicator.

The returned `LogEntry` can then flow into the feature's payload-processing and JSON-presentation stages. This module does not parse or render the log payload, preserving a clear separation between retrieval, transformation, and presentation.

## Operational Considerations

- The endpoint is fixed at `/api/graphql`; deployment configuration for that route belongs to the application API layer.
- The lookup depends on all five variables. Callers should preserve the original ingestion day, tool type, event type, and timestamp when navigating from a log list to details.
- Stale or deleted records are represented by a successful `null` result, not by an exception.
- The hook does not expose request cancellation, retry logic, caching, or deduplication.
- The hook does not impose a timeout; timeout behavior is delegated to `apiClient` and the underlying request layer.
- Console logging and user-facing toast notification are both intentional parts of failure handling.

## Source Components

| Component | Location | Role |
| --- | --- | --- |
| `useLogDetails` | `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts` | Coordinates state, request execution, success handling, and failure handling. |
| `LogDetailsResponse` | `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts` | Types the operation-specific GraphQL data payload. |
| `GraphQlResponse<T>` | `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts` | Types the generic GraphQL response envelope. |

The query definition, API client implementation, `LogEntry` model, payload processing, and JSON presentation are intentionally referenced by their application roles here rather than duplicated. Their implementation details should be documented with their respective modules.