# OpenFrame OSS Frontend

OpenFrame OSS Frontend is the application layer for OpenFrame, an AI-driven MSP operations platform. It combines a Next.js web console, Android mobile shell, native desktop integration, shared frontend infrastructure, and NATS-based real-time capabilities.

The repository provides operational workflows for technicians and administrators, including device management, customers, tickets, incidents, monitoring, scripts, software, logs, knowledge management, billing, onboarding, notifications, approvals, and Mingo AI assistance.

## Architecture Overview

The repository follows a host-and-platform architecture:

```mermaid
flowchart TD
    User["Technician or Administrator"] --> Auth["Authentication and Session Boundary"]
    Auth --> Shell["OpenFrame Application Shell"]
    Shell --> Features["Web Feature Modules"]

    Features --> Customers["Customers and Cloud Tenants"]
    Features --> Devices["Devices and Remote Sessions"]
    Features --> Tickets["Tickets and Client Chat"]
    Features --> Operations["Monitoring, Scripts, Software, Logs, and Incidents"]
    Features --> Knowledge["Knowledge Base and Onboarding"]
    Features --> Mingo["Mingo AI Workspace"]
    Features --> Settings["Settings, Billing, and Tenant Administration"]

    Features --> GraphQL["GraphQL and Relay Integration"]
    Features --> Api["Authenticated and Fleet API Clients"]
    Features --> Nats["NATS and JetStream Runtime"]
    Features --> Core["OpenFrame Frontend Core"]

    Shell --> Stores["Zustand Application Stores"]
    Shell --> Lib["Shared Lib Infrastructure"]
    Shell --> Native["Native Shell Integrations"]

    Native --> Mobile["Android Mobile Core"]
    Native --> Desktop["Desktop Runtime"]
    Mobile --> Ota["Mobile OTA Validation and Update State"]

    GraphQL --> Backend["OpenFrame Backend Services"]
    Api --> Backend
    Nats --> Backend
```

## End-To-End Data Flow

Application pages compose shared UI and domain features. Feature modules use Relay, GraphQL, REST, Fleet APIs, and NATS depending on the workflow. Shared infrastructure handles authentication, token refresh, runtime configuration, navigation, caching, native integration, and remote-session protocols.

```mermaid
sequenceDiagram
    participant User as User
    participant Web as Web Application
    participant Auth as Auth and Token Services
    participant Feature as Feature Module
    participant Data as GraphQL or REST APIs
    participant Live as NATS JetStream
    participant Core as Frontend Core

    User->>Web: Open an authenticated workflow
    Web->>Auth: Verify session and refresh tokens
    Auth-->>Web: Return session state
    Web->>Feature: Render route and feature state
    Feature->>Core: Use shared UI, hooks, types, and chat primitives
    Feature->>Data: Query or mutate operational data
    Data-->>Feature: Return normalized application data
    Feature->>Live: Subscribe to live events when required
    Live-->>Feature: Stream updates, chat events, or remote-session state
    Feature-->>Web: Update views, stores, and notifications
    Web-->>User: Present current operational state
```

## Repository Structure

The repository is organized into several application and platform layers:

- `apps/web/src/app` contains authenticated and unauthenticated Next.js application routes and feature modules.
- `apps/web/src/app/components` contains application-level composition components, approvals, billing notices, route guards, and shared shell behavior.
- `apps/web/src/app/hooks` contains reusable hooks for query state, pagination, feature flags, deployment detection, navigation, and user interaction.
- `apps/web/src/graphql` contains Relay fragments, GraphQL adapters, input normalization, domain mappers, and cache updates.
- `apps/web/src/lib` contains API clients, authentication, token refresh, runtime configuration, navigation, native integration, MeshCentral protocols, recordings, analytics, and browser utilities.
- `apps/web/src/stores` contains Zustand stores for devices, feature flags, onboarding, and desktop updates.
- `apps/mobile/android/app/src/main/java/ai/openframe/mobile` contains the Android runtime shell and native Capacitor bridge.
- `apps/mobile/android/app/src/main/java/ai/openframe/mobile/ota` contains signed OTA manifest validation, bundle safety, trial boots, rollback state, and cleanup utilities.
- `apps/mobile/android/app/src/androidTest/java/ai/openframe/mobile` contains Android instrumentation coverage for the OTA lifecycle.
- `nats.rs/async-nats/src` contains the asynchronous Rust NATS client used by the desktop runtime.

