# Session Recording Types

The Session Recording Types module defines the TypeScript read models used by the device remote-session experience. It describes recording rows, recording details, live-session metadata, chat messages, recording segments, retention keeps, and tenant storage capacity.

The models are intentionally presentation-oriented. They represent the data returned by the remote-session and session-recording services so the Remote Sessions tab, recording page, live-session page, and recording player can render a consistent view of a session without duplicating service response shapes.

Source: [session-recording.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/types/session-recording.ts)

## Module Role

Session Recording Types sits in the device domain and acts as a contract boundary between remote-session services and UI consumers.

```mermaid
flowchart LR
    RemoteSessionApi["Remote Session Services"] --> ReadModels["Session Recording Types"]
    ReadModels --> SessionsTab["Remote Sessions Tab"]
    ReadModels --> RecordingPage["Recording Page"]
    ReadModels --> LivePage["Live Session Page"]
    ReadModels --> Player["Recording Player"]
    ReadModels --> RetentionUi["Retention And Storage UI"]
```

The module does not fetch data, transform responses, manage playback, or enforce retention. It supplies strongly typed structures for those layers to consume.

## Architecture Overview

The module is centered on `RecordingSummary`, which is the compact model for a remote-session row. `RecordingDetail` extends that summary with device, organization, segment, and chat information. `LiveSessionDetail` extends the same summary for a session that is currently being followed.

```mermaid
classDiagram
    class RecordingEmployee {
        +string name
        +string role
        +string avatarUrl
    }
    class RecordingKeep {
        +string keptBy
        +string keptAt
        +RemoteSessionKeepReason reason
        +string note
        +string dueAt
        +string expiresAtOnRelease
    }
    class RecordingSummary {
        +string id
        +string deviceId
        +string startedAt
        +number durationMs
        +number sizeBytes
        +1|2 protocol
        +RecordingState recordingState
        +boolean live
        +boolean kept
        +RecordingKeep keep
        +string expiresAt
        +string recordingId
        +RecordingEmployee employee
        +string technicianId
    }
    class RecordingSegment {
        +string id
        +string downloadUrl
        +number sizeBytes
    }
    class RecordingChatMessage {
        +string id
        +string author
        +boolean fromTechnician
        +string sentAt
        +string body
    }
    class RecordingDetail {
        +string hostname
        +Organization organization
        +RecordingSegment[] segments
        +RecordingChatMessage[] chat
    }
    class LiveSessionDetail {
        +string hostname
        +Organization organization
        +boolean notRecorded
        +string dialogId
    }
    class RecordingStorage {
        +number usedBytes
        +number limitBytes
        +number keptBytes
        +number keptLimitBytes
        +boolean full
    }
    RecordingSummary <|-- RecordingDetail
    RecordingSummary <|-- LiveSessionDetail
    RecordingSummary --> RecordingEmployee
    RecordingSummary --> RecordingKeep
    RecordingDetail --> RecordingSegment
    RecordingDetail --> RecordingChatMessage
```

## Core Data Model

### Recording State

`RecordingState` is the server-derived lifecycle classification for a session recording:

- `none`: Recording was disabled or the session started without recording.
- `processing`: Recording is still being produced, or the session ended less than 30 minutes ago and no playable file exists yet.
- `ready`: At least one playable recording file exists.
- `failed`: No recording file became available 30 minutes after the session ended.
- `expired`: The recording was removed by retention.
- `deleted`: A technician removed the recording.

The state is separate from `live`. A live session may be recording, processing, or not recorded, while a completed session may have a ready, failed, expired, or deleted recording state.

### Recording Employee

`RecordingEmployee` identifies the technician associated with the remote session:

- `name` is required for row and detail presentation.
- `role` is optional supplemental identity information.
- `avatarUrl` is optional and allows the UI to render an avatar when one is available.

`RecordingSummary.technicianId` carries the technician's user identifier. The display object and identifier serve different purposes: `employee` supports presentation, while `technicianId` supports navigation back to the technician's own running session.

### Recording Keep

`RecordingKeep` describes a retention exception applied to one or more files in a session:

- `keptBy` identifies who placed the keep.
- `keptAt` records when it was placed.
- `reason` uses the shared `RemoteSessionKeepReason` type from the frontend core component library.
- `note` contains the explanation for an `Other` reason and is otherwise nullable.
- `dueAt` is the scheduled expiration timestamp, or `null` when the keep has no expiration.
- `expiresAtOnRelease` predicts the expiration timestamp if the keep is released immediately. It accounts for the existing due date and any applicable grace period.

