# Session Recordings Api Service Types

The Session Recordings Api Service Types module implements the GraphQL-backed adapter for remote-session recordings. It translates Relay and GraphQL data into the application’s session-recording model, retrieves recording details and transcript history, downloads `.mcrec` files, and performs recording lifecycle operations such as delete, keep, and release.

The implementation is provided by `SessionRecordingsApiService` and is exposed through the `ISessionRecordingsService` contract. The service is used by device remote-session views, recording detail pages, live-session pages, and recording-storage indicators.

Source: [Session Recordings Api Service](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/session-recordings-api-service.ts)

## Module Scope

This module is an application service rather than a standalone type-definition file. Its “types” boundary is the normalized model returned by the session-recording domain types:

- `RecordingSummary` for device and tenant recording rows.
- `RecordingDetail` for the recording page.
- `LiveSessionDetail` for an active remote session.
- `RecordingSegment` for playable recording files.
- `RecordingKeep` for retention holds.
- `RecordingStorage` for tenant storage usage and limits.

The service keeps transport details inside the adapter. Consumers receive stable application objects and domain errors instead of Relay records, GraphQL connection edges, or wire enum values.

## Architecture Overview

```mermaid
flowchart LR
    DeviceView["Remote Sessions Device View"] --> Contract["ISessionRecordingsService"]
    RecordingPage["Recording Detail Page"] --> Contract
    LivePage["Live Session Page"] --> Contract
    StorageBanner["Recording Storage Banner"] --> Contract
    Contract --> Adapter["SessionRecordingsApiService"]
    Adapter --> Relay["Relay Environment"]
    Adapter --> GraphQL["GraphQL Queries and Mutations"]
    Adapter --> Chat["Remote Session Chat Service"]
    Adapter --> Models["Session Recording Models"]
    Adapter --> Errors["Recording Domain Errors"]
    GraphQL --> Backend["Remote Session API"]
    Chat --> Backend
```

`SessionRecordingsApiService` combines three kinds of dependencies:

1. **Relay transport** — `fetchQuery`, generated query types, inline fragments, local record invalidation, and mutation commits.
2. **Session-recording domain contracts** — `ISessionRecordingsService` and the normalized recording model.
3. **Supporting application services** — the remote-session chat service, device lookup, authenticated download configuration, image URL normalization, and API error-code extraction.

## Public Service Contract

The service implements the following operations:

| Operation | Purpose | Transport behavior |
| --- | --- | --- |
| `list(deviceId)` | Read a device’s recording history | Paginates `remoteSessions` with network-only Relay queries. |
| `get(recordingId)` | Load a recording page | Reads one recording, its session, device metadata, and transcript history. |
| `live(sessionId)` | Load an active session | Reads the session and recording-suppression state; chat is followed separately. |
| `downloadSegment(segment)` | Fetch one `.mcrec` file | Supports signed absolute URLs and authenticated gateway paths. |
| `delete(sessionId)` | Delete an ended session | Commits a mutation and invalidates matching Relay records. |
| `keep(sessionId, selection)` | Prevent automatic retention deletion | Maps the UI keep reason to the server enum. |
| `release(sessionId)` | Remove a retention hold | Commits a release mutation. |
| `storage()` | Read tenant recording capacity | Reads current, maximum, and kept-storage counters. |

`canDelete` is always `true` at the service level. Whether a particular row can actually be deleted depends on its state, for example whether it is live, processing, or kept.

## GraphQL Operations

The adapter declares two inline fragments, five queries, and three mutations.

### Session Projection

`sessionRecordingsApiService_session` projects the shared `RemoteSession` fields used by list, detail, and live operations:

- Session identity: `sessionId`, `deviceId`, and `dialogId`.
- Lifecycle: `status`, `startedAt`, `durationMs`, `recordingState`, and `recordingExpiresAt`.
- Retention: `recordingHold` with holder, reason, note, due date, and release expiry.
- Technician: name, avatar URL, and technician ID.
- Organization: ID, name, and logo URL.
- Recording files: ID, size, protocol, download URL, and status.

The device-customer fragment supplies the device hostname and the customer image. The server may leave the session organization’s logo empty, so the service checks the device’s current organization before falling back to the session organization logo.

### Query and Mutation Map

```mermaid
flowchart TD
    List["list(deviceId)"] --> ListQuery["remoteSessions"]
    Detail["get(recordingId)"] --> DetailQuery["remoteSessionRecording"]
    Live["live(sessionId)"] --> LiveQuery["remoteSession"]
    Detail --> DeviceQuery["device(machineId)"]
    Live --> DeviceQuery
    Detail --> ChatHistory["Remote Session Chat History"]
    Storage["storage()"] --> StorageQuery["recordingStorage"]
    Delete["delete(sessionId)"] --> DeleteMutation["deleteRemoteSession"]
    Keep["keep(sessionId)"] --> KeepMutation["keepRecording"]
    Release["release(sessionId)"] --> ReleaseMutation["releaseRecording"]
    Download["downloadSegment(segment)"] --> FileFetch["Recording File Fetch"]
```

