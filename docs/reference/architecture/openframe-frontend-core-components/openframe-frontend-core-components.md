# Openframe Frontend Core Components

## Purpose

Openframe Frontend Core Components is the primary React component surface of the shared `@flamingo-stack/openframe-frontend-core` package. It provides reusable presentation, interaction, orchestration, type, and utility components consumed by OpenFrame OSS Frontend.

The module centralizes consistent behavior for:

- Chat, Mingo, approvals, playbooks, attachments, citations, and tool calls.
- Entity cards, record links, navigation, and source presentation.
- Authors, case studies, charts, content, onboarding, and product surfaces.
- Loading states, skeletons, responsive layouts, accessibility, and shared UI composition.
- Host integration through contexts, callbacks, runtime adapters, and typed contracts.

The indexed module contains **3,893 components** at:

`openframe-oss-lib/openframe-frontend-core/src/components`

OpenFrame OSS Frontend consumes the package through the pinned preview dependency:

`@flamingo-stack/openframe-frontend-core@0.0.1124`

The library owns reusable component behavior, while the application supplies host-specific data, authentication, navigation, transport, persistence, and API integrations.

## Repository Structure

```text
openframe-oss-lib/openframe-frontend-core/src/components
├── agent-identity
├── agent-mark
├── authors
├── case-studies
├── chat
│   ├── chat-engine
│   ├── chat-hooks
│   ├── chat-message-parts
│   ├── chat-stream
│   ├── entity-cards
│   ├── playbook components
│   ├── quick-action components
│   ├── record and context pickers
│   ├── Mingo history and navigation
│   └── chat types
├── chat-utils
├── chart
├── content and Markdown components
├── forms and field components
├── loading and skeleton components
├── navigation components
├── shared UI primitives
└── feature-specific components
```

The largest areas are:

| Area | Components | Responsibility |
| --- | ---: | --- |
| `chat-utils` | 2,806 | Shared chat transformation, navigation, attachment, citation, tool-call, and display utilities. |
| Chat components | Included in the broader component tree | Conversation layout, streaming, message rendering, approvals, playbooks, history, and composer behavior. |
| Shared UI components | Included in the broader component tree | Buttons, cards, fields, menus, dialogs, loading states, typography, responsive layouts, and visual primitives. |
| Domain components | Included in the broader component tree | Authors, case studies, charts, security stories, releases, records, and other product surfaces. |

## Architecture Overview

```mermaid
flowchart TD
    HostApplication["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame Frontend Core Package"]
    CorePackage --> Components["Openframe Frontend Core Components"]
    Components --> Chat["Chat and Mingo Components"]
    Components --> Domain["Domain and Content Components"]
    Components --> SharedUI["Shared UI Primitives"]
    Components --> Hooks["Hooks and Contexts"]
    Components --> Types["Typed Contracts"]
    Components --> Utilities["Utilities and Formatters"]
    Chat --> Runtime["Host Chat Runtime"]
    Chat --> Transport["SSE or NATS Transport"]
    Chat --> Protocol["Chat Protocol"]
    Domain --> HostData["Host Supplied Data"]
    SharedUI --> DesignSystem["OpenFrame Design System"]
```

The module follows a host-integrated component-library architecture. Components render shared behavior and visual conventions, while the consuming application provides runtime capabilities such as data loading, authentication, navigation, API clients, and transport adapters.

## Chat Component Architecture

Chat is the primary subsystem within Openframe Frontend Core Components. Its layers separate protocol processing, state management, host integration, and presentation.

```mermaid
flowchart LR
    Transport["SSE or NATS Transport"] --> Stream["Chat Stream"]
    Stream --> Engine["Chat Engine"]
    Engine --> Thread["Chat Thread State"]
    Thread --> MessageParts["Chat Message Parts"]
    MessageParts --> MessageUI["Rendered Chat Messages"]
    Engine --> Composer["Chat Composer"]
    Engine --> History["Mingo Chat History"]
    MessageParts --> EntityCards["Chat Entity Cards"]
    MessageParts --> Playbooks["Chat Playbook Components"]
    MessageParts --> Approvals["Chat Approval Components"]
    HostExtensions["Chat Host Extensions"] --> MessageUI
    HostExtensions --> Composer
    HostExtensions --> EntityCards
```

