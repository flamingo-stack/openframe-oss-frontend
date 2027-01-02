# Chat Mingo Graphql History

The Chat Mingo Graphql History module adapts the shared Mingo GraphQL protocol to the chat engine's history backend. It lets a host application provide one authenticated GraphQL posting function while the module handles message-page retrieval, dialog-list pagination, dialog lookup, token usage, mutations, optional capabilities, and conversion into the chat engine's common records.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. Its source is in the [Mingo Graphql History implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/mingo-graphql-history.ts).

## Purpose and Scope

Chat Mingo Graphql History is an integration boundary between two contracts:

- The Mingo GraphQL documents and response shapes from the shared chat protocol.
- The chat engine's `ChatHistoryBackend`, `FetchDialogMessagesResult`, `FetchDialogsResult`, `ChatDialogRecord`, and `DialogItem` contracts.

The module is intentionally host-neutral. The host owns the GraphQL client, authentication, transport errors, and image URL resolution. The module owns query construction, variables, pagination mapping, capability flags, user-error handling, dialog normalization, and the retry-sparing policy for token-usage splits.

It covers two related responsibilities:

1. **History retrieval**: create a function that reads a dialog's messages page by page.
2. **Dialog management**: create the operations used by a dialog list and dialog header, including active and archived lists, lookup, rename, archive, unarchive, and compaction.

## Position in the Chat Architecture

The module sits below the chat engine and above the shared Mingo GraphQL protocol. UI components and engine hooks consume the normalized history backend rather than constructing GraphQL requests themselves.

```mermaid
flowchart LR
    HostApp["Host application"] -->|"authenticated post"| History["Chat Mingo Graphql History"]
    Engine["Chat engine"] -->|"history backend contract"| History
    History -->|"queries and mutations"| Protocol["Mingo GraphQL protocol"]
    Protocol -->|"GraphQL documents"| Endpoint["Host /chat/graphql endpoint"]
    History -->|"normalized records"| Engine
    Engine -->|"dialog rows and messages"| UI["Mingo chat UI"]
```

The module is part of the `chat-engine` area in the component tree. It works alongside the chat transport and unified-chat state contracts, while the surrounding Mingo chat history and list components are responsible for rendering and interaction.

## Public API

### `MingoGraphqlPost`

`MingoGraphqlPost` is the required host adapter:

```typescript
type MingoGraphqlPost = <T>(
  query: string,
  variables: Record<string, unknown>,
) => Promise<T>;
```

The function must resolve to the GraphQL `data` payload, not the complete transport response. It must reject when GraphQL cannot produce usable data. A rejection may expose `refused: true` to indicate that the server rejected the schema or query itself.

The module does not create a client, add authentication headers, select an endpoint, or serialize the request. These concerns remain with the host.

### `MingoGraphqlError`

`MingoGraphqlError` is an error type for failures where the server refused to execute the requested query. Its `refused` property distinguishes a permanent capability or schema mismatch from a temporary failure:

- `refused: true`: the query is not supported or failed GraphQL validation; repeating it is not expected to help immediately.
- `refused: false` or an ordinary error: a network failure, server error, or other temporary failure; a later attempt may succeed.

The implementation checks the `refused` shape rather than requiring the exact class. This permits a host to use its own copy of the shared library without breaking refusal detection.

### `MingoGraphqlHistoryOptions`

`MingoGraphqlHistoryOptions` configures `createMingoGraphqlHistory`:

| Option | Meaning |
| --- | --- |
| `chatType` | Restricts messages and token usage to one chat side, such as the operator's Mingo chat. |
| `email` | Requests email sender and envelope data for email-to-ticket messages. |
| `attachments` | Requests message attachments and ticket-file receipt data. |
| `appliedRules` | Requests the saved Mingo rules used by answers. |
| `appliedSessionNotes` | Requests session notes used by answers. |
| `approvalRuleScopes` | Requests pending approval capabilities. |
| `playbookCommand` | Requests the playbook command associated with a message. |

Each capability option accepts either a boolean or a function returning a boolean. A function is evaluated for every message-page request, allowing a host to change capability selection as backend state changes.

### `createMingoGraphqlHistory`

