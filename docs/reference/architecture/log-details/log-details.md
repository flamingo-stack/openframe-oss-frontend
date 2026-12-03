# Log Details

The Log Details module presents the complete payload and identifying metadata for one operational log event. It is a client-side feature under the web application’s authenticated app area. The module retrieves a log by its identity and ingestion context, normalizes the backend’s `details` field, and renders the resulting JSON in readable, syntax-highlighted panels.

The module is intentionally tolerant of incomplete data. It supports loading states, stale or deleted log links, GraphQL and transport failures, malformed JSON, legacy script-run records, and event types that do not contain script input.

## Purpose and Scope

The Log Details module is responsible for:

- Fetching one log record through the application GraphQL endpoint.
- Tracking request, answer, error, and reset state for the detail view.
- Separating script-run input from the remaining result payload when the backend provides `result.input`.
- Preserving the backend’s remaining payload shape rather than renaming or flattening fields.
- Supplying identifying metadata when `details` is missing or is not valid JSON.
- Formatting and tokenizing JSON for consistent display and copying.
- Rendering a loading skeleton and one or two JSON panels through the details section.

The module does not define the log list, filtering, pagination, or the backend GraphQL schema. Those concerns are consumed from the Logs Page feature and the shared API client.

## Architecture Overview

The module has four focused layers:

```mermaid
flowchart LR
    View["Log Details View"] --> Section["Details Section"]
    Section --> Split["Payload Splitter"]
    Section --> Panel["JSON Panel"]
    Panel --> Format["JSON Formatter and Tokenizer"]
    View --> Hook["Log Details Hook"]
    Hook --> Client["Shared API Client"]
    Client --> GraphQL["GraphQL Log Details Query"]
    GraphQL --> Hook
    Hook --> View
```

- **Data retrieval:** `useLogDetails` owns the request lifecycle and calls `/api/graphql` with the log identity fields required by `GET_LOG_DETAILS_QUERY`.
- **Payload preparation:** `splitLogDetails` interprets the serialized `details` field and chooses between a generic Details panel and script-oriented Input and Output panels.
- **Presentation:** `DetailsSection` converts loading or absent data into a loading `JsonPanel`; otherwise it renders the panels selected by the splitter.
- **JSON display support:** `json-highlight` provides stable pretty-printing and token classes for keys, strings, scalar values, and punctuation.

## Request And Rendering Flow

```mermaid
sequenceDiagram
    participant Page as "Log Details Page"
    participant Hook as "useLogDetails"
    participant API as "API Client"
    participant GQL as "GraphQL Endpoint"
    participant Section as "Details Section"
    participant Panel as "JSON Panel"

    Page->>Hook: Fetch by log identity and context
    Hook->>API: POST /api/graphql
    API->>GQL: Execute log details query
    GQL-->>API: Log record, null record, or GraphQL errors
    API-->>Hook: Response envelope
    Hook->>Hook: Store data, error, and answered state
    Hook-->>Page: Return request state and log details
    Page->>Section: Pass log record or loading state
    Section->>Section: Split details into display sections
    Section->>Panel: Render Details, or Input and Output
    Panel->>Panel: Format and tokenize JSON
```

## Component Responsibilities

### Details Section

Source: `apps/web/src/app/(app)/log-details/components/details-section.tsx`

`DetailsSection` is the payload-level view boundary. Its `logDetails` prop is optional and nullable because the record is absent while loading and can remain absent when a link points to a deleted or stale log.

When the shared loading scope is active, or when no record is available, the section renders one loading `JsonPanel` titled **Details**. This keeps the section’s own loading presentation local to the card instead of requiring the parent page to manufacture placeholder data.

Once a record exists, the section calls `splitLogDetails`:

- If an input section exists, it renders an **Input** panel followed by an **Output** panel.
- Otherwise, it renders one panel titled according to the splitter, normally **Details**.
- The output value is passed through without additional reshaping at the component boundary.

`DetailsSectionProps` therefore expresses the component’s key contract: loading is represented by an absent value, while a loaded record is a `LogEntry` supplied by the Logs Page types.

