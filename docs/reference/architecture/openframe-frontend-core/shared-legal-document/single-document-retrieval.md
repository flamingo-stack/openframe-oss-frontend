# Single Document Retrieval

## Overview

The Single Document Retrieval module provides the client-side `useLegalDocs` hook for loading one markdown-backed legal document, such as a privacy policy or terms of service page. It belongs to the shared legal-document functionality in the OpenFrame frontend core library and is consumed by applications built from that library.

The hook coordinates four concerns:

- Fetching a document from a configurable endpoint.
- Validating and normalizing an untrusted JSON response.
- Managing loading, error, empty, and retry states.
- Preventing stale asynchronous requests from overwriting newer document data.

The implementation is provided by [`use-legal-docs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/use-legal-docs.ts) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Responsibility

Single Document Retrieval handles retrieval and state management for one legal document. It does not render markdown, create navigation, or discover which legal documents are available. Those responsibilities belong to adjacent legal-document capabilities in the library.

The hook treats `docType` as an opaque identifier. The host application determines which identifiers are valid, while Single Document Retrieval uses the identifier to select the default endpoint and to provide useful error context.

## Architecture Overview

The module sits between a legal-document page and the host application's content endpoint. The endpoint may be the default application route or a path supplied by an embedder or reverse proxy.

```mermaid
flowchart LR
    Consumer["Legal document consumer"] --> Hook["useLegalDocs hook"]
    Hook --> Guard["Response validation and normalization"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Legal document endpoint"]
    Guard --> State["data, isLoading, error"]
    State --> Consumer
    Scope["Loading scope"] --> Hook
```

### Runtime Dependencies

| Dependency | Role |
| --- | --- |
| React state and effect APIs | Store document state, retry state, and request identity; run retrieval side effects. |
| `contentFetch` | Perform the content request through the frontend's content-fetching abstraction. |
| `useLoadingScope` | Suppress fetching while a parent loading scope is holding the page. |
| Host legal-document API | Return the markdown document payload or indicate that the document is not available. |

The hook is shipped through `@flamingo-stack/openframe-frontend-core`. In this repository, that artifact is consumed through the package preview version recorded by the repository ecosystem metadata.

## Public API

### `useLegalDocs`

```typescript
useLegalDocs(docType: string, options?: UseLegalDocsOptions): UseLegalDocsReturn
```

The hook accepts a document type and optional retrieval configuration. It returns the current document state and a retry function.

### `UseLegalDocsOptions`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `initialData` | `LegalDocument \| null` | `null` | Optional server-provided document. When present, the initial client fetch is skipped. |
| `apiEndpoint` | `string` | `/api/legal/<docType>` | Full endpoint URL or path used to retrieve the document. |

`apiEndpoint` is useful for reverse-proxy or embedded deployments where the host exposes legal content under a path such as `/proxy/legal/privacy`.

### `UseLegalDocsReturn`

| Property | Type | Description |
| --- | --- | --- |
| `data` | `LegalDocument \| null` | The normalized document, or `null` when it has not been retrieved or is unavailable. |
| `isLoading` | `boolean` | Whether the current request is still in progress. |
| `error` | `string \| null` | A user- or developer-facing retrieval error, if the request failed. |
| `refetch` | `() => void` | Starts a new request and clears the current error. |

## Data Model

`LegalDocument` mirrors the hub's legal-document response while remaining client-owned. This avoids requiring consumers to import a server-side type.

| Field | Type | Normalization behavior |
| --- | --- | --- |
| `title` | `string` | Defaults to an empty string when absent or invalid. |
| `content` | `string` | Required. A missing or empty value invalidates the payload. |
| `sourceFile` | `string` | Defaults to an empty string. |
| `lastSynced` | `string \| null` | Accepts strings; otherwise becomes `null`. |
| `githubSha` | `string \| null` | Accepts strings; otherwise becomes `null`. |
| `sections` | `Array<{ id: string; title: string; level: number }>` | Invalid entries are discarded; an invalid or absent array becomes an empty array. |
| `docType` | `string` | Uses the response value when valid, otherwise the requested `docType`. |
| `version` | `string \| null` | Accepts a string or becomes `null`. |
| `effectiveDate` | `string \| null` | Accepts a string or becomes `null`. |
| `meta.sectionsCount` | `number` | Uses the response value or the normalized section count. |
| `meta.contentLength` | `number` | Uses the response value or the content length. |
| `meta.lastSyncedAgo` | `string` | Defaults to an empty string. |

The document's `version` and `effectiveDate` describe the version stated by the document itself. They are not generated by the hook and are not used to decide whether the response is valid.

## Response Validation And Normalization

The endpoint response is parsed as `unknown` rather than being trusted as a `LegalDocument`. The normalization pipeline applies progressively narrower checks:

1. Confirm that the top-level response is a non-null object.
2. Require a non-empty string `content` value.
3. Read optional string fields only when their runtime types are correct.
4. Convert only section entries containing a string `id`, a string `title`, and a numeric `level`.
5. Normalize metadata and derive safe count values when metadata is incomplete.
6. Fill `docType` from the request when the response does not provide a valid value.

This permits a sparse but renderable document to reach consumers while preventing malformed fields from propagating as `undefined`, invalid arithmetic values, or unsafe assumptions about the wire format.

```mermaid
flowchart TD
    Response["Unknown JSON response"] --> Record{"Top-level object?"}
    Record -->|"No"| Invalid["Reject payload"]
    Record -->|"Yes"| Content{"Non-empty content?"}
    Content -->|"No"| Invalid
    Content -->|"Yes"| Fields["Read optional fields"]
    Fields --> Sections["Keep valid section entries"]
    Sections --> Metadata["Derive safe metadata defaults"]
    Metadata --> Document["Normalized LegalDocument"]
```

## Request Lifecycle

On the initial render, the hook chooses the effective endpoint from `apiEndpoint` or `/api/legal/<docType>`. It then behaves according to the following rules:

- If a loading scope is active, no request is started.
- If `initialData` is present and no retry has been requested, the initial client fetch is skipped.
- Otherwise, the effect starts a request through `contentFetch`.
- A successful response is parsed and normalized before it updates `data`.
- A successful request settles `isLoading` to `false`.
- A failed request stores its message in `error` and settles `isLoading` to `false`.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Hook as useLegalDocs
    participant Fetch as contentFetch
    participant API as Legal endpoint

    Consumer->>Hook: Provide docType and options
    Hook->>Hook: Select endpoint and inspect loading scope
    alt Initial data is available
        Hook-->>Consumer: Return initial data without initial fetch
    else Fetch is permitted
        Hook->>Fetch: Request effective endpoint
        Fetch->>API: GET legal document
        API-->>Fetch: Status and JSON payload
        Fetch-->>Hook: Response
        Hook->>Hook: Validate and normalize payload
        Hook-->>Consumer: Update data or error and loading state
    end
```

## HTTP Outcomes

### Successful Response

Any successful HTTP response is parsed as JSON. The normalized document is stored only when it contains non-empty `content`.

### Not Found

A `404` is treated as an unavailable document rather than an exceptional failure. The hook clears `data` and leaves `error` unset. This supports hosts that publish a legal document only after it has the required version and effective-date information.

### Other HTTP Errors

For any non-OK response other than `404`, the hook creates an error containing the document type, status code, and status text. The error is exposed through `error`, and the failure is also logged with a constant console format string followed by contextual arguments.

### Invalid JSON Shape

A response with no usable content is treated as a failed retrieval. The resulting error follows the `"<docType> document content is empty"` pattern, while optional malformed fields are normalized rather than causing failure.

## Concurrency And Stale Request Protection

Document type and endpoint changes can overlap with an in-flight request. Explicit retries can also overlap with an earlier request. To prevent an older response from replacing newer state, the hook maintains a monotonic request identifier:

1. Each request increments `requestIdRef`.
2. The request captures its identifier when it starts.
3. Before updating `data`, `error`, or `isLoading`, it checks whether its identifier is still current.
4. A response from an older request exits without changing state.

This is important when one hook instance changes from one document type to another. The render-time reset also clears the previous document immediately when `docType`, `apiEndpoint`, or `initialData` changes, preventing old content from being displayed during the new request.

```mermaid
flowchart TD
    Start["Request starts"] --> Assign["Assign monotonic request ID"]
    Assign --> Await["Await response"]
    Await --> Current{"Request ID is current?"}
    Current -->|"No"| Ignore["Ignore stale result"]
    Current -->|"Yes"| Apply["Apply data, error, and loading state"]
```

## State Transitions

The principal states are `data`, `isLoading`, and `error`. They are intentionally independent so consumers can distinguish unavailable content from a failed request and can render initial data while a later retry is in progress.

```mermaid
stateDiagram-v2
    [*] --> Initializing
    Initializing --> ReadyFromInitialData: initialData exists
    Initializing --> Loading: fetch permitted
    Initializing --> Held: loading scope active
    Held --> Loading: scope released
    Loading --> Ready: valid response
    Loading --> Unavailable: HTTP 404
    Loading --> Failed: HTTP error or invalid content
    Failed --> Loading: refetch
    Unavailable --> Loading: refetch
    Ready --> Loading: refetch
    Loading --> Loading: newer request supersedes older request
```

A `refetch()` call sets `isLoading` to `true`, clears the prior error, and increments the reload counter. The effect observes that counter and starts a new request. The same effect remains the single owner of network execution.

## Server-Provided Initial Data

`initialData` supports SSR and RSC integrations. When it is present:

- `data` starts with the provided document.
- `isLoading` starts as `false`.
- The initial client fetch is skipped.
- A later `refetch()` explicitly opts into a client request.

When the document identity changes, the hook synchronizes its state during render. The identity includes `docType`, `apiEndpoint`, and the `initialData` reference. This prevents a previous document from remaining visible for an extra committed render and resets retry state for the new source.

## Loading Scope Behavior

`useLoadingScope` provides a parent-controlled hold mechanism. While the hook is held, it does not issue a request. This is useful when the surrounding page already controls when content retrieval should begin or when server-provided page data is still being coordinated.

The loading scope does not discard the hook's existing state. Once the hold is released, the effect evaluates the normal initial-data and retry rules and fetches when appropriate.

## Error Handling And Observability

Errors are represented as strings for straightforward consumption by page-level UI. The implementation also logs failures using a constant first argument to `console.error` and passes `docType` and the original error as additional arguments. This avoids treating externally controlled document types as format strings.

The hook does not reject its asynchronous worker. Network, HTTP, parsing, validation, and normalization failures are settled into React state, so consumers can render an error state without attaching a promise rejection handler.

## Consumer Integration Pattern

A consumer should provide a stable document type, render loading and error states, and render content only after checking `data`. A retry control should call `refetch` rather than starting an independent request.

```typescript
const { data, isLoading, error, refetch } = useLegalDocs('privacy', {
  apiEndpoint: '/api/legal/privacy',
});

if (isLoading) {
  return <LoadingState />;
}

if (error) {
  return <ErrorState message={error} onRetry={refetch} />;
}

if (!data) {
  return <UnavailableState />;
}

return <LegalDocumentView document={data} />;
```

The example uses placeholder consumer components to show control flow; those components are not part of Single Document Retrieval.

## Operational Considerations

### Endpoint Configuration

Use the default endpoint when the host follows the `/api/legal/<docType>` convention. Supply `apiEndpoint` when content is routed through an embed proxy or another host-specific path.

### Document Availability

A `404` represents normal absence, not necessarily a system outage. Consumers should provide an unavailable state separate from a network-error state.

### Payload Compatibility

The server can add optional fields without breaking this hook. Consumers should rely on the normalized `LegalDocument` contract rather than reading arbitrary response properties.

### Request Ordering

Do not bypass `refetch` with an additional fetch that writes into the same UI state. The built-in request identity checks are what preserve ordering when document identities or endpoints change.

## Testing Priorities

Tests for this module should cover:

- Default endpoint construction from `docType`.
- Custom endpoint usage.
- Initial data skipping the first client request.
- A retry fetching after initial data.
- Loading-scope suppression.
- Successful normalization of complete and sparse payloads.
- Rejection of non-object payloads and empty content.
- Filtering of malformed section entries.
- Fallback values for missing metadata.
- `404` producing no data and no error.
- Non-OK responses producing an error.
- Retry clearing a previous error.
- Changing `docType` or endpoint clearing stale data.
- Older overlapping requests being ignored.
- Failures being settled into state rather than becoming unhandled rejections.

## Source Reference

The implementation documented here is maintained in the OpenFrame frontend core library:

- [Single-document retrieval source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/use-legal-docs.ts)

This repository consumes the library artifact; the source file and its release version are owned by the library repository.