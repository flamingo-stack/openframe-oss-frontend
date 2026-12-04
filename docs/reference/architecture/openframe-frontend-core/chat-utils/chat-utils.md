# Chat Utils

Chat Utils is the shared utility layer for OpenFrame chat experiences. It contains deterministic helpers for chat state, message processing, conversation history, attachments, navigation, citations, icons, tool calls, approvals, and presentation decisions.

The module is part of the published `@flamingo-stack/openframe-frontend-core` package and is consumed by the OpenFrame OSS Frontend web application. It contains 182 documented components organized around pure utilities, protocol adapters, state transitions, and presentation-policy functions.

## Purpose

Chat Utils provides reusable boundaries between chat data and chat UI. Its components:

- Normalize chat protocol data into display-ready values.
- Reconcile persisted history with live streaming messages.
- Manage conversation identifiers and conversation-list operations.
- Process attachments through validation, upload, status, and display stages.
- Resolve navigation destinations and new-tab behavior.
- Format citations, source rows, tool calls, tickets, and system events.
- Coordinate chat lifecycle events, scripted streams, approvals, and escalation states.
- Resolve named icons and shared compact-card styles.

The module is primarily a library layer. Most utilities are pure and side-effect free, while explicitly scoped adapters handle browser storage, HTTP requests, event listeners, and upload orchestration.

## Architecture Overview

```mermaid
flowchart LR
    Protocol["Chat Protocol And Runtime Data"] --> Utils["Chat Utils"]
    Utils --> State["Chat State And History"]
    Utils --> Attachments["Attachment Lifecycle"]
    Utils --> Presentation["Presentation Policies"]
    Utils --> Navigation["Navigation Decisions"]
    Utils --> Integrations["Chat Integrations"]
    State --> ChatUI["Chat UI Components"]
    Attachments --> ChatUI
    Presentation --> ChatUI
    Navigation --> ChatUI
    Integrations --> ChatUI
```

Chat Utils sits between the chat protocol and consuming surfaces such as Mingo chat, Guide chat, inline entity cards, source rows, message bubbles, approval cards, and attachment trays.

## Internal Organization

```mermaid
flowchart TD
    ChatUtils["Chat Utils"] --> Core["Core Chat Processing"]
    ChatUtils --> Conversation["Conversation And History"]
    ChatUtils --> Attachments["Attachments"]
    ChatUtils --> Navigation["Navigation And Links"]
    ChatUtils --> Sources["Sources And Citations"]
    ChatUtils --> Tools["Tools Approvals And Tickets"]
    ChatUtils --> Icons["Icons And Card Styling"]
    ChatUtils --> Events["Events And Stream Coordination"]

    Core --> Stream["Chat Stream"]
    Core --> Historical["Process Historical Messages"]
    Core --> Display["Thread Display"]

    Conversation --> Storage["Chat Conversation Storage"]
    Conversation --> ConversationsApi["Chat Conversations Api"]
    Conversation --> Merge["History Merge"]

    Attachments --> Validation["Openframe Attachment Validation"]
    Attachments --> Upload["Openframe Attachment Upload"]
    Attachments --> Tray["Openframe Attachment Tray"]
    Attachments --> View["Openframe Attachment View"]
```

## Data Flow

```mermaid
sequenceDiagram
    participant Source as Chat Source
    participant Utils as Chat Utils
    participant State as Chat State
    participant UI as Chat UI

    Source->>Utils: Provide protocol messages or events
    Utils->>Utils: Normalize, reduce, classify, or format data
    Utils->>State: Return stream, history, attachment, or dialog state
    State->>UI: Expose display-ready state
    UI->>Utils: Request navigation, prompts, labels, or actions
    Utils-->>UI: Return deterministic presentation decisions
```

## Core Components Documentation

The module's component documentation is organized around the following core areas:

- **Chat Processing:** `chat-stream`, `process-historical-messages`, `extract-incomplete-message-state`, `thread-display`, and `scripted-stream`.
- **Conversation Management:** `chat-conversation-storage`, `chat-conversations-api`, `chat-day-label`, and `history-merge`.
- **Attachments:** `openframe-attachment-validation`, `openframe-attachment-upload`, `openframe-attachment-tray`, `openframe-attachment-view`, and `chat-attachment-markdown`.
- **Navigation:** `chat-nav-resolution`, `nav-anchor-props`, `decide-new-tab`, `execute-navigation`, `is-cross-origin-url`, and `new-tab-rel`.
- **Sources and Cards:** `cited-sources-utils`, `source-row-cta`, `card-destination-utils`, `compact-card-classes-and-skeleton`, and `chip-styles-and-action-class`.
- **Tools and Approvals:** `tool-call-helpers`, `tool-part-display`, `agent-status-and-approval-utils`, `auto-continuation-directive`, and `ticket-receipt`.
- **Events and Hooks:** `ask-ai-events`, `slash-dispatch-utils`, and related chat adapter and stream coordination utilities.
- **Icons and Integrations:** `icon-library`, `icon-loading`, `icon-refs`, `icon-registry`, `external-app-urls`, and `clickup-task-type-utils`.

These component pages provide the detailed contracts, responsibilities, data models, and architectural context for each utility. Chat Utils should be extended by adding focused components to the appropriate area rather than placing UI-specific behavior into a general-purpose helper.