### Log Details Hook

Source: `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts`

`useLogDetails` encapsulates retrieval and lifecycle state. It exposes:

- `logDetails`: the latest `LogEntry`, or `null`.
- `isLoading`: whether a request is currently in progress.
- `hasAnswered`: whether the latest request has completed with data, no match, or an error.
- `error`: a human-readable error message, or `null`.
- `fetchLogDetailsById`: an asynchronous callback for requesting a specific record.
- `clearLogDetails`: a reset callback that removes the record and returns the hook to its unanswered state.

The request accepts `logId`, `ingestDay`, `toolType`, `eventType`, and `timestamp`. These values are all forwarded as GraphQL variables. The additional context is significant because log identity may depend on ingestion partition and event metadata rather than only on a display identifier.

The hook distinguishes three failure boundaries:

1. **Transport or API failure:** a non-OK API client response becomes an error.
2. **GraphQL failure:** the first GraphQL error message becomes an error.
3. **Invalid response shape:** a missing GraphQL `data` object becomes an error.

Failures are stored locally, written to the console, surfaced through the shared destructive toast, and rethrown so the caller can coordinate page-level behavior. The `finally` block always clears `isLoading` and marks `hasAnswered`, ensuring that the page can stop showing its initial loading state even when no record or an error was returned.

A successful response stores and returns `graphqlResponse.data.logDetails`. The hook deliberately preserves `null` as a valid successful result for stale or deleted links.

### Payload Splitter

Source: `apps/web/src/app/(app)/log-details/utils/split-log-details.ts`

`splitLogDetails` converts one `LogEntry` into `LogPayloadSections`:

- `input`, when a script-run input is present.
- `output`, containing the displayable remainder.
- `outputTitle`, either **Output** or **Details**.

The splitter follows a conservative decision tree:

```mermaid
flowchart TD
    Start["Receive Log Entry"] --> HasDetails{"Has details string?"}
    HasDetails -->|"No"| Fallback["Build metadata fallback"]
    HasDetails -->|"Yes"| Parse["Parse JSON"]
    Parse -->|"Fails"| RawFallback["Build fallback with raw details"]
    Parse -->|"Succeeds"| ScriptShape{"Has result.input?"}
    ScriptShape -->|"No"| Generic["Keep parsed payload as Details"]
    ScriptShape -->|"Yes"| Separate["Lift input and remove it from result"]
    Fallback --> Details["Return Details panel"]
    RawFallback --> Details
    Generic --> Details
    Separate --> Output["Return Input and Output panels"]
```

For a script run, the backend shape is expected to place input under `details.result.input`. The splitter removes only that property from the displayed result. Other result properties, including error and additional information blocks, remain under their original backend keys. If removing `input` leaves an empty result object, the empty `result` property is removed from the output object.

For missing or malformed details, `fallbackDetails` produces a non-empty object from the log’s identifying fields: tool event ID, event type, tool type, severity, user ID, device ID, timestamp, ingestion day, and message. Malformed raw details are additionally preserved under `rawDetails`. This makes diagnostic context available even when the payload cannot be parsed.

Logs without `result.input` retain the generic single-panel behavior. This covers Fleet audit records, MeshCentral records, and older script runs.

### JSON Formatting And Highlighting

Source: `apps/web/src/app/(app)/log-details/utils/json-highlight.ts`

The JSON utility layer defines `JsonToken`, a display token with one of four types:

- `key` for object property names.
- `string` for string values.
- `scalar` for numbers, booleans, and `null`.
- `punct` for quotes, braces, commas, colons, indentation, and line breaks.

`formatJson` uses two-space indentation and returns an empty string when the value cannot be serialized into JSON text. This provides one canonical representation for both visible panels and copy operations.

`tokenizeJson` scans the formatted representation with a JSON-oriented regular expression. It intentionally leaves quotation marks and structural characters as punctuation while assigning the content between quotes to either `key` or `string`. It recognizes signed integers, decimals, exponent notation, booleans, and `null` as scalar tokens. Text not matched by the expression is retained as punctuation, so the function remains non-throwing for unexpected input.

