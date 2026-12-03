# Types Slack

The Types Slack module defines the TypeScript contracts used to represent Slack community data, render community views, track interaction state, and submit messages. It is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is type-only infrastructure: it does not fetch Slack data, manage authentication, or render UI by itself. Instead, it provides a shared vocabulary for Slack users, channels, messages, community statistics, API responses, message composition, reactions, attachments, and the hook-facing state returned by a Slack community integration.

## Module Scope

The Types Slack module is implemented in `src/types/slack.ts` in the OpenFrame OSS Library. The source file is available at [slack.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/slack.ts).

The module contains eleven exported interfaces:

| Interface | Responsibility |
| --- | --- |
| `SlackUser` | Identifies a community member and describes presence information. |
| `SlackChannel` | Describes a channel and its membership and activity state. |
| `SlackMessage` | Represents a message or system event displayed in a channel. |
| `SlackCommunityStats` | Provides aggregate community metrics. |
| `SlackCommunityData` | Groups statistics, channels, messages, users, and the optional current user. |
| `SlackApiResponse` | Wraps a community data response with success, timestamp, and error metadata. |
| `UseSlackCommunityReturn` | Defines the state and actions exposed by a community hook. |
| `SlackTypingIndicator` | Represents a user currently typing in a channel. |
| `SlackReaction` | Represents a reaction, including whether the current user has reacted. |
| `SlackAttachment` | Describes a file, image, or link attached to a message. |
| `SlackMessageSendRequest` | Defines the payload used to send a message, optionally with attachments or a thread parent. |

## Architecture Overview

Types Slack sits between transport or data-access code and Slack-oriented presentation components. The data-access layer produces values conforming to the response and domain interfaces. State hooks expose those values and interaction methods through `UseSlackCommunityReturn`. Components can then render channels, messages, users, reactions, and attachments without depending on transport-specific representations.

```mermaid
flowchart LR
    Transport["Slack Data Access"] --> Response["Slack API Response"]
    Response --> Community["Slack Community Data"]
    Community --> Hook["Community Hook State"]
    Hook --> Channels["Channel Presentation"]
    Hook --> Messages["Message Presentation"]
    Hook --> Presence["User and Presence Presentation"]
    Composer["Message Composer"] --> Request["Message Send Request"]
    Request --> Transport
```

The module does not define concrete endpoints or a persistence strategy. The surrounding application is responsible for mapping its backend or Slack integration into these interfaces.

## Domain Model

### Users And Presence

`SlackUser` is the shared identity model for authors, online-user lists, and the optional current user. It requires an identifier, username, display name, avatar reference, and boolean online state. The optional `status` field provides a more specific presence classification:

- `online` indicates that the user is available.
- `away` indicates that the user is temporarily unavailable.
- `busy` indicates that the user is occupied.
- `offline` indicates that the user is not available.

The `title` field supports optional profile or role information. The separate `isOnline` field and the `status` union intentionally provide both a simple availability flag and a richer display state. Consumers should avoid assuming that one is a complete replacement for the other.

```typescript
interface SlackUser {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  isOnline: boolean;
  title?: string;
  status?: 'online' | 'away' | 'busy' | 'offline';
}
```

### Channels

`SlackChannel` represents a channel in navigation and message context. Required fields identify the channel, provide its display name, indicate privacy, report membership, and expose whether activity exists. Optional fields support richer application behavior:

- `databaseId` can hold an internal database UUID when the displayed channel identifier differs from the persistence identifier.
- `lastActivity` can provide a displayable or transport-provided activity timestamp.
- `unreadCount` supports unread badges.
- `isActive` identifies the currently selected channel in a channel list.

`isJoined` is distinct from `isPrivate`: privacy describes channel visibility, while membership describes the current user's relationship to the channel.

```typescript
interface SlackChannel {
  id: string;
  databaseId?: string;
  name: string;
  isPrivate: boolean;
  memberCount: number;
  hasActivity: boolean;
  isJoined: boolean;
  lastActivity?: string;
  unreadCount?: number;
  isActive?: boolean;
}
```

