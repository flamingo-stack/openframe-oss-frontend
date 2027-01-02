# Log Details

## Purpose

The Log Details module renders the payload and identifying information for one log entry. It combines a client-side data-fetching hook, a payload-layout component, JSON formatting and syntax-tokenization helpers, and a normalization utility for backend `details` values.

The module supports two presentation modes:

- **Generic log events:** one `Details` JSON panel containing the parsed payload or a diagnostic fallback object.
- **Script runs:** an `Input` panel and an `Output` panel when the backend exposes the script input at `details.result.input`.

The module is located under `apps/web/src/app/(app)/log-details` and is part of the OpenFrame web application. It consumes `LogEntry` values from the logs page domain and uses the shared `useLoadingScope`, `useToast`, `JsonPanel`, and `apiClient` infrastructure.

## Architecture Overview

The module follows a small pipeline: the page requests a log by its identifying fields, the hook validates the HTTP and GraphQL envelopes, the payload utility determines the panel layout, and the presentation layer renders formatted JSON.

```mermaid
flowchart TD
    Route["Log Details Route"] --> Hook["useLogDetails Hook"]
    Hook --> Api["apiClient POST /api/graphql"]
    Api --> Query["GET_LOG_DETAILS_QUERY"]
    Query --> Response["LogEntry or null"]
    Response --> Section["DetailsSection"]
    Section --> Split["splitLogDetails"]
    Split --> Panel["JsonPanel"]
    Panel --> Format["formatJson and tokenizeJson"]
    Format --> View["Syntax-Colored JSON View"]
```

### Component Responsibilities

| Area | File | Responsibility |
| --- | --- | --- |
| Data access | `hooks/use-log-details.ts` | Fetches a log through GraphQL, tracks loading and response state, stores errors, and reports failures with a toast. |
| Payload presentation | `components/details-section.tsx` | Selects loading, generic-details, or script input/output rendering. |
| Payload shaping | `utils/split-log-details.ts` | Parses `details`, detects script input, removes only `result.input` from the output view, and creates fallbacks. |
| JSON presentation support | `utils/json-highlight.ts` | Pretty-prints arbitrary values and tokenizes JSON for syntax coloring. |

## Request And Rendering Flow

A log is identified by more than its ID. The fetch operation accepts the log ID together with the ingest day, tool type, event type, and timestamp. This allows the backend query to distinguish records that may share partial identifiers or require partition context.

```mermaid
sequenceDiagram
    participant Page as "Log Details Page"
    participant Hook as "useLogDetails"
    participant Client as "API Client"
    participant GraphQL as "GraphQL Endpoint"
    participant View as "Details Section"

    Page->>Hook: fetchLogDetailsById(logId, ingestDay, toolType, eventType, timestamp)
    Hook->>Hook: Set loading and clear previous error
    Hook->>Client: POST GraphQL query and variables
    Client->>GraphQL: Request log details
    GraphQL-->>Client: HTTP and GraphQL response
    Client-->>Hook: Response envelope
    Hook->>Hook: Validate status, errors, and data
    Hook-->>Page: Return LogEntry or throw
    Page->>View: Pass logDetails
    View->>View: Split payload into panels
    View-->>Page: Render JSON panels
```

### Request State

`useLogDetails` exposes the following state and operations:

- `logDetails`: the matching `LogEntry`, or `null` when no record has been loaded or the backend returns no match.
- `isLoading`: `true` while the current request is in flight.
- `hasAnswered`: `true` after a request completes with a log, no match, or an error. This distinguishes the initial state from an answered empty result.
- `error`: the latest normalized error message, or `null`.
- `fetchLogDetailsById(...)`: starts a request and returns the resulting `LogEntry` or `null`.
- `clearLogDetails()`: resets the stored log, error, and answered state.

The hook performs three layers of validation:

1. **HTTP-level validation:** a non-OK `apiClient` response becomes an error using the client-provided message or status.
2. **GraphQL-level validation:** the first GraphQL error message is surfaced when the response contains an `errors` array.
3. **Data-level validation:** a response without a `data` object is rejected as an empty server response.

Failures are logged to the console, saved in `error`, displayed through a destructive toast titled `Error fetching log details`, and rethrown so the caller can coordinate page-level behavior.

## Details Section Rendering

`DetailsSection` is deliberately thin. It delegates payload interpretation to `splitLogDetails` and delegates JSON display to `JsonPanel`.

When `useLoadingScope()` reports loading, or when `logDetails` is absent, the section renders one loading `Details` panel. This keeps the panel shape stable while the request is pending and lets the panel own its skeleton state.

After data is available:

- If `splitLogDetails` returns an `input`, the section renders an `Input` panel.
- It always renders a second panel for the remaining payload.
- The second panel is titled `Output` for a split script payload and `Details` for all other payloads.

```mermaid
flowchart TD
    Start["DetailsSection receives logDetails"] --> Loading{{"Loading or no log?"}}
    Loading -->|"Yes"| LoadingPanel["Render Details panel in loading state"]
    Loading -->|"No"| Shape["Call splitLogDetails"]
    Shape --> HasInput{{"Input is present?"}}
    HasInput -->|"Yes"| InputPanel["Render Input panel"]
    HasInput -->|"No"| OutputPanel["Render Details panel"]
    InputPanel --> ScriptOutput["Render Output panel"]
```

## Payload Splitting Rules

