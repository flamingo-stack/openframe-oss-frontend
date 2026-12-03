# Openframe Frontend Core

## Purpose

Openframe Frontend Core is the shared frontend component and utility library used by OpenFrame OSS Frontend. The repository consumes it as the `@flamingo-stack/openframe-frontend-core` package at preview version `0.0.977`.

The module centralizes reusable functionality for:

- OpenFrame chat, streaming, attachments, approvals, citations, and entity cards.
- Application navigation, layouts, responsive panels, headers, and sidebars.
- Shared UI primitives, forms, tables, filters, pagination, loading states, and accessibility behavior.
- Device, ticket, script, software, notification, video, documentation, and knowledge-base features.
- Authentication, runtime configuration, endpoint routing, embedded hosts, and platform integration.
- Shared TypeScript types, schemas, hooks, utilities, styles, and design-system conventions.

The documented module source contains approximately 3,890 components under:

`openframe-oss-lib/openframe-frontend-core/src`

## Architecture Overview

Openframe Frontend Core is organized as a layered, host-controlled library. Feature components consume shared contracts, hooks, utilities, and runtime contexts rather than owning application routes or deployment-specific configuration.

```mermaid
flowchart TD
    host["OpenFrame OSS Frontend"]
    package["Openframe Frontend Core Package"]
    contexts["Runtime Contexts"]
    contracts["Types and Schemas"]
    hooks["Hooks and State"]
    features["Feature Components"]
    ui["Shared UI Components"]
    utils["Utilities and Policies"]
    transports["NATS and SSE Adapters"]

    host --> package
    package --> contexts
    package --> contracts
    package --> hooks
    package --> features
    package --> ui
    package --> utils
    package --> transports
    features --> hooks
    features --> ui
    hooks --> contracts
    hooks --> contexts
    hooks --> utils
    transports --> contexts
    transports --> contracts
```

## Core Runtime Flow

Host applications provide data, navigation, authentication, endpoint configuration, and persistence callbacks. Frontend Core supplies the shared rendering and orchestration behavior.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Context as Runtime Contexts
    participant Hook as Shared Hooks
    participant Feature as Feature Component
    participant UI as UI Primitives
    participant API as API or Transport

    Host->>Context: Register runtime configuration
    Host->>Feature: Provide records and callbacks
    Feature->>Hook: Request state or data behavior
    Hook->>Context: Read endpoints and integration settings
    Hook->>API: Fetch or subscribe
    API-->>Hook: Return data or stream events
    Hook-->>Feature: Expose normalized state
    Feature->>UI: Render shared presentation
    UI-->>Host: Emit user actions
