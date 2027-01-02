# Chat Types Chat

The Chat Types Chat module defines the shared vocabulary for chat ownership, message roles, assistant identities, approval workflows, connection state, and quick actions. It is a type-only boundary used by the OpenFrame frontend chat UI and its supporting transport, message, and orchestration layers.

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. This repository consumes that artifact through the pinned package preview version recorded in the repository ecosystem metadata.

## Module Location

- **Source module:** `openframe-frontend-core/src/components/chat/types/chat.types.ts`
- **Library:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [chat.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/chat.types.ts)
- **Local documentation file:** `chat-types-chat.md`

## Purpose And Scope

Chat Types Chat is a foundational contract rather than a visual component. It centralizes literal values and structural types so that chat producers and consumers agree on the same values at compile time and at runtime.

Its responsibilities are to:

- identify the supported chat surface through `CHAT_TYPE` and `ChatType`;
- classify who owns or emitted a message through `OWNER_TYPE` and `OwnerType`;
- distinguish conversational roles through `MESSAGE_ROLE` and `MessageRole`;
- identify the assistant persona through `ASSISTANT_TYPE` and `AssistantType`;
- classify message authors through `AUTHOR_TYPE` and `AuthorType`;
- represent approval lifecycle states through `APPROVAL_STATUS` and `ChatApprovalStatus`;
- represent the more detailed state of an approval tool part through `ChatApprovalPartStatus`;
- select the safe presentation variant for an approval block through `APPROVAL_BLOCK_VARIANT` and `ApprovalBlockVariant`;
- describe NATS, WebSocket, or other chat transport connectivity through `CONNECTION_STATUS` and `ConnectionStatus`;
- carry optional identity and model metadata with `MessageOwner`;
- provide the minimal data contract for a quick-action chip through `QuickAction`.

The module does not perform network requests, persist messages, render components, or transition state. Those behaviors belong to the chat transport, stream, engine, message, and component layers that consume these contracts.

## Architecture Overview

```mermaid
flowchart TD
    ChatTypes["Chat Types Chat"] --> Identity["Ownership And Identity"]
    ChatTypes --> Roles["Message Roles"]
    ChatTypes --> Approvals["Approval State And Safety"]
    ChatTypes --> Connectivity["Connection State"]
    ChatTypes --> Actions["Quick Actions"]
    Identity --> MessageOwners["Message Owner Records"]
    Roles --> MessageRendering["Message Rendering"]
    Approvals --> ApprovalBlocks["Approval Blocks"]
    Connectivity --> ChatTransport["Chat Transport And Engine"]
    Actions --> Composer["Chat Composer And Suggestions"]
```

The module sits below feature behavior. A chat engine or transport can emit records using these values, while message and component layers use the same values to select rendering, permissions, and user-facing states.

## Type Families

### Chat Surface Types

`CHAT_TYPE` defines the two declared chat contexts:

| Constant | Value | Meaning |
| --- | --- | --- |
| `CLIENT` | `CLIENT_CHAT` | A client-facing chat surface. |
| `ADMIN` | `ADMIN_AI_CHAT` | An administrator-facing AI chat surface. |

`ChatType` is the union of the values in `CHAT_TYPE`. Because it is derived from the constant object, adding or removing a supported chat surface requires changing the source constant and automatically changes the TypeScript union.

### Ownership Types

`OWNER_TYPE` identifies the broad origin or ownership of a message:

| Constant | Value | Intended Use |
| --- | --- | --- |
| `CLIENT` | `CLIENT` | A client or end-user message. |
| `ADMIN` | `ADMIN` | An administrator message. |
| `ASSISTANT` | `ASSISTANT` | An AI assistant message. |
| `EMAIL` | `EMAIL` | An inbound email sender in an email-to-ticket flow. |
| `SYSTEM` | `SYSTEM` | A system notice, such as a ticket event or attached-file event. |

`OwnerType` is the corresponding literal union. It is used by `MessageOwner` and provides a stable discriminator for code that needs to branch on sender origin.

### Message Roles

`MESSAGE_ROLE` describes the conversational role expected by the message protocol:

| Constant | Value |
| --- | --- |
| `USER` | `user` |
| `ASSISTANT` | `assistant` |
| `SYSTEM` | `system` |

