## Architecture Overview

OpenFrame OSS Frontend is the application layer of OpenFrame, an AI-driven MSP operations platform. The repository is a multi-target application (`app`) spanning a Next.js web console, an Android mobile shell, a Tauri desktop console, shared frontend infrastructure, and a Rust NATS runtime. It gives technicians and administrators a single interface for device management, customers, tickets, incidents, monitoring, scripts, software, logs, knowledge management, billing, onboarding, notifications, approvals, and the Mingo AI assistant.

This document describes the system at the repository level: how the three application shells (web, mobile, desktop) relate to each other, what they depend on, how a request flows through the stack, and the design decisions that shape the codebase.

> This repository publishes no package consumed by other indexed repositories (`get_repo_ecosystem` reports no downstream consumers, under partial coverage — see "Ecosystem Position" below). It is a leaf application in the Flamingo dependency graph.

## High-Level Architecture

```mermaid
flowchart TD
    User["Technician or Administrator"] --> Auth["Authentication and Session Boundary"]
    Auth --> Shell["OpenFrame Application Shell"]
    Shell --> Features["Web Feature Modules"]

    Features --> Customers["Customers and Cloud Tenants"]
    Features --> Devices["Devices and Remote Sessions"]
    Features --> Tickets["Tickets and Client Chat"]
    Features --> Operations["Monitoring, Scripts, Software, Logs, Incidents"]
    Features --> Knowledge["Knowledge Base and Onboarding"]
    Features --> Mingo["Mingo AI Workspace"]
    Features --> Settings["Settings, Billing, Tenant Administration"]

    Features --> GraphQL["GraphQL and Relay Integration"]
    Features --> Api["Authenticated and Fleet API Clients"]
    Features --> Nats["NATS and JetStream Runtime"]
    Features --> Core["OpenFrame Frontend Core (shared npm package)"]

    Shell --> Stores["Zustand Application Stores"]
    Shell --> Lib["Shared Lib Infrastructure"]
    Shell --> Native["Native Shell Integrations"]

    Native --> Mobile["Android Mobile Core (Capacitor)"]
    Native --> Desktop["Desktop Console (Tauri)"]
    Mobile --> Ota["Mobile OTA Validation and Update State"]
    Desktop --> AsyncNats["async-nats (Rust NATS client)"]

    GraphQL --> Backend["OpenFrame Backend Services"]
    Api --> Backend
    Nats --> Backend
```

The three shells share one source of truth for UI and domain behavior:

- **Web** (`apps/web`) is the primary Next.js application. It owns almost every feature module and is statically exportable for embedding in the mobile shell.
- **Mobile** (`apps/mobile`) is a Capacitor wrapper. Per its own `package.json` description, it "wraps the `openframe-frontend` static export. No UI code lives here." Its Android layer (`apps/mobile/android/app/src/main/java/ai/openframe/mobile`) provides native auth, push notifications, file access, and a signed over-the-air (OTA) update mechanism for the bundled web export.
- **Desktop** (`apps/desktop`) is a Tauri console (`openframe_console`, the one artifact this repository publishes) that hosts the same web build natively, adding OS-level notifications, auto-update, and a background NATS client written in Rust.

## Core Components

| Component | Location | Responsibility |
|---|---|---|
| Web application shell | `apps/web/src/app` | Next.js routes, authenticated/unauthenticated layouts, feature pages |
| Application-level composition | `apps/web/src/app/components` | Navigation shell, Manhattan work-area layout, dialogs, approvals, notifications, subscription locking |
| Shared hooks | `apps/web/src/app/hooks` | Query state, pagination, feature flags, deployment detection, navigation helpers |
| GraphQL / Relay layer | `apps/web/src/graphql` | Relay fragments, GraphQL adapters, input normalization, domain mappers, cache updates |
| Shared lib infrastructure | `apps/web/src/lib` | API clients, auth, token refresh, runtime config, navigation, native integration, MeshCentral protocols, recordings |
| Application stores | `apps/web/src/stores` | Zustand state for devices, feature flags, onboarding, desktop updates |
| Mobile native shell | `apps/mobile/android/app/src/main/java/ai/openframe/mobile` | Capacitor bridge, native auth, push notifications, token lifecycle |
| Mobile OTA | `apps/mobile/android/app/src/main/java/ai/openframe/mobile/ota` | Signed manifest validation, bundle safety, rollback, cleanup |
| Desktop console | `apps/desktop/src-tauri/src` | Tray/window shell, native auth bridge, NATS notification plane, OS toasts, auto-update |
| NATS Rust client | upstream `nats.rs` (`async_nats` crate) | Async NATS/JetStream client consumed by the desktop console |
| OpenFrame Frontend Core | `@flamingo-stack/openframe-frontend-core` (npm, pinned preview `0.0.977`) | Shared UI primitives, chat engine, navigation, feature constants, hooks, device/ticket/script domain types |