```typescript
createMingoGraphqlHistory(
  post: MingoGraphqlPost,
  options?: MingoGraphqlHistoryOptions,
): (params: FetchDialogMessagesParams) => Promise<FetchDialogMessagesResult>
```

The returned function accepts a dialog ID, an optional cursor, and a page limit. It builds the Mingo messages query with the selected capabilities, builds the corresponding variables, and maps the connection through `mingoMessagesPage`.

When the server returns no message connection, the result is an empty page with a null cursor. Otherwise, the shared protocol mapper supplies the messages and next cursor in the chat engine's expected shape.

### `MingoGraphqlDialogsOptions`

`MingoGraphqlDialogsOptions` controls dialog-list and dialog-record behavior:

| Option | Meaning |
| --- | --- |
| `agentTypes` | Agent identities whose dialogs are included. The documented Mingo example is `['ADMIN']`. |
| `statuses` | Statuses shown by the active dialog list. |
| `chatType` | Chat side whose token usage is shown on a dialog record. |
| `pendingApproval` | Includes pending approval state in list rows when supported. |
| `unread` | Includes unread reply counts when supported. |
| `imageUrlOf` | Converts a stored Mingo image into an absolute host-served image URL. |
| `tokenUsageSplit` | Enables the additional token-usage split query. |
| `attachments` | Requests the attachment count when reading an individual dialog. |

### `createMingoGraphqlDialogs`

```typescript
createMingoGraphqlDialogs(
  post: MingoGraphqlPost,
  options: MingoGraphqlDialogsOptions,
): Pick<
  ChatHistoryBackend,
  | 'fetchDialogs'
  | 'fetchArchivedDialogs'
  | 'fetchDialog'
  | 'renameDialog'
  | 'archiveDialog'
  | 'unarchiveDialog'
  | 'compactDialog'
>
```

The returned object provides the operations required by the Mingo dialog list and dialog header. The factory captures the list filters and keeps token-split pause state private to that backend instance.

## Dialog List Behavior

Active dialog pages use the configured `agentTypes` and `statuses`. Optional scope filtering maps the engine's `my` and `all` values to the GraphQL values `MY` and `ALL`. Search is sent as a nullable value, and the page size and cursor are forwarded as `first` and `after`.

All pages use descending `lastActivityAt` ordering. The cursor therefore follows the most recently active dialog first. A page reports a next cursor only when GraphQL reports `hasNextPage`; otherwise it returns `null`.

Archived dialogs are a separate list. The factory ignores the active-list status configuration for this operation and requests the `ARCHIVED` status with pending approvals disabled.

```mermaid
flowchart TD
    ListRequest["Dialog list request"] --> Filters["agent types, statuses, scope, search"]
    Filters --> Query["Mingo dialogs query"]
    Query --> Sort["lastActivityAt descending"]
    Sort --> PageInfo["edges and pageInfo"]
    PageInfo --> Map["dialogItemOfNode for each node"]
    Map --> Result["dialog rows and next cursor"]
    Result --> More{{"has next page?"}}
    More -->|"yes"| ListRequest
    More -->|"no"| Done["complete list"]
```

## Dialog Normalization

`dialogItemOfNode` converts a `MingoDialogNode` into the shared `DialogItem` used by list rows and headers.

| GraphQL value | Normalized value |
| --- | --- |
| `dialogId` | Raw dialog ID. It is deliberately not replaced by a global ID because selection, active-dialog checks, and the NATS subject use the raw value. |
| `status === 'ARCHIVED'` | Boolean `archived`. |
| `title` | The title, or `New Chat` when absent. |
| `createdAt` and `lastActivityAt` | A JavaScript `Date` timestamp, preferring last activity. |
| `attachmentCount` | Included only when it is numeric. |
| `owner.userId` and user fields | Optional owner identity with a name and resolved avatar URL. |
| A young untitled dialog | `awaitsTitle: true` for up to ten minutes after creation. |

The generated-title marker prevents a newly created dialog from being treated as permanently untitled while the backend is still producing its title. A future-created or invalidly dated node does not receive the marker unless its computed age is a finite non-negative value within the ten-minute window.

