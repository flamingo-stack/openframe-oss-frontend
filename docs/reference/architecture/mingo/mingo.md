# Mingo

Mingo is OpenFrame's technician-facing AI workspace. It provides a unified chat experience for administrators, connects conversations to the page and records currently being worked on, supports attachments and approvals, and exposes AI-assisted actions across the OpenFrame console.

The implementation is centered in `apps/web/src/app/(app)/mingo`. It is a host integration around the shared `@flamingo-stack/openframe-frontend-core` chat engine rather than an independent chat renderer. The host supplies OpenFrame-specific transport, GraphQL documents, routing, context, models, attachment APIs, stores, onboarding, and operational refresh behavior.

## Responsibilities

Mingo is responsible for:

- Running one shared chat session for all visible Mingo surfaces.
- Loading active and archived administrator conversations.
- Streaming the selected conversation over the NATS JetStream live tail.
- Sending messages, stopping generation, and resolving tool approvals.
- Attaching the current page, current record, recent records, selected context items, and uploaded files to each message.
- Showing conversation status such as working, approval required, and unread reply.
- Providing context search and record-reference chips for tickets, policies, queries, and remembered conversations.
- Offering model selection, token usage, compaction, onboarding, and launcher integrations.
- Refreshing product lists after Mingo creates scripts, schedules, policies, tickets, or knowledge-base content.

Mingo does not own the underlying ticket, fleet, Relay, authentication, billing, or NATS implementations. It adapts those application services and the shared frontend-core chat protocol to the administrator chat experience.

## Module Structure

The module tree groups the implementation into the following areas:

| Area | Purpose |
| --- | --- |
| `attachments` | Creates, completes, polls, previews, downloads, and deletes chat uploads. |
| `chat` | Synchronizes the Mingo-first route with the selected dialog. |
| `context` | Defines record references, page context, context search, mention chips, and context memory. |
| `hooks` | Configures the unified chat engine, row status, automatic read state, and command labels. |
| `home/needs-you` | Composes approvals, critical incidents, and escalated tickets into a person-focused queue. |
| `models` | Reads and changes a dialog's model and manages new-chat model drafts. |
| `providers` | Owns the singleton session, runner, external store, error boundary, and usage hydration. |
| `services` | Exposes mutation wrappers for dialog and approval operations. |
| `stores` | Holds navigation context, dialog rows, created-entity refresh epochs, compaction, launch requests, and usage. |
| `tour` | Implements the Getting Started onboarding conversation and its interactive steps. |
| `utils` | Converts live and server dialog state into list-row statuses. |

The supplied component inventory also includes shared shell components under `components/mingo-shell`, shared chat primitives from `openframe-frontend-core`, and application services under `lib` and the tickets area. Those components are dependencies of Mingo's runtime, not separate Mingo domain implementations.

## Architecture Overview

```mermaid
flowchart TD
    Surface["Chat surfaces"] --> Provider["MingoChatProvider"]
    Provider --> Runner["MingoChatRunner"]
    Runner --> Engine["Shared chat engine"]
    Engine --> History["Dialog and history GraphQL"]
    Engine --> Transport["NATS live tail and commands"]
    Engine --> Stores["Mingo stores"]
    Transport --> Agent["AI agent chat gateway"]
    History --> Agent
    Engine --> Context["Page and record context"]
    Engine --> Attachments["Chat attachment uploader"]
    Engine --> Models["Dialog model selection"]
    Surface --> Tour["Getting Started tour"]
    Surface --> NeedsYou["Needs you queue"]
    Context --> Product["OpenFrame product pages"]
    NeedsYou --> Product
```

## Singleton Session Model

`MingoChatProvider` is mounted once around the application layout. It does not run the chat engine immediately. A visible surface registers with `useMingoChatSurface`, and the provider starts the runner when at least one surface is registered and the workspace is enabled.

This design prevents duplicate dialog lists and duplicate live-tail subscriptions. The provider tracks two independent counts:

- **Surface count** controls whether the chat state runs.
- **Thread-view count** controls whether the active thread is considered visible to the technician.

The dock can keep the live tail active while the full chat page is not visible. Consequently, notifications are suppressed and replies are auto-read only when a thread-view surface is registered. The external `MingoChatStore` publishes the runner's state through `useSyncExternalStore`, allowing the dock and the full-page chat to consume the same state without placing the runner inside either surface.

```mermaid
sequenceDiagram
    participant Layout as "Application layout"
    participant Provider as "Mingo provider"
    participant Surface as "Chat surface"
    participant Runner as "Chat runner"
    participant Agent as "AI agent"
    Layout->>Provider: Mount with workspace and identity gates
    Surface->>Provider: Register visible surface
    Provider->>Runner: Mount one runner
    Runner->>Agent: Read dialogs and selected history
    Runner->>Agent: Subscribe to administrator message subject
    Agent-->>Runner: Stream conversation chunks
    Runner-->>Provider: Publish unified chat state
    Provider-->>Surface: Expose shared state
    Surface->>Provider: Unregister when hidden
    Provider->>Runner: Unmount after last surface leaves
```