The list query uses a device filter and a Relay connection. The detail query starts with a recording ID and follows its owning session. The live query starts with a session ID and additionally requests `recordingSuppressed`, which distinguishes a session that was intentionally started without recording from a session whose recording is merely not ready.

## Data Normalization

### Wire Session to Recording Summary

`fromWireSession` is the main normalization boundary. It converts a GraphQL `RemoteSession` fragment into `RecordingSummary`:

- The session ID becomes the row ID.
- `startedAt`, `heldAt`, expiry values, and other date-like values are converted to strings.
- File sizes are converted to numbers and summed across files with a non-null size.
- The protocol is taken from the first file, with protocol `1` representing terminal sessions and protocol `2` representing desktop or KVM sessions.
- Unknown recording states intentionally map to `none`, preventing an unrecognized server state from appearing playable.
- `ACTIVE` sessions become `live: true`.
- A session is marked kept when its recording state is `KEPT` or any file has `HELD` status.
- Technician avatar URLs are converted to full image URLs.
- The first recording file supplies the default `recordingId`.

A kept wire state maps to the application state `ready`; the separate `kept` flag and `keep` object preserve retention information without preventing playback.

### Recording State Mapping

| Server state | Application state | Meaning |
| --- | --- | --- |
| `NONE` | `none` | No playable recording is available. |
| `PROCESSING` | `processing` | Recording work is still in progress. |
| `READY` | `ready` | Recording is available for playback. |
| `KEPT` | `ready` | Recording is playable and protected from automatic deletion. |
| `FAILED` | `failed` | Recording processing failed. |
| `EXPIRED` | `expired` | Recording passed retention expiry. |
| `DELETED` | `deleted` | Recording was deleted. |
| Unknown | `none` | Conservative fallback for forward compatibility. |

### Retention Hold Mapping

The server and core UI use different names for the legal/compliance reason. The adapter translates in both directions:

| Server reason | UI reason |
| --- | --- |
| `CLIENT_DISPUTE` | `CLIENT_DISPUTE` |
| `INTERNAL_REVIEW` | `INTERNAL_REVIEW` |
| `LEGAL_COMPLIANCE` | `LEGAL_OR_COMPLIANCE` |
| `OTHER` | `OTHER` |

Unknown server reasons are represented as `OTHER`, preserving the fact that the recording is held while avoiding an invalid UI value. A hold contains the holder’s display name, ISO timestamps, an optional note, and release-expiry information.

### Customer and Device Metadata

The session’s organization is not always the best source for the customer logo. `customerLogoUrl` first reads the device customer fragment and uses that image only when its organization ID still matches the session organization ID. Otherwise, it falls back to the session organization’s logo URL.

This guards against a device having moved between customers after a session was recorded. The detail and live results also perform a separate device lookup to obtain the hostname.

## Read Flows

### Listing a Device’s History

`list` reads up to ten pages of up to 100 sessions each. Every page uses `network-only` fetching so the device tab sees current session and retention state rather than relying on stale Relay data.

The method stops when the connection has no next page or no end cursor. It then calls `uniqueSessions` because a session that was active during an earlier page can appear again after it ends. The returned rows are therefore normalized and deduplicated before reaching the UI.

```mermaid
flowchart TD
    Start["Start list(deviceId)"] --> Request["Request up to 100 sessions"]
    Request --> HasConnection{{"Connection returned?"}}
    HasConnection -->|"No"| Finish["Return normalized rows"]
    HasConnection -->|"Yes"| Normalize["Normalize every session row"]
    Normalize --> MorePages{{"Has next page and cursor?"}}
    MorePages -->|"Yes"| Limit{{"Ten pages reached?"}}
    Limit -->|"No"| Request
    Limit -->|"Yes"| Deduplicate["Deduplicate sessions"]
    MorePages -->|"No"| Deduplicate
    Deduplicate --> Finish
```

### Loading Recording Details

`get` performs the following work:

1. Fetch the recording and its owning session by recording ID.
2. Convert known not-found Relay error codes into `RecordingNotFoundError`.
3. Reject a response without `remoteSessionRecording` as not found.
4. Read the inline session fragment.
5. Fetch device metadata and transcript history concurrently.
6. Normalize the session and replace the default recording ID with the file used to open the page.
7. Convert every session file into a `RecordingSegment`, preserving oldest-first ordering.
8. Return the hostname, organization card, segments, and transcript messages.

Transcript failure is deliberately non-fatal. If the session has no dialog or chat history cannot be read, `chat` is returned as an empty array while the recording page remains usable.

### Loading a Live Session

`live` fetches the current session with `network-only` policy and converts known missing-session responses into `SessionNotFoundError`. It reads the device hostname and customer metadata, then returns:

