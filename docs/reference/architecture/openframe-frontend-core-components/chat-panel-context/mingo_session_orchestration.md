# Mingo Session Orchestration

Mingo Session Orchestration is the web application's single-session coordination layer for Mingo AI chat. It creates one chat engine for the active workspace, shares that engine with every visible chat surface, connects the engine to GraphQL history and a NATS JetStream live tail, and translates application-specific context and commands into the chat protocol.

The module is intentionally an orchestration boundary rather than a visual component. The shared chat engine and UI primitives come from the OpenFrame frontend core library. The application supplies the Mingo transport, GraphQL readers, authorization-sensitive behavior, page context, model selection, approval actions, analytics, and lifecycle policy.

## Responsibilities

Mingo Session Orchestration coordinates five concerns:

- **Session lifecycle:** starts the chat state only when the workspace is enabled and at least one surface is registered.
- **Shared state:** publishes one `MingoUnifiedChat` result through an external store so the dock, chat page, and other surfaces do not create duplicate polls or subscriptions.
- **Conversation data:** reads dialog lists, dialog records, and paged message history through the Mingo GraphQL endpoint.
- **Live interaction:** subscribes to the `admin-message` NATS subject for replayable streaming updates and publishes send, stop, approval, and rejection commands.
- **Application context:** attaches the current page, current record, recent views, selected context items, attachments, and playbook inputs to outgoing messages.

The main implementation files are:

- `apps/web/src/app/(app)/mingo/providers/mingo-chat-provider.tsx` — session registration and lifecycle.
- `apps/web/src/app/(app)/mingo/providers/mingo-chat-runner.tsx` — the single state runner, error boundary, and active-view registration.
- `apps/web/src/app/(app)/mingo/providers/mingo-chat-store.ts` — the external snapshot store.
- `apps/web/src/app/(app)/mingo/hooks/use-mingo-unified-chat-state.ts` — transport, history, engine configuration, context capture, and Mingo-specific state.

## Architecture Overview

The provider surrounds the application layout, while the runner is mounted beside the layout only when a surface needs chat state. Surfaces consume the published snapshot rather than invoking the unified chat hook themselves.

```mermaid
flowchart TD
    AppShell["App Shell"] --> Provider["MingoChatProvider"]
    Provider --> Registration["Surface Registration"]
    Registration --> Runner["MingoChatRunner"]
    Runner --> UnifiedState["useMingoUnifiedChatState"]
    UnifiedState --> Engine["OpenFrame Chat Engine"]
    UnifiedState --> History["Mingo GraphQL History"]
    UnifiedState --> Transport["Mingo Chat Transport"]
    Runner --> Store["MingoChatStore"]
    Store --> Surfaces["Chat Surfaces"]
    Transport --> Nats["NATS JetStream"]
    Transport --> Api["Ticket and Chat API"]
    History --> Graphql["Chat GraphQL Endpoint"]
```

### Core Components

#### MingoChatProvider

`MingoChatProvider` owns the session-level lifecycle. It receives two gates from the application shell:

- `enabled` indicates a signed-in session with an unlocked workspace.
- `identityEnabled` is passed through to surfaces that manage their own chat identity provider.

The provider maintains counts for registered chat surfaces and registered thread views. The chat runner is mounted when `enabled` is true and at least one surface is registered. A separate compaction watcher remains mounted for the enabled session so a compaction started from a panel can finish and report after that panel closes.

The provider does not mount a chat identity provider itself. This preserves the identity behavior expected by other application surfaces, while still allowing Mingo surfaces to receive the identity gate.

#### MingoChatRunner

`MingoChatRunner` calls `useMingoUnifiedChatState` exactly once for the session. It publishes the resulting state into `MingoChatStore`, registers the active dialog when its thread is on screen, and owns the session-level dialog error toast.

The runner returns no visual output. This keeps chat state independent from the layout tree and prevents one surface from remounting the orchestration layer when navigation changes.

#### MingoChatRunnerBoundary

`MingoChatRunnerBoundary` isolates failures in the state runner from the application shell. A failure is recorded in the store as an `Error`, and surfaces can render their own unavailable state and retry action. Retrying changes the runner key, which unmounts the failed runner, resets the store, and starts a fresh instance.

#### MingoChatStore

`MingoChatStore` exposes `getSnapshot`, `subscribe`, `publish`, `fail`, and `reset`. Consumers use React's `useSyncExternalStore` to observe the session snapshot.

The store avoids unnecessary updates by comparing the fields of `MingoUnifiedChat` with `Object.is`. This matters because the hook creates a result object on each render, while the individual state fields may remain unchanged.

## Lifecycle and Surface Registration

A surface that displays Mingo calls `useMingoChatSurface`. Its layout effect registers the surface before the browser paints and automatically unregisters it on unmount. A reader that only needs the current state calls `useMingoChat` and does not affect whether the runner is mounted.

