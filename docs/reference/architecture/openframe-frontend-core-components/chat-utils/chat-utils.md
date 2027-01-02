# Chat Utils

## Purpose

Chat Utils is the shared utility layer for OpenFrame chat experiences. It is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend.

The module coordinates chat presentation, navigation, attachments, conversation history, tool calls, approvals, citations, icons, scripted streams, and message-state interpretation. Its utilities are primarily pure or presentation-focused, keeping rendering, transport, persistence, and application orchestration in higher-level components.

The indexed module contains **2,806 components** and is located within the broader OpenFrame Frontend Core component tree, which contains **3,893 components**.

## Repository Structure

```text
openframe-oss-lib/openframe-frontend-core/src/components
└── chat-utils
    ├── activity-layout-utils
    ├── agent-status-utils
    ├── approval-display-utils
    ├── ask-ai-events-utils
    ├── card-destination-utils
    ├── chat-attachment-markdown-utils
    ├── chat-conversation-storage-utils
    ├── chat-conversations-api-utils
    ├── chat-engine
    ├── chat-hooks
    ├── chat-stream
    ├── cited-sources-utils
    ├── command-argument-utils
    ├── execute-navigation-utils
    ├── history-merge-utils
    ├── icon-loading-utils
    ├── openframe-attachment-tray-utils
    ├── process-historical-messages-utils
    ├── scripted-stream-utils
    ├── source-row-cta-utils
    ├── thread-display-utils
    ├── tool-call-helpers-utils
    ├── tool-part-display-utils
    └── turn-drawing-utils
```

The complete module also includes utilities for chat entities, message parts, attachment validation and uploads, navigation, ticket receipts, playbooks, icons, records, and UI integration.

## Architecture Overview

Chat Utils sits between protocol data, application services, and chat presentation components. It transforms incoming messages and interaction state into renderable models, navigation decisions, upload state, and display metadata.

```mermaid
flowchart LR
    Protocol["Chat Protocol and Historical Data"] --> Utilities["Chat Utils"]
    Runtime["Chat Runtime and Transport"] --> Utilities
    User["User Interactions"] --> Utilities
    Utilities --> State["Chat State and Reducers"]
    Utilities --> Presentation["Chat Presentation Components"]
    Utilities --> Navigation["Navigation and External Links"]
    Utilities --> Attachments["Attachment Upload and Display"]
```

## Core Component Areas

| Area | Responsibility |
| --- | --- |
| **Chat Engine and Hooks** | Manage chat sessions, dialog lifecycle, transport adapters, streaming turns, navigation, attachments, and shared chat state. |
| **Chat Stream** | Reduce streamed message chunks, batch deltas, update dialogs, and apply message mutations. |
| **History and Message Processing** | Reconstruct persisted conversations, merge historical and realtime messages, and preserve chronological display state. |
| **Thread and Turn Display** | Determine visible message parts, author identity, working indicators, approvals, and assistant-turn rendering behavior. |
| **Tool and Approval Utilities** | Format tool calls, map tool-part state to display data, resolve approval visibility, and expose tool identity presentation. |
| **Attachment Utilities** | Validate files, manage upload workflows, track attachment-tray state, render attachment Markdown, and determine send eligibility. |
| **Navigation Utilities** | Resolve destinations, build anchor properties, determine new-tab behavior, execute navigation, and support embedded-host routing. |
| **Source and Card Utilities** | Prepare citations, source rows, record cards, related content, and external application destinations. |
| **Command and Playbook Utilities** | Parse command arguments, resolve command records, dispatch slash commands, build prompts, and model scripted conversations. |
| **Icon Utilities** | Resolve named, generated, Lucide, brand, social, and vendor icons with on-demand loading. |
| **Presentation Helpers** | Provide status schemes, chip classes, compact-card styles, day labels, compliance displays, and other shared visual decisions. |

## Representative Data Flow

```mermaid
flowchart TD
    Input["User Input or Incoming Chat Event"] --> Engine["Chat Engine and Hooks"]
    Engine --> Transport["SSE, NATS, or Host Transport"]
    Transport --> Stream["Chat Stream Processing"]
    Stream --> History["History and Message Merge"]
    History --> Display["Thread and Turn Display Utilities"]
    Display --> Cards["Messages, Tools, Approvals, and Source Cards"]
    Engine --> Attachments["Attachment Validation and Upload Utilities"]
    Attachments --> Composer["Chat Composer and Attachment Tray"]
    Cards --> Navigation["Navigation Utilities"]
    Navigation --> Host["Hub, Embedded Host, or External Destination"]
```

## Core Components Documentation

The module’s detailed component documentation is organized under the following core areas:

- **Activity Layout Utils** — maps activity and playbook parts to display positions and collapsible runs.
- **Approval Display Utils** — determines inline approval behavior and compliance presentation.
- **Card Destination Utils** — resolves record-card and related-content destinations.
- **Chat Attachment Markdown Utils** — converts attachment parts into safe Markdown and shared rendered content.
- **Chat Conversations API Utils** — provides the conversation-list API boundary for listing, renaming, archiving, and restoring dialogs.
- **Chat Nav Resolution Utils** and **Execute Navigation Utils** — handle embedded navigation, host routes, same-page navigation, and external opening.
- **History Merge Utils** and **Process Historical Messages Utils** — reconcile persisted history with realtime chat state.
- **Openframe Attachment Tray Utils**, **Openframe Attachment Upload Utils**, and **Openframe Attachment Validation Utils** — implement the attachment state, upload, and validation pipeline.
- **Scripted Stream Utils** and **Demo Conversation Script Utils** — produce deterministic conversation playback for previews and demonstrations.
- **Source Row CTA Utils** and **Cited Sources Utils** — prepare citations, source rows, actions, and grouped source displays.
- **Tool Call Helpers Utils** and **Tool Part Display Utils** — convert tool-call protocol data into user-facing titles, arguments, results, execution rows, and approval cards.
- **Thread Display Utils** and **Turn Drawing Utils** — define visibility, author, activity, and assistant-turn rendering rules.

## Ownership and Dependency

Chat Utils is maintained in the OpenFrame OSS Library and delivered to this application through:

```text
@flamingo-stack/openframe-frontend-core
Pinned package reference:
https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124
```

The application consumes these shared utilities rather than maintaining duplicate implementations locally. The corresponding source area is:

```text
openframe-oss-lib/openframe-frontend-core/src/components/chat-utils
```