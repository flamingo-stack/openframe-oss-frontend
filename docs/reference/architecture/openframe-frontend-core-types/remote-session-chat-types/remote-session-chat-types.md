# Remote Session Chat Types

The Remote Session Chat Types module defines the shared TypeScript contracts and adapters for chat exchanged during a remote screen session. It keeps the session-facing representation stable while translating each message into the shape required by the desktop chat panel and the read-only recording or live-session transcript.

The module is intentionally small and boundary-focused. It does not open a connection, persist messages, render a chat panel, or implement the remote-session transport. Instead, it provides the common message model, technician typing metadata, the fixed end-user display name, and conversion functions used by those layers.

Source: [`remote-session-chat.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/types/remote-session-chat.ts)

## Module Responsibilities

The Remote Session Chat Types module has four responsibilities:

1. Define the two allowed chat authors: `technician` and `user`.
2. Describe a session chat message with identity, author, display name, timestamp, and body.
3. Adapt a session message to the library desktop-chat contract.
4. Adapt a session message to the recording and live-session transcript contract.

It also defines the optional technician avatar metadata used by technician-side rows and centralizes the end-user label as `REMOTE_SESSION_END_USER_NAME`.

## Position in the Remote Session Architecture

A remote session has two chat views with different presentation needs. The technician interacts with the desktop chat panel, while the recording and live-session pages show a transcript-oriented view. Both views can consume the same `RemoteSessionChatMessage` value after the appropriate conversion.

```mermaid
flowchart LR
    SessionSource["Remote Session Chat Source"] --> SessionMessage["RemoteSessionChatMessage"]
    SessionMessage --> DesktopAdapter["toDesktopChatMessage()"]
    SessionMessage --> RecordingAdapter["toRecordingChatMessage()"]
    DesktopAdapter --> DesktopPanel["Remote Desktop Chat Panel"]
    RecordingAdapter --> Transcript["Recording And Live Session Transcript"]
    TechnicianInfo["RemoteSessionChatTechnician"] --> DesktopPanel
    EndUserName["REMOTE_SESSION_END_USER_NAME"] --> SessionSource
```

The source code comments describe two runtime modes:

- In the normal flow, the technician and end user communicate through the same backend-provisioned `DIRECT`-mode dialog.
- In the mock approval flow, there is no dialog and an in-memory stand-in supplies the conversation.

Those transport details belong to the session services. This module only defines the values exchanged at the type boundary.

## Core Types

### Remote Session Chat Author

`RemoteSessionChatAuthor` is a string-literal union with exactly two values:

- `technician` identifies the technician side of the remote session.
- `user` identifies the end user side.

Using a closed union allows consumers to render author-specific behavior without accepting arbitrary role strings.

### Remote Session Chat Message

`RemoteSessionChatMessage` is the canonical session-level message shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable message identifier. |
| `author` | `RemoteSessionChatAuthor` | Whether the message came from the technician or end user. |
| `authorName` | `string` | Display name of the author. The end-user design uses `User`. |
| `sentAt` | `string` | Message timestamp represented as an ISO timestamp. |
| `body` | `string` | Message text. |

The type deliberately keeps `sentAt` as a string at the session boundary. This preserves the serialized form used by service and transcript data. The desktop adapter converts it to a JavaScript `Date` only when the downstream panel requires one.

### Remote Session Chat Technician

`RemoteSessionChatTechnician` contains technician identity data used by technician-side chat rows:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | Technician display name. |
| `avatarUrl` | `string` | Optional avatar URL. |

The type does not model an end-user profile. The module documents that the end-user wire representation has no profile and is displayed using the plain `User` label.

### Remote Session End-User Name

`REMOTE_SESSION_END_USER_NAME` is the shared constant whose value is `User`. Consumers should use this constant rather than repeating the display label when constructing or presenting end-user session data.

## Message Conversion Boundaries

The same session message is projected into two downstream contracts. The adapters copy the identifier and message content, while renaming fields and applying the representation required by each consumer.

```mermaid
flowchart TD
    Canonical["RemoteSessionChatMessage"] --> Desktop["Desktop Chat Contract"]
    Canonical --> Recording["Recording Chat Contract"]
    Canonical --> SharedId["id remains unchanged"]
    Canonical --> SharedBody["body remains message text"]
    Canonical --> DesktopName["authorName becomes name"]
    Canonical --> DesktopText["body becomes text"]
    Canonical --> DesktopTime["sentAt becomes Date at"]
    Canonical --> RecordingAuthor["authorName becomes author"]
    Canonical --> RecordingFlag["author becomes fromTechnician"]
    Canonical --> RecordingTime["sentAt remains sentAt"]
```

### Desktop Chat Conversion

`toDesktopChatMessage` maps a `RemoteSessionChatMessage` to the `RemoteSessionChatMessage` contract consumed by the library's `RemoteDesktopChatPanel`.

The mapping is:

| Session field | Desktop field | Conversion |
| --- | --- | --- |
| `id` | `id` | Copied unchanged. |
| `author` | `author` | Copied unchanged. |
| `authorName` | `name` | Renamed. |
| `body` | `text` | Renamed. |
| `sentAt` | `at` | Parsed with `new Date()`. |

The adapter is a presentation-boundary function. It does not validate the timestamp, alter the body, or infer the author. Consequently, callers should provide an ISO timestamp as documented by the source type.

### Recording Chat Conversion

`toRecordingChatMessage` maps the canonical message to the `RecordingChatMessage` contract used by the recording page and live-session page.

The mapping is:

| Session field | Recording field | Conversion |
| --- | --- | --- |
| `id` | `id` | Copied unchanged. |
| `authorName` | `author` | Renamed to the transcript author label. |
| `author` | `fromTechnician` | `true` only when `author` is `technician`. |
| `sentAt` | `sentAt` | Preserved as the original string. |
| `body` | `body` | Copied unchanged. |

Unlike the desktop adapter, this conversion does not construct a `Date`. Transcript consumers therefore retain the serialized timestamp representation.

## Data Flow During a Session

The following sequence describes the type-level path of a message. Network, dialog, and persistence operations are outside this module.

```mermaid
sequenceDiagram
    participant Source as Session Chat Source
    participant Types as Remote Session Chat Types
    participant Panel as Remote Desktop Chat Panel
    participant Transcript as Session Transcript
    Source->>Types: Provide RemoteSessionChatMessage
    Types->>Panel: Apply toDesktopChatMessage()
    Panel-->>Source: Render technician-side chat row
    Types->>Transcript: Apply toRecordingChatMessage()
    Transcript-->>Source: Render read-only transcript row
```

## Field And Representation Invariants

The adapters preserve several invariants that consumers can rely on:

- Message identity is not regenerated. Both adapters return the source `id`.
- Message content is not transformed. The source `body` is forwarded as the destination text or body.
- Author identity remains closed to the two supported values.
- A technician message is represented as `fromTechnician: true` in the transcript contract; a user message is represented as `false`.
- The desktop panel receives a `Date` created from `sentAt`.
- The transcript receives the original `sentAt` string.
- End-user display identity is standardized as `User` when the shared constant is used.
- Technician avatar data is optional, so a technician row must remain renderable without an avatar URL.

The source does not add runtime validation. Invalid date strings, empty message bodies, or arbitrary values received from an untyped boundary must be handled by the producing service or by a separate validation layer.

## Integration With Neighboring Features

The module sits at the intersection of several feature areas represented in the module tree:

- **Remote session services** provide or consume session chat data. The remote session chat API service and remote session chat service are the service boundaries associated with this feature.
- **Remote desktop UI** consumes the desktop-chat projection for technician interaction during a live remote session.
- **Session recordings and live-session views** consume the transcript projection for read-only history and current-session display.
- **Library chat components** define the downstream desktop message contract imported as `DesktopChatMessage` from the frontend-core components feature.
- **Session recording types** provide the `RecordingChatMessage` destination contract imported by the transcript adapter.

This page documents the contracts defined here only. Service transport, dialog lifecycle, recording storage, and UI rendering should remain documented with their respective feature modules rather than being duplicated in this type module.

## Usage Pattern

A service or view should construct one canonical message and convert it at the boundary where a consumer requires a different shape.

```typescript
const message: RemoteSessionChatMessage = {
  id: 'message-id',
  author: 'technician',
  authorName: technician.name,
  sentAt: new Date().toISOString(),
  body: 'I am checking the device now.',
};

const desktopMessage = toDesktopChatMessage(message);
const transcriptMessage = toRecordingChatMessage(message);
```

The example demonstrates the intended ownership of conversion: callers retain the canonical session shape, while the adapter supplies the destination-specific field names and timestamp representation.

## Testing Guidance

Tests for this module should focus on deterministic contract translation rather than transport behavior.

### Recommended Cases

- A technician message maps to `author: technician` and `fromTechnician: true`.
- A user message maps to `author: user` and `fromTechnician: false`.
- The source identifier and body are preserved by both adapters.
- `authorName` is mapped to `name` for the desktop contract.
- `authorName` is mapped to `author` for the recording contract.
- An ISO timestamp becomes a `Date` in the desktop projection.
- The original timestamp string is preserved in the recording projection.
- A technician without `avatarUrl` remains valid.
- `REMOTE_SESSION_END_USER_NAME` remains `User`.

Tests should also make the timestamp assumption explicit. Since `toDesktopChatMessage` delegates parsing to `new Date()`, malformed timestamp handling is not defined by this module and should not be inferred from the adapter.

## Maintenance Considerations

When changing this module, preserve the distinction between the canonical session contract and destination-specific contracts. In particular:

1. Add new author values only when every dependent service, panel, and transcript renderer supports them.
2. Keep serialized timestamps as strings in `RemoteSessionChatMessage` unless the service boundary itself changes.
3. Update both adapters when adding a message field that must be visible in both live and transcript views.
4. Avoid placing transport state, dialog identifiers, approval state, or persistence metadata here unless those values are part of the actual shared message contract.
5. Keep the end-user display convention centralized so live chat and transcripts do not drift.

## Summary

Remote Session Chat Types is the canonical type and adaptation boundary for chat associated with a remote screen session. `RemoteSessionChatMessage` represents the stable session-level value, `toDesktopChatMessage` prepares it for technician-side desktop chat, and `toRecordingChatMessage` prepares it for transcript views. `RemoteSessionChatTechnician` and `REMOTE_SESSION_END_USER_NAME` complete the identity metadata needed by the session chat experience without coupling this module to transport or UI implementation details.
