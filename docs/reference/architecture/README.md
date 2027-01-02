# OpenFrame OSS Frontend

## Purpose

OpenFrame OSS Frontend is the desktop and web frontend application for the OpenFrame platform. It combines a Rust desktop runtime with TypeScript and React-based frontend applications, shared frontend-core capabilities, and NATS-based messaging.

The repository publishes the Rust `openframe_console` application and consumes shared functionality from:

- `@flamingo-stack/openframe-frontend-core` version `0.0.1124`
- `openframe_common` version `v0.0.77`
- `async_nats` version `0.53.1`

Repository: [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend)

## Repository Structure

The repository is organized around application code, desktop integration, and shared platform capabilities:

```text
apps/web
apps/mobile
nats.rs/async-nats/src
openframe-oss-lib/clients/openframe-common/src
openframe-oss-lib/openframe-frontend-core
.github/workflows
```

The shared frontend-core areas documented by the repository index include:

- Components — React UI, chat, Mingo, entity cards, tickets, navigation, and shared presentation.
- Chat Protocol — Message contracts, stream decoding, persistence, tool calls, citations, attachments, and approvals.
- Hooks — Domain, chat, NATS, API, state, platform, and UI integration hooks.
- Types — Shared TypeScript contracts for devices, tickets, chat, billing, settings, platform integration, and content.
- Utils — Cross-cutting logic for navigation, formatting, attachments, devices, tickets, URLs, storage, and browser behavior.
- Contexts — Host-provided runtime capabilities for navigation, chat, page topics, and API configuration.
- NATS — Browser and Tauri-facing NATS connections, subscriptions, reconnection, and JetStream streams.
- Embed Shims — Compatibility adapters for Next.js APIs in embedded or non-Next.js hosts.
- Styles — Shared sizing, image, layout, and responsive breakpoint contracts.
- Schemas — Contact and meeting-booking validation contracts.
- Loading Standard — Static analysis for consistent loading-state behavior.
- Platform Domains — Canonical platform URLs, host aliases, origins, and cookie-domain selection.
- Scripts and Oxlint Config — Shared build, formatting, icon, stylesheet, and linting tooling.
- Assets and Fixtures — Packaged visual assets and protocol fixtures.

## Architecture Overview

The application layer consumes shared frontend capabilities, connects to platform APIs and NATS services, and renders web or desktop experiences.

```mermaid
flowchart TD
    App[\"OpenFrame Applications\"] --> Web[\"apps/web\"] 
    App --> Mobile[\"apps/mobile\"]
    App --> Desktop[\"Rust Desktop Runtime\"]

    Web --> FrontendCore[\"OpenFrame Frontend Core\"]
    Mobile --> FrontendCore
    Desktop --> Common[\"openframe_common\"]

    FrontendCore --> Components[\"Components and UI\"]
    FrontendCore --> Hooks[\"Hooks and State Integration\"]
    FrontendCore --> Types[\"Shared TypeScript Types\"]
    FrontendCore --> Utils[\"Utilities and Schemas\"]
    FrontendCore --> Chat[\"Chat Protocol and Chat Engine\"]
    FrontendCore --> Nats[\"Frontend NATS Layer\"]

    Desktop --> AsyncNats[\"async_nats 0.53.1\"]
    Common --> Auth[\"Authentication and Connection Helpers\"]
    Nats --> Services[\"NATS and JetStream Services\"]
    Hooks --> APIs[\"GraphQL, API, and Platform Services\"]
```

## End-to-End Data Flow

Frontend actions enter through shared components and hooks. Domain and chat layers normalize the data, while API, NATS, and desktop integrations provide transport and runtime services.

```mermaid
sequenceDiagram
    participant User as User
    participant UI as Frontend UI
    participant Hook as Shared Hook
    participant Transport as API or NATS Transport
    participant Service as OpenFrame Service
    participant State as Chat or Domain State

    User->>UI: Interact with application
    UI->>Hook: Invoke domain or chat operation
    Hook->>Transport: Send request or subscribe
    Transport->>Service: Deliver authenticated request
    Service-->>Transport: Return response or stream
    Transport-->>Hook: Decode response or event
    Hook->>State: Normalize and update state
    State-->>UI: Render updated experience
```

## Core Module Documentation

### Openframe Frontend Core Components

The primary shared React surface contains approximately 3,893 indexed components. It covers chat, Mingo, approvals, playbooks, attachments, entity cards, tickets, navigation, content, responsive UI, and host integration.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/components
```

### Openframe Frontend Core Chat Protocol

The chat protocol defines the shared message and stream model used across NATS, SSE, GraphQL history, optimistic updates, tools, approvals, citations, record cards, playbooks, and attachments.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/chat-protocol
```

### Openframe Frontend Core Hooks

The hook layer connects application features to APIs, GraphQL, NATS, chat streaming, URL state, browser APIs, authentication, attachments, devices, tickets, and settings.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/hooks
```

### Openframe Frontend Core Types

The shared type layer contains approximately 673 indexed components covering domain models, API payloads, UI props, configuration, chat, devices, remote sessions, billing, settings, and platform contracts.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/types
```

### Openframe Frontend Core Utils

The utility layer contains approximately 865 indexed components for normalization, formatting, navigation, URL handling, storage, media, device workflows, ticket workflows, chat processing, and browser behavior.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/utils
```

### Openframe Frontend Core NATS

The frontend NATS module provides browser and Tauri-facing messaging through WebSockets, including shared connections, reconnect policies, subscription restoration, request/reply, publish/subscribe, and JetStream streams.

Source area:

```text
openframe-oss-lib/openframe-frontend-core/src/nats
```

### Nats Core

The pinned `async_nats` dependency supplies the Rust NATS foundation used by the desktop runtime. It includes authentication, connection management, messaging, services, subjects, headers, and JetStream APIs.

Source area:

```text
nats.rs/async-nats/src
```

### Openframe Common Core

The `openframe_common` dependency provides shared Rust support for authentication tokens, encrypted persistence, WebSocket connection setup, reconnect behavior, platform notifications, and installed-agent protocol messages.

Source area:

```text
openframe-oss-lib/clients/openframe-common/src
```

### Runtime and Build Support

The remaining core modules provide the boundaries needed to ship the application consistently:

- **Contexts** — Host-specific providers for navigation, chat, APIs, and page state.
- **Embed Shims** — Next.js compatibility for embedded and non-Next.js hosts.
- **Platform Domains** — Environment-aware platform URL and origin resolution.
- **Schemas** — Runtime validation for contact and meeting-booking workflows.
- **Styles** — Shared dimensions, image sizes, and layout breakpoints.
- **Loading Standard** — Static analysis for loading-state correctness.
- **Scripts and Oxlint Config** — Formatting, icon generation, stylesheet tooling, and lint enforcement.
- **Assets and Fixtures** — Runtime visual assets and integration-test contracts.

## Delivery

Continuous integration builds the application container image for testing and releases:

```text
ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend
```

The repository is an application rather than a reusable downstream library. Its primary role is to assemble shared OpenFrame frontend and desktop capabilities into runnable web and console experiences.