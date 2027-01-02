# Tickets Hooks Attachments

The Tickets Hooks Attachments module provides the client-side download workflow for ticket attachments. It exposes a React hook that resolves a temporary or authenticated download URL through the GraphQL API and delegates the browser download to the shared file-download utility.

The module is intentionally small: it coordinates ticket-specific GraphQL operations but does not render attachment controls, validate files, upload attachments, or implement the download transport itself.

## Responsibilities

The module has four responsibilities:

1. Accept an attachment identifier and the filename the user should receive.
2. Request a download URL from the ticket GraphQL API.
3. Extract the typed URL from the GraphQL response.
4. Ask the shared file-download utility to perform the actual download.

The implementation is available in [`use-ticket-attachments.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/tickets/hooks/use-ticket-attachments.ts).

## Architecture Overview

The hook sits between ticket-facing UI code and two shared infrastructure layers: the API client and the file-download utility. The ticket layer supplies the attachment identifier and filename, while the hook supplies the ticket-specific GraphQL query and endpoint.

```mermaid
flowchart LR
    TicketUi["Ticket Attachment UI"] -->|"attachment ID and filename"| DownloadHook["useDownloadTicketAttachment"]
    DownloadHook -->|"downloadFile"| FileDownload["useFileDownload"]
    DownloadHook -->|"GraphQL request"| ApiClient["apiClient"]
    ApiClient -->|"POST"| GraphQlEndpoint["GraphQL Endpoint"]
    GraphQlEndpoint -->|"download URL"| ApiClient
    ApiClient --> DownloadHook
    DownloadHook --> FileDownload
    FileDownload -->|"file transfer"| Browser["Browser Download"]
```

## Core Component

### Download URL Response

`DownloadUrlResponse` is the local response contract for the GraphQL field returned by the attachment download-url operation:

- `ticketAttachmentDownloadUrl`: a string containing the URL that can be passed to the file-download utility.

The contract is wrapped in `GraphQlResponse` when the request is sent through `apiClient`. This keeps the GraphQL envelope separate from the domain payload and allows `extractGraphQlData` to normalize the response before the URL is consumed.

### useDownloadTicketAttachment

`useDownloadTicketAttachment` is a client-side React hook. It returns an object with one method:

```typescript
const { download } = useDownloadTicketAttachment();
```

The returned `download` method has the following behavior:

```text
Input: attachmentId, fileName
  1. Start a file download using fileName as the destination name.
  2. POST the ticket attachment GraphQL query.
  3. Send attachmentId as the attachmentId GraphQL variable.
  4. Extract ticketAttachmentDownloadUrl from the GraphQL payload.
  5. Return the URL to the file-download utility.
Output: the shared download utility transfers the file to the browser.
```

The callback is memoized with `useCallback` and depends on `downloadFile`. This gives consumers a stable callback while the underlying file-download function remains unchanged.

## Request And Download Flow

The download is a two-stage operation. The first stage resolves the URL, and the second stage downloads the file. Keeping these stages separate allows the API to issue a URL appropriate for the current attachment and authorization context without exposing that URL to the calling UI.

```mermaid
sequenceDiagram
    participant User as "User"
    participant UI as "Ticket Attachment UI"
    participant Hook as "Download Hook"
    participant File as "File Download Utility"
    participant API as "GraphQL API"
    participant Storage as "Attachment Storage"

    User->>UI: Select attachment download
    UI->>Hook: download(attachmentId, fileName)
    Hook->>File: Start download with fileName
    File->>API: POST GraphQL query with attachmentId
    API->>Storage: Resolve authorized attachment URL
    Storage-->>API: Download URL
    API-->>File: GraphQL response
    File->>Storage: Fetch attachment using resolved URL
    Storage-->>File: File bytes
    File-->>User: Save file as fileName
```

## Detailed Data Flow

### 1. Invocation

A ticket-facing component calls `download` with two values:

- `attachmentId`: identifies the ticket attachment in the backend.
- `fileName`: the filename supplied to the download utility and ultimately presented to the browser.

The hook does not derive either value. Callers are responsible for selecting the correct attachment and providing an appropriate filename.

### 2. Download Wrapper Setup

The hook calls `useFileDownload` once during hook evaluation and stores the returned `downloadFile` function. When `download` is invoked, it passes `fileName` and an asynchronous URL resolver to `downloadFile`.

This means the URL lookup happens inside the shared download workflow rather than before the workflow is initialized. The shared utility therefore remains responsible for the mechanics of turning a resolved URL into a browser download.

### 3. GraphQL Request

The URL resolver posts to `API_ENDPOINTS.GRAPHQL` using `apiClient`. The request contains:

- `query`: `GET_TICKET_ATTACHMENT_DOWNLOAD_URL`.
- `variables.attachmentId`: the identifier received by `download`.

The hook does not construct a URL directly and does not call the attachment storage service itself.

### 4. Response Extraction

The response is typed as `GraphQlResponse<DownloadUrlResponse>`. `extractGraphQlData` removes the GraphQL envelope and returns the domain payload. The hook then returns `ticketAttachmentDownloadUrl` to `downloadFile`.

### 5. File Transfer

The final transfer is delegated to `useFileDownload`. This module therefore does not define whether the utility uses a browser navigation, an object URL, a streamed response, or another transport strategy. Consumers should treat the returned method as the public boundary for attachment downloads.

## Component Interaction

```mermaid
flowchart TD
    Start["Download requested"] --> Hook["useDownloadTicketAttachment"]
    Hook --> Wrapper["useFileDownload wrapper"]
    Wrapper --> Request["Build GraphQL request"]
    Request --> Client["apiClient.post"]
    Client --> Query["GET_TICKET_ATTACHMENT_DOWNLOAD_URL"]
    Query --> Variables["attachmentId variable"]
    Client --> Extract["extractGraphQlData"]
    Extract --> DownloadUrl["ticketAttachmentDownloadUrl"]
    DownloadUrl --> Transfer["Shared file transfer"]
    Transfer --> Complete["Attachment saved with fileName"]
```

## Dependencies And Boundaries

| Dependency | Role in the module | Boundary |
|---|---|---|
| `react` | Supplies `useCallback` for a stable download callback | React lifecycle and memoization |
| `@/lib/api-client` | Sends the GraphQL POST request | HTTP transport and API configuration |
| `@/lib/use-file-download` | Coordinates the eventual browser file download | URL-to-file transfer behavior |
| `../constants` | Supplies the configured GraphQL endpoint | Ticket API endpoint configuration |
| `../queries/ticket-queries` | Supplies the ticket attachment download query | GraphQL operation definition |
| `../utils/graphql` | Supplies the response envelope type and data extraction | GraphQL response normalization |

The module depends on ticket query and utility code but contains no attachment-specific UI. Attachment tiles, trays, counters, previews, uploads, and validation belong to other modules in the broader frontend component tree.

## Public Contract

### Hook Return Value

```typescript
interface TicketAttachmentDownloadHook {
  download: (attachmentId: string, fileName: string) => unknown;
}
```

The implementation returns the object literal `{ download }`. The exact return behavior is controlled by `useFileDownload`, so callers should invoke the method rather than depend on an undocumented promise value.

### Input Invariants

Callers should provide:

- A non-empty attachment identifier that the GraphQL API recognizes.
- A user-appropriate filename, including an extension when the attachment has one.
- A filename that does not contain application-specific path separators or unsafe display content.

The hook currently delegates input validation to its callers and to the downstream utilities or API.

## Error And Failure Behavior

The hook does not define a local error boundary or fallback message. Failures can originate from several stages:

1. The GraphQL request may fail at the network or API layer.
2. GraphQL data extraction may reject an error response or missing payload.
3. The response may not contain a usable `ticketAttachmentDownloadUrl`.
4. The resolved file transfer may fail in the browser or at the storage URL.

Because the asynchronous resolver is passed to `downloadFile`, the shared file-download utility is the natural place for common transfer error handling. A ticket-facing component that needs user-visible feedback should handle the promise or error contract exposed by that utility rather than duplicate the URL-resolution request.

## Security Considerations

The URL is resolved at download time instead of being stored in the attachment UI. This supports short-lived or authorization-aware URLs and avoids treating a previously resolved URL as permanently valid.

The module also sends only the attachment identifier as a GraphQL variable. It does not send file contents through the GraphQL request. Authorization, URL lifetime, storage permissions, and server-side attachment ownership checks remain responsibilities of the API and storage layers.

Consumers should not log resolved download URLs, because they may contain credentials or signed query parameters. They should also preserve the filename as display metadata rather than using it to construct the storage URL.

## Performance And React Behavior

- The GraphQL request is lazy: no network request occurs until `download` is called.
- `useCallback` prevents a new callback from being created when `downloadFile` is stable.
- The hook resolves one URL per download invocation, avoiding stale URL reuse.
- The file transfer is delegated to the shared utility, keeping transport concerns out of ticket components.

The hook does not fetch attachment metadata, preload files, or maintain attachment state. Those behaviors should not be added here unless the public contract and ownership boundaries are intentionally expanded.

## Testing Guidance

Tests for this module should focus on the coordination contract:

1. Render the hook with a mocked `useFileDownload` implementation.
2. Invoke `download` with a known attachment identifier and filename.
3. Verify that the file-download utility receives the supplied filename.
4. Resolve the utility callback and assert that `apiClient.post` targets `API_ENDPOINTS.GRAPHQL`.
5. Assert that the GraphQL query is `GET_TICKET_ATTACHMENT_DOWNLOAD_URL` and that `variables.attachmentId` matches the input.
6. Return a representative GraphQL payload and verify that the callback returns `ticketAttachmentDownloadUrl` after extraction.
7. Cover rejected API requests and malformed or error GraphQL responses according to the error contract of `useFileDownload` and `extractGraphQlData`.

Tests should avoid coupling to the internal HTTP implementation of `apiClient` or to browser-specific download mechanics owned by `useFileDownload`.

## Maintenance Notes

When changing this module:

- Keep the attachment identifier and filename arguments explicit.
- Reuse the shared GraphQL response extraction helper instead of duplicating envelope parsing.
- Keep endpoint and query definitions in their existing ticket modules.
- Preserve the lazy URL resolution behavior.
- Confirm the error and promise contract of `useFileDownload` before changing how the resolver is passed.
- Update consumers if the returned `download` method changes shape or argument semantics.

Tickets Hooks Attachments is best understood as a narrow orchestration hook: ticket UI supplies the request context, the ticket GraphQL layer resolves an authorized URL, and the shared file-download layer performs the transfer.