## Individual Dialog Reads

`fetchDialog` performs two reads in parallel:

1. The dialog query, optionally including attachment information.
2. The token-usage split query, when enabled and not paused.

A missing dialog returns `null`. A present dialog becomes a `ChatDialogRecord` containing:

- The normalized `DialogItem`.
- Token usage for the configured `chatType`.
- A stream state of `IDLE`, `STREAMING`, or `null` for any other server value.

Token usage selects the first matching usage entry. If no entry exists for the selected chat, the record has `tokenUsage: null`. Known numeric split values are copied only when the backend reports a number; an unknown split is omitted rather than represented as zero. Base token values default to zero when absent.

```mermaid
sequenceDiagram
    participant UI as Mingo UI
    participant Backend as Chat History Backend
    participant Post as Host GraphQL Post
    participant Graph as Mingo GraphQL API

    UI->>Backend: fetchDialog(dialogId)
    par dialog record
        Backend->>Post: dialog query
        Post->>Graph: authenticated request
        Graph-->>Post: dialog node
    and optional token split
        Backend->>Post: token usage split query
        Post->>Graph: authenticated request
        Graph-->>Post: split node or refusal
    end
    Backend->>Backend: normalize dialog and usage
    Backend-->>UI: ChatDialogRecord or null
```

## Token-Usage Split Resilience

The split query is supplementary. The dialog record remains usable when the split is unavailable.

- The split query waits at most four seconds.
- After a timeout, split reads pause for one minute so a slow resolver does not delay every dialog record.
- After a refusal, split reads pause for thirty minutes because the backend likely does not support the requested fields.
- A temporary non-refusal failure pauses nothing; the next read can retry.
- A late request that eventually reports a refusal can extend the refusal pause after the initial timeout.
- Pause deadlines only move forward, so an older in-flight request cannot shorten a newer pause.

This policy isolates optional capability failures from the primary dialog read and is particularly useful for long-lived desktop or mobile shells that may span backend deployments.

## Mutations and User Errors

The dialog factory exposes four mutations:

| Operation | Shared document | Input |
| --- | --- | --- |
| Rename | `MINGO_RENAME_DIALOG_MUTATION` | Dialog ID and title |
| Archive | `MINGO_ARCHIVE_DIALOG_MUTATION` | Dialog ID |
| Unarchive | `MINGO_UNARCHIVE_DIALOG_MUTATION` | Dialog ID |
| Compact | `MINGO_COMPACT_DIALOG_MUTATION` | Dialog ID |

All mutations use the same internal helper. The helper posts an `{ input }` object, selects the operation's response field, and calls `throwOnUserErrors`. Consequently, GraphQL transport errors reject through `post`, while domain-level user errors are also surfaced rather than silently treated as successful mutations.

## Message History Flow

The history factory evaluates capability functions at request time. This ensures that every page reflects the host's current feature decisions and prevents a factory created earlier from permanently freezing those choices.

```mermaid
flowchart TD
    Request["Fetch message page"] --> Options["Evaluate capability options"]
    Options --> Variables["Build dialog ID, chat type, cursor, and limit"]
    Variables --> MessageQuery["Build Mingo messages query"]
    MessageQuery --> Post["Host GraphQL post"]
    Post --> Connection{{"messages connection present?"}}
    Connection -->|"no"| Empty["Empty messages and null cursor"]
    Connection -->|"yes"| Mapper["mingoMessagesPage"]
    Mapper --> Page["Messages and next cursor"]
```

The optional fields affect downstream rendering without changing the history adapter's public result shape. For example, attachments can be drawn below a message, applied rules can be shown below an answer, and playbook commands can be displayed beside a message timestamp by consumers of the normalized message data.

## Capability and Compatibility Semantics

Several options request fields that are not available on every backend. The module documents these as compatibility-sensitive capabilities:

- Email fields require email-to-ticket support.
- Attachment fields require chat attachment support.
- Applied rules and session notes require compatible Mingo Memory support.
- Approval scopes require a compatible approval-capability backend.
- Playbook commands are intended for operator chats on a backend with playbook support.
- Token usage splits require the supplementary fields and query to be available.