## Data Contracts

### Log Details Response

The hook models the GraphQL response as an optional `data` property and an optional list of errors. The feature-level payload contains `logDetails`, which is either a `LogEntry` or `null`.

A `null` `logDetails` is not itself an exception. It means the supplied identity and context did not resolve to a current record. The page can use `hasAnswered` to distinguish this state from the initial request state.

### Log Payload Sections

`LogPayloadSections` keeps the output type as `unknown` because log payloads are heterogeneous. The module does not assume that details are objects, arrays, strings, or scalars after parsing. The only structural assumption used for splitting is that the top-level parsed value is an object whose `result` is an object containing an `input` property.

### JSON Tokens

`JsonToken.text` does not include quotes for keys or string values. Quotes are emitted separately as punctuation. This contract lets the renderer style the semantic content without losing the exact formatted document structure.

## State And Error Handling

The request state transitions are:

```mermaid
stateDiagram-v2
    [*] --> Unanswered
    Unanswered --> Loading: fetchLogDetailsById
    Loading --> AnsweredWithLog: successful log response
    Loading --> AnsweredEmpty: successful null response
    Loading --> AnsweredError: transport or GraphQL failure
    AnsweredWithLog --> Loading: fetchLogDetailsById
    AnsweredEmpty --> Loading: fetchLogDetailsById
    AnsweredError --> Loading: fetchLogDetailsById
    AnsweredWithLog --> Unanswered: clearLogDetails
    AnsweredEmpty --> Unanswered: clearLogDetails
    AnsweredError --> Unanswered: clearLogDetails
```

Important invariants:

- Starting a request clears the previous error before work begins.
- Completing a request always sets `isLoading` to `false`.
- Completing a request always sets `hasAnswered` to `true`, including failures.
- Resetting clears both the record and error and returns `hasAnswered` to `false`.
- A failed request is both observable through returned state and actionable through a toast and a rethrown exception.

## Integration Boundaries

The Log Details module relies on the following neighboring capabilities:

- **Logs Page types and query:** `LogEntry` and `GET_LOG_DETAILS_QUERY` are imported from the Logs Page feature. The module consumes these definitions rather than duplicating log identity or query details.
- **Shared API client:** `apiClient.post` supplies the authenticated request boundary and normalized transport response used by `useLogDetails`.
- **Shared loading scope and toast hook:** the shared frontend core supplies loading coordination and user-facing error notification.
- **JSON panel:** the details section delegates actual JSON card rendering to its local `JsonPanel` component.

The module publishes no independent package artifact. It is part of the OpenFrame OSS Frontend application, which consumes `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for the repository.

## Operational Considerations

- A stale link should be handled as an answered empty state, not presented as a network error.
- The fallback object is useful for troubleshooting because it preserves event identity even when the payload is absent or malformed.
- New backend payload shapes should avoid changing the `result.input` convention unless the splitter is updated at the same time.
- Any new JSON scalar syntax or display requirement should be covered in the tokenizer contract, since unmatched text is intentionally classified as punctuation.
- The module preserves unknown payload fields so operational diagnostics are not lost during presentation.

## Source Map

The module implementation is concentrated in four files:

- `apps/web/src/app/(app)/log-details/components/details-section.tsx` — section-level rendering and loading behavior.
- `apps/web/src/app/(app)/log-details/hooks/use-log-details.ts` — GraphQL request lifecycle and error handling.
- `apps/web/src/app/(app)/log-details/utils/split-log-details.ts` — payload fallback and script input/output separation.
- `apps/web/src/app/(app)/log-details/utils/json-highlight.ts` — formatting and syntax-token generation.


## Detailed Sub-Modules

- [Data Retrieval](data-retrieval.md) — request lifecycle, GraphQL response handling, and reset behavior.
- [Payload Processing](payload-processing.md) — fallback construction and script input/output separation.
- [JSON Presentation](json-presentation.md) — details-section rendering, formatting, and syntax tokenization.