`MessageRole` is intentionally separate from `OwnerType`. A role describes a message's conversational function, while ownership describes the concrete source category. For example, an assistant message can have assistant role while carrying model metadata in its owner record.

### Assistant Types

`ASSISTANT_TYPE` identifies the named assistant persona:

| Constant | Value | Meaning |
| --- | --- | --- |
| `FAE` | `fae` | Fae assistant experience. |
| `MINGO` | `mingo` | Mingo assistant experience. |

`AssistantType` is the literal union used wherever the UI or orchestration layer needs to distinguish assistant products without accepting arbitrary strings.

### Author Types

`AUTHOR_TYPE` provides a presentation-oriented author classification:

- `user`
- `admin`
- `fae`
- `mingo`
- `system`

`AuthorType` is related to, but not identical to, `OwnerType`. The author type is suitable for display and attribution decisions, whereas owner type also includes transport- and domain-specific categories such as `EMAIL`.

## Approval State Model

### Approval Status

`APPROVAL_STATUS` defines the externally recognizable approval lifecycle:

| Constant | Value | Interpretation |
| --- | --- | --- |
| `PENDING` | `pending` | An approval request is awaiting a decision. |
| `APPROVED` | `approved` | The request was accepted. |
| `REJECTED` | `rejected` | The request was explicitly declined. |
| `CANCELLED` | `cancelled` | The request was withdrawn or cancelled. |

`ChatApprovalStatus` is the union of those four values.

### Approval Part Status

`ChatApprovalPartStatus` extends the lifecycle with states needed while interpreting an individual tool part:

```text
pending | approved | rejected | cancelled | approving | failed | unknown
```

The additional states have operational meanings:

- `approving` means the approval was granted locally or by the user, but the server has not yet reported the outcome;
- `failed` means the approved operation was refused, expired, or encountered a tool failure;
- `unknown` means the stream ended before the final result was known.

These values describe facts about a tool part. They are not a second answer map and should not be treated as a replacement for the request-level approval status.

### Approval Presentation Safety

`APPROVAL_BLOCK_VARIANT` selects what an approval block is allowed to expose:

| Constant | Value | Presentation Contract |
| --- | --- | --- |
| `ADMIN` | `admin` | May show command or script previews, expandable arguments and results, and tool details. |
| `CLIENT` | `client` | Shows the backend-generated title and approve or reject controls, or a resolved-status pill; raw commands and scripts must not be exposed. |

This distinction is about the viewer, not the assistant that generated the approval. An administrator surface rendering a Fae dialog still uses the admin variant when the administrator is the viewer.

```mermaid
flowchart TD
    ApprovalRequest["Approval Request"] --> Pending["Pending"]
    Pending -->|"approve"| Approving["Approving"]
    Pending -->|"reject"| Rejected["Rejected"]
    Pending -->|"cancel"| Cancelled["Cancelled"]
    Approving --> Approved["Approved"]
    Approving --> Failed["Failed"]
    Approving --> Unknown["Unknown"]
    Approved --> Completed["Resolved Operation"]
```

## Connection State Model

`CONNECTION_STATUS` defines the states used by chat connectivity indicators and transport orchestration:

| Constant | Value | Meaning |
| --- | --- | --- |
| `CONNECTING` | `connecting` | An initial connection attempt is in progress. |
| `CONNECTED` | `connected` | The transport is available. |
| `DISCONNECTED` | `disconnected` | The connection is not currently available. |
| `RECONNECTING` | `reconnecting` | Recovery is being attempted after a disconnect. |
| `CLOSED` | `closed` | The connection was deliberately or terminally closed. |
| `ERROR` | `error` | The connection encountered an error state. |

`ConnectionStatus` is the corresponding literal union. Consumers should use it for indicators and state branching instead of comparing against untyped strings.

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

## Message Owner Contract

`MessageOwner` is the shared identity envelope for a sender or message source.

| Property | Type | Description |
| --- | --- | --- |
| `type` | `OwnerType` | Required discriminator for the owner category. |
| `machineId` | `string` | Optional machine or device identity associated with the owner. |
| `userId` | `string` | Optional platform user identity. |
| `model` | `string` | Optional assistant model identifier. |
| `modelName` | `string` | Optional human-readable model label. |
| `providerName` | `string` | Optional model provider label. |
| `address` | `string` | Optional email address for an inbound email sender. |
| `name` | `string \| null` | Optional sender name. |
| `user` | object \| undefined | Optional expanded user information and avatar metadata. |