- The normalized recording summary.
- `notRecorded`, derived from the presence of `recordingSuppressed`.
- `dialogId`, which the live page uses to follow chat separately.

The method does not fetch historical transcript messages. This avoids competing with the live chat subscription or first-page loader.

## Download Flow

A `RecordingSegment` can be unavailable while its file is still being stored. `downloadSegment` rejects such a segment when `downloadUrl` is absent and converts all fetch, CORS, network, and non-success responses into `RecordingUnavailableError`.

The URL determines authentication:

- **Absolute HTTP(S) URL** — treated as a signed storage URL and fetched with credentials omitted.
- **Gateway path** — joined to the tenant host. Bearer mode uses an `Authorization` header and omits cookies; cookie mode uses `same-origin` credentials.

The service does not add the OpenFrame client header to the file request. The gateway redirect and storage CORS behavior require the file fetch to remain a simple request, and the response body is returned as an `ArrayBuffer`.

```mermaid
sequenceDiagram
    participant Player
    participant Service as SessionRecordingsApiService
    participant Gateway as Tenant Gateway
    participant Storage as Signed Storage
    Player->>Service: downloadSegment(segment)
    alt Absolute signed URL
        Service->>Storage: GET without credentials
        Storage-->>Service: Recording bytes
    else Gateway path
        Service->>Gateway: GET with bearer or same-origin credentials
        Gateway-->>Storage: Redirect to signed object
        Storage-->>Service: Recording bytes
    end
    Service-->>Player: ArrayBuffer or RecordingUnavailableError
```

## Mutation and Cache Behavior

### Delete

`delete` commits `deleteRemoteSession`. The service checks the first returned user error and throws its message when the server refuses the operation.

After a successful delete, `forgetSession` scans the Relay source for `RemoteSession` records matching the session ID and invalidates each matching record. This is necessary because a session may still be held by a tenant-wide list even after the recording page is deleted. Invalidating those records forces queries that own them to refresh before rendering stale data.

Deletion is irreversible at this service boundary. The server may refuse deletion when the session is active, processing, kept, or otherwise unavailable.

### Keep

`keep` accepts a `KeepRecordingSelection` from the core UI, maps its reason to the server’s `RecordingHoldReason`, and sends the session ID, reason, and description as `KeepRecordingInput`. A server user error is surfaced as an ordinary error with the server message.

The operation protects every file belonging to the ended session, not only the file currently selected by the player.

### Release

`release` commits `releaseRecording` for the session. A successful release allows the files to become eligible for expiry again, subject to the server’s grace-period rules. Refusals are surfaced using the first mutation user error.

## Storage Accounting

`storage` fetches `recordingStorage` with a network-only query and converts all byte counters to numbers:

- `usedBytes` — total currently used recording storage.
- `limitBytes` — tenant recording capacity.
- `keptBytes` — storage used by kept recordings.
- `keptLimitBytes` — allowance for kept recordings.
- `full` — whether recording storage is full.

A missing `recordingStorage` payload is treated as an unavailable service and raises an error rather than returning misleading zero values.

## Error Semantics

| Situation | Error or result |
| --- | --- |
| Recording ID is unknown, deleted, or expired | `RecordingNotFoundError` from `get`. |
| Session ID is unknown or deleted | `SessionNotFoundError` from `live`. |
| Segment URL is absent | `RecordingUnavailableError`. |
| File fetch fails, including CORS or network failure | `RecordingUnavailableError`. |
| Mutation is refused | Error containing the first server user-error message. |
| Transcript lookup fails | Successful detail result with `chat: []`. |
| Device lookup fails | Successful result with missing hostname and fallback organization data. |
| Storage payload is absent | Error indicating recording storage is unavailable. |

The adapter intentionally normalizes some infrastructure failures into domain-level states so pages can present one consistent unavailable/not-found experience.

## Operational Constraints

- List pagination is capped at 10 pages, with 100 sessions per page.
- Client-side deduplication is required because session state can change while pagination is in progress.
- Unknown recording states are not playable by default.
- The first file is the default recording target, while detail playback can join all session segments into one timeline.
- A missing transcript must not block recording playback.
- A device’s current customer identity must be checked before using its logo for historical session metadata.
- Relay invalidation after deletion is required to prevent stale tenant-wide rows.
- File downloads must preserve the authentication and CORS behavior associated with signed storage redirects.

## Extension Guidance

When adding a server recording state, retention reason, or recording-file status:

1. Update the wire-to-domain mapping deliberately.
2. Decide whether an unknown value should remain conservative or be surfaced explicitly.
3. Preserve the `RecordingSummary` invariants, especially `recordingId`, `recordingState`, `kept`, and `expiresAt`.
4. Keep detail and live loading behavior separate when the data has different freshness or streaming requirements.
5. Add user-error handling for every new mutation.
6. Recheck Relay cache behavior when introducing operations that remove or mutate sessions.

The central design principle is that this service owns transport translation and lifecycle policy, while pages consume the stable session-recording model and domain errors.