### Messages

`SlackMessage` is the display model for channel history and recent-message summaries. Every message has an identifier, an author, body text, timestamp, channel value, and a discriminated `type`:

- `message` represents ordinary user-authored content.
- `system` represents a system-generated event.
- `join` represents a membership or joining event.
- `file` represents a file-oriented message.

Optional reaction data contains the emoji, aggregate count, and identifiers of users who reacted. `isEdited` allows presentation code to mark edited content. The optional `thread` object summarizes thread participation without embedding the complete reply collection; `count` gives the number of replies and `lastReply` identifies the latest reply timestamp.

```typescript
interface SlackMessage {
  id: string;
  user: SlackUser;
  message: string;
  timestamp: string;
  channel: string;
  type: 'message' | 'system' | 'join' | 'file';
  reactions?: Array<{
    emoji: string;
    count: number;
    users: string[];
  }>;
  isEdited?: boolean;
  thread?: {
    count: number;
    lastReply: string;
  };
}
```

The inline reaction shape on `SlackMessage` is intentionally smaller than the standalone `SlackReaction` interface. The standalone form adds `hasReacted`, which is useful when rendering controls for the current user.

## Community Aggregates And Response Envelope

`SlackCommunityStats` contains the aggregate values required for a community overview:

- `totalMembers` is the total community membership count.
- `onlineMembers` is the currently online membership count.
- `activeToday` is the number of members active during the current day.
- `channelCount` is the number of available channels.
- `messagesThisWeek` is the message volume for the current reporting week.

`SlackCommunityData` groups these aggregates with channel navigation, recent messages, online users, and an optional `currentUser`. This gives an overview screen and a channel view one common data boundary while allowing the current user to be absent during an unauthenticated or partially loaded state.

`SlackApiResponse` wraps `SlackCommunityData` with:

- `success`, a boolean indicating the operation result.
- `timestamp`, identifying when the response was produced.
- `error`, an optional error description.

The response contract requires `data` even when `success` is false. Error-handling code should therefore treat `success` and `error` as the authoritative outcome indicators and should not assume that a failed response has meaningful community values.

```mermaid
flowchart TD
    Stats["Community Statistics"] --> Data["Slack Community Data"]
    Channels["Channel Collection"] --> Data
    Recent["Recent Messages"] --> Data
    Online["Online Users"] --> Data
    Current["Optional Current User"] --> Data
    Data --> Envelope["Slack API Response"]
    Metadata["Success, Timestamp, Optional Error"] --> Envelope
```

## Hook Contract And State Flow

`UseSlackCommunityReturn` describes the interface between a Slack community state hook and its consumers. It combines nullable data, loading state, error state, commands, and the active channel identifier.

### State Fields

- `data` is either a complete `SlackCommunityData` value or `null` before data is available.
- `isLoading` represents general community loading.
- `isLoadingMessages` distinguishes message loading from broader community loading.
- `error` contains a message when the hook has failed, otherwise `null`.
- `activeChannelId` identifies the selected channel.

### Actions

- `refetch` refreshes community data and returns a promise that resolves when the refresh completes.
- `sendMessage` accepts message text and an optional channel identifier. The optional channel allows callers to use the active channel by default or explicitly target another channel.
- `switchChannel` changes the active channel synchronously from the consumer's perspective.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Ready: data loaded
    Loading --> Failed: request failed
    Ready --> LoadingMessages: channel changed or messages refreshed
    LoadingMessages --> Ready: messages loaded
    LoadingMessages --> Failed: message request failed
    Failed --> Loading: refetch
    Ready --> Sending: send message
    Sending --> Ready: message accepted
    Sending --> Failed: send failed
