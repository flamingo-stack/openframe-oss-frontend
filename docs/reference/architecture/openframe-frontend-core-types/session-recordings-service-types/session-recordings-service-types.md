# Session Recordings Service Types

The Session Recordings Service Types module defines the application-facing contract for remote-session recordings. It separates recording workflows from the GraphQL and storage implementation, giving recording pages and device views a stable service interface for listing, inspecting, playing, retaining, deleting, and monitoring recordings.

The module is centered on `ISessionRecordingsService`. Its implementation is `SessionRecordingsApiService`, which translates Relay/GraphQL responses into the recording domain types and converts selected backend failures into page-specific errors.

Source: [`session-recordings-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/session-recordings-service.ts)

## Module Scope

The contract covers two related resources:

- **Recorded sessions**: completed or processing remote sessions shown in device recording lists and the recording player.
- **Live sessions**: active remote sessions, including whether recording was suppressed and the dialog used for live chat updates.

It also defines the operational boundaries around recording storage:

- A segment may not have a download URL while it is still being stored.
- A live session cannot be deleted.
- A kept session is protected from retention and cannot be deleted until its Keep is released.
- A tenant can reach its recording storage limit, preventing new recordings or affecting recording availability.

```mermaid
flowchart LR
    DeviceView["Device recording view"] --> Service["ISessionRecordingsService"]
    Player["Recording player"] --> Service
    LivePage["Live session page"] --> Service
    Service --> List["list"]
    Service --> Detail["get"]
    Service --> Live["live"]
    Service --> Files["downloadSegment"]
    Service --> Retention["keep / release"]
    Service --> Delete["delete"]
    Service --> Storage["storage"]
    Service -.-> Api["SessionRecordingsApiService"]
    Api --> Backend["Relay and GraphQL backend"]
    Api --> Blob["Recording file storage"]
```

## Public Contract

`ISessionRecordingsService` exposes a deliberately small asynchronous API. Callers depend on domain values and operation-specific errors rather than GraphQL response shapes.

```typescript
interface ISessionRecordingsService {
  readonly canDelete: boolean;
  list(deviceId: string): Promise<RecordingSummary[]>;
  get(recordingId: string): Promise<RecordingDetail>;
  live(sessionId: string): Promise<LiveSessionDetail>;
  downloadSegment(segment: RecordingSegment): Promise<ArrayBuffer>;
  delete(sessionId: string): Promise<void>;
  keep(sessionId: string, selection: KeepRecordingSelection): Promise<void>;
  release(sessionId: string): Promise<void>;
  storage(): Promise<RecordingStorage>;
}
```

The `KeepRecordingSelection` input is supplied by the shared OpenFrame frontend core package. This module passes its reason and description to the API implementation without owning the selection UI or its validation rules.

### Capability Flag

`canDelete` is a read-only capability exposed by the service. The current API implementation sets it to `true`, while the individual session state still determines whether a particular session can be deleted. Consumers should check both the capability and the row state before presenting a destructive action.

## Domain Types

The service operates on recording types from the session-recording domain model.

### RecordingSummary

`RecordingSummary` is the list-row and common-detail shape. It contains identity, timing, playback, retention, and technician information:

| Field | Meaning |
| --- | --- |
| `id` | Remote-session identifier. |
| `deviceId` | Device associated with the session. |
| `startedAt` | ISO timestamp for session start. |
| `durationMs` | Duration in milliseconds; `null` while the session is live or processing. |
| `sizeBytes` | Total stored size; `null` until a file is stored. |
| `protocol` | `1` for terminal or `2` for desktop/KVM. |
| `recordingState` | Backend recording lifecycle state. |
| `live` | Whether the session is still running. |
| `kept` | Whether at least one Keep protects the session files. |
| `keep` | Keep metadata, or `null` when no Keep exists. |
| `expiresAt` | ISO expiration timestamp for the earliest playable file, or `null`. |
| `recordingId` | Initial playable recording identifier, or `null` if nothing is playable. |
| `employee` | Technician who ran the session. |
| `technicianId` | Technician user identifier. |

The list is intended to be newest first. A session can appear more than once while pagination crosses a live-to-ended transition, so the API implementation de-duplicates by session identifier before returning the result.

### RecordingDetail

`RecordingDetail` extends `RecordingSummary` with player and context data:

- `hostname` is optional because the device lookup may still be unresolved or the device may have been removed.
- `organization` contains a display name and optional organization identifier and logo URL. The identifier is absent when the session cannot be linked to an organization page.
- `segments` contains every recording file in oldest-first order. The player joins these files into one timeline.
- `chat` contains the recorded session transcript or chat messages.

```mermaid
flowchart TD
    Summary["RecordingSummary"] --> Detail["RecordingDetail"]
    Detail --> Device["Optional hostname and organization"]
    Detail --> Segments["Ordered RecordingSegment list"]
    Detail --> Chat["Recorded chat messages"]
    Segments --> Timeline["Single player timeline"]
```

### LiveSessionDetail

`LiveSessionDetail` extends `RecordingSummary` for the active-session page:

- `hostname` and `organization` provide device and tenant context.
- `notRecorded` indicates that the session started without a recording even though policy requested one, normally because recording storage was full.
- `dialogId` identifies the live chat dialog, or is `null` when the backend did not provision one.

The live-session operation intentionally does not load the chat transcript. The live page follows the dialog separately so that new messages can arrive while the session is running.

### RecordingSegment

A `RecordingSegment` represents one `.mcrec` file:

| Field | Meaning |
| --- | --- |
| `id` | Recording-file identifier. |
| `downloadUrl` | URL for the raw bytes; absent while storage is incomplete. |
| `sizeBytes` | File size, or `null` when the backend has not reported it. |

The service returns raw bytes as an `ArrayBuffer`; decoding and joining segments belong to the recording player.

### RecordingStorage

`RecordingStorage` provides tenant-level quota information for storage banners and retention controls:

| Field | Meaning |
| --- | --- |
| `usedBytes` | Bytes currently used by recordings. |
| `limitBytes` | Total recording capacity. |
| `keptBytes` | Bytes consumed by kept recordings. |
| `keptLimitBytes` | Maximum allowance for kept recordings. |
| `full` | Whether recording storage is full. |

## Error Semantics

The module defines three typed errors so pages can distinguish an expected not-found state from an unavailable file or an unexpected backend failure.

### RecordingUnavailableError

`downloadSegment` throws `RecordingUnavailableError` when:

- the segment has no download URL yet; or
- fetching the file fails, including network and CORS failures.

The recording player uses this error to render its “Session recording unavailable” state. The implementation normalizes different low-level fetch failures into this single error so the UI does not need to understand storage or browser transport details.

### RecordingNotFoundError

`get` throws `RecordingNotFoundError` when the requested recording is unknown, its session was deleted, or the recording/file has expired or been deleted. The recording page treats this as a not-found response rather than a generic load failure.

### SessionNotFoundError

`live` throws `SessionNotFoundError` when the requested live session is unknown, deleted, or not visible to the caller. The live-session page renders its not-found state for this error.

Other failures are allowed to propagate. Mutation refusal messages, storage-query failures, and unexpected transport failures therefore remain available to the caller for generic error handling or notifications.

## Operation Behavior

### Listing Sessions

`list(deviceId)` returns the device’s recording summaries in newest-first order. The API implementation requests pages from the backend using a cursor, stops when there is no next page, and removes duplicate sessions caused by a session changing state during pagination.

```mermaid
sequenceDiagram
    participant View as Device View
    participant Service as Recording Service
    participant Api as GraphQL API
    View->>Service: list(deviceId)
    Service->>Api: Fetch first page
    Api-->>Service: Session edges and pageInfo
    Service->>Api: Fetch next cursor while available
    Api-->>Service: Additional session edges
    Service->>Service: Map wire rows and remove duplicates
    Service-->>View: RecordingSummary[]
```

### Loading a Recording

`get(recordingId)` fetches the selected recording and its parent session, then enriches the response with the device hostname, organization context, transcript, and ordered segments. The returned `recordingId` is the file that opened the page, not necessarily the only file in the session; all segments remain available for continuous playback.

### Loading a Live Session

`live(sessionId)` loads one active session and device context. It sets `notRecorded` from the backend’s recording-suppression signal and returns the dialog identifier for a separate live-chat subscription or query path.

### Downloading a Segment

`downloadSegment(segment)` requires `segment.downloadUrl`. It fetches the raw recording bytes and returns an `ArrayBuffer`. A missing URL is treated the same as a failed request because both mean that the player cannot obtain playable bytes at that time.

### Deleting a Session

`delete(sessionId)` deletes an ended session and its files. The operation is irreversible and removes the session from subsequent lists. The server may refuse deletion when the session is active, processing, kept, or unavailable in storage. After a successful mutation, the local session reference is forgotten.

### Keeping and Releasing a Recording

`keep(sessionId, selection)` protects every file in an ended session from automatic retention deletion. The selection carries a reason and description, which the API maps to the backend’s Keep representation. The server can refuse the operation when the kept-recording allowance is full or another policy constraint applies.

`release(sessionId)` removes the Keep. Files become eligible for expiration again, but not earlier than the applicable grace period measured from release. Server refusals propagate to the caller.

### Reading Storage Usage

`storage()` returns numeric quota values and the full-storage flag. The implementation converts backend numeric values to JavaScript numbers and throws if the storage object is absent from the response.

## State and Action Rules

The following state model summarizes the constraints encoded by the contract and its implementation.

```mermaid
stateDiagram-v2
    [*] --> Live
    Live --> Processing: session ends
    Live --> Unrecorded: storage full at start
    Processing --> Playable: file stored
    Processing --> Unavailable: file missing or expired
    Playable --> Kept: keep succeeds
    Playable --> Deleted: delete succeeds
    Kept --> Playable: release succeeds
    Kept --> Deleted: not allowed while kept
    Live --> Deleted: delete refused
    Processing --> Deleted: delete refused while processing
```

Important implications for consumers:

- `durationMs` and `sizeBytes` can remain `null`; null is a lifecycle signal, not necessarily malformed data.
- `recordingId` can be `null` even when the session exists.
- `downloadUrl` can be absent even when a segment record exists.
- `live` and `kept` are authoritative action guards for delete and retention controls.
- `notRecorded` describes a valid live-session outcome and should not be presented as a transport error.

## Integration Boundary

The module sits between device-facing UI and the backend adapter:

1. A device or recording page calls `ISessionRecordingsService`.
2. `SessionRecordingsApiService` performs network-only Relay queries or mutations.
3. Wire records are normalized into `RecordingSummary`, `RecordingDetail`, `LiveSessionDetail`, `RecordingSegment`, and `RecordingStorage`.
4. Typed errors map expected backend conditions to page-specific states.
5. The caller owns rendering, playback assembly, live chat following, confirmation dialogs, and notifications.

```mermaid
flowchart TD
    Caller["Recording or live-session page"] --> Contract["ISessionRecordingsService"]
    Contract --> Adapter["SessionRecordingsApiService"]
    Adapter --> Queries["Network-only GraphQL queries"]
    Adapter --> Mutations["GraphQL retention and delete mutations"]
    Adapter --> Files["Raw recording fetch"]
    Queries --> Mapper["Wire-to-domain mapping"]
    Mutations --> Errors["Server refusal or typed error"]
    Files --> Errors
    Mapper --> Domain["Stable recording types"]
    Domain --> Caller
    Errors --> Caller
```

## Maintenance Guidance

When changing this contract:

- Preserve the distinction between recording-not-found, session-not-found, and unavailable-file states.
- Keep nullable lifecycle fields nullable; consumers use them to distinguish processing and incomplete storage.
- Update both the domain type and the API adapter when backend fields change.
- Keep file ordering explicit: detail segments are oldest first so the player can construct a chronological timeline.
- Treat retention and deletion as server-authorized operations; client-side flags are for presentation and early action gating, not authorization.
- Keep live chat loading separate from `live()` so the live page can follow new dialog messages without repeatedly reloading session metadata.
