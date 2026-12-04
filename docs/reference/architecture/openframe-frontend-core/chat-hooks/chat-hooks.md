# Chat Hooks

## Purpose

The **Chat Hooks** module provides the React hook layer for OpenFrame chat experiences. It coordinates chat state, transport adapters, dialog history, streaming, attachments, identity, suggestions, image handling, and UI behavior across Guide and Mingo surfaces.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` package and consumed by OpenFrame OSS Frontend. The repository dependency is pinned to version `0.0.977`.

## Repository Structure

| Area | Path | Components |
|---|---|---:|
| Chat Hooks | `openframe-oss-lib/openframe-frontend-core/src/chat-hooks` | 66 |
| Chat Protocol Core | `openframe-oss-lib/openframe-frontend-core/src/chat-protocol-core` | 165 |
| Chat Engine | `openframe-oss-lib/openframe-frontend-core/src/chat-engine` | 30 |
| Chat Engine Hooks | `openframe-oss-lib/openframe-frontend-core/src/chat-engine-hooks` | 4 |
| Chat Thread Hooks | `openframe-oss-lib/openframe-frontend-core/src/chat-thread-hooks` | 1 |
| Chat Stream Turns | `openframe-oss-lib/openframe-frontend-core/src/chat-stream-turns` | 5 |
| Chat Components | `openframe-oss-lib/openframe-frontend-core/src/chat-components` | 78 |
| Consuming Web Application | `apps/web` | — |

## Architecture Overview

Chat Hooks sits between chat UI components, runtime configuration, transport adapters, and the shared chat engine.

```mermaid
flowchart TD
    Runtime["Chat Runtime Configuration"] --> Hooks["Chat Hooks"]
    Hooks --> Engine["Chat Engine"]
    Hooks --> Protocol["Chat Protocol Core"]
    Hooks --> Transports["Chat Transport Adapters"]
    Transports --> SSE["SSE Adapter"]
    Transports --> NATS["NATS Adapter"]
    Hooks --> UI["Chat Components"]
    Engine --> UI
    Protocol --> Engine
```

## Core Responsibilities

- **Conversation State:** Manage active dialogs, archived conversations, pagination, search, rename, archive, and restore operations.
- **Streaming:** Subscribe to live chat events, reconcile historical chunks, handle reconnects, and support deterministic scripted playback.
- **Transport Integration:** Adapt SSE, NATS WebSocket, and JetStream delivery to the shared chat engine.
- **Attachments:** Handle file intake, validation, uploads, status polling, previews, cancellation, and image galleries.
- **Chat Identity:** Resolve server-provided identity, authentication tier, display information, and attachment eligibility.
- **Chat Discovery:** Load ask prompts, slash commands, empty-state configuration, and contextual suggestions.
- **Rendering Support:** Resolve proxied image URLs, stabilize shallow values, close overlays on navigation, and provide collapsible content behavior.
- **Unified Chat:** Expose a consistent `UnifiedChatState` while switching between Guide and Mingo implementations.

## Data Flow

```mermaid
sequenceDiagram
    participant Surface as Chat Surface
    participant Hook as Chat Hook
    participant Runtime as Runtime Context
    participant Transport as Chat Transport
    participant Engine as Chat Engine
    participant Server as Chat Backend

    Surface->>Hook: Configure chat state
    Hook->>Runtime: Read endpoints and identity
    Hook->>Transport: Initialize active adapter
    Transport->>Server: Fetch history or publish message
    Server-->>Transport: Return history or stream events
    Transport->>Engine: Normalize chat events
    Engine-->>Hook: Update unified state
    Hook-->>Surface: Expose messages and actions
```

## Core Component Documentation

The main Chat Hooks documentation areas are:

- **Unified Chat Hooks** — selects the active Guide or Mingo implementation and exposes `UnifiedChatState`.
- **SSE Chat Adapter Hooks** — connects the chat engine to the hub’s SSE API, history, persistence, and slash commands.
- **NATS Chat Adapter Hooks** — connects the shared chat engine to NATS WebSocket live delivery.
- **NATS Dialog Subscription Hook** — manages dialog-scoped NATS subscriptions, decoding, reconnection, and cleanup.
- **JetStream Dialog Subscription Hook** — provides ordered JetStream consumers, replay, and recovery signaling.
- **Chunk Catchup Hook** — merges historical chunks with buffered live events while preventing gaps and duplicates.
- **Managed Dialog List Hooks** — provides shared cursor pagination, search, optimistic updates, and dialog mutations.
- **Chat Dialog Manager Hook** — coordinates active and archived dialog navigation and confirmation actions.
- **Chat Attachment Hooks** — manages staged files, validation, signed uploads, progress, cancellation, and ready attachments.
- **OpenFrame Attachment Uploads Hooks** — orchestrates the complete composer attachment lifecycle.
- **OpenFrame File Intake Hooks** — normalizes picker, drop, and paste interactions into file input.
- **OpenFrame Attachment Status Poll Hooks** — batches server status checks for uploaded files.
- **OpenFrame Attachment Previews Hooks** — resolves and caches temporary image preview URLs.
- **Chat Identity Hooks** — resolves identity and server-side chat capabilities.
- **Ask Prompts Hooks** — loads and coordinates contextual suggested questions.
- **Slash Commands Hooks** — provides debounced command suggestions and command registry access.
- **Empty State Config** — loads configurable greetings, suggested queries, and knowledge-source settings.
- **Chat Card Item Hook** — resolves compact inline card references into complete entity records.
- **Proxied Image URL Hook** — applies runtime and host-specific image URL resolution.
- **Chat Attachment Image Gallery Hook** — provides delegated image expansion and gallery navigation.
- **Scripted Stream Hook** — plays prepared stream frames with deterministic timing.
- **Stable Shallow Hooks** — preserves shallowly equivalent references to reduce unnecessary renders.
- **Close On Navigation Hook** — closes persistent overlays when the route pathname changes.
- **Collapsible Hook** — measures content and supplies animated expanded or collapsed styles.

These components depend on the neighboring **Chat Protocol Core**, **Chat Engine**, **Chat Components**, and **Chat Stream Turns** areas for message types, state transitions, rendering contracts, and stream processing.

## Module Boundary

Chat Hooks owns client-side coordination and React-facing state. Backend authorization, persistence, endpoint behavior, and message production remain responsibilities of the configured host services and transport implementations.