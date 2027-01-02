# Playbook Records Hooks

The Playbook Records Hooks module provides the chat-layer search and pagination workflow for records referenced by playbook commands and form inputs. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module has two responsibilities:

- `searchPlaybookRecords` performs one authenticated page request against the chat hub's commands endpoint.
- `usePlaybookRecords` turns that request into a React hook with debounced-input-friendly cancellation, stable results during re-search, and incremental pagination.

The implementation is defined in [`use-playbook-records.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-playbook-records.ts) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Scope

Playbook Records Hooks searches records owned by the chat hub and exposes them as `ChatPlaybookOption` values. It does not search OpenFrame records directly. The host application is responsible for listing OpenFrame records through its own record-picker flow. The hook is intended for a playbook command or input that needs to offer hub-owned record choices while the person types.

A failed search is represented as an empty or retained result rather than a thrown application error. This allows the original text to continue through the playbook flow so the hub can decide whether the text names a valid record. Abort errors are the exception: they are preserved so cancellation remains observable to the caller.

## Architecture Overview

The module sits between the chat UI and the hub's authenticated records endpoint. The chat runtime supplies the commands URL, while the shared authenticated-fetch utility supplies the request credentials and browser request behavior.

```mermaid
flowchart LR
    ChatUI["Chat playbook command or input"] --> Hook["usePlaybookRecords"]
    Hook --> Search["searchPlaybookRecords"]
    Search --> Runtime["Chat runtime"]
    Runtime --> Endpoint["commandsUrl/records"]
    Endpoint --> Envelope["Hub response envelope"]
    Envelope --> Options["ChatPlaybookOption page"]
    Options --> Hook
    Hook --> ChatUI
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `PlaybookRecordSearch` | Describes the command, source, optional input, query, pagination, and cancellation signal for a request. |
| `PlaybookRecordPage` | Contains normalized playbook options and a `hasMore` indicator. |
| `searchHubRecords` | Builds the records URL, sends the authenticated request, unwraps the response, and parses record options. |
| `searchPlaybookRecords` | Adds runtime handling and failure policy around the hub request. |
| `usePlaybookRecords` | Manages request lifecycles, current results, loading state, and next-page loading. |
| `withPage` | Appends a page while removing options whose values were already listed. |

## Data Model

### PlaybookRecordSearch

`PlaybookRecordSearch` is the request contract:

- `command`: the playbook command name without its slash prefix. It becomes the `name` query parameter.
- `source`: identifies where the record comes from. It participates in the hook's search identity, although the current hub URL builder does not serialize it into the request URL.
- `input`: optional playbook input name. It becomes the `input` query parameter when present.
- `query`: text typed by the person. It becomes the `q` query parameter when non-empty.
- `page`: one-based page number. Page one is omitted from the URL, while later pages become the `page` query parameter.
- `pageSize`: optional page size. It becomes the `pageSize` query parameter when present.
- `signal`: an `AbortSignal` used to cancel a request when the search identity changes or the component is cleaned up.

### PlaybookRecordPage

Each successful page is normalized to:

```typescript
interface PlaybookRecordPage {
  options: ChatPlaybookOption[];
  hasMore: boolean;
}
```

The `options` array is produced by `parsePlaybookOptions` from the response body's `records` field. The `hasMore` flag is true only when the response body's `hasMore` value is exactly `true`; all other values mean that no additional page is available.

### Hook Result

`usePlaybookRecords` returns:

```typescript
{
  options: ChatPlaybookOption[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
}
```

- `options` contains the latest available list. During a new search, the previous list remains visible until the new search answers.
- `loading` is true when the answer currently held does not match the current search key.
- `hasMore` indicates whether the current list can request another page.
- `loadingMore` indicates that a next-page request is in flight.
- `loadMore` requests the next page when pagination is available and no next-page request is already running.

## Request Construction

The hub request is built from `runtime.endpoints.commandsUrl`:

```text
<commandsUrl>/records
```

Trailing slashes are removed from `commandsUrl` before `/records` is appended. The URL is constructed relative to the browser origin. The following query parameters are conditionally included:

| Parameter | Included when | Value |
| --- | --- | --- |
| `name` | Always | `search.command` |
| `input` | `search.input` is non-empty | `search.input` |
| `q` | `search.query` is non-empty | `search.query` |
| `page` | `search.page` is greater than one | `search.page` |
| `pageSize` | `search.pageSize` is set | `search.pageSize` |

The request uses `embedAuthedFetch` with the caller's abort signal and an empty headers object. The response is accepted only when `response.ok` is true. JSON parsing failures, non-object bodies, and responses that cannot be normalized produce a `null` page.

## Response Normalization

The response pipeline is intentionally narrow:

1. Parse JSON, returning `null` if parsing fails.
2. Remove the transport envelope with `unwrapEnvelope`.
3. Confirm that the unwrapped value is a record with `isRecord`.
4. Read `records` and convert it with `parsePlaybookOptions`.
5. Set `hasMore` only when the body contains `hasMore === true`.

```mermaid
flowchart TD
    Request["Authenticated records request"] --> Status{{"HTTP response is OK?"}}
    Status -->|"No"| Failed["Return null"]
    Status -->|"Yes"| Json["Parse JSON"]
    Json --> Envelope["Unwrap response envelope"]
    Envelope --> Shape{{"Body is a record?"}}
    Shape -->|"No"| Failed
    Shape -->|"Yes"| Parse["Parse body.records as playbook options"]
    Parse --> Page["Return options and hasMore"]
```

## Search Function Behavior

`searchPlaybookRecords` accepts a nullable `ChatRuntime`:

- With a runtime, it calls the hub records endpoint using `runtime.endpoints.commandsUrl`.
- Without a runtime, it returns the shared empty page rather than making a request.
- For ordinary failures, it logs a warning and returns `null`.
- For an `AbortError`, it rethrows the error so cancellation is not confused with an ordinary failed search.

The distinction between `null` and an empty page is important. `null` means the request failed and allows the hook to preserve the previously displayed list. An empty page means that the request completed without records, such as when no runtime is available or the service returned a valid empty result.

## Hook Lifecycle

The hook receives a search object without `signal` or `page`. It derives a stable search key from:

- `command`
- `source`
- `input`, normalized to `null` when absent
- `query`
- `pageSize`, normalized to `null` when absent

When that key changes, the hook starts a new page-one request with a fresh `AbortController`. Cleanup aborts both the current first-page request and any in-flight next-page request. A response updates state only if its controller has not been aborted.

```mermaid
sequenceDiagram
    participant Person as "Person typing"
    participant Hook as "usePlaybookRecords"
    participant Search as "searchPlaybookRecords"
    participant Hub as "Hub records endpoint"
    Person->>Hook: "Change command, input, or query"
    Hook->>Hook: "Abort previous page-one request"
    Hook->>Search: "Request page one with a fresh signal"
    Search->>Hub: "Authenticated GET /records"
    Hub-->>Search: "Envelope with records and hasMore"
    Search-->>Hook: "Normalized page or null"
    Hook-->>Person: "Update options and loading state"
```

### Preserving Results Between Searches

The hook stores the last answered page in `answered`. It considers that answer current only when `answered.key` equals the newly derived key. Until then:

- `loading` is `true`.
- The previous `answered.options` remain visible.
- `hasMore` is reported as false for the not-yet-answered key.
- A failed new search does not replace the visible list with an error state.

This avoids a visible empty-state blink between keystrokes and prevents an older request from overwriting the answer for newer text.

## Pagination

`loadMore` is guarded by two conditions:

1. The current page must report `hasMore`.
2. No next-page controller may already be active.

The next request uses the current search key and `current.page + 1`. While it runs, `loadingMore` is true. When it succeeds, `withPage` appends the new options and advances the stored page number. If it fails, the current list is left unchanged, and a later call to `loadMore` can retry the same page.

```mermaid
stateDiagram-v2
    [*] --> CurrentPage
    CurrentPage --> LoadingNextPage: "loadMore and hasMore"
    LoadingNextPage --> CurrentPage: "page succeeds"
    LoadingNextPage --> CurrentPage: "page fails, list retained"
    CurrentPage --> CurrentPage: "loadMore without hasMore"
    CurrentPage --> CurrentPage: "loadMore while request is active"
```

### De-duplication

`withPage` creates a set of option values already shown. It appends only options whose `value` is not in that set. This protects the UI from duplicate choices when a record moves between pages or when the hub returns overlapping page boundaries.

The deduplication identity is the option's `value`, not its label or other display metadata. Consequently, two options with different labels but the same value are treated as the same record choice.

## Failure and Cancellation Semantics

| Situation | Behavior |
| --- | --- |
| No chat runtime | Return an empty page. |
| Non-OK HTTP response | Return `null` from the hub search. |
| Invalid JSON | Return `null` from the hub search. |
| Invalid unwrapped response shape | Return `null` from the hub search. |
| Ordinary fetch or processing error | Log a warning and return `null`. |
| Aborted request | Re-throw the abort error from `searchPlaybookRecords`; hook handlers ignore it because a newer request owns the UI. |
| Page-one failure during a new search | Keep the previous options visible; the new key remains loading until the failed request's result is handled as an empty fallback by the hook. |
| Next-page failure | Keep the existing options and permit a retry. |

The hook's page-one handler stores `found ?? NO_RECORDS`, so a failed search settles the current key with an empty page while retaining the previous list only until the new key becomes current. Next-page failures are treated more conservatively: they do not alter the existing page.

## Integration Guidance

Consumers should:

1. Obtain the chat runtime through the surrounding chat context.
2. Pass the command name without its slash prefix.
3. Include `input` when the record picker belongs to a named playbook input.
4. Pass the current query text and optional page size.
5. Render `options` as playbook choices.
6. Call `loadMore` when the list reaches its pagination boundary and `hasMore` is true.
7. Use `loading` for a new search and `loadingMore` for an incremental page.
8. Treat an empty result as a valid no-choice state rather than assuming that the typed text must be discarded.

The hook is designed to be used after the caller has decided that the user has paused typing. It does not itself debounce input; it reacts to the search object it receives and cancels superseded requests.

## Dependency Relationships

The module depends on shared library capabilities rather than application-specific components:

```mermaid
flowchart TD
    Hook["Playbook Records Hooks"] --> React["React state and effects"]
    Hook --> Protocol["Chat playbook protocol"]
    Hook --> Wire["Wire envelope narrowing"]
    Hook --> Runtime["Chat runtime context"]
    Hook --> AuthFetch["Authenticated embed fetch"]
    Protocol --> Option["ChatPlaybookOption"]
    Wire --> Envelope["unwrapEnvelope and isRecord"]
    Runtime --> Commands["commandsUrl"]
    AuthFetch --> Request["Authenticated HTTP request"]
```

The implementation's direct imports are:

- React hooks: `useCallback`, `useEffect`, `useRef`, and `useState`.
- Chat playbook protocol: `ChatPlaybookOption` and `parsePlaybookOptions`.
- Wire narrowing helpers: `isRecord` and `unwrapEnvelope`.
- Chat runtime context: `ChatRuntime` and `useChatRuntime`.
- Embedded authenticated transport: `embedAuthedFetch`.

## Operational Invariants

- A request is always associated with a search key and page number.
- Only the current search key may update the visible answer.
- Only one next-page request may be active at a time.
- A stale request cannot replace newer results after its controller is aborted.
- A successful page can change `hasMore`, but a failed next page cannot erase existing choices.
- Duplicate option values are removed when pages are merged.
- The module does not make an OpenFrame record search request.

## Maintenance Considerations

When changing this module, preserve the separation between transport failures and cancellation. In particular, do not convert an abort into a normal empty result if callers rely on cancellation to distinguish superseded searches.

Changes to the response contract should be made together with the envelope unwrapping and option parsing logic. The current implementation intentionally accepts only an object body with a `records` field and an exact boolean `hasMore` marker.

Changes to the search identity should account for stale-result protection. Any input that changes the meaning of a search must be included in the serialized key; otherwise, a response for one search can be presented as the answer for another.

## Source and Ownership

Playbook Records Hooks is supplied by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The source implementation and its comments are maintained in the OpenFrame OSS Library repository:

- [`use-playbook-records.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-playbook-records.ts)

The consuming application should treat the hook's public interfaces and result semantics as the integration boundary, while the hub endpoint remains the authority for whether a typed value names a valid record.