## Unified Chat Engine

`useMingoUnifiedChatState` is the central application adapter. It calls the shared `useChatEngine` once and supplies Mingo-specific implementations.

### History

The history backend uses the shared GraphQL document factories for dialog lists and message pages. Mingo requests:

- Administrator agent dialogs only.
- Active, action-required, on-hold, and resolved statuses for the active list.
- Pending approval and unread fields for row indicators.
- Token usage fields when the usage feature is enabled.
- Attachment fields only after feature flags have resolved and only when chat attachments are enabled.

GraphQL responses are posted to `/chat/graphql`. `postMingoGraphql` distinguishes transport failures, refused queries, partial data, and unresolved top-level data. Every response carrying dialog nodes updates the dialog-row store with a request-order tick so an older in-flight response cannot restore stale unread state after a read mark.

### Transport

The transport uses `jetStreamLiveTail` with the administrator message topic and NATS WebSocket configuration from the application. It supports replay so a reconnect can recover missed chunks. Commands are delegated to the ticket service:

| Operation | Host operation |
| --- | --- |
| Send | `sendMessage` with administrator chat type and the current context snapshot. |
| Stop | `stopDialogGeneration`. |
| Approve | `resolveApprovalRequest(requestId, true)`. |
| Reject | `resolveApprovalRequest(requestId, false)`. |

Successful sends and approval decisions emit dashboard activity events. Failed sends use Mingo-specific refusal text, while failed approval actions show a destructive toast.

### Conversation Lifecycle

The engine supports creating, renaming, archiving, unarchiving, copying a canonical dialog link, and optionally compacting chat memory. Newly created dialogs may carry an incident identifier, an intent, and a selected model. A model draft is consumed after creation and optimistically seeds the new dialog's model query.

## Context Architecture

Mingo sends two related kinds of context:

1. **Selected context items** are explicitly picked in the context picker, such as a ticket, policy, or query.
2. **Navigation context** describes the page being viewed, the open entity, and up to five recently viewed entities.

The wire reference is intentionally small:

```text
ContextRef = { type: OpenFrameRecordKind, id: string }
```

Labels and descriptions are client-only display metadata. They are retained in picker and recent-view state, then removed when the message payload is built. The selected context limit is ten items, and the recent-view limit is five.

### Navigation Context Store

`mingo-context-store` tracks `openView`, `recentViews`, and a transient pending flag. Detail pages call `useTrackOpenView` while their entity is loaded. When the detail page changes or unmounts, the old open view is rolled into a deduplicated, most-recent-first recent list. The store persists only recent views.

The open view is deliberately not persisted: after a reload there may be no mounted detail page that can validate it. Logout calls `clearMingoContext`, clearing both memory and storage so one user's entity labels cannot appear in a later session on a shared browser.

`useMingoContextMemory` presents the same store to the composer. Removing an item deletes it rather than demoting it to recent history, matching the technician's explicit forget action.

### Page Context

`resolvePageContext` maps the current URL to a bounded `PageContext` payload. It recognizes:

- Named pages such as the dashboard, Mingo home, approvals, and notifications.
- List pages with module, section, search, tab, and normalized filters.
- Entity pages whose title can include the tracked open entity.
- Settings pages and other navigation modules.

Sort keys, pagination keys, layout parameters, and refresh parameters are excluded from filters. Device status selections are folded into the same semantics used by the Devices page, including the client-outdated filter. Values are clipped to agent limits before sending.

`pageContextHref` chooses the page under the chat sheet. On a full chat route it prefers the page that opened the chat; on mobile it also considers the page where a new chat began.

### Context Picker Sources

The picker uses shared `ContextItemsList` components with suspense-backed data sources:

- **Tickets** use cursor-paginated GraphQL from the AI-agent.
- **Policies** use Fleet REST search and client-side incremental paging.
- **Queries** use Fleet REST search with page-based incremental paging.
- Relay-backed entity sources are supplied by the corresponding host context components described in the module tree.

Every source uses a page size of ten. Search changes reset client paging, while infinite sources retain their loaded pages for the current search.

### Mention Chips

Mention chips resolve their display labels asynchronously and degrade safely:

- Ticket chips query the AI-agent GraphQL API and link to the ticket dialog.
- Policy and query chips query Fleet REST and link to their monitoring pages.
- Conversation-memory chips query the AI-agent for the earlier chat title and link to the canonical Mingo dialog route.
- A failed lookup keeps a useful fallback label and may remove the link; an unavailable conversation is explicitly rendered as unavailable.