```

The contract separates general loading from message loading so applications can preserve channel navigation and community metadata while a message list is being refreshed.

## Typing, Reactions, And Attachments

### Typing Indicators

`SlackTypingIndicator` is a lightweight transient event model. It carries the typing user's identifier and username together with the channel identifier. The channel field is necessary because typing events may arrive for channels other than the currently selected one.

### Reactions

`SlackReaction` contains an emoji, aggregate count, and reacting user identifiers. Its optional `hasReacted` flag is presentation-oriented and indicates whether the current user has already applied that reaction. It enables toggle controls without requiring consumers to infer the current user's state from the user identifier list.

### Attachments

`SlackAttachment` supports three attachment categories: `image`, `file`, and `link`. Every attachment has an identifier, type, name, and URL. Optional `size` supports file-size display or validation, while `preview` can hold a thumbnail or preview reference.

The type union should be treated as a closed set by consumers. Unknown attachment categories should be handled as invalid or unsupported input rather than silently treated as files.

## Sending Messages And Threads

`SlackMessageSendRequest` defines the write-side payload:

- `message` contains the text to send.
- `channelId` identifies the destination channel.
- `attachments` optionally adds one or more `SlackAttachment` values.
- `replyTo` optionally identifies the parent message for a threaded reply.

The request model keeps thread targeting separate from message text. A caller can therefore send a top-level message by omitting `replyTo`, or send a reply by supplying the parent message identifier.

```mermaid
sequenceDiagram
    participant User as User
    participant Composer as Message Composer
    participant Hook as Community Hook
    participant Adapter as Slack Adapter
    participant View as Message View
    User->>Composer: Enter message and attachments
    Composer->>Hook: sendMessage(message, channelId)
    Hook->>Adapter: SlackMessageSendRequest
    Adapter-->>Hook: Accepted message or error
    Hook->>View: Update loading and message state
    View-->>User: Show message, thread, or error
```

The type module does not prescribe optimistic updates, retries, deduplication, or server-generated message identifiers. Those behaviors belong to the hook or adapter that implements the contract.

## Integration Guidance

### Reading Community Data

Consumers should treat `data` as nullable and render a loading or empty state until it is available. Once present, the normal traversal is:

1. Read `stats` for overview metrics.
2. Read `channels` for navigation.
3. Use `onlineUsers` for presence displays.
4. Use `recentMessages` for activity summaries or initial message content.
5. Use `currentUser` only when present.

### Switching Channels

Call `switchChannel` with a channel identifier from `SlackChannel.id`. The active channel should be derived from `activeChannelId`; `SlackChannel.isActive` can be used as a derived presentation value, but consumers should avoid maintaining conflicting independent sources of truth.

### Sending A Threaded Reply

When implementing a thread composer, construct a `SlackMessageSendRequest` with the destination channel and set `replyTo` to the parent message identifier. Keep attachment metadata within `SlackAttachment` and do not overload the message string with file URLs.

### Handling Errors

Use `error` for hook-level rendering and `SlackApiResponse.error` for response-level diagnostics. The presence of an error string does not by itself define whether existing cached data is usable; consumers should follow the owning hook's freshness and fallback policy.

## Design Constraints And Maintenance Notes

- The interfaces use string timestamps and identifiers, leaving parsing and formatting to the consuming application.
- `SlackMessage.channel` is a string rather than a nested `SlackChannel`, which keeps message payloads lightweight but requires consumers to resolve channel details separately.
- The message reaction shape and standalone reaction shape are related but not identical. Preserve `hasReacted` when using `SlackReaction` for interactive controls.
- Optional properties represent incomplete or context-dependent data. Consumers should use null-safe rendering rather than fabricating defaults that could misrepresent presence, unread state, or current-user identity.
- The module is defined in an upstream library, so changes should preserve compatibility for applications consuming the pinned OpenFrame Frontend Core artifact. Additive optional fields are generally less disruptive than changing required fields or narrowing existing unions.

## Dependency And Ownership Context

OpenFrame OSS Frontend consumes the `@flamingo-stack/openframe-frontend-core` artifact from OpenFrame OSS Library. Types Slack is therefore a library-provided contract used by the frontend application rather than a locally owned API implementation. Runtime behavior comes from the application code that imports these interfaces and supplies the corresponding adapter, hook, and presentation layers.

For the exact declarations and source-level ownership, refer to [slack.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/slack.ts).