Each operational feature module documented under reference architecture (Customers, Devices, Tickets, Dashboard, Monitoring, Scripts, Software, Logs, Incidents, Knowledge Base, Notifications, Approvals, Mingo) follows the same layering: a Relay or React Query data-access hook, a normalization/mapping layer, and presentation components built from shared core primitives.

## Data Flow

### End-to-End Request Flow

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

### Example: Dashboard Customer Overview

The dashboard's customer-overview hook illustrates the module's typical read pattern: parallel requests, independent failure handling, and client-side composition rather than a single monolithic query.

```mermaid
sequenceDiagram
    participant View as Dashboard view
    participant Hook as useCustomersOverview
    participant Query as TanStack Query
    participant GraphQL as GraphQL endpoint
    participant Devices as Devices API
    View->>Hook: Request customer rows
    Hook->>Query: Read or run cached query
    par Load organizations
        Query->>GraphQL: POST organizations query
        GraphQL-->>Query: Organization edges and filtered count
    and Load online counts
        Query->>Devices: Count managed online devices
        Devices-->>Query: Counts by organization ID
    and Load offline counts
        Query->>Devices: Count managed offline devices
        Devices-->>Query: Counts by organization ID
    end
    Query-->>Hook: Resolve three results
    Hook->>Hook: Merge, calculate percentages, sort, and slice
    Hook-->>View: Rows, totals, state, and refresh
```

This pattern — Relay/GraphQL for normalized domain records, TanStack Query for imperative or polling reads, and independent failure semantics per data source — recurs across Customers, Devices, Approvals, and Dashboard modules.

### Native Shell Startup (Mobile)

```mermaid
flowchart TD
    Start["App Cold Start"] --> CheckBundle["Check Signed OTA Bundle"]
    CheckBundle --> Valid{"Manifest And Signature Valid?"}
    Valid -->|"Yes"| LoadBundle["Load Bundled Web Export"]
    Valid -->|"No Or Missing"| LoadShipped["Load Shipped Web Export"]
    LoadBundle --> Boot["Boot Web Application In WebView"]
    LoadShipped --> Boot
    Boot --> NativeAuth["Native Auth Plugin Exchanges Tokens"]
    NativeAuth --> App["Authenticated Application"]
```

Mobile's OTA system (`apps/mobile/android/app/src/main/java/ai/openframe/mobile/ota`) validates a downloaded web bundle against two compiled public keys (`current`/`next`, read from `apps/mobile/android/app/build.gradle` via `otaPublicKeys`) before ever trusting it, so an update can never be installed from an unsigned or tampered source, and no key is reachable from the WebView or the network at runtime.

## Ecosystem Position

Per the organization's code graph (`get_repo_ecosystem`), this repository:

- **Publishes** one artifact: the Cargo crate `openframe_console` (version `0.1.0`) — the desktop console binary metadata.
- **Depends on** two upstream repositories:
  - [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) — supplies `async_nats`, used by the desktop console's background notification plane.
  - [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) — supplies `@flamingo-stack/openframe-frontend-core`, pinned at the preview build `0.0.977`, consumed by the web application for shared UI, chat, navigation, and domain primitives.
- **Has no recorded downstream consumers.** Index coverage is reported as `partial`, meaning the absence of a consumer here is not proof that none exists elsewhere in the organization — only that none is currently visible in the graph.
- Ships container images through CI: `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`, built by both `.github/workflows/release.yml` and `.github/workflows/test.yml`.

```mermaid
flowchart LR
  r_c4894568bcce4be89f8df71c["NATS Rust Client"]
  r_3d64a44c28ad44118397f9a9["OpenFrame OSS Frontend"]
  r_01d21e68fc3743ce874eef90["OpenFrame OSS Library"]
  r_01d21e68fc3743ce874eef90 -->|"cargo 0.53.1"| r_c4894568bcce4be89f8df71c
  r_3d64a44c28ad44118397f9a9 -->|"npm preview @flamingo-stack/openframe-frontend-core@0.0.977"| r_01d21e68fc3743ce874eef90
  r_3d64a44c28ad44118397f9a9 -->|"cargo async_nats"| r_c4894568bcce4be89f8df71c
```

## Key Design Decisions

### 1. One Web Export, Three Shells

The web application (`apps/web`) is the single implementation of UI and domain logic. Mobile explicitly states it carries "no UI code"; it wraps the static export produced by `npm run build:export` (see `apps/web/package.json`, `build:export` script, which sets `OPENFRAME_BUILD_TARGET=export`). The desktop console similarly loads the same web build inside a Tauri WebView rather than reimplementing screens in Rust. This keeps feature work, styling, and business logic in one codebase while native code is limited to platform integration (push, biometrics, file access, tray, auto-update).

### 2. Shared Core Package as the UI/Domain Contract

`@flamingo-stack/openframe-frontend-core` is pinned to a specific preview build (`0.0.977`) rather than a stable npm release. Nearly every feature module documented in this repository (Customers, Devices, Approvals, Dashboard, Core Components, Cloud Tenant Management) imports shared primitives from this package: UI components, chat-engine and streaming protocol, device/ticket/script feature constants, navigation, loading states, and hooks. This centralizes cross-cutting contracts (for example, device status/connectivity enums, approval resolution types, notification models) so application code does not redefine them, at the cost of the frontend being coupled to a preview-channel dependency.

