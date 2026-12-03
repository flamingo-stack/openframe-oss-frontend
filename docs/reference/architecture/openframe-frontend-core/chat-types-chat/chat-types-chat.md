# Chat Types Chat

The Chat Types Chat module defines the shared vocabulary for chat identity, message authorship, approval rendering, visual appearance, connection state, message ownership, and quick actions. It is a type-and-constant boundary in the OpenFrame frontend core library rather than a rendering or transport implementation.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in this repository. Its source file is [chat.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/chat.types.ts).

## Purpose and Scope

Chat Types Chat standardizes values that must be interpreted consistently by chat components, hooks, stores, stream processors, and host applications. It uses `as const` objects as runtime-safe enumerations and derives TypeScript union types from those objects.

The module covers:

- Chat surface classification through `CHAT_TYPE` and `ChatType`.
- Message ownership through `OWNER_TYPE`, `OwnerType`, and `MessageOwner`.
- Message protocol roles through `MESSAGE_ROLE` and `MessageRole`.
- Assistant identity through `ASSISTANT_TYPE` and `AssistantType`.
- Author identity through `AUTHOR_TYPE` and `AuthorType`.
- Approval lifecycle and presentation through `APPROVAL_STATUS`, `ChatApprovalStatus`, `ChatApprovalPartStatus`, `APPROVAL_BLOCK_VARIANT`, and `ApprovalBlockVariant`.
- Thread presentation through `CHAT_APPEARANCE` and `ChatAppearance`.
- Network lifecycle through `CONNECTION_STATUS` and `ConnectionStatus`.
- User-facing actions through `QuickAction`.

It deliberately does not define message payloads, network requests, stream processing, persistence, or UI components. Those concerns can build on these shared values without duplicating string literals.

## Architecture Overview

Chat Types Chat sits at the lowest semantic layer of the chat feature. Higher-level modules use its values to classify data and choose behavior, while the module itself has no runtime dependency on those higher layers.

```mermaid
flowchart TD
    Types["Chat Types Chat"] --> Identity["Identity and authorship"]
    Types --> Approval["Approval lifecycle and presentation"]
    Types --> Appearance["Thread appearance"]
    Types --> Connectivity["Connection lifecycle"]
    Types --> Actions["Quick actions"]
    Identity --> Components["Chat components and message views"]
    Approval --> Components
    Appearance --> Components
    Connectivity --> Engine["Chat engines and subscriptions"]
    Actions --> Composer["Composer and welcome surfaces"]
```

The surrounding chat system can be understood as a set of layers:

1. **Chat Types Chat** supplies stable vocabulary and structural contracts.
2. **Message and API types** use that vocabulary to describe message records and requests.
3. **Processing and transport layers** use roles, owners, approval states, and connection states while handling live data.
4. **Components and hooks** use the same values to render the correct surface and interaction model.

## Runtime Enumeration Pattern

Each enumeration is represented as a runtime object and a compile-time union:

```typescript
export const MESSAGE_ROLE = {
  USER: 'user',
  ASSISTANT: 'assistant',
  SYSTEM: 'system',
} as const

export type MessageRole = (typeof MESSAGE_ROLE)[keyof typeof MESSAGE_ROLE]
```

This pattern provides both capabilities:

- Consumers can compare values at runtime using `MESSAGE_ROLE.ASSISTANT`.
- TypeScript can constrain fields to the corresponding union, such as `MessageRole`.
- The string values remain available for serialized payloads, state machines, and UI conditions.
- Callers avoid repeating independent string literals that could drift from the canonical contract.

Consumers should prefer the exported constants for comparisons and the exported types for annotations.

## Chat Surface Types

`CHAT_TYPE` distinguishes the two chat contexts represented by the library:

| Constant | Serialized value | Meaning |
| --- | --- | --- |
| `CHAT_TYPE.CLIENT` | `CLIENT_CHAT` | A client-facing chat surface. |
| `CHAT_TYPE.ADMIN` | `ADMIN_AI_CHAT` | An administrator or technician AI chat surface. |

`ChatType` is the union of those two values. This classification is separate from `ASSISTANT_TYPE`: a chat surface describes where the conversation is presented, while an assistant type describes which assistant identity is involved.

## Ownership and Authorship

### Owner Types

`OWNER_TYPE` identifies the entity represented by a message owner:

| Constant | Value | Intended meaning |
| --- | --- | --- |
| `OWNER_TYPE.CLIENT` | `CLIENT` | A client or end user. |
| `OWNER_TYPE.ADMIN` | `ADMIN` | An administrator or technician. |
| `OWNER_TYPE.ASSISTANT` | `ASSISTANT` | An AI assistant. |
| `OWNER_TYPE.EMAIL` | `EMAIL` | The sender of an inbound email associated with email-to-ticket processing. |
| `OWNER_TYPE.SYSTEM` | `SYSTEM` | A system notice, such as a ticket event or file-related event. |