The host should decide which options to enable for its backend. If the host's posting layer classifies an unsupported schema as a refusal, the refusal can be used to disable or defer optional reads. The primary history and dialog operations do not depend on the optional token split being available.

## Data Contracts and Dependencies

The implementation imports its GraphQL documents and protocol mappers from the shared `chat-protocol/mingo-graphql` area. The important protocol dependencies are:

- Dialog and message connection types.
- Dialog and message query builders.
- Message variables and page mapping.
- Dialog token usage split query.
- Rename, archive, unarchive, and compact mutations.
- User-error extraction and throwing.

It also consumes the chat engine's transport and unified-state contracts, including `ChatHistoryBackend`, `ChatDialogRecord`, `DialogTokenUsage`, `FetchDialogsParams`, and `FetchDialogMessagesParams`.

```mermaid
classDiagram
    class MingoGraphqlPost {
        <<function>>
        +post(query, variables) Promise~data~
    }
    class MingoGraphqlHistoryOptions {
        +chatType
        +email
        +attachments
        +appliedRules
        +appliedSessionNotes
        +approvalRuleScopes
        +playbookCommand
    }
    class MingoGraphqlDialogsOptions {
        +agentTypes
        +statuses
        +chatType
        +pendingApproval
        +unread
        +imageUrlOf
        +tokenUsageSplit
        +attachments
    }
    class MessageHistoryFetcher {
        +fetchMessages(params) Promise~page~
    }
    class DialogHistoryBackend {
        +fetchDialogs
        +fetchArchivedDialogs
        +fetchDialog
        +renameDialog
        +archiveDialog
        +unarchiveDialog
        +compactDialog
    }
    MingoGraphqlPost --> MessageHistoryFetcher : supplies transport
    MingoGraphqlPost --> DialogHistoryBackend : supplies transport
    MingoGraphqlHistoryOptions --> MessageHistoryFetcher : configures
    MingoGraphqlDialogsOptions --> DialogHistoryBackend : configures
```

## Operational Considerations

### Authentication and Tenant Boundaries

The host's `post` implementation is responsible for authentication and tenant selection. The module forwards dialog IDs, filters, cursors, search terms, and mutation inputs supplied by the engine or configured list. It does not independently enforce authorization.

### Pagination

Consumers should retain the returned cursor and pass it back for the next request. Dialog pages are ordered by last activity, so records may change position as conversations receive new messages. Message pagination follows the cursor returned by the shared Mingo message connection mapper.

### Images

Stored owner images are not assumed to be directly renderable. When `imageUrlOf` is supplied, the host resolves the image through its image service. If resolution is unavailable, the owner remains present but `avatarUrl` is `null`.

### Optional Reads

Optional fields should be enabled only when the target backend supports them. The token split has explicit timeout and refusal backoff; other optional capabilities rely on the host's GraphQL error classification and the backend's normal error handling.

## Testing and Verification Focus

Changes to this module should preserve the following behaviors:

- Message page queries forward the current cursor, limit, chat type, and per-page capability decisions.
- A null message connection becomes an empty page rather than an exception.
- Dialog pages use configured agent types and statuses, map `my` and `all` scopes correctly, and return the GraphQL end cursor only when another page exists.
- Archived dialogs use the dedicated archived status and omit pending approvals.
- Dialog IDs remain raw IDs.
- Untitled young dialogs receive the generated-title marker, while older untitled dialogs do not.
- Invalid or unsupported stream states normalize to `null`.
- Token usage selects the configured chat entry and omits unknown split values.
- Split timeouts do not block the dialog record and apply the intended pause.
- Refused split queries apply the longer pause, while temporary failures remain retryable.
- Mutations surface both transport failures and user errors.
- Owner names and image URLs are normalized without creating an owner when no owner ID exists.

## Summary

Chat Mingo Graphql History provides the reusable GraphQL-backed history implementation for Mingo conversations. Its central design is separation of concerns: the host supplies authenticated posting and image resolution, the shared protocol supplies documents and response mappers, and this module supplies the chat engine's stable history backend. Dialog and message pagination, optional message capabilities, normalized list records, mutation handling, and resilient token usage enrichment are all kept behind that backend boundary.