### 3. Relay for Normalized Reads, TanStack Query for Imperative Workflows

The codebase deliberately splits data-access responsibility:

- **Relay** owns GraphQL-backed, normalized, cache-consistent domain records (organizations, devices, tickets) where multiple surfaces must see the same updated entity.
- **TanStack Query** owns polling, mutation-driven invalidation, and REST-style calls (dashboard statistics, device status counts, logo uploads) where imperative request/response semantics and manual cache keys are a better fit.

Dashboard, Customers, and Devices modules all combine both: Relay for the primary list, TanStack Query for auxiliary counts or mutations, each with independent error handling so a secondary data source's failure (for example, device counts) degrades gracefully instead of hiding the primary result (the organization list).

### 4. NATS for Live State, Polling as Fallback

Real-time behavior — remote-session events, chat streaming, notification delivery, live device-log tailing — is carried over NATS/JetStream rather than exclusively through WebSockets tied to the HTTP session. The desktop console runs its own Rust NATS client (`async_nats`, from the `flamingo-stack` fork of `nats.rs`) specifically so background notifications can keep working even while the web UI is not focused, using the fork's `auth_url_callback` to re-supply the expiring bearer token on every reconnect (see `apps/desktop/src-tauri/Cargo.toml`). Where NATS is unavailable or an event is missed, affected modules (such as device logs and approvals) fall back to periodic polling rather than leaving data stale indefinitely.

### 5. Explicit Separation of Lifecycle Status and Connectivity

Across Devices and Dashboard, "lifecycle status" (managed, pending, pending deletion, deleted) and "connectivity" (online/offline) are modeled and queried as two independent dimensions rather than one combined status enum. Remote actions require both a managed lifecycle state and current online connectivity; dashboard device totals are drawn from the lifecycle-status query while active/inactive percentages come from a separate managed-connectivity query. This avoids conflating "device exists in inventory" with "device is reachable right now."

### 6. Primary Data vs. Secondary Enrichment Failure Policy

Multiple modules (Customer Overview, Device Details, Dashboard) draw a hard line between a primary read (the organization list, the base device record) and secondary enrichment (device counts, Fleet MDM data, MeshCentral status). A primary-data failure is always surfaced as a real error state eligible for retry; a secondary-enrichment failure degrades the specific field (to zero, or to a `skipped`/`error` source-outcome marker) while the rest of the view remains usable. This is enforced deliberately — for example, the dashboard's organization query must throw on failure so React Query can retry, rather than being converted into a "successful" empty result that could be cached.

### 7. Signed, Isolated OTA Updates for Mobile

Rather than relying solely on app-store review cycles, the mobile shell can hot-update its bundled web export through a custom OTA mechanism. Every bundle is verified against two embedded P-256 public keys before use (`apps/mobile/android/app/build.gradle`), the verification keys live only in compiled native code, and bundle installation, validation, trial-boot, and rollback are covered by dedicated instrumented and unit tests (`apps/mobile/android/app/src/androidTest` and `src/test`). This isolates update risk: a malformed or unsigned bundle cannot be loaded, and a bad update can roll back without requiring a new store release.

### 8. Native Token/Session Handling Kept Out of the WebView Cookie Jar

Both the desktop console and the mobile shell perform token refresh and session handling natively rather than trusting the WebView's shared cookie jar for background work. The desktop console's `reqwest` client and the mobile `OkHttp` client (configured with `CookieJar.NO_COOKIES`) are used specifically so native background requests (token refresh, notification actions) do not ride on, or leak into, the WebView's ambient session cookies — this is called out explicitly in `apps/mobile/android/app/build.gradle`'s dependency comments for the native refresher's HTTP client.

## Build and Delivery

Each shell has its own build entry point but no shell owns its own Docker Compose setup; the repository defines no `dockerComposeFiles`. Representative scripts (see each `package.json`):

- Web: `npm run build` (runs schema-enum generation, the Relay compiler, then `next-styles build`) and `npm run build:export` for the static export consumed by mobile.
- Mobile: `bash scripts/build-web.sh` to stage the web export, `node scripts/inject-env.mjs` for environment injection, `cap sync` for the Capacitor bridge, and dedicated `ota:*` scripts for packaging signed update bundles.
- Desktop: `bash scripts/build-web.sh` for the placeholder/staged web asset and `tauri build` / `tauri dev --no-dev-server` for the console binary.

CI publishes the container image `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` from both `.github/workflows/release.yml` and `.github/workflows/test.yml`, as recorded in the ecosystem graph.

## Where to Go Next

For environment setup and local development workflows, see `../setup/environment.md` and `../setup/local-development.md`. For security-relevant behavior (token handling, biometric unlock, OTA signing), see `../security/README.md`. For how module-level documentation is organized (Customers, Devices, Tickets, Mingo, and the rest), see `../../reference/architecture/README.md`.