```

## Repository Structure

The module is grouped into the following major areas:

| Area | Representative Scope |
| --- | --- |
| `src/components/chat` | Chat presentation, chat engine, stream processing, attachments, approvals, Mingo surfaces, and entity cards |
| `src/components/features` | Devices, tickets, scripts, software, video, remote sessions, policies, onboarding, media, and other product workflows |
| `src/components/navigation` | Application shells, headers, sidebars, mobile navigation, panels, drawers, and work areas |
| `src/components/ui` | Buttons, inputs, tables, filters, dialogs, badges, loading primitives, Markdown, pagination, and common controls |
| `src/components/layout` | Page shells, headings, title blocks, detail layouts, and responsive page composition |
| `src/components/contexts` | Assistant runtime, chat runtime, endpoint runtime, and page-topic integration contexts |
| `src/hooks` | API, NATS, platform, URL-state, responsive-layout, media, form, onboarding, and interaction hooks |
| `src/types` | Chat, ticket, device, platform, vendor, content, navigation, user, media, and integration contracts |
| `src/utils` | URL handling, formatting, navigation, storage, Markdown, media, security, attribution, and domain utilities |
| `src/styles` | Shared component-size, image-size, and responsive-layout conventions |
| `src/nats` | Browser and Tauri NATS clients, shared connections, providers, and subscriptions |
| `src/schemas` | Shared contact and meeting-booking validation contracts |

## Core Components Documentation

### Chat Components

Chat is the largest cross-cutting area of the module. Its documentation covers:

- `chat-components` for reusable chat views and interaction primitives.
- `chat-engine` and `chat-stream` for transport-neutral orchestration and reducer-backed stream state.
- `chat-hooks` for adapters, attachments, identity, history, subscriptions, and unified chat state.
- `chat-protocol-core` for message, chunk, citation, attachment, approval, and history contracts.
- `chat-types-*` for component, message, network, processing, entity, and unified-state types.
- `entity-cards` for typed chat results, record navigation, disclosure panels, and media presentations.
- `chat-utils` for navigation, citations, attachments, tool calls, icons, history, and message-processing helpers.

### Application Shell and Navigation

The navigation and layout documentation covers:

- `navigation-app-layout` for the complete application shell.
- `navigation-app-header` and `navigation-site-header` for application and public-site headers.
- `navigation-navigation-sidebar` and related sidebar modules for grouped, sectioned, responsive navigation.
- `navigation-app-layout-work-area` for coordinated page and chat columns.
- `navigation-app-layout-side-panel` and `navigation-app-layout-drawer` for secondary surfaces.
- `layout-page-container`, `layout-page-layout`, `layout-page-heading`, and `layout-title-block` for page composition.

### Feature Modules

Feature documentation is organized around the product capabilities reused by the host application:

- `features-devices` for device lists, cards, filters, selectors, and status presentation.
- `features-tickets` modules for ticket centers, ticket rows, live updates, replies, notes, attachments, and detail drawers.
- `features-scripts` for script libraries, schedules, editing, and execution history.
- `features-software` for software installation and update workflows.
- `features-remote-session` for consent, active sessions, chat, participants, recordings, and lifecycle states.
- `features-video-*` for video selection, playback, captions, previews, clips, bites, and walkthroughs.
- `features-knowledge-base` and `docs` for document browsing, article presentation, navigation, and content loading.
- `features-notifications` for notification state, drawers, tiles, approvals, and transient surfaces.
- `features-board` for responsive ticket workflow boards with pointer, keyboard, and touch interactions.

### Shared UI and Loading Components

The shared UI documentation covers reusable presentation primitives such as:

- `ui-data-table` for responsive tables, selection, filtering, pagination, resizing, and expandable rows.
- `ui-actions-menu` for menus, nested actions, mobile navigation, and lazy loading.
- `ui-markdown-engine` and related Markdown modules for parsing, sanitization, links, embeds, Mermaid, streaming, and typography.
- `ui-loading-scope`, `loading-region`, and `loading-unified-skeleton` for layout-stable and accessible loading states.
- `ui-field`, `ui-input`, `ui-textarea`, `ui-autocomplete`, and picker components for form controls.
- `ui-status-badge`, `ui-tag`, `ui-progress-bar`, and related components for status and metadata presentation.
- `ui-file-upload`, `ui-file-manager`, attachment lists, galleries, and media controls.
- `ui-tab-navigation`, `ui-filter-modal`, `ui-search-input`, and pagination components for list and catalog experiences.

### Runtime, Transport, and Integration Components

The integration documentation covers:

- `contexts-chat-runtime-context` for chat endpoints, navigation behavior, identity, and storage configuration.
- `contexts-endpoints-runtime-context` for host-provided API endpoint paths.
- `utils-embed-auth-adapter-registry` and `utils-embed-authed-fetch` for embedded authentication.
- `nats-core`, `nats-provider`, `nats-shared-connection`, and `nats-use-nats-subscription` for NATS lifecycle and subscriptions.
- `utils-sse-subscription` for authenticated Server-Sent Events.
- `embed-shims-next-dynamic`, `embed-shims-next-image`, and `embed-shims-next-navigation` for Next.js-compatible embedded deployments.
- `platform-domains`, `utils-platform-identity`, and `utils-app-config` for platform identity and deployment-aware configuration.

## Dependency and Ownership Boundary

OpenFrame OSS Frontend consumes Frontend Core as an upstream package. Application routes, data fetching decisions, authentication setup, persistence, and host-specific navigation remain in the application. Shared visual behavior, contracts, reusable hooks, transport adapters, and integration boundaries are maintained by Openframe Frontend Core.

This separation allows the same components to support the OpenFrame web application, embedded surfaces, and other compatible hosts while preserving consistent behavior across platforms.