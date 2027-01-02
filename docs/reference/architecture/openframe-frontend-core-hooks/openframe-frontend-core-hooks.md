# Openframe Frontend Core Hooks

## Purpose

Openframe Frontend Core Hooks is the shared hook layer for OpenFrame web applications. It is located at [`openframe-oss-lib/openframe-frontend-core/src/hooks`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/openframe-oss-lib/openframe-frontend-core/src/hooks) and contains 294 documented components.

The module provides reusable React hooks and supporting contracts for:

- Customer, device, setup, software, ticket, and settings workflows.
- Chat orchestration, attachments, streaming, navigation, and NATS adapters.
- URL state, GraphQL variables, pagination, and API parameter management.
- Authenticated assets, image loading, downloads, access codes, and contact forms.
- Responsive layout, viewport measurement, focus management, scrolling, motion, storage, and notifications.
- Shared theme, onboarding, toast, search, and interaction behavior.

The hooks act as integration boundaries between application components and shared services such as Relay, TanStack Query, GraphQL APIs, browser APIs, NATS, MeshCentral, local storage, and the OpenFrame Frontend Core utilities.

## Architecture Overview

```mermaid
flowchart TD
    App[\"OpenFrame Web Application\"] --> Domain[\"Domain Hooks\"]
    App --> Chat[\"Chat Hooks\"]
    App --> State[\"State Hooks\"]
    App --> UI[\"UI Hooks\"]
    App --> Platform[\"Platform and Integration Hooks\"]

    Domain --> Relay[\"Relay and GraphQL\"] 
    Domain --> Query[\"TanStack Query and API Clients\"]
    Chat --> ChatEngine[\"Chat Engine and Stream State\"]
    Chat --> Transports[\"NATS, SSE, and MeshCentral\"]
    State --> URL[\"URL and Query State\"]
    State --> Navigation[\"Router and Navigation Adapters\"]
    UI --> Browser[\"Browser APIs and React Lifecycle\"]
    Platform --> Runtime[\"Runtime Contexts and Authenticated Services\"]

    Relay --> Backend[\"OpenFrame Backend Services\"]
    Query --> Backend
    Transports --> Backend
    Runtime --> Backend
```

## Module Organization

The hooks are grouped by responsibility rather than by a single backend service:

| Area | Representative Responsibilities |
| --- | --- |
| Customer and Device Hooks | Customer forms, logos, lock-screen messages, device inventory, installation, remote access, files, logs, and recordings |
| Chat Hooks | Attachments, prompts, navigation, identity, dialogs, NATS and SSE adapters, slash commands, and unified chat |
| Settings Hooks | API keys, roles, webhooks, integrated tools, grantable access, and Email To Ticket flows |
| Software and Ticket Hooks | Software actions, OS updates, ticket lists, ticket forms, status administration, and lifecycle mutations |
| State Hooks | GraphQL parsing, schema introspection, URL conversion, API parameters, query parameters, and cursor pagination |
| UI Hooks | Responsive breakpoints, focus traps, scrolling, image behavior, motion, storage, notifications, toasts, and viewport state |
| Integration Hooks | Authenticated assets, downloads, access codes, contact submissions, meeting booking, and form rescue |

## Hook Data Flow

```mermaid
sequenceDiagram
    participant View as React View
    participant Hook as Core Hook
    participant State as Cache or Local State
    participant Service as Shared Service
    participant Api as OpenFrame API

    View->>Hook: Provide inputs and lifecycle signals
    Hook->>State: Read current state
    Hook->>Service: Start query, mutation, subscription, or browser operation
    Service->>Api: Request data or perform action
    Api-->>Service: Return result or event
    Service-->>Hook: Resolve data, status, or error
    Hook->>State: Update cache or derived state
    Hook-->>View: Expose data, actions, and loading state
```

## Core Components Documentation

Detailed component documentation is organized under the `openframe-frontend-core-hooks` module. Key documentation groups include:

- **Customer Hooks** — customer creation and editing, organization mapping, logos, and Windows lock-screen messages.
- **Device Hooks** — device data access, lifecycle operations, remote sessions, files, logs, and recordings.
- **Chat Hooks** — chat attachments, prompts, dialog management, identity, navigation, streaming, and transport adapters.
- **Settings Hooks** — API-key management, grantable access, roles, webhooks, integrated tools, and mailbox verification.
- **State Hooks** — URL-backed state, GraphQL variable parsing, schema introspection, API parameters, and cursor pagination.
- **UI Hooks** — media queries, in-view detection, reduced motion, image handling, focus management, sticky layouts, search, storage, and notifications.
- **Integration Hooks** — authenticated images and assets, downloads, access-code validation, contact submission, form rescue, and meeting booking.

Some hooks are application-specific and coordinate Relay, TanStack Query, or domain services. Others are shared library primitives that provide browser-safe behavior and reusable UI policies. Together, they give OpenFrame screens a consistent way to manage asynchronous work, derived state, browser lifecycle events, and cross-component integration.

## Ownership and Dependency

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package from OpenFrame OSS Library. OpenFrame OSS Frontend consumes the pinned package preview reference recorded in the repository ecosystem metadata:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The hooks should generally remain focused on orchestration. Rendering belongs to consuming components, transport belongs to shared clients or services, and reusable browser behavior belongs to the appropriate UI or utility hook.