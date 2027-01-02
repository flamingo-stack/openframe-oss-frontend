# Use Legal Documents

The Use Legal Documents module provides a client-side React hook for retrieving the legal documents published by a hub. It turns the response from a configurable content endpoint into a stable list of document summaries that a host can render as cards, navigation entries, or links to individual legal-document pages.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications in this repository through the frontend core library.

## Purpose and Scope

Use Legal Documents is intentionally data-driven. It does not hard-code a fixed set of legal-document names. Instead, it accepts whatever document rows the hub publishes, validates the minimum identifying fields, and exposes the resulting list together with loading and error state.

The module is responsible for:

- Selecting the legal-document endpoint, defaulting to `/api/legal`.
- Allowing an embedder to provide a proxied endpoint through `apiEndpoint`.
- Avoiding network access when disabled or when a loading scope is holding requests.
- Fetching content through the shared `contentFetch` utility.
- Decoding and normalizing the `documents` array in the response.
- Ignoring malformed rows that do not contain both a non-empty `docType` and `title`.
- Returning document data, loading state, and a user-facing error string.

It does not render a page, interpret Markdown, or create routes. A consuming view is responsible for presenting each summary and navigating to its `route`.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useLegalDocuments Hook"]
    Hook --> Scope["useLoadingScope"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Legal Content Endpoint"]
    Endpoint --> Decode["toLegalDocumentSummaries"]
    Decode --> State["documents, isLoading, error"]
    State --> Consumer
```

The hook coordinates lifecycle and state, while the decoder performs the pure response transformation. The endpoint and fetch utility are deliberately abstracted so the same hook can operate in a direct or embedded application context.

## Module Components

### UseLegalDocumentsOptions

`UseLegalDocumentsOptions` configures whether and where the hook reads legal-document content.

| Option | Type | Default | Description |
|---|---|---:|---|
| `apiEndpoint` | `string` | `/api/legal` | Full GET endpoint URL. An embedder can provide its proxied path or URL. |
| `enabled` | `boolean` | `true` | When `false`, the hook does not fetch and retains an empty document list. |

The endpoint is resolved on every render as `options.apiEndpoint ?? '/api/legal'`. An explicitly supplied empty string is therefore treated as an endpoint value rather than replaced by the default.

### UseLegalDocumentsReturn

`UseLegalDocumentsReturn` is the hook state returned to the consumer.

| Property | Type | Meaning |
|---|---|---|
| `documents` | `LegalDocumentSummary[]` | Normalized legal-document summaries. |
| `isLoading` | `boolean` | Indicates that an enabled request is in progress. |
| `error` | `string \| null` | The fetch or decoding-related error message, or `null` when no error is present. |

The initial state is an empty list with `error` set to `null`. When a request fails, the hook returns an empty list, sets `isLoading` to `false`, and stores the error message.

### LegalDocumentSummary

Each accepted endpoint row becomes a `LegalDocumentSummary` with the following fields:

| Field | Type | Normalization |
|---|---|---|
| `docType` | `string` | Required non-empty string; rows without it are discarded. |
| `title` | `string` | Required non-empty string; rows without it are discarded. |
| `summary` | `string` | Optional string; missing or empty values become `''`. |
| `route` | `string` | Optional string; missing or empty values become `''`. |
| `sourceFile` | `string` | Optional string; missing or empty values become `''`. |
| `version` | `string \| null` | Optional non-empty string, otherwise `null`. |
| `effectiveDate` | `string \| null` | Optional non-empty string, otherwise `null`. |
| `published` | `boolean` | `true` only when the source value is exactly `true`; every other value becomes `false`. |

`route` represents the legal document's page path on the hub's own site. `version` and `effectiveDate` preserve the endpoint's document metadata when supplied.

### UseLegalDocuments

`useLegalDocuments` is a React client hook. It resolves options, checks the shared loading scope, initializes state, starts a request when enabled, and prevents stale requests from updating state after cleanup.

### ToLegalDocumentSummaries

`toLegalDocumentSummaries` is the exported pure decoder used by the hook. It expects a payload shaped like an object containing a `documents` array. It returns an empty array when:

- The payload is not a non-null object.
- The `documents` property is absent or is not an array.
- An individual row is not a non-null object.
- A row lacks a non-empty string `docType` or `title`.

Optional fields are normalized rather than rejected, which lets the consumer display partially populated documents while preserving a predictable return shape.

## Endpoint Contract

The hook performs a GET request through `contentFetch`. The endpoint response is expected to have a top-level `documents` property containing rows such as the following:

```json
{
  "documents": [
    {
      "docType": "privacy",
      "title": "Privacy Policy",
      "summary": "How information is collected and used.",
      "route": "/legal/privacy",
      "sourceFile": "privacy.md",
      "version": "2025-01",
      "effectiveDate": "2025-01-15",
      "published": true
    }
  ]
}
```

The decoder does not require the optional properties. It also does not validate the format of `route`, `sourceFile`, `version`, or `effectiveDate`; those values remain strings supplied by the endpoint.

## Request Lifecycle

```mermaid
flowchart TD
    Start["Hook Render"] --> Resolve["Resolve Endpoint and Enabled Flag"]
    Resolve --> Held{{"Loading Scope Holds Requests?"}}
    Held -->|"Yes"| Skip["Do Not Fetch"]
    Held -->|"No"| Active{{"Enabled?"}}
    Active -->|"No"| Skip
    Active -->|"Yes"| Request["Call contentFetch"]
    Request --> Response{{"HTTP Response OK?"}}
    Response -->|"No"| Failure["Set Empty List and Error"]
    Response -->|"Yes"| Json["Read JSON Payload"]
    Json --> Normalize["Normalize Documents"]
    Normalize --> Success["Set Documents and Stop Loading"]
    Request --> Catch["Catch Request or JSON Error"]
    Json --> Catch
    Catch --> Failure
    Skip --> Return["Return Current State"]
    Failure --> Return
    Success --> Return
```

### Loading Scope Behavior

The hook calls `useLoadingScope()` and derives its effective enabled state as the configured `enabled` value combined with the inverse of the held state. When the loading scope is held, no request is started. This prevents legal-content work from competing with a broader loading operation.

The initial state uses the effective enabled value for `isLoading`. Consequently, a disabled or held hook starts with `isLoading: false`, while an enabled and unheld hook starts with `isLoading: true` until its request completes or fails.

### Request Completion and Cleanup

The effect creates a local `current` flag initialized from the effective enabled state. Successful and failed requests update state only while that flag remains true. The effect cleanup sets the flag to `false`, preventing an obsolete request from overwriting state after the endpoint or enabled status changes, or after the component unmounts.

## Data Normalization Flow

```mermaid
flowchart LR
    Payload["Unknown Payload"] --> ObjectCheck["Read payload.documents"]
    ObjectCheck --> ArrayCheck{{"Is Array?"}}
    ArrayCheck -->|"No"| Empty["Return Empty Array"]
    ArrayCheck -->|"Yes"| Rows["Inspect Each Row"]
    Rows --> RecordCheck{{"Object Row?"}}
    RecordCheck -->|"No"| Next["Skip Row"]
    RecordCheck -->|"Yes"| Required["Read docType and title"]
    Required --> Valid{{"Both Non-Empty?"}}
    Valid -->|"No"| Next
    Valid -->|"Yes"| Optional["Normalize Optional Fields"]
    Optional --> Append["Append Summary"]
    Next --> Rows
    Append --> Rows
    Rows --> Result["Return Summaries"]
```

The decoder is tolerant of unknown input because endpoint content is external to the hook. Required identity fields protect consumers from unusable entries, while optional fields receive safe defaults.

## Error Handling

The hook treats a non-OK HTTP response as an error and constructs a message containing the status code and status text:

```text
Failed to fetch legal documents: STATUS STATUS_TEXT
```

Errors thrown by the fetch operation or JSON parsing are caught. The implementation logs the original error with `console.error`, then exposes either the `Error.message` value or `Unknown error occurred` when the thrown value is not an `Error` instance.

A malformed but syntactically valid JSON payload is not itself an error. If it does not contain a usable `documents` array, normalization returns an empty list and the hook reports successful completion with `error: null`.

## Integration Guidance

A consumer typically reads the hook state and chooses a presentation for loading, failure, empty, and populated states:

```tsx
'use client';

import { useLegalDocuments } from '@flamingo-stack/openframe-frontend-core';

export function LegalDocumentList() {
  const { documents, isLoading, error } = useLegalDocuments({
    apiEndpoint: '/api/legal'
  });

  if (isLoading) return <p>Loading legal documents...</p>;
  if (error) return <p>Unable to load legal documents: {error}</p>;
  if (documents.length === 0) return <p>No legal documents are published.</p>;

  return (
    <ul>
      {documents.map((document) => (
        <li key={document.docType}>
          <a href={document.route}>{document.title}</a>
          <p>{document.summary}</p>
        </li>
      ))}
    </ul>
  );
}
```

The example demonstrates the module contract only. The application decides whether to use anchor navigation, a router, a card component, or another presentation. Consumers should account for an empty `route` because the endpoint contract permits it.

For embedded deployments, pass the endpoint exposed by the host or proxy:

```tsx
const legalDocuments = useLegalDocuments({
  apiEndpoint: '/embedded/api/legal',
  enabled: true
});
```

Set `enabled` to `false` when the surrounding view should not request legal content. This is useful for conditionally mounted panels or pages that only load their content after an explicit user action.

## Dependency Relationships

```mermaid
classDiagram
    class UseLegalDocumentsOptions {
        +string apiEndpoint
        +boolean enabled
    }
    class UseLegalDocumentsReturn {
        +LegalDocumentSummary[] documents
        +boolean isLoading
        +string error
    }
    class LegalDocumentSummary {
        +string docType
        +string title
        +string summary
        +string route
        +string sourceFile
        +string version
        +string effectiveDate
        +boolean published
    }
    class useLegalDocuments {
        +UseLegalDocumentsReturn invoke(options)
    }
    class toLegalDocumentSummaries {
        +LegalDocumentSummary[] decode(payload)
    }
    useLegalDocuments --> UseLegalDocumentsOptions
    useLegalDocuments --> UseLegalDocumentsReturn
    UseLegalDocumentsReturn --> LegalDocumentSummary
    useLegalDocuments --> toLegalDocumentSummaries
```

The module depends on React's `useEffect` and `useState`, the shared `contentFetch` utility for content retrieval, and the shared `useLoadingScope` hook for request suppression. These dependencies are implementation services; the public integration surface is the options object, return object, and normalized summary shape.

## Operational Considerations

- **Endpoint availability:** The default `/api/legal` endpoint must be reachable from the browser context in which the hook runs, unless `apiEndpoint` is overridden.
- **Embedding:** Embedded hosts should pass their proxied endpoint rather than assuming the default route is available.
- **Stable rendering keys:** `docType` is the document identity exposed by the contract and is suitable as a list key when the endpoint guarantees uniqueness.
- **Publication state:** `published` is normalized strictly. Truthy values such as `1` or `"true"` do not become published.
- **Metadata display:** `version` and `effectiveDate` can be `null`, so a consumer should render them conditionally.
- **Partial content:** Accepted rows may have empty summaries or routes. Consumers should provide appropriate empty-state or navigation behavior.
- **Race prevention:** The hook ignores results from effects that have been cleaned up, reducing stale state updates during endpoint or enablement changes.

## Source Reference

The implementation is defined in the OpenFrame OSS Library:

[use-legal-documents.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/legal-document/use-legal-documents.ts)

The consuming application receives this functionality through the pinned `@flamingo-stack/openframe-frontend-core` dependency documented for OpenFrame OSS Frontend.