The nullable timestamps are meaningful states rather than missing data. A `null` value indicates that the corresponding retention boundary does not exist.

### Recording Summary

`RecordingSummary` is the row-level contract for the Remote Sessions tab:

| Field | Meaning |
| --- | --- |
| `id` | Remote-session identifier. |
| `deviceId` | Device associated with the session. |
| `startedAt` | ISO timestamp at which the session started. |
| `durationMs` | Duration in milliseconds, or `null` while the session is live or processing. |
| `sizeBytes` | Combined size of all session files, or `null` before a file is stored. |
| `protocol` | `1` for terminal sessions and `2` for desktop or KVM sessions. |
| `recordingState` | Recording lifecycle state. |
| `live` | Whether the remote session is still running. |
| `kept` | Whether at least one session file is exempt from retention and deletion. |
| `keep` | The active keep details, or `null` when the session is not kept. |
| `expiresAt` | Expiration of the earliest playable file, or `null` when no playable file expires. |
| `recordingId` | Identifier of the first playable file, or `null` when there is nothing to play. |
| `employee` | Technician display information. |
| `technicianId` | Technician user identifier. |

The distinction between `recordingId` and `segments` is important. A summary only needs a single entry point for opening the recording page, while a detail model exposes every file needed to construct a continuous playback timeline.

## Detailed And Live Views

### Recording Detail

`RecordingDetail` extends `RecordingSummary` for the recording page. It adds:

- `hostname`, which is optional while the device lookup is pending or when the device no longer exists.
- `organization`, containing a required organization name and optional organization identifier and logo URL. The identifier may be absent when the session cannot be linked to a customer page.
- `segments`, an oldest-first list of `.mcrec` files. The player can join these files into one timeline.
- `chat`, the recorded remote-session dialog in chronological service order.

Each `RecordingSegment` contains an `id`, an optional `downloadUrl`, and nullable `sizeBytes`. The URL is absent while the file is still being stored, so consumers must not treat a segment as playable solely because it exists.

Each `RecordingChatMessage` contains the message author, ISO send timestamp, body, and a `fromTechnician` flag. The flag distinguishes the technician side of the conversation from the end-user side without requiring consumers to infer direction from the author name.

### Live Session Detail

`LiveSessionDetail` extends `RecordingSummary` for a page that follows an active session. It adds:

- `hostname` and `organization`, using the same lookup and linkage semantics as `RecordingDetail`.
- `notRecorded`, which is `true` when recording was requested by policy but could not start because recording storage was full.
- `dialogId`, which identifies the live chat dialog or is `null` when the backend provisioned no dialog.

`notRecorded` explains an important edge case that `recordingState` alone cannot fully express: the session may be live and intentionally requested for recording, yet have no recording because the storage pool was already full.

## Storage And Retention

`RecordingStorage` models tenant-level recording capacity:

- `usedBytes` is total storage currently used by recordings that count toward the pool.
- `limitBytes` is the total available pool capacity.
- `keptBytes` is storage occupied by kept recordings.
- `keptLimitBytes` is the capacity boundary for kept recordings.
- `full` indicates that the pool of recordings not protected by a keep is exhausted.

The `full` flag is the operational value used by the live-session model. When it is true, a policy can request recording while `LiveSessionDetail.notRecorded` reports that the session was started without recording because the pool had no available space.

```mermaid
flowchart TD
    Storage["Recording Storage"] --> Capacity["Compare Used Bytes With Limit"]
    Capacity --> FullCheck{{"Pool Full?"}}
    FullCheck -->|"No"| StartRecording["Start Recording"]
    FullCheck -->|"Yes"| StartWithoutRecording["Start Session Without Recording"]
    StartRecording --> LiveDetail["Live Session Detail"]
    StartWithoutRecording --> NotRecorded["Set Not Recorded"]
    NotRecorded --> LiveDetail
    LiveDetail --> EndSession["Session Ends"]
    EndSession --> Processing["Processing State"]
    Processing --> Ready["Playable Recording"]
    Processing --> Failed["Failed After Retention Window"]
```

Keep-related fields must be interpreted together. `kept` indicates the session has a protected file, `keep` explains the protection, and `expiresAt` still describes the earliest playable file's expiration when one exists. Releasing a keep is represented by the predicted `expiresAtOnRelease`, not by mutating the summary's current expiration in this module.

## Recording And Playback Flow

The normal detail flow starts with a compact session row and expands into a multi-file recording view.