The client temporarily converts raw database identifiers to Relay global identifiers for GraphQL-resolvable record chips. Raw identifiers remain on the wire because the context resolvers and record links currently expect them.

## Attachment Flow

The attachment adapter in `mingo-attachment-uploader` implements the shared `OpenFrameAttachmentUploader` contract against `/chat/api/v1/chat-attachments`.

```mermaid
flowchart LR
    Select["Select file"] --> Create["Create upload resource"]
    Create --> Presigned["Upload bytes to presigned URL"]
    Presigned --> Complete["Complete upload"]
    Complete --> Scan["Server scans file"]
    Scan --> Poll["Poll status"]
    Poll --> Ready["Ready with token estimate"]
    Poll --> Failed["Failed with normalized error"]
    Ready --> Send["Send attachment id with message"]
    Send --> Access["Fetch short-lived download or preview URL"]
```

The adapter maps backend states `UPLOADING`, `SCANNING`, `READY`, and `FAILED` to shared states. It preserves recognized attachment error codes, normalizes unknown failures to `UPLOAD_FAILED`, and translates an unreadable content failure to `UNREADABLE` where the server has completed its content check. A draft upload can be deleted if it leaves the composer unsent.

The uploader binds an upload to the current dialog when one exists. For a new chat, the message send binds the staged file to the dialog created for that message.

## Dialog Selection And Routing

`useChatPageSelection` synchronizes the Mingo-first URL with the engine's selected dialog without allowing the page and dock to fight each other.

- A URL `id` is applied once to the session selection.
- Before selection lands, changes from the existing dock are not treated as page navigation.
- After landing, a selected-dialog change updates the URL, while clearing selection returns to Mingo home.
- A missing dialog is latched long enough for the runner to toast it, then the dead selection is removed.
- A transient load error keeps the selection and exposes `retry`.
- Retrying deliberately drops and reselects the same dialog so the engine performs a fresh read.

The runner owns the session-level dialog error toast. It distinguishes an unavailable conversation from a temporary failure and ensures multiple surfaces do not duplicate the toast.

## Dialog Row State And Read Tracking

The shared dialog list does not carry all of Mingo's row-only state, so `mingo-dialog-rows-store` records it separately:

- Server streaming state.
- Pending approval and approval request identifier.
- Owner user identifier.
- Unread reply count.
- Creation time and Relay node identifier.
- A logical read timestamp used to reject stale responses.

`useMingoDialogRowStatus` combines server state for closed dialogs with the open dialog's live stream and message history. Status precedence is:

1. `working` while a response is streaming.
2. `approval` while an unresolved approval card is pending.
3. `unread` when the owner has unread replies and the row is not currently on screen.
4. No status otherwise.

`useMingoDialogAutoRead` marks replies read only for the dialog owner, only while the thread is on screen, and only after session activity indicates a person is present. It marks when the thread becomes visible and when a reply ends. Concurrent marks are coalesced, and a failed mark triggers a dialog reread rather than silently leaving the optimistic zero in place.

## Model Selection And Usage

Model selection is feature-gated by `ai-mingo-chat-model-selection`. For an existing dialog, the client reads and updates `model`, `effectiveModel`, and `modelTokenBudget` through GraphQL. A null selected model means the tenant default.

For a new dialog, the selection is held in `mingo-model-draft-store` until the chat engine creates the dialog. The selection menu is locked while a response streams, a mutation is pending, the dialog is archived, or compaction is running. Model changes are broadcast across tabs with `BroadcastChannel` and invalidate the active dialog query in other tabs.

The comparison UI supplies provider-specific descriptions, release dates, recommendation labels, token rates, and optional USD-per-million-token prices. The footer states that chats are not used to train AI models and that providers may retain requests and responses for up to thirty days.

Usage data is kept outside the unified chat hook in `mingo-usage-store`. A Relay-backed hydrator writes company usage into the store, while the chat state combines it with the active dialog's token usage only when the usage feature is enabled.

## Needs You Queue

The Mingo home queue is a client-side composition of three existing sources:

- Pending technician approvals.
- New critical incidents.
- Tickets escalated by an end user to Tech Required.

There is no combined backend feed. Each source is independently gated, loaded, and isolated behind `NeedsYouSourceBoundary`. A failed source reports its retry callback and offline state without preventing other sources from loading.

`resolveNeedsYou` waits until all enabled sources have answered, then:

1. Sorts candidate rows newest first.
2. Removes dismissed rows whose dismissal is newer than the row's need time.
3. Removes older duplicate subjects already represented by a newer row.
4. Keeps the first three queue rows.
5. Produces category counts in incidents, approvals, tickets order.