## Core Module Documentation

The following modules form the primary documentation and implementation boundaries:

### Application And Shell Modules

- **Auth** — Authentication, SSO, tenant selection, session verification, logout, and persisted user identity under `apps/web/src/app/(auth)/auth`.
- **Core Components** — Application-level shell composition, navigation, dialogs, tables, notifications, approvals, subscription locking, and Mingo integration under `apps/web/src/app/components`.
- **Hooks** — Shared client-side orchestration patterns under `apps/web/src/app/hooks`.
- **Stores** — Cross-route Zustand state under `apps/web/src/stores`.
- **GraphQL** — Relay-backed data boundaries and normalization under `apps/web/src/graphql`.
- **Lib** — Shared API, authentication, runtime, native, remote-session, and browser infrastructure under `apps/web/src/lib`.

### Operational Feature Modules

- **Customers** — Customer directory, workspaces, contacts, devices, tickets, policies, and customer-scoped AI configuration.
- **Cloud Tenant Management** — Provider-neutral directory connection, consent, reconnect, pause, disconnect, and deletion flows.
- **Dashboard** — Organization device visibility, fleet health, ticket statistics, and service outcomes.
- **Devices** — Fleet inventory, installation, remote access, files, logs, software, vulnerabilities, incidents, sessions, and recordings.
- **Tickets** — Service-desk workflows, board and table views, assignments, notes, attachments, approvals, email intake, and client chat.
- **Mingo** — Technician-facing AI workspace backed by shared chat-engine capabilities and OpenFrame-specific transport and context.
- **Monitoring** — Fleet policies, osquery queries, compliance, campaigns, and built-in insight checks.
- **Scripts** — Script authoring, execution history, scheduling, targeting, testing, archiving, and restoration.
- **Software** — Software inventory, vulnerabilities, automatic updates, install and update actions, scheduling, and execution results.
- **Logs Page and Log Details** — Searchable operational logs, filtering, pagination, payload normalization, and JSON presentation.
- **Incidents** — Incident views, snoozing, archiving, lifecycle transitions, transformation, and Mingo-assisted remediation.
- **Knowledge Base** — Article and folder management, publishing, attachments, assignments, archiving, and restoration.
- **Notifications and Approvals** — Notification inboxes, live refresh, approval requests, deduplication, and coordinated state updates.

### Mobile And Native Modules

- **Mobile Core** — Android application bootstrap, Capacitor bridge plugins, authentication, files, notifications, token lifecycle, and update selection. The implementation is under [`apps/mobile/android/app/src/main/java/ai/openframe/mobile`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile).
- **Mobile OTA** — Signed release validation, bundle constraints, environment isolation, trial and rollback state, and portable security utilities. Its module documentation is referenced by the Mobile Core documentation through [Mobile OTA](mobile-ota.md).
- **Mobile Tests** — Android instrumentation coverage for update-store state, bundle installation, validation, trial launches, rollback, and cleanup. Its module documentation is referenced through [Mobile Tests](mobile-tests.md).
- **NATS Rust Client** — Asynchronous NATS, JetStream, service, protocol, and connection support under `nats.rs/async-nats/src`.

### Shared Frontend Core

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at preview version `0.0.977`. The shared package supplies:

- Chat protocols, streaming, attachments, approvals, citations, and entity cards.
- Navigation, layouts, responsive panels, headers, and sidebars.
- UI primitives, forms, tables, filters, pagination, loading states, and accessibility behavior.
- Device, ticket, script, software, notification, video, documentation, and knowledge-base features.
- Runtime contexts, platform integration, endpoint routing, hooks, types, schemas, and utilities.

The dependency is consumed from the pinned preview package source:

- [OpenFrame Frontend Core source](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core)

## Delivery And Dependencies

The repository publishes the Cargo artifact `openframe_console` at version `0.1.0`.

Key upstream dependencies are:

- `async_nats` from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs).
- `@flamingo-stack/openframe-frontend-core` from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), consumed at preview version `0.0.977`.

CI workflows build the application container image at:

`ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`