The chat layers are deliberately compositional:

- **Chat Stream** applies live entries, deltas, approvals, and mutations to conversation state.
- **Chat Engine** coordinates threads, transport-independent actions, history, and dialog lifecycle.
- **Chat Message Parts** dispatches protocol parts to specialized renderers.
- **Chat Hooks** coordinates composer state, attachments, navigation, dialogs, transports, and suggestions.
- **Chat Host Extensions** lets applications supply domain-specific renderers and callbacks.
- **Chat Entity Cards** presents records referenced by messages.
- **Playbook and approval components** render structured workflows without owning backend execution.

## Core Component Responsibilities

### Shared Presentation

Components such as agent marks, identity providers, authors, charts, cards, typography, and loading primitives provide consistent visual behavior across application surfaces. They generally accept host-shaped data and avoid owning network requests or persistence.

### Chat and Mingo

The chat component family includes:

- Conversation containers, headers, composers, message rows, and skeletons.
- Mingo welcome, history, archive, rail, and dialog-management surfaces.
- Quick actions, suggestions, slash commands, and onboarding.
- Attachments, citations, sources, Markdown links, and entity cards.
- Tool-call details, approval batches, policy reviews, escalation offers, and ticket events.
- Playbook inputs, steps, activity rows, and pinned-step navigation.

### Host Integration

Contexts and extension points keep the library reusable across host applications. Hosts can provide authentication, navigation, record rendering, approval inputs, entity search, attachment handling, and chat transport behavior without forking the shared components.

### Types and Utilities

The module relies on typed contracts and utility layers for:

- Chat messages, network envelopes, entities, processing state, and unified chat state.
- Destination resolution, navigation targets, citations, source grouping, and record actions.
- Attachment validation, previews, uploads, and Markdown handling.
- Usage calculations, date formatting, icon resolution, loading behavior, and layout classes.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Runtime as Chat Runtime
    participant Core as Core Components
    participant Engine as Chat Engine
    participant Backend as Chat Backend

    Host->>Runtime: Configure identity, navigation, and capabilities
    Runtime->>Core: Provide host extensions and runtime context
    Core->>Engine: Send user input or approval decision
    Engine->>Backend: Submit chat operation
    Backend-->>Engine: Return history or stream entries
    Engine->>Core: Publish normalized thread state
    Core-->>Host: Render messages, actions, and status
```

## Core Components Documentation References

Detailed documentation is organized by component or submodule. Key references include:

- **Agent Identity** — Shared identity lookup for agent names, marks, accents, and surface tinting.
- **Agent Mark** — Agent icons and avatars backed by host-provided identity data.
- **Authors** — Author detail views and article bylines.
- **Case Studies** — Quote panels, quote strips, and experience-sharing sections.
- **Chat Engine** — Chat dialog sides, engine context, thread store, and transport.
- **Chat Hooks** — Composer, attachment, dialog, navigation, transport, and presentation hooks.
- **Chat Message Parts** — Rendering for Markdown, citations, tools, approvals, playbooks, records, and ticket events.
- **Chat Stream** — Stream reduction, delta batching, dialog stores, and message mutations.
- **Chat Entity Cards** — Record dispatch, hydration, compact cards, full cards, and source-linked presentation.
- **Chat Types** — Shared contracts for chat messages, network values, entities, processing, and unified chat state.
- **Chat Usage** — Usage panels and pure usage-formatting utilities.
- **Chat Utils** — Cross-cutting chat navigation, attachment, history, icon, source, tool-call, and rendering utilities.

The component-specific documentation is maintained alongside the generated module pages. The repository's module tree is the source of truth for component locations and component counts.

## Architectural Boundaries

Openframe Frontend Core Components is a reusable frontend layer, not a complete application runtime. It does not generally own:

- Backend data retrieval or persistence.
- Authentication implementation or session management.
- Application routing and navigation policy.
- Chat transport credentials or server connectivity.
- Domain-specific record authorization.
- Product-specific analytics and business workflows.

Those responsibilities remain with OpenFrame OSS Frontend and its host integrations. The core components expose stable contracts so those concerns can be connected without duplicating shared UI and interaction behavior.