Each row contains a destination, a reason, supporting detail, a timestamp, and subject identifiers. `needsYouMingoPrompt` turns that data into a focused prompt that names the entity, explains why it needs attention, identifies the relevant page, and asks Mingo to resolve it.

## Created-Entity Refreshes

Mingo tools can create records outside the page's local mutation path. `mingo-created-entities-store` maps successful executed tool chunks to affected product lists:

| Tool family | Refreshed list |
| --- | --- |
| Script and schedule creation | Relay epoch for scripts or schedules. |
| Knowledge-base article or folder creation | Knowledge-base Relay epoch. |
| Policy creation | Monitoring policy query invalidation. |
| Ticket creation | Ticket list and board-column query invalidation. |

Only the affected list is refreshed. Relay lists use a deferred epoch so existing rows remain visible while new data loads.

## Launchers And Cross-Page Actions

`mingo-launcher-store` provides a one-request handoff to the composer dock. Supported requests are:

- Send a prompt in a new chat.
- Open a prefilled draft with text and context chips.
- Start an empty chat.
- Start an intent chat for creating a particular entity.
- Open an existing dialog.
- Show the command catalog's “What to ask?” view.

The dock consumes each request once and retains requests raised before it mounts. This allows incidents, tickets, setup, Help Center surfaces, and other product areas to invoke Mingo without importing or duplicating the chat engine.

## Getting Started Tour

The onboarding tour is a named conversation titled “Welcome to OpenFrame”. It is recorded in onboarding progress so it can be resumed across devices. The tour adds a local greeting, renders the Getting Started block above the composer, and offers steps for:

- Devices.
- Tickets.
- Scripting.
- Monitoring.
- Logs.
- Incidents.
- Knowledge Management.

Each step contains prompts and a destination page. Device-specific prompts use a record-link reference when the first device is available, otherwise they use a safe “my device” fallback. A successful prompt marks the step complete in the background. The tour can be finished, skipped with confirmation, or closed without ending onboarding. The block remembers list or grid presentation across pages and tabs.

The software-management feature flag changes one Devices action from checking installed software and vulnerabilities to checking disk space. A Tickets step can also open the Fae client assistant when the current shell supports that handoff.

## Error Handling And Resilience

Mingo uses several layers of failure isolation:

- The runner boundary prevents a chat-state crash from blanking the application shell.
- Surfaces receive an error and can request a clean runner retry.
- GraphQL refused queries are distinguished from temporary failures.
- Partial GraphQL data is accepted when the requested top-level data remains usable.
- Attachment status reads are retried by the shared uploader; an individual failed status request does not become a misleading attachment failure state.
- Mention lookups render fallback chips instead of breaking message prose.
- Needs You sources fail independently.
- Dialog read failures are silent to the user and corrected with a reread.
- Dialog selection distinguishes not-found from retryable load errors.

## External Runtime Dependencies

Mingo consumes the following repository artifacts recorded for OpenFrame OSS Frontend:

| Artifact | Role |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` at `0.0.977` | Chat engine, chat protocol, attachment contracts, context picker primitives, GraphQL document factories, shared chat components, and UI behavior. |
| `async_nats` from the NATS Rust Client | Runtime NATS support used by the broader application delivery stack and native integration. |

The web Mingo implementation also consumes application-local services for API requests, Fleet requests, ticket operations, Relay data, feature flags, routing, analytics, authentication, and stores. Their contracts should be treated as integration boundaries when changing Mingo.

## Change Considerations

When modifying Mingo:

- Keep the provider singleton. Mounting another unified-chat hook creates another list and live-tail subscription.
- Preserve the raw-versus-global identifier distinction until backend context and Relay identifiers are unified.
- Update page context limits and record-kind tables together when adding a new context type.
- Add an attachment state or error mapping in the host adapter only when the shared protocol supports it.
- Preserve owner and on-screen checks before changing read behavior.
- Update list refresh handling when adding a tool that creates a product record.
- Keep feature-gated GraphQL fields behind the corresponding flag to remain compatible with older agents.
- Treat `mingo-context-store` data as sensitive session context and clear it on logout.
- Keep all user-visible route references aligned with the application's route definitions rather than inventing paths.

## Component Inventory Covered

The supplied core components cover attachment upload and status normalization, page and record context, context picker sources, mention chips, context memory, dialog selection, unified engine configuration, automatic read state, row status, command labels, dialog model APIs, model comparison, model drafts, model selection, provider and runner lifecycle, API mutation wrappers, compaction, navigation context, created-entity refresh, dialog rows, launch requests, usage, onboarding, and tour presentation. The module tree also identifies additional Mingo-related shell and shared-library components whose detailed source was not included in the supplied component excerpts.
