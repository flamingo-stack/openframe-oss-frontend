# Slack Types

The Slack Types module defines the TypeScript contracts used by the OpenFrame frontend to represent Slack community data, transport API responses, user interactions, messaging state, typing indicators, reactions, and message attachments. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the web application at runtime and compile time.

The definitions are located in [`slack.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/slack.ts) in the OpenFrame OSS Library.

## Module Role

Slack Types is a contract-only module. It does not perform network requests, manage state, render UI, or transform data. Instead, it gives Slack-facing components and hooks a shared vocabulary for:

- Community-level statistics and collections of Slack entities.
- Users, channels, messages, reactions, and attachments.
- API success and error envelopes.
- The state and actions exposed by a Slack community hook.
- Typing indicators and message-send requests.

The module contains 11 exported interfaces and no runtime constants or functions.

## Package And Ownership

| Property | Value |
| --- | --- |
| Owning library | OpenFrame OSS Library |
| Consuming artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| Source file | `openframe-frontend-core/src/types/slack.ts` |
| Primary consumer | OpenFrame OSS Frontend web application |
| Contract style | TypeScript interfaces |

## Architecture Overview

Slack Types sits between Slack-oriented transport and presentation code. The types describe the data crossing those boundaries but intentionally leave implementation choices to callers.

```mermaid
flowchart LR
    SlackService["Slack Service Or Adapter"] --> ApiEnvelope["SlackApiResponse"]
    ApiEnvelope --> Community["SlackCommunityData"]
    Community --> Stats["SlackCommunityStats"]
    Community --> Channels["SlackChannel Collection"]
    Community --> Messages["SlackMessage Collection"]
    Community --> Users["SlackUser Collections"]
    Messages --> Reactions["SlackReaction Data"]
    Messages --> Attachments["SlackAttachment Data"]
    Community --> Hook["UseSlackCommunityReturn"]
    Hook --> CommunityUi["Community UI"]
    Hook --> MessageComposer["Message Composer"]
    MessageComposer --> SendRequest["SlackMessageSendRequest"]
```

The diagram shows the relationship between the aggregate response, its nested entities, and the hook-facing interaction contract. `SlackReaction` and `SlackAttachment` are standalone reusable contracts; `SlackMessage` also has inline reaction and thread shapes for message display data.

## Type Inventory

| Interface | Responsibility | Key Consumers Of The Shape |
| --- | --- | --- |
| `SlackUser` | Identity, presence, and optional profile information | Channels, messages, online-user lists, current-user state |
| `SlackChannel` | Channel metadata, membership, activity, and selection state | Channel navigation and community summaries |
| `SlackMessage` | A displayed Slack message or system event | Message lists, threads, reactions, and activity views |
| `SlackCommunityStats` | Aggregate community counters | Community overview and statistics panels |
| `SlackCommunityData` | Complete community snapshot | API payloads and hook state |
| `SlackApiResponse` | API response envelope | Transport and data-loading layers |
| `UseSlackCommunityReturn` | Hook state and operations | React-style community data hooks and their callers |
| `SlackTypingIndicator` | A user's typing state in a channel | Live typing/presence UI |
| `SlackReaction` | Reusable reaction state including current-user status | Reaction controls and message metadata |
| `SlackAttachment` | File, image, or link metadata | Message composition and attachment rendering |
| `SlackMessageSendRequest` | Outbound message payload | Send-message operations and threading |

## Core Domain Model

### Users And Presence

`SlackUser` represents a Slack participant. The required identity fields are `id`, `username`, `displayName`, and `avatar`. Presence is represented twice for compatibility with different display needs:

- `isOnline` is a required boolean suitable for simple presence checks.
- `status` is optional and can be `online`, `away`, `busy`, or `offline`.

`title` is optional, allowing profile data to be incomplete without preventing display. `SlackCommunityData.onlineUsers` contains users currently presented as online, while `currentUser` is optional because an authenticated or selected user may not be available during loading or anonymous states.

### Channels

`SlackChannel` describes both server data and local navigation state. Its required fields identify the channel, expose its name, indicate privacy, count members, report activity, and state whether the current user has joined it.

Optional fields support richer screens:

- `databaseId` provides an internal database identifier for lookups.
- `lastActivity` supports activity summaries.
- `unreadCount` supports notification badges.
- `isActive` identifies the currently selected channel.

The channel's public `id` is the identifier used by switching and message-send operations.

### Messages

`SlackMessage` is the central display contract. It associates a message with a `SlackUser`, text, timestamp, channel, and one of four message types:

- `message` for ordinary user-authored content.
- `system` for system-generated content.
- `join` for membership or join events.
- `file` for file-oriented messages.

Optional fields preserve presentation state without forcing every producer to provide it. `isEdited` marks edited messages, `thread` summarizes replies with a count and most recent reply timestamp, and `reactions` contains compact reaction records with an emoji, count, and user identifiers.

The inline reaction shape in `SlackMessage` is intentionally display-oriented. The separate `SlackReaction` interface adds `hasReacted`, which allows an interaction control to represent whether the current user has selected that reaction.

## Community Aggregate

`SlackCommunityData` is the primary read model:

```typescript
interface SlackCommunityData {
  stats: SlackCommunityStats;
  channels: SlackChannel[];
  recentMessages: SlackMessage[];
  onlineUsers: SlackUser[];
  currentUser?: SlackUser;
}
```

`SlackCommunityStats` provides the aggregate counters associated with the snapshot:

- `totalMembers`: total community membership.
- `onlineMembers`: members currently online.
- `activeToday`: members active during the current day.
- `channelCount`: number of channels represented by the community.
- `messagesThisWeek`: weekly message volume.

The aggregate keeps lists and counters together so a caller can render an overview from one coherent data object. The types do not specify whether the values are calculated locally or returned by a backend.

## API Contract

`SlackApiResponse` wraps a community snapshot with transport metadata:

```typescript
interface SlackApiResponse {
  success: boolean;
  data: SlackCommunityData;
  timestamp: string;
  error?: string;
}
```

The response always contains `success`, `data`, and `timestamp`. `error` is optional and can carry an error description. Because `data` remains required even when `success` is false, callers should use `success` and the optional error value to decide whether the snapshot is usable rather than assuming the response envelope alone indicates a successful operation.

The timestamp is represented as a string. The module does not impose a date format, timezone, or parsing strategy.

## Hook Contract

`UseSlackCommunityReturn` describes the interface exposed by a community data hook:

```typescript
interface UseSlackCommunityReturn {
  data: SlackCommunityData | null;
  isLoading: boolean;
  isLoadingMessages: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  sendMessage: (message: string, channelId?: string) => Promise<void>;
  switchChannel: (channelId: string) => void;
  activeChannelId: string;
}
```

The contract separates general loading from message loading. This lets a caller preserve or render community metadata while messages are being refreshed. `data` is nullable for the initial or unavailable state, and `error` uses `null` when no error is present.

The operations have distinct responsibilities:

- `refetch` asynchronously reloads community data.
- `sendMessage` asynchronously submits text and may receive an optional channel identifier.
- `switchChannel` changes the selected channel synchronously from the caller's perspective.
- `activeChannelId` exposes the selected channel identifier.

The interface does not define mutation results, error subclasses, cancellation behavior, or optimistic-update semantics.

## Messaging And Interaction Contracts

### Typing Indicators

`SlackTypingIndicator` identifies a user typing in a channel using `userId`, `username`, and `channelId`. It is deliberately smaller than `SlackUser`, making it suitable for transient live events where full profile data is unnecessary.

### Reactions

`SlackReaction` contains an emoji, the number of reactions, and the identifiers of users who reacted. Its optional `hasReacted` field is a client-facing convenience that indicates whether the current user has reacted. A missing value is distinct from an explicit `false` at the type level, so callers should choose a default when rendering controls.

### Attachments

`SlackAttachment` supports three attachment categories: `image`, `file`, and `link`. Every attachment has an identifier, type, display name, and URL. `size` and `preview` are optional because remote links or providers may not expose file-size or preview information.

### Send Requests

`SlackMessageSendRequest` represents an outbound message:

```typescript
interface SlackMessageSendRequest {
  message: string;
  channelId: string;
  attachments?: SlackAttachment[];
  replyTo?: string;
}
```

`message` and `channelId` are required. Attachments can be included as a list, and `replyTo` identifies a parent message when sending a threaded reply. The separate request contract is more precise than the hook method, whose `sendMessage` signature accepts message text and an optional channel identifier; adapters can construct the request after applying active-channel defaults.

## Data Flow

```mermaid
flowchart TD
    Load["Load Community Snapshot"] --> Envelope["SlackApiResponse"]
    Envelope --> Check{{"Request Successful?"}}
    Check -->|"Yes"| Snapshot["SlackCommunityData"]
    Check -->|"No"| ErrorState["Error State With Optional Message"]
    Snapshot --> RenderStats["Render Community Stats"]
    Snapshot --> RenderChannels["Render Channel List"]
    Snapshot --> RenderMessages["Render Recent Messages"]
    Snapshot --> RenderPresence["Render Online Users"]
    RenderChannels --> Select["Select Channel"]
    Select --> Active["Update Active Channel"]
    RenderMessages --> Compose["Compose Message"]
    Compose --> Request["SlackMessageSendRequest"]
    Request --> Send["Send Message"]
    Send --> Refresh["Refetch Or Update Data"]
```

This flow is a contract-level view. The module does not prescribe how loading, error handling, channel selection, or refresh behavior is implemented.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as Community UI
    participant Hook as Slack Community Hook
    participant Adapter as Slack Adapter
    participant Service as Slack Service
    View->>Hook: Request community state
    Hook->>Adapter: Load or refetch data
    Adapter->>Service: Fetch community snapshot
    Service-->>Adapter: SlackApiResponse
    Adapter-->>Hook: SlackCommunityData or error state
    Hook-->>View: Render data and loading flags
    View->>Hook: switchChannel(channelId)
    Hook-->>View: Expose activeChannelId
    View->>Hook: sendMessage(text, channelId)
    Hook->>Adapter: Build send request
    Adapter->>Service: Submit message
    Service-->>Adapter: Send result
    Adapter-->>Hook: Resolve or reject operation
```

The sequence identifies likely boundaries around the contracts without claiming a specific adapter or service implementation. The source file defines the shapes used at those boundaries, not the runtime call graph.

## State And Process Model

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Ready: "Community data available"
    Loading --> Failed: "Load error"
    Ready --> Loading: "Refetch requested"
    Ready --> Sending: "Message submission started"
    Sending --> Ready: "Message submission completed"
    Sending --> Failed: "Message submission failed"
    Failed --> Loading: "Retry or refetch"
```

The state model maps to the hook fields rather than introducing a new runtime state type. `isLoading`, `isLoadingMessages`, `data`, and `error` allow callers to represent these states, while the interfaces do not require a particular reducer or state machine.

## Usage Guidance

### Reading Community Data

1. Treat `data === null` as a valid initial or unavailable state.
2. Use `isLoading` for whole-community loading and `isLoadingMessages` for message-specific loading.
3. Check `success` before treating an API response as successful.
4. Render `error` only when it is non-null and avoid assuming it is a structured error object.
5. Treat timestamps as opaque strings unless the consuming layer defines a parsing convention.

### Selecting Channels

Use `SlackChannel.id` with `switchChannel` and with the `channelId` field in outbound message requests. Do not use `databaseId` as a replacement unless the integration explicitly requires an internal lookup identifier.

### Rendering Messages

Use `SlackMessage.type` to distinguish ordinary messages from system, join, and file events. Treat `reactions`, `thread`, and `isEdited` as optional display enhancements. A message may have no reactions or thread summary even when it is otherwise valid.

### Sending Messages

Construct a `SlackMessageSendRequest` when an integration needs attachments or threading. When using `UseSlackCommunityReturn.sendMessage`, provide a channel identifier when sending outside the active channel; otherwise, the hook implementation may resolve the active channel according to its own behavior.

## Validation And Boundary Considerations

The interfaces provide compile-time shape checks but do not validate runtime payloads. Integrations should validate or normalize external data before exposing it as these types, particularly for:

- Timestamp format and timezone.
- Presence values and missing profile fields.
- API success and error combinations.
- Message type values.
- Attachment URLs and optional size or preview data.
- Channel identifiers and threading references.

The module also does not define pagination, ordering guarantees, authorization rules, rate limits, retry policy, or persistence semantics.

## Dependency Relationships

Slack Types belongs to the `openframe-frontend-core-types` area of the frontend core package. It is part of the package consumed by OpenFrame OSS Frontend rather than a local application service. The documented source is maintained in the separate OpenFrame OSS Library repository.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core Package"]
    Package --> SlackTypes["Slack Types"]
    SlackTypes --> Users["Users, Channels, Messages"]
    SlackTypes --> Interactions["Typing, Reactions, Attachments"]
    SlackTypes --> HookContract["Hook State And Actions"]
```

## Source Reference

All 11 interfaces documented here are defined in the source file below:

- [Slack Types Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/slack.ts)

The source file is owned by the OpenFrame OSS Library; this repository consumes the published frontend-core artifact rather than defining these contracts locally.