The nested `user` object contains:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Required user identifier when the nested object is present. |
| `firstName` | `string` | Optional first name. |
| `lastName` | `string` | Optional last name. |
| `image` | object \| `null` | Optional avatar record. |

The nested image record contains an optional `imageUrl`, which may be relative. The host application is responsible for converting it to an absolute or proxied URL before rendering it. The type therefore carries identity metadata without coupling this module to a particular image delivery implementation.

## Quick Action Contract

`QuickAction` is the minimal data shape for a quick-action chip or command-like suggestion:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable action identifier used for selection and event handling. |
| `text` | `string` | Label presented to the user. |

The contract deliberately excludes behavior, icons, styling, and navigation targets. Those concerns can be layered on by the component or host application that owns the action list.

## Data And Interaction Flow

```mermaid
sequenceDiagram
    participant Host as "Chat Host"
    participant Transport as "Chat Transport"
    participant Engine as "Chat Engine"
    participant View as "Chat View"
    Host->>Transport: "Open connection"
    Transport-->>Engine: "ConnectionStatus"
    Engine-->>View: "MessageOwner and MessageRole"
    View-->>Host: "Render sender and message"
    Host->>Engine: "Submit QuickAction"
    Engine-->>Transport: "Send chat request"
    Transport-->>Engine: "Approval or message event"
    Engine-->>View: "ApprovalPartStatus and ApprovalBlockVariant"
```

The flow illustrates the role of this module: values are passed between layers, but this module does not own the transitions. Transport code determines connectivity, engine code interprets events, and views decide how to display the resulting typed state.

## Design Conventions

### Runtime Constants And Compile-Time Unions

Each finite vocabulary is represented by an `as const` object plus a union derived from its values. This pattern provides both:

- runtime constants for comparisons, serialization, and rendering decisions;
- compile-time exhaustiveness and protection against unsupported literal values.

Consumers should prefer the exported constants when comparing values and the exported types when declaring props, state, or function signatures.

### Discriminated Branching

`type` on `MessageOwner` and the constant-backed unions are intended to support explicit branching. New owner, role, approval, or connection values should be added deliberately because downstream renderers and state machines may need corresponding behavior.

### Separation Of Concerns

The module separates concepts that may look similar but have different meanings:

- `MessageRole` describes conversational protocol role;
- `OwnerType` describes message ownership or source;
- `AuthorType` describes display attribution;
- `AssistantType` identifies the assistant persona;
- `ApprovalBlockVariant` describes the viewer's permitted presentation;
- `ChatApprovalPartStatus` describes an individual tool-part outcome.

Keeping these concepts separate prevents a UI concern from being mistaken for a transport concern or a security boundary from being mistaken for an assistant identity.

## Extension Guidance

When extending the module:

1. Add the new runtime value to the appropriate constant object.
2. Keep the derived union based on `keyof typeof` value indexing so it updates automatically.
3. Audit consumers that switch on the affected type, especially message renderers, approval blocks, connection indicators, and transport adapters.
4. Preserve the client approval safety rule: client-facing approval blocks must never expose raw commands or scripts.
5. Keep optional metadata optional when it is not available for every owner category.
6. Update protocol fixtures or integration contracts in the chat protocol layer when a value is serialized across a transport boundary.

## Testing Considerations

Tests for consumers of Chat Types Chat should verify:

- every supported literal renders or transitions as intended;
- unknown or terminal connection states do not appear as connected;
- approval blocks select the correct admin or client presentation variant;
- `failed` and `unknown` approval-part states are not presented as successful approval;
- email owners use address and name metadata without requiring a platform user record;
- assistant owners can display model, model name, and provider metadata independently;
- relative avatar URLs are resolved by the host before being passed to image components;
- quick actions preserve stable identifiers while labels change only through intentional product behavior.

## Summary

Chat Types Chat is the shared type vocabulary for the OpenFrame chat system. Its constant-backed unions define valid chat identities, roles, owners, assistant personas, approval outcomes, approval visibility, and connection states. `MessageOwner` and `QuickAction` provide the two reusable structural contracts needed to attribute messages and represent user-triggered actions. The module remains deliberately behavior-free so the chat engine, transport, and UI layers can evolve while sharing a stable, type-safe contract.
