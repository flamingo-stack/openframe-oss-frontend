# Document Discovery

## Overview

The Document Discovery module provides the client-side discovery layer for a hub's published legal documents. It fetches document summaries, validates and normalizes the response, and exposes loading and error state for a React consumer.

The module is implemented by `useLegalDocuments` and its supporting types and decoder in the OpenFrame Frontend Core library. OpenFrame OSS Frontend consumes that library through `@flamingo-stack/openframe-frontend-core`.

A host does not need to hard-code individual legal-document names. The endpoint can publish privacy policies, terms of service, payment terms, licenses, security policies, or additional document types, and the hook returns each valid row it receives.

## Responsibilities

Document Discovery is responsible for:

- Selecting the legal-document endpoint, defaulting to `/api/legal`.
- Allowing an embedder to provide a proxied endpoint through `apiEndpoint`.
- Respecting the `enabled` option and the active loading scope.
- Fetching content through the shared `contentFetch` utility.
- Accepting only rows with non-empty `docType` and `title` values.
- Normalizing optional fields and the publication flag.
- Reporting `documents`, `isLoading`, and `error`.
- Preventing an obsolete request from updating state after disablement or unmount.

It does not render a document list, resolve the document route, or render document Markdown. Those concerns belong to the consuming view and related legal-document presentation components.

## Architecture Overview

The public hook orchestrates the request lifecycle. `toLegalDocumentSummaries` is the pure response decoder, while `contentFetch` and `useLoadingScope` provide shared runtime behavior.

```mermaid
flowchart LR
    Host["React Host"] --> Hook["useLegalDocuments"]
    Hook --> Scope["useLoadingScope"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Legal Content Endpoint"]
    Endpoint --> Decoder["toLegalDocumentSummaries"]
    Decoder --> State["Hook State"]
    State --> Host
```

## Request And Data Flow

A normal enabled request follows this sequence:

```mermaid
sequenceDiagram
    participant View as React View
    participant Hook as Document Discovery
    participant Scope as Loading Scope
    participant Fetch as Content Fetch
    participant Api as Legal Endpoint
    View->>Hook: Invoke with options
    Hook->>Scope: Read loading-scope state
    alt Disabled or held
        Hook-->>View: Empty list or initial state
    else Enabled
        Hook->>Fetch: GET configured endpoint
        Fetch->>Api: Request legal documents
        Api-->>Fetch: HTTP response
        Fetch-->>Hook: Response and JSON payload
        Hook->>Hook: Decode and normalize rows
        Hook-->>View: Documents, loading state, and error
    end
```

The effect depends on the endpoint and the effective enabled state. When either changes, the previous effect is cleaned up before the new request can publish state.

## Public API

### `useLegalDocuments`

```typescript
useLegalDocuments(options?: UseLegalDocumentsOptions): UseLegalDocumentsReturn
```

The hook accepts an optional configuration object:

| Option | Type | Default | Behavior |
| --- | --- | --- | --- |
| `apiEndpoint` | `string` | `/api/legal` | Full endpoint URL or path used for the GET request. |
| `enabled` | `boolean` | `true` | When false, no request is started and the result is an empty list. |

The returned object has this shape:

| Property | Type | Meaning |
| --- | --- | --- |
| `documents` | `LegalDocumentSummary[]` | Valid decoded document summaries. |
| `isLoading` | `boolean` | Whether an enabled request is still in progress. |
| `error` | `string \| null` | Request or decoding-related failure message, if any. |

### `LegalDocumentSummary`

Each valid row becomes a `LegalDocumentSummary`:

| Field | Type | Normalization |
| --- | --- | --- |
| `docType` | `string` | Required. Rows without a non-empty string are discarded. |
| `title` | `string` | Required. Rows without a non-empty string are discarded. |
| `summary` | `string` | Missing or empty values become an empty string. |
| `route` | `string` | Missing or empty values become an empty string. |
| `sourceFile` | `string` | Missing or empty values become an empty string. |
| `version` | `string \| null` | Missing or empty values become `null`. |
| `effectiveDate` | `string \| null` | Missing or empty values become `null`. |
| `published` | `boolean` | True only when the source value is exactly `true`. |