```mermaid
sequenceDiagram
    participant Tab as Remote Sessions Tab
    participant Service as Session Recording Service
    participant Types as Session Recording Types
    participant Page as Recording Page
    participant Player as Recording Player
    Tab->>Service: Request session summaries
    Service-->>Tab: RecordingSummary rows
    Tab->>Page: Open recordingId
    Page->>Service: Request recording details
    Service-->>Types: Session detail payload
    Types-->>Page: RecordingDetail
    Page->>Player: Provide segments in oldest-first order
    Player->>Player: Join available segment files into one timeline
    Page->>Page: Render chat and retention metadata
```

The type module is not a runtime adapter in this flow. `SessionRecordingsApiService` and the corresponding session-recordings service are responsible for transport and behavior; these interfaces describe the values that the UI and player consume.

## Live Session Interaction

A live-session page uses the same summary fields as the tab and adds live-specific metadata. This keeps list and detail views aligned while allowing live updates to carry chat and recording availability information.

```mermaid
flowchart LR
    LiveSession["Live Remote Session"] --> LiveModel["LiveSessionDetail"]
    LiveModel --> Status["Live And Recording Status"]
    LiveModel --> Device["Hostname And Organization"]
    LiveModel --> Dialog["Live Dialog Identifier"]
    Status --> Banner["Recording Or Storage Banner"]
    Dialog --> Chat["Follow Session Chat"]
    LiveModel --> Summary["Recording Summary Fields"]
    Summary --> Row["Remote Sessions Row"]
```

Consumers should treat `dialogId: null` as a valid no-dialog state and should treat an absent `hostname` as an unresolved lookup rather than as an empty hostname. The same rule applies to the optional organization identifier and logo.

## Nullability And Partial Data

The models encode expected asynchronous and lifecycle states explicitly:

- `durationMs` can be `null` during a live session or while recording processing is incomplete.
- `sizeBytes` can be `null` before a recording file is stored.
- `keep` can be `null` when no keep exists.
- `dueAt` and `expiresAtOnRelease` can be `null` for non-expiring keeps.
- `expiresAt` can be `null` when no playable recording remains or no playable file expires.
- `recordingId` can be `null` when the page has no playable entry point.
- `downloadUrl` can be absent while a segment is still being persisted.
- `hostname` can be absent while device lookup is pending or after device removal.
- `organization.id` can be absent when customer linkage is unavailable.
- `dialogId` can be `null` when no live dialog was provisioned.

These cases should be rendered as loading, unavailable, or not-applicable states according to the consuming feature. They should not be replaced with fabricated defaults that imply a completed lookup or a playable file.

## Dependency Boundary

The module has one explicit type dependency: `RemoteSessionKeepReason` is imported from `@flamingo-stack/openframe-frontend-core/components/features`. That shared type standardizes keep reasons across the frontend while this module owns the recording-specific keep payload and lifecycle models.

```mermaid
flowchart LR
    CoreFeatures["Frontend Core Components Features"] --> KeepReason["RemoteSessionKeepReason"]
    KeepReason --> RecordingKeep["RecordingKeep"]
    RecordingKeep --> RecordingSummary["RecordingSummary"]
    RecordingSummary --> RecordingDetail["RecordingDetail"]
    RecordingSummary --> LiveSessionDetail["LiveSessionDetail"]
```

The module is part of the application source rather than the shared frontend-core library. Its types are specific to device remote sessions and should remain close to the device feature unless the same contract becomes a stable cross-application API.

## Consumer Guidance

When implementing a consumer:

1. Use `RecordingSummary` for list rows and lightweight session selectors.
2. Use `recordingId` as the summary-level navigation target only when it is non-null.
3. Use `RecordingDetail.segments` for playback and preserve the oldest-first order.
4. Check `downloadUrl` before offering a segment to a player or download action.
5. Check both `live` and `recordingState`; neither field replaces the other.
6. Render `notRecorded` for the storage-full case instead of treating it as a generic recording failure.
7. Use `kept` and `keep` together to explain deletion and retention behavior.
8. Handle nullable timestamps and lookup fields without inventing values.
9. Use `fromTechnician` to label chat direction rather than inferring it from `author`.
10. Keep service operations outside this module; these interfaces are data contracts, not commands or state managers.

## Summary

Session Recording Types provides a small, cohesive vocabulary for remote-session recording experiences. `RecordingSummary` supplies the shared row contract, `RecordingDetail` adds playback and recorded chat data, `LiveSessionDetail` adds active-session behavior, and `RecordingStorage` explains the capacity condition that can prevent recording. Together, the models make recording lifecycle, retention, playback readiness, and partial lookup states explicit for the device UI.