The lifecycle is:

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> WaitingForSurface: enabled becomes true
    WaitingForSurface --> Running: first surface registers
    Running --> Running: additional surface registers
    Running --> WaitingForSurface: last surface unregisters
    WaitingForSurface --> Disabled: enabled becomes false
    Running --> Failed: runner throws
    Failed --> Running: surface retries
    Failed --> WaitingForSurface: last surface unregisters
    Disabled --> [*]
```

The distinction between subscription and visibility is important. The dock can keep the live tail running while the thread is not visible. The chat page registers a thread view separately. When at least one thread view is registered, the runner marks the active dialog as on screen, suppresses its notifications, and enables read-on-arrival behavior.

## Unified Chat State

`useMingoUnifiedChatState` configures the shared `useChatEngine` with Mingo-specific policy:

- `mingoThreadStore` preserves the active thread across surface changes during the running session.
- The active chat type is `ADMIN_AI_CHAT`.
- Dialog lists use the active statuses `ACTIVE`, `ACTION_REQUIRED`, `ON_HOLD`, and `RESOLVED`.
- Dialog pages contain 20 rows.
- A new conversation receives the Mingo welcome greeting.
- Owner and Admin roles can use dialog scopes; other roles receive their permitted list behavior.
- The current AI provider and display label come from the application model-status hook.
- Slash commands come from the chat runtime command endpoint.
- Tool chunks update created-entity and memory-change stores before they are returned to the engine.
- Usage-panel data is attached only when the usage feature flag is enabled.
- Model selection is added to the returned state when model selection is available.

The hook returns the engine state plus Mingo-specific values:

- `dialogStatusOf` computes the status shown at the end of each dialog row.
- `dialogNotFound` distinguishes a settled missing dialog from a temporary load failure.
- `dialogCreatedAt` exposes the creation time of the active row.
- `modelSelection` provides the active model and model-changing behavior.

## Data and Transport Flow

Mingo uses two complementary data paths. GraphQL provides durable dialog and message data, while NATS provides the live stream of updates for the open dialog.

```mermaid
flowchart LR
    Surface["Chat Surface"] --> Send["Send Request"]
    Send --> Snapshot["Snapshot Page Context"]
    Snapshot --> TicketApi["Ticket Service"]
    TicketApi --> Agent["AI Agent"]
    Agent --> Subject["admin-message Subject"]
    Subject --> LiveTail["JetStream Live Tail"]
    LiveTail --> Engine["Chat Engine"]
    Engine --> Store["Shared Snapshot Store"]
    Store --> Surface
    Engine --> Read["GraphQL Read"]
    Read --> Graphql["chat/graphql"]
    Graphql --> DialogRows["Dialog Rows and History"]
    DialogRows --> Engine
```

### Live Transport

`useMingoTransport` creates a `ChatTransport` with replay enabled. Its live tail uses the NATS WebSocket URL from `useNatsAppConfig`, subscribes to `NATS_TOPICS.ADMIN_MESSAGE`, and applies Mingo's live applied-rules processing. Reconnection uses the configured pre-reconnect callback.

The transport publishes a message only when a dialog ID exists. It sends the trimmed message text and the captured context to the ticket service, including attachment IDs and normalized playbook input when present. It also exposes commands to:

- stop generation for a dialog;
- approve an approval request, optionally carrying edited approval inputs; and
- reject an approval request.

Approval outcomes are recorded before the request is sent. Failures are recorded as well, allowing approval cards to return to a pending state while the engine's action error handler displays a user-facing failure toast.

### GraphQL History

`postMingoGraphql` posts queries and variables to `/chat/graphql`. It records the request tick for dialog-row freshness and handles three classes of response:

1. A non-success HTTP response becomes a `MingoGraphqlError`.
2. A response with errors and unresolved top-level data is rejected.
3. A response with usable data and partial resolver errors is accepted.

This prevents a flaky optional resolver from making an otherwise valid dialog look deleted. Refused queries are marked so the readers can stop requesting capabilities that a backend does not support. Dialog and history reads wait for feature flags and are wrapped with retry behavior.

The configured dialog reader requests:

- Admin agent dialogs;
- active dialog statuses;
- pending approval and unread information;
- avatar URLs;
- token-usage splits; and
- attachments when the attachment feature is enabled.

## Message Context Capture

`MingoSendContext` is the application-specific envelope around a message. It can contain selected context items, an open view, recent views, a current page, and a current list.

`snapshotSendContext` reads the relevant stores imperatively at send time. This avoids rebuilding the send function on every navigation change and ensures the message reflects the page the user is actually viewing. It combines:

- the current browser location;
- the page beneath the Mingo sheet;
- the page from which a new chat was opened on mobile;
- the current open view and recent navigation views;
- the dialog ID and opener dialog ID; and
- the Windows MDM profile capability gate.

The function filters unavailable context kinds and enforces backend limits: at most 10 context items and 5 recent views. The current open view is removed from the recent-view list to avoid sending it twice.

```mermaid
flowchart TD
    UserAction["User Sends Message"] --> Stores["Context and Sheet Stores"]
    Stores --> PageContext["messagePageContext"]
    PageContext --> Filter["Capability Filtering and Limits"]
    Filter --> Envelope["MingoSendContext"]
    Envelope --> Payload["Ticket Service Payload"]
    Payload --> Dialog["Mingo Dialog"]