`OwnerType` is the corresponding union. The `EMAIL` and `SYSTEM` values are important because they represent non-user message sources that still need to appear in a conversation.

### Message Roles

`MESSAGE_ROLE` defines protocol-level roles:

| Constant | Value | Meaning |
| --- | --- | --- |
| `MESSAGE_ROLE.USER` | `user` | Content authored by the user. |
| `MESSAGE_ROLE.ASSISTANT` | `assistant` | Content produced by an assistant. |
| `MESSAGE_ROLE.SYSTEM` | `system` | Framework or system content. |

`MessageRole` is intentionally distinct from `OwnerType`. A message role describes the conversational role used by a model or message protocol, while an owner type describes the concrete source represented in the product.

### Assistant Types

`ASSISTANT_TYPE` identifies supported assistant identities:

- `ASSISTANT_TYPE.FAE` has the value `fae`.
- `ASSISTANT_TYPE.MINGO` has the value `mingo`.

`AssistantType` constrains assistant-specific configuration and presentation without conflating assistant identity with a user, administrator, or system owner.

### Author Types

`AUTHOR_TYPE` identifies the display-level author categories:

- `AUTHOR_TYPE.USER` — `user`
- `AUTHOR_TYPE.ADMIN` — `admin`
- `AUTHOR_TYPE.FAE` — `fae`
- `AUTHOR_TYPE.MINGO` — `mingo`
- `AUTHOR_TYPE.SYSTEM` — `system`

`AuthorType` is useful when a component needs to select an author label, avatar, or visual treatment. It has a different purpose from `MessageRole` and `OwnerType`, even where values appear related.

## MessageOwner Structure

`MessageOwner` provides optional metadata for resolving who or what owns a message.

| Property | Type | Purpose |
| --- | --- | --- |
| `type` | `OwnerType` | Required owner classification. |
| `machineId` | `string` | Optional machine identifier associated with the owner. |
| `userId` | `string` | Optional application user identifier. |
| `model` | `string` | Optional assistant model identifier. |
| `modelName` | `string` | Optional display name for the model. |
| `providerName` | `string` | Optional model provider name. |
| `address` | `string` | Optional email address for an email sender. |
| `name` | `string \| null` | Optional sender or owner name. |
| `user` | object \| undefined | Optional user profile and avatar metadata. |

The nested `user` object contains:

- Required `id: string`.
- Optional `firstName` and `lastName` values.
- Optional `image`, which may be `null`.
- Optional `image.imageUrl`, which may be a relative path or `null`.

The host application is responsible for resolving a relative `imageUrl` into an absolute or proxied URL. The type therefore describes the data available from the message owner; it does not prescribe image loading or URL transformation behavior.

A conceptual owner-resolution flow is:

```mermaid
flowchart LR
    Message["Message record"] --> Owner["MessageOwner"]
    Owner --> OwnerType["Owner type"]
    Owner --> UserData["User metadata"]
    Owner --> AssistantData["Model metadata"]
    Owner --> EmailData["Email metadata"]
    OwnerType --> Presentation["Author presentation"]
    UserData --> Presentation
    AssistantData --> Presentation
    EmailData --> Presentation
```

## Approval States and Presentation

### Approval Status

`APPROVAL_STATUS` defines the primary approval lifecycle:

| Constant | Value | Meaning |
| --- | --- | --- |
| `APPROVAL_STATUS.PENDING` | `pending` | Approval is awaiting a decision. |
| `APPROVAL_STATUS.APPROVED` | `approved` | The request was accepted. |
| `APPROVAL_STATUS.REJECTED` | `rejected` | The request was declined. |
| `APPROVAL_STATUS.CANCELLED` | `cancelled` | The request was cancelled. |

`ChatApprovalStatus` is the union of these four values.

`ChatApprovalPartStatus` extends that union with three stream or tool-part conditions:

- `approving`: approval was granted locally, but the server has not reported the result.
- `failed`: the approved operation was refused or failed, so it must not be presented as successfully approved.
- `unknown`: processing ended before the final outcome was reported.

These additional values describe the state of an approval part, not necessarily a server-side approval record. They allow UI and stream-processing code to represent intermediate and incomplete outcomes without inventing a second status map.

### Approval Block Variants

`APPROVAL_BLOCK_VARIANT` selects the audience for an approval block:

- `APPROVAL_BLOCK_VARIANT.ADMIN` has the value `admin` and supports the full administrative presentation, including command or script previews, expandable arguments and results, and tool details.
- `APPROVAL_BLOCK_VARIANT.CLIENT` has the value `client` and exposes only the generated title and the approve, reject, or resolved-status controls. Raw commands and scripts must not be exposed to the end client.

This variant identifies who is viewing the block, not which assistant produced it. An administrative surface that embeds a client-oriented Fae dialog can still use the administrative variant when the surrounding product experience requires the full block.

