# Use Legal Docs

The **Use Legal Docs** module provides the client-side `useLegalDocs` React hook for loading one published legal document, such as a privacy policy or terms of service, from a host or reverse-proxy API. It belongs to the shared legal-document components in the OpenFrame frontend core library and is consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The hook combines four responsibilities:

- Selecting the default or caller-provided endpoint.
- Fetching and validating an untrusted JSON response.
- Managing loading, error, document, and retry state for React consumers.
- Preventing stale overlapping requests from replacing the newest document.

The implementation is provided by the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/legal-document/use-legal-docs.ts).

## Module Scope

Use Legal Docs is a focused data-access hook rather than a renderer. It does not parse Markdown into visual elements, create navigation, or decide how a legal page is laid out. A consuming page can pass the returned `data.content` to a legal-document renderer and use `data.sections` for a table of contents or in-page navigation.

The hook treats `docType` as an opaque identifier. The host's legal-document listing capability determines which identifiers are valid. The hook does not maintain its own allowlist.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["React Consumer"] --> Hook["useLegalDocs Hook"]
    Hook --> Scope["Loading Scope"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Legal Document Endpoint"]
    Endpoint --> Payload["Unknown JSON Payload"]
    Payload --> Decode["Runtime Decoder"]
    Decode --> State["Document, Loading, and Error State"]
    State --> Consumer
    Consumer --> Renderer["Legal Document Renderer"]
```

The hook is implemented in the OpenFrame frontend core library, while the endpoint is supplied by the host application or an embedder. The repository's application code therefore controls transport configuration and page composition without duplicating response validation logic.

## Core Components

### `LegalDocument`

`LegalDocument` is the client-safe representation of a published legal document. It intentionally re-declares the shape locally instead of importing a server-side type, allowing browser-side consumers to use the hook without depending on server-only modules.

| Field | Type | Purpose |
| --- | --- | --- |
| `title` | `string` | Display title of the document. |
| `content` | `string` | Markdown-backed document content. This is the required field. |
| `sourceFile` | `string` | Source file associated with the published document. |
| `lastSynced` | `string \| null` | Timestamp or source synchronization marker when available. |
| `githubSha` | `string \| null` | Source revision identifier when available. |
| `sections` | `Array<{ id: string; title: string; level: number }>` | Validated heading metadata for navigation. |
| `docType` | `string` | Returned document type, falling back to the requested type. |
| `version` | `string \| null` | Version stated by the document, such as `1.0`. |
| `effectiveDate` | `string \| null` | Effective date stated by the document. |
| `meta.sectionsCount` | `number` | Number of sections, using a derived fallback when absent. |
| `meta.contentLength` | `number` | Content length, using a derived fallback when absent. |
| `meta.lastSyncedAgo` | `string` | Human-readable synchronization age when supplied. |

The type preserves nullable source and publication metadata because a response can contain usable content without containing every optional field.

### `UseLegalDocsOptions`

`UseLegalDocsOptions` configures initial state and transport:

- `initialData?: LegalDocument | null` supplies a server-prefetched document. When present, the initial client fetch is skipped.
- `apiEndpoint?: string` overrides the default endpoint. This is intended for reverse-proxy or embedded deployments.

The default endpoint is `/api/legal/<docType>`. For example, a `docType` of `privacy` produces `/api/legal/privacy` unless `apiEndpoint` is explicitly provided.

### `UseLegalDocsReturn`

The hook returns:

| Field | Type | Behavior |
| --- | --- | --- |
| `data` | `LegalDocument \| null` | The validated document, or `null` when unavailable or not loaded. |
| `isLoading` | `boolean` | Indicates an active initial request or retry. |
| `error` | `string \| null` | Human-readable failure text for non-404 failures or invalid content. |
| `refetch` | `() => void` | Starts a new request and clears the current error. |

## Request And State Flow

```mermaid
flowchart TD
    Start["Hook Mounts Or Inputs Change"] --> Reset["Reset State For Document Type And Endpoint"]
    Reset --> Held{{"Loading Scope Active?"}}
    Held -->|"Yes"| Hold["Do Not Fetch"]
    Held -->|"No"| Prefetched{{"Initial Data And No Retry?"}}
    Prefetched -->|"Yes"| Ready["Use Prefetched Data"]
    Prefetched -->|"No"| Request["Start Numbered Request"]
    Request --> Response["Call contentFetch"]
    Response --> NotFound{{"HTTP 404?"}}
    NotFound -->|"Yes"| Unavailable["Set Data To Null Without Error"]
    NotFound -->|"No"| Status{{"HTTP Success?"}}
    Status -->|"No"| Failed["Set Error"]
    Status -->|"Yes"| Decode["Decode And Validate JSON"]
    Decode --> Valid{{"Content Present?"}}
    Valid -->|"No"| Failed
    Valid -->|"Yes"| Current{{"Newest Request?"}}
    Current -->|"Yes"| Store["Store Document"]
    Current -->|"No"| Ignore["Ignore Stale Result"]
    Store --> Complete["Finish Loading"]
    Failed --> Complete
    Unavailable --> Complete
    Ignore --> Complete
    Ready --> EndState["Return Hook State"]
    Hold --> EndState
    Complete --> EndState
```

The effect runs when `docType`, the effective endpoint, `initialData`, the loading-scope status, or the retry counter changes. A request is not started while the loading scope is held. This allows a page that is intentionally displaying supplied data to avoid replacing it with a network response.

## Response Decoding And Validation

`Response.json()` is treated as `unknown` at the boundary. The decoder uses small type guards instead of asserting that the wire response already satisfies `LegalDocument`:

1. The top-level value must be a non-null object.
2. `content` must be a non-empty string. If it is absent or empty, the response is rejected.
3. `sections` is accepted only when it is an array. Each entry must have a string `id`, a string `title`, and a numeric `level`; malformed entries are skipped.
4. Optional strings are normalized to either a string or `null`.
5. `docType` falls back to the requested `docType` when the response does not provide one.
6. `meta.sectionsCount` falls back to the number of validated sections.
7. `meta.contentLength` falls back to the JavaScript string length of `content`.
8. `meta.lastSyncedAgo` falls back to an empty string.

This strategy makes `content` the compatibility boundary while deriving safe defaults for metadata. A sparse but usable response can render, whereas a response without document content cannot.

### Decoder Flow

```mermaid
flowchart LR
    Json["JSON Body"] --> Record{{"Object?"}}
    Record -->|"No"| Invalid["Invalid Document"]
    Record -->|"Yes"| Content{{"Non-Empty Content?"}}
    Content -->|"No"| Invalid
    Content -->|"Yes"| Sections["Filter Valid Section Entries"]
    Sections --> Metadata["Normalize Optional Fields"]
    Metadata --> Counts["Derive Missing Counts"]
    Counts --> Document["LegalDocument"]
```

## HTTP Semantics

The hook distinguishes absence from failure:

- **Successful response:** The body is decoded and stored if it contains non-empty content.
- **HTTP 404:** The document is considered unavailable. The hook sets `data` to `null` and does not set `error`. This reflects the host behavior in which legal text is not published until it contains the required publication metadata.
- **Other non-success responses:** The hook creates an error containing the document type, status code, and status text.
- **Malformed or empty successful response:** The hook reports that the document content is empty.
- **Thrown transport or parsing error:** The hook stores the exception message, or `Unknown error occurred` for a non-`Error` rejection.

Every asynchronous failure is settled into hook state. The fetch task is invoked with `void`, so the effect does not expose an unhandled promise rejection to its caller.

## Concurrency And Stale Responses

A monotonically increasing request identifier protects state when requests overlap. Overlap can occur when a consumer changes `docType` or `apiEndpoint` while a request is pending, or when `refetch()` is called before an earlier request settles.

Each request captures its identifier and checks whether it is still current before writing `data`, `error`, or `isLoading`. A response from an older request is ignored. This prevents a privacy document, for example, from overwriting a newer terms-of-service request after the same component instance has changed inputs.

```mermaid
sequenceDiagram
    participant Consumer
    participant Hook
    participant OldRequest
    participant NewRequest
    participant State
    Consumer->>Hook: Change document type or call refetch
    Hook->>OldRequest: Existing request remains pending
    Hook->>NewRequest: Start request with newer request ID
    NewRequest-->>Hook: New response arrives
    Hook->>State: Accept newest response
    OldRequest-->>Hook: Older response arrives later
    Hook->>Hook: Reject stale request ID
    Hook-->>State: Leave newest state unchanged
```

## Input Changes And Reset Behavior

The hook tracks the combination of `docType`, `initialData`, and the effective endpoint. When any member changes during rendering, it synchronously resets the state associated with the previous source:

- `data` becomes the new `initialData` or `null`.
- `error` is cleared.
- `isLoading` reflects whether new initial data exists.
- The retry counter returns to zero.

Resetting during render avoids a one-commit window in which a changed document type could still paint the old document. The endpoint participates in the key because changing the endpoint changes the source even when the document type remains the same.

## Prefetched Data And Retries

When `initialData` is present, the hook initializes with that data and skips the first client fetch. This supports server-side rendering and React server-component handoff.

Calling `refetch()` is different from the initial-data path:

1. `isLoading` becomes `true` immediately.
2. Any existing `error` is cleared.
3. The retry counter increments.
4. The effect starts a request even if `initialData` remains present.
5. The newest valid response replaces the prefetched document.

A consumer can therefore render a fast server-provided document while still offering a retry or refresh action when a later request fails or when fresh content is desired.

## Loading Scope Integration

The hook calls `useLoadingScope` and returns without fetching while the scope is held. This is a deliberate integration point for host pages that coordinate loading across a larger route or embedded surface.

The loading scope does not erase the existing hook state. When the scope is released, the effect can proceed according to the current `initialData` and retry state. Consumers should treat the returned state as the source of truth and avoid independently starting a second fetch for the same document unless that behavior is explicitly required.

## Integration Example

The following example shows the intended consumer contract. The renderer is represented abstractly because Use Legal Docs only supplies data and state.

```tsx
import { useLegalDocs } from '@flamingo-stack/openframe-frontend-core';

export function LegalPage() {
  const { data, error, isLoading, refetch } = useLegalDocs('privacy');

  if (isLoading) {
    return <LegalDocumentSkeleton />;
  }

  if (error) {
    return (
      <LegalDocumentError
        message={error}
        onRetry={refetch}
      />
    );
  }

  if (!data) {
    return <LegalDocumentUnavailable />;
  }

  return (
    <LegalDocumentView
      title={data.title}
      markdown={data.content}
      sections={data.sections}
      version={data.version}
      effectiveDate={data.effectiveDate}
    />
  );
}
```

For a reverse-proxy deployment, provide the full endpoint selected by the embedder:

```tsx
const legal = useLegalDocs('privacy', {
  apiEndpoint: '/proxy/legal/privacy',
});
```

For server-prefetched content, pass the validated payload as `initialData`:

```tsx
const legal = useLegalDocs('terms', {
  initialData: prefetchedTerms,
});
```

## Dependency Responsibilities

| Dependency | Responsibility In Use Legal Docs |
| --- | --- |
| React `useState` | Stores document, loading, error, retry, and source-key state. |
| React `useEffect` | Coordinates requests after mount and input changes. |
| React `useRef` | Stores the monotonic request identifier across renders. |
| `contentFetch` | Performs the configured content request, including the host's content-fetch behavior. |
| `useLoadingScope` | Indicates whether the surrounding loading scope currently holds fetching. |

The legal-document page and Markdown renderer are separate components in the same library area. They can consume `LegalDocument` returned by this hook, but rendering and layout policy remain outside this module.

## Operational Considerations

### Endpoint Configuration

Use the default endpoint when the host exposes `/api/legal/<docType>`. Set `apiEndpoint` when a reverse proxy, embed route, or tenant-specific gateway exposes another path. The hook does not append `docType` to a caller-supplied endpoint, so the override must be complete.

### Document Publication

A 404 is intentionally non-fatal. Applications should provide an unavailable state rather than presenting a generic network-error state when a legal document has not yet been published.

### Error Presentation

The hook returns an error string suitable for a user-facing error boundary or retry panel. The implementation also logs failures using a constant console format string and passes `docType` as a trailing argument, preventing externally controlled document types from being interpreted as console format directives.

### Content Trust Boundary

The decoder validates structure and types, but it does not sanitize or render Markdown. The consuming renderer remains responsible for applying the repository's Markdown and media-safety policies before presenting `content` to users.

## Testing And Maintenance Guidance

Changes to Use Legal Docs should preserve the following behavioral contracts:

- Empty or missing `content` is rejected.
- Missing optional metadata receives the documented fallback.
- Malformed section entries do not invalidate otherwise usable content.
- A 404 produces `data: null` without an error.
- Other failures settle into `error` and stop loading.
- `refetch()` clears errors and starts a new request even when initial data exists.
- Older overlapping requests cannot overwrite newer state.
- Changing document type or endpoint cannot display the previous document during the new request.
- An active loading scope prevents fetching.

The canonical implementation and its current dependency context are maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/legal-document/use-legal-docs.ts).