```

Incident context receives additional treatment. A context item or first-message link can identify an insight. When a new chat targets an incident, the history backend gets or creates the incident dialog. Otherwise it creates an Admin dialog and includes an insight ID or intent when available.

## Conversation Creation and History Actions

The history backend supplied to the engine implements the complete dialog lifecycle:

- fetch active dialogs in the user's scope;
- fetch archived dialogs;
- fetch an individual dialog;
- fetch paged messages;
- create a dialog;
- rename a dialog;
- archive a dialog;
- unarchive a dialog; and
- compact a dialog when compact memory is enabled.

Dialog creation can apply a draft model selection. A draft is adopted by a newly created dialog or cleared when it was consumed by an incident dialog. Application-created titles are tracked so their rename operation does not produce a user-facing rename toast.

Successful archive, unarchive, create, and rename operations invalidate the `mingo-dialogs` query lookup. Failures produce descriptive destructive toasts and rethrow so the chat engine can preserve its action state.

## Read State, Refresh, and Notifications

The engine refresh policy uses a normal 60-second interval and shorter refresh windows for specific situations:

- 10 seconds while a new dialog awaits its generated title;
- 10 seconds while the current user has a reply in progress; and
- 15 seconds while the composer is busy.

Refreshes are gated by `sessionPollsAllowed`. The faster reply refresh is enabled only when one of the current user's rows is streaming, preventing another administrator's activity from causing unnecessary polling.

`useMingoDialogAutoRead` reads the active dialog when the thread is on screen and the current user is known. The dialog-row status hook combines the active dialog, streaming phase, loaded state, and visibility to classify rows as working, awaiting approval, unread reply, or inactive.

## Approval and Playbook Handling

Outgoing playbook data is normalized by `playbookInputOf`:

- absent playbooks produce no payload;
- form answers are sent as name/value pairs;
- chip-started playbooks do not claim a form start;
- playbook data is suppressed when the playbook feature is disabled, except for the supported form-answer path required by the server contract.

Approval commands use the ticket service as the command authority. The approval-refusal store records the request outcome, and the approval failure hook maps failures to an actionable toast. Analytics events distinguish sent messages, approvals, and rejections.

## Error Handling and Recovery

There are two error scopes:

1. **Runner failure:** an unexpected state error is captured by `MingoChatRunnerBoundary`, stored in the session snapshot, and delegated to each surface's own boundary.
2. **Dialog load failure:** `useDialogErrorToast` reports either an unavailable conversation or a transient opening failure. A settled missing dialog is deselected so its dead ID is not retained for reload or copied links. A transient failure keeps the selection so a retry can recover it.

A special quiet-not-found path handles a dialog restored behind another page. If that dialog is confirmed missing, it is silently deselected rather than producing a duplicate notification.

Send refusals are converted into readable thread text through `mingoSendFailureText`. Attachment-related refusals return the draft and attachment state to the composer through the engine's `sendRefused` predicate. Approval failures keep the approval card actionable and display the failure reason through the configured action-error callback.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

- Mount `MingoChatProvider` once around all possible chat surfaces.
- Call `useMingoUnifiedChatState` only from `MingoChatRunner`.
- Do not create a second live tail or dialog-list reader for an individual surface.
- Keep the runner beside, rather than inside, the visual layout so state failures cannot blank the shell.
- Capture page context at send time, not when the composer first renders.
- Preserve the GraphQL distinction between partial data and unresolved top-level data.
- Keep active-dialog visibility separate from subscription state.
- Invalidate dialog lookups after mutations that change list membership or titles.
- Preserve backend limits when accepting context from persisted stores or alternate mention paths.
- Use the shared chat engine for rendering behavior and keep Mingo-specific policy in this orchestration layer.

## Runtime Dependencies

Mingo Session Orchestration is assembled from application code and the OpenFrame frontend core library. The core library supplies the chat engine, GraphQL dialog factory, history and message types, NATS JetStream live-tail adapter, chat runtime, slash-command registry, and shared chat contracts. The application supplies Mingo's API client, ticket service, NATS configuration, feature flags, authorization gates, context stores, model stores, analytics, and error presentation.

At runtime, the module consumes the pinned OpenFrame frontend core package and NATS Rust client dependency through the repository's configured dependency graph. The orchestration code itself does not define a new network protocol; it adapts existing GraphQL, ticket-service, and NATS contracts into the shared chat engine.

## Summary

Mingo Session Orchestration provides one reliable Mingo chat session across the web application. Its provider controls when the session exists, its runner isolates and publishes the state, its store synchronizes multiple surfaces, and its unified state hook connects durable history, live NATS updates, page-aware sends, approvals, playbooks, model selection, usage, read state, and recovery behavior. The resulting design keeps chat behavior consistent while preventing duplicate subscriptions, duplicate polling, and surface-specific copies of conversation state.