`splitLogDetails` returns a `LogPayloadSections` value with `input`, `output`, and `outputTitle`. The utility preserves backend field names and nesting rather than flattening or renaming the response.

### Missing Details

When `log.details` is absent, the utility returns a `Details` payload containing identifying fields copied from the `LogEntry`:

- `toolEventId`
- `eventType`
- `toolType`
- `severity`
- `userId`
- `deviceId`
- `timestamp`
- `ingestDay`
- `message`

This ensures that the page still exposes useful information instead of rendering an empty panel.

### Invalid JSON

When `log.details` is present but cannot be parsed, the same identifying fallback is returned with the original value in `rawDetails`. The raw value is retained for diagnosis without preventing the rest of the page from rendering.

### Valid Generic Payloads

A valid JSON value is shown as one `Details` panel unless all of the following are true:

1. The parsed value is a non-array object.
2. It contains a `result` object.
3. The `result` object contains an `input` property, including when that property is explicitly `null`.

This means ordinary Fleet audit, MeshCentral, older script, and other event payloads remain in the generic single-panel format.

### Script Payloads

For a script payload, the utility lifts `result.input` into `input` and creates the output from the original top-level object:

- The original `result` object is copied without `input`.
- The remaining `result` object is retained only when it has keys.
- If `result` becomes empty, it is removed from the output object.
- Other top-level fields, including `error` and `additional_info`, remain unchanged.
- The output title becomes `Output`.

The operation is non-mutating: it creates a new output object and does not modify the parsed payload or the source `LogEntry`.

## JSON Formatting And Highlighting

The JSON helper provides a consistent representation for display and copy behavior.

### Formatting

`formatJson(value)` calls `JSON.stringify` with two-space indentation. If the value cannot produce a string, it returns an empty string. Every JSON panel can therefore use one canonical pretty-printed representation.

### Token Model

`JsonToken` classifies slices into four categories:

| Token type | Meaning |
| --- | --- |
| `key` | An object property name without surrounding quotes. |
| `string` | A string value without surrounding quotes. |
| `scalar` | A number, boolean, or `null`. |
| `punct` | Quotes, braces, brackets, colons, commas, whitespace, indentation, and line breaks. |

`tokenizeJson` scans the output of `formatJson` with a regular expression. It intentionally emits quote characters as punctuation so the visual design can color only the key or string content. Text that is not recognized by the scanner is also emitted as punctuation, so tokenization does not throw when given unexpected input.

The tokenizer is presentation-oriented rather than a general JSON parser. Its expected input is already-valid, pretty-printed JSON produced by `formatJson`.

## Error And Empty-State Behavior

| Situation | Hook state | Details presentation |
| --- | --- | --- |
| Initial request has not answered | `hasAnswered` is `false` and loading may be active | Loading `Details` panel when the shared loading scope is active. |
| Matching log returned | `logDetails` contains a `LogEntry` | Generic or split rendering based on `details.result.input`. |
| No matching log | `logDetails` is `null`, request has answered | The caller can distinguish this from the initial state with `hasAnswered`. |
| HTTP failure | `error` is set and the error is rethrown | The hook emits a destructive toast; the section can remain in its loading or empty representation until the caller handles the failure. |
| GraphQL failure | First GraphQL message becomes `error` | Same toast and rethrow behavior as an HTTP failure. |
| Missing GraphQL data | A normalized no-data error is created | Same failure behavior. |
| Missing or malformed details | Request succeeds with a `LogEntry` | Fallback identifying fields are shown in a `Details` panel. |

## Integration Boundaries

The module depends on the following contracts:

- **Logs domain:** `LogEntry` supplies the identifying fields and serialized `details` value.
- **GraphQL query layer:** `GET_LOG_DETAILS_QUERY` defines the server operation used by the hook.
- **API transport:** `apiClient.post` supplies the HTTP response envelope, status, error text, and decoded GraphQL response.
- **Shared UI state:** `useLoadingScope` controls the loading presentation.
- **Shared notification state:** `useToast` provides user-visible error reporting.
- **JSON panel:** `JsonPanel` consumes arbitrary values and loading state, and is responsible for the final visual rendering and copy interaction.

The module publishes no separate backend API. Its public local contracts are the `useLogDetails` return value, `DetailsSectionProps`, `LogPayloadSections`, and `JsonToken` shapes.

## Maintenance Guidance

When changing this module:

1. Keep the identifying variables passed to the GraphQL query aligned with the server query and the log partitioning model.
2. Preserve the distinction between an unanswered request and an answered request with no match by updating `hasAnswered` consistently.
3. Treat `details` as untrusted serialized data. Keep parsing inside `splitLogDetails` and preserve a useful fallback for malformed values.
4. Do not mutate the parsed backend payload while removing `result.input`; callers may reuse the original object.
5. Update the output-title and panel behavior if the backend introduces another structured payload mode.
6. Keep `formatJson` and `tokenizeJson` aligned so displayed JSON, copied JSON, and syntax-colored JSON use the same representation.
7. Preserve the toast and rethrow behavior unless callers are deliberately changed to handle errors through another channel.

## Summary

The Log Details module turns a partition-aware GraphQL lookup into a resilient, inspectable JSON experience. Its hook owns request lifecycle and error reporting, its splitter translates the backend's script-run shape into input and output panels without losing fields, and its JSON utilities provide stable formatting and syntax coloring. The fallback path ensures that missing, old, or malformed payloads still expose the log's identifying context.