`docType` is the identifier used by the single-document retrieval and document-page layers. `route` is the path to the document's page on the hub's site. The hook does not verify that the route exists or navigate to it.

## Response Contract

The decoder expects an object with a `documents` property containing an array. Conceptually, a response has this form:

```json
{
  "documents": [
    {
      "docType": "privacy",
      "title": "Privacy Policy",
      "summary": "How personal data is handled.",
      "route": "/legal/privacy",
      "sourceFile": "privacy.md",
      "version": "2025-01",
      "effectiveDate": "2025-01-01",
      "published": true
    }
  ]
}
```

The decoder is deliberately defensive:

1. A non-object payload produces an empty list.
2. A missing or non-array `documents` property produces an empty list.
3. Non-object rows are skipped.
4. A row must contain non-empty string values for both `docType` and `title`.
5. Optional string fields are converted to empty strings or null according to the summary contract.
6. `published` is not coerced. Values such as `1`, `"true"`, or a truthy object become `false`.

Because decoding is independent of React state, `toLegalDocumentSummaries` can be tested with malformed payloads without mounting the hook.

## Lifecycle And State Behavior

### Initial State

The hook initializes with no documents and no error. `isLoading` is initialized from the effective enabled state, which is the configured `enabled` value combined with the loading-scope state.

### Disabled Requests

When `enabled` is false, the hook does not call `contentFetch`. It returns an empty document list, `isLoading: false`, and no error. An active loading scope also prevents fetching, even when `enabled` is true.

### Successful Requests

For an HTTP response whose `ok` property is true, the hook parses JSON, passes the payload to `toLegalDocumentSummaries`, and stores the resulting list. Successful completion sets `isLoading` to false and clears any prior error.

### HTTP And Network Failures

A non-OK response throws an error containing the status code and status text. Network failures and other thrown values are caught, logged with `console.error`, and exposed as a string error. Failed requests clear the document list and set `isLoading` to false.

### Cleanup Protection

Each effect creates a local current flag. Cleanup marks that request inactive, so a response from an old endpoint or an unmounted hook cannot overwrite state. The request itself is not described as being aborted, but its late result is ignored.

## Integration Guidance

A document-list view should:

1. Call `useLegalDocuments` with the host's endpoint configuration.
2. Show a loading state while `isLoading` is true.
3. Show the returned error when `error` is not null.
4. Decide whether unpublished rows should be displayed by inspecting `published`.
5. Use `docType` when requesting a selected document from the single-document layer.
6. Use `route` for navigation only after applying the host's routing policy.
7. Treat an empty successful list differently from a request failure when presenting an empty state.

For embedded applications, pass the proxied legal-content endpoint instead of assuming that `/api/legal` is available in the embedder's origin.

## Dependency Boundaries

| Dependency | Role |
| --- | --- |
| `contentFetch` from OpenFrame Frontend Core | Performs the content request used by the hook. |
| `useLoadingScope` from OpenFrame Frontend Core | Signals that content loading is currently held and fetching should be deferred. |
| React `useEffect` and `useState` | Manage asynchronous loading and exposed hook state. |
| Legal content endpoint | Supplies the `documents` payload and document metadata. |
| Consuming legal-document page | Presents summaries and chooses navigation or retrieval behavior. |

The implementation source is maintained in the OpenFrame OSS Library repository: [use-legal-documents.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/use-legal-documents.ts).

## Operational Considerations

- The endpoint is fetched on the client, so its URL must be reachable from the running host or embedder.
- The hook does not retry failed requests.
- The hook does not cache results itself.
- The hook does not sort, deduplicate, or filter by publication status.
- Empty strings are preserved for `summary`, `route`, and `sourceFile` when the endpoint omits those values.
- Version and effective-date values remain strings because their formatting is controlled by the content service.
- Adding a new legal-document type requires endpoint data only; the discovery hook has no fixed document-type enumeration.

## Source Components

The module contains the following public components:

- `LegalDocumentSummary`
- `UseLegalDocumentsOptions`
- `UseLegalDocumentsReturn`
- `toLegalDocumentSummaries`
- `useLegalDocuments`

Together they define the response contract, conversion boundary, and asynchronous React interface for legal-document discovery.
