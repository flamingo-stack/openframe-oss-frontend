# Mingo Session Orchestration

## Purpose

Mingo Session Orchestration is the web application's single-session coordination layer. It mounts one unified chat state for all visible surfaces, connects it to GraphQL history and the NATS JetStream live tail, and publishes it through an external store.

## Components

- `MingoChatProvider` gates the session with `enabled`, counts surfaces, tracks thread visibility, and keeps compaction watchers alive while enabled.
- `useMingoUnifiedChatState` configures the shared chat engine, Mingo transport, GraphQL readers, context capture, approvals, model selection, usage, refresh, and dialog status.
- `MingoChatRunner` is the sole state runner. It publishes snapshots, tracks active-dialog visibility, and owns dialog error toasts.
- `MingoChatRunnerBoundary` isolates runner crashes and exposes retry through the store.
- `MingoChatStore` bridges the runner and surfaces through `useSyncExternalStore`, using field identity checks to avoid redundant updates.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Waiting: Enabled
    Waiting --> Running: Surface registers
    Running --> Running: Another surface registers
    Running --> Waiting: Last surface unregisters
    Running --> Failed: Runner throws
    Failed --> Running: Retry
    Waiting --> Disabled: Disabled
    Disabled --> [*]
```

A surface calls `useMingoChatSurface` to start the runner and `useMingoChat` to read it without starting it. `useMingoChatThreadOnScreen` separately marks the active thread visible. Subscription therefore remains distinct from on-screen status.

## Data Flow

```mermaid
flowchart LR
    Surface["Chat Surface"] --> Snapshot["Snapshot Send Context"]
    Snapshot --> Ticket["Ticket Service"]
    Ticket --> Agent["AI Agent"]
    Agent --> Subject["admin-message Subject"]
    Subject --> Engine["Chat Engine"]
    Engine --> Store["MingoChatStore"]
    Store --> Surface
    Engine --> Graphql["chat/graphql"]
    Graphql --> Engine
```

Outgoing messages are bounded to ten context items and five recent views. The current view is removed from recent views. GraphQL supplies durable dialog and message data, while the replayable NATS tail supplies live chunks. Sends, stops, approvals, rejections, attachments, and playbook inputs are adapted by the application transport.

## Failure Boundaries

Runner failures become `MingoChatSnapshot.error` and do not blank the application shell. Dialog errors distinguish missing conversations from transient failures. Missing dialogs are deselected after settlement; transient failures retain selection for recovery. Message refusals become user-facing text, and approval failures return cards to an actionable state with a toast.

## Maintainer Invariants

- Mount the provider once around all possible surfaces.
- Call the unified state hook only from the runner.
- Never create a second list poll or live tail per surface.
- Capture page context at send time.
- Preserve partial GraphQL data when top-level data is usable.
- Keep active-dialog visibility separate from subscription state.
- Invalidate dialog lookups after dialog mutations.