```mermaid
flowchart TD
    ApprovalPart["Approval part"] --> Audience{"Viewer audience?"}
    Audience -->|"admin"| AdminBlock["Full preview and tool details"]
    Audience -->|"client"| ClientBlock["Safe title and status controls"]
    AdminBlock --> AdminDecision["Approve or reject"]
    ClientBlock --> ClientDecision["Approve or reject"]
    AdminDecision --> Outcome["Approval part outcome"]
    ClientDecision --> Outcome
```

## Chat Appearance

`CHAT_APPEARANCE` controls the visual generation of a chat thread:

| Constant | Value | Meaning |
| --- | --- | --- |
| `CHAT_APPEARANCE.CLASSIC` | `classic` | The default presentation for existing Mingo and administrative surfaces. |
| `CHAT_APPEARANCE.V2` | `v2` | The Fae chat v2 presentation with updated author-name formatting, assistant avatar sizing, message spacing, and in-thread information or error blocks. |

`ChatAppearance` is a presentation choice, not a transport or data-format version. The source describes the Fae client as the first adopter of `v2`, while classic remains the default until other surfaces receive their redesign.

## Connection Status

`CONNECTION_STATUS` describes the lifecycle of a chat connection:

- `connecting`: an initial connection is being established.
- `connected`: the connection is available.
- `disconnected`: the connection is no longer active.
- `reconnecting`: the client is attempting to restore the connection.
- `closed`: the connection has been deliberately or terminally closed.
- `error`: the connection encountered an error state.

`ConnectionStatus` is appropriate for connection indicators, subscription hooks, and transport-aware state. It does not define reconnection policy, retry timing, or the underlying protocol.

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> connected
    connecting --> error
    connected --> disconnected
    connected --> closed
    disconnected --> reconnecting
    reconnecting --> connected
    reconnecting --> error
    error --> reconnecting
    error --> closed
```

## Quick Actions

`QuickAction` defines the minimal shape for a user-invokable chat action:

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identifier used by the action handler. |
| `text` | `string` | Label or prompt presented to the user. |

The type intentionally contains no callback, icon, styling, or navigation field. Rendering components and host applications can add those concerns around the stable action identity and text.

## Integration Guidance

Use the module as a shared contract at boundaries between chat subsystems:

1. Use `MessageRole` when integrating with model or message-protocol semantics.
2. Use `OwnerType` and `MessageOwner` when resolving display ownership and metadata.
3. Use `AuthorType` when selecting author-specific presentation.
4. Use `AssistantType` when selecting Fae or Mingo behavior.
5. Use `ChatApprovalStatus` for persisted or primary approval outcomes.
6. Use `ChatApprovalPartStatus` when representing tool-part progress or incomplete stream outcomes.
7. Use `ApprovalBlockVariant` to enforce audience-safe approval rendering.
8. Use `ChatAppearance` to select a thread visual generation.
9. Use `ConnectionStatus` for transport and subscription state indicators.
10. Use `QuickAction` for portable prompt or action entries.

A typical type-safe consumer looks like this:

```typescript
import {
  APPROVAL_BLOCK_VARIANT,
  CONNECTION_STATUS,
  MESSAGE_ROLE,
  type ApprovalBlockVariant,
  type ConnectionStatus,
  type MessageRole,
} from '@flamingo-stack/openframe-frontend-core'

const role: MessageRole = MESSAGE_ROLE.ASSISTANT
const connection: ConnectionStatus = CONNECTION_STATUS.CONNECTED
const blockVariant: ApprovalBlockVariant = APPROVAL_BLOCK_VARIANT.CLIENT
```

When extending the vocabulary, add a canonical constant and its derived type together. Avoid accepting arbitrary strings where one of the exported unions expresses the valid domain.

## Design Considerations

### Keep Similar Concepts Separate

The module intentionally contains several overlapping identity concepts. They should not be substituted casually:

- **Chat type** answers which product chat surface is active.
- **Owner type** answers which entity owns a message.
- **Message role** answers how content participates in the conversation protocol.
- **Assistant type** answers which assistant identity is involved.
- **Author type** answers which display author category should be used.

Keeping these distinctions prevents presentation logic from depending on assumptions about transport or persistence data.

### Protect Client-Side Approval Surfaces

The client approval variant is a security-oriented presentation contract. Components rendering a client-facing block should use `APPROVAL_BLOCK_VARIANT.CLIENT` and avoid exposing command, script, argument, or raw result data. The type does not sanitize data itself; the rendering boundary must enforce that behavior.

### Preserve Forward Compatibility

Consumers should handle unknown or newly introduced values defensively at runtime, especially for streamed approval and connection state. Compile-time unions protect authored code, but data arriving from a server or another application boundary still requires validation and fallback behavior.

## Summary

Chat Types Chat is the canonical semantic foundation for the OpenFrame chat feature. Its constants make serialized values discoverable at runtime, its union types make application code type-safe, and `MessageOwner` provides the metadata needed to render human, assistant, email, and system sources. Approval variants, appearance modes, connection states, and quick actions extend the same contract into security-sensitive presentation, progressive redesign, live transport, and user interaction flows.
