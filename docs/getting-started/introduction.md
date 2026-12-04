## OpenFrame OSS Frontend

OpenFrame OSS Frontend is the application layer for **OpenFrame** (https://openframe.ai), the unified, AI-driven MSP operations platform built by **Flamingo** (https://flamingo.run). It brings device management, customers, tickets, incidents, monitoring, scripts, software, logs, knowledge management, billing, onboarding, notifications, approvals, and Mingo AI assistance into one console for managed-service-provider technicians and administrators.

This repository contains the Next.js web console, an Android mobile shell (Capacitor), a native desktop runtime (Tauri), and a Rust-based NATS client integration, all working together to deliver a single, cohesive operator experience across devices.

> Flamingo replaces expensive proprietary MSP software with open-source alternatives enhanced by intelligent automation — Mingo AI for technicians and Fae for clients. OpenFrame is the platform where that automation meets day-to-day IT support operations.

## What This Repository Is

OpenFrame OSS Frontend is a multi-surface **app** repository combining several languages and runtimes: TypeScript/TSX for the web console, Java for the Android native shell, Rust for the desktop (Tauri) runtime and NATS client integration, and shell scripts for build tooling. Its primary deliverable is the Next.js application in `apps/web`, supplemented by:

- `apps/mobile` — an Android Capacitor shell that wraps the web console's static export for native mobile delivery, including over-the-air (OTA) update validation.
- `apps/desktop` — a Tauri-based desktop runtime ("OpenFrame Console") that embeds the web console, handles native notifications, token lifecycle, and auto-updates.
- `nats.rs/async-nats` — the asynchronous Rust NATS client used for real-time features in the desktop runtime.

The repository publishes the Cargo artifact `openframe_console` at version `0.1.0` and consumes `@flamingo-stack/openframe-frontend-core` (a shared UI and domain library from the OpenFrame OSS Library) and `async_nats` (from the NATS Rust Client). No other repository is currently recorded as consuming this one.

## Key Features And Benefits

- **Unified operations console** — customers, devices, tickets, incidents, monitoring, scripts, software, logs, and knowledge base in one shell, under `apps/web/src/app/(app)`.
- **Mingo AI assistance** — a technician-facing AI workspace that surfaces chat-driven guidance, policy review, approvals, and quick actions throughout the console.
- **Cloud Tenant Management** — provider-neutral connection, consent, pause, reconnect, and disconnect flows for customer cloud directories (for example Microsoft 365 and Google Workspace), documented in [Cloud Tenant Management](../reference/architecture/cloud-tenant-management/cloud-tenant-management.md).
- **Unified approvals inbox** — a single, deduplicated view that merges approval requests from notifications, Mingo conversations, and tickets awaiting technician action, documented in [Approvals](../reference/architecture/approvals/approvals.md).
- **Remote access and recordings** — remote desktop, remote shell, file management, and session recording/playback for managed devices.
- **GraphQL and Relay data layer** — Relay-backed fragments, mutations, and normalization keep assignment, dashboard, and customer data consistent across views.
- **Real-time connectivity** — an authenticated NATS/JetStream connection powers live notifications, chat streaming, and desktop background events.
- **Cross-platform delivery** — the same web console is reused by a native Android shell and a native desktop (Tauri) runtime, keeping UI logic in one place.
- **Shared frontend core** — common UI primitives, chat protocols, navigation, forms, and domain features are consumed from `@flamingo-stack/openframe-frontend-core` rather than duplicated per surface.

## Target Audience

This repository is intended for:

- **Frontend engineers** building or maintaining the OpenFrame web console, its React/Next.js feature modules, GraphQL/Relay integration, and shared stores and hooks.
- **Mobile engineers** working on the Android Capacitor shell, native plugins, push notifications, and the OTA update pipeline under `apps/mobile`.
- **Desktop/systems engineers** working on the Tauri-based desktop runtime, native notifications, and the Rust NATS client integration under `apps/desktop`.
- **MSP technicians and administrators** who use the deployed console day to day to manage customers, devices, tickets, and incidents — the audience the product itself serves.
- **Contributors from the OpenMSP community** evaluating or extending the open-source MSP tooling that OpenFrame assembles.

## Quick Overview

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

This repository depends on two upstream projects pinned at specific versions:

| Dependency | Source Repository | Pinned Reference |
|---|---|---|
| `@flamingo-stack/openframe-frontend-core` | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| `async_nats` | [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) | Consumed via the desktop Cargo workspace |

No downstream consumer is currently recorded for this repository in the dependency graph (coverage is partial, so this is not proof that none exists).

## Repository Layout At A Glance

- `apps/web` — the Next.js web console (`openframe-frontend`), including application routes under `apps/web/src/app`, GraphQL/Relay code under `apps/web/src/graphql`, shared client infrastructure under `apps/web/src/lib`, and Zustand stores under `apps/web/src/stores`.
- `apps/mobile` — the Android Capacitor shell (`openframe-mobile`), native plugins under `apps/mobile/android/app/src/main/java/ai/openframe/mobile`, and the OTA pipeline under its `ota` subpackage.
- `apps/desktop` — the Tauri desktop console (`openframe-console`), with its Rust implementation under `apps/desktop/src-tauri/src`.
- `nats.rs/async-nats/src` — the asynchronous Rust NATS client used by the desktop runtime.

## Where To Go Next

- [Prerequisites](./prerequisites.md) — what you need installed before working with this repository.
- [Quick Start](./quick-start.md) — the fastest path to running the web console locally.
- [First Steps](./first-steps.md) — orientation tasks after your environment is set up.
- [Environment Setup](../development/setup/environment.md) — detailed environment configuration.
- [Local Development](../development/setup/local-development.md) — day-to-day development workflow.
- [Architecture Overview](../development/architecture/README.md) — how the pieces of this repository fit together.
- [Testing](../development/testing/README.md) — how to run and write tests.
- [Security](../development/security/README.md) — security practices relevant to this repository.
- [Contributing Guidelines](../development/contributing/guidelines.md) — how to propose and land changes.

### How-To Guides

- [Add And Manage A Customer](./how-to/add-and-manage-a-customer.md)
- [Connect A Microsoft 365 Tenant For Cloud Tenant Management](./how-to/connect-a-microsoft-365-tenant-for-cloud-tenant-management.md)
- [Review And Manage Device Logs](./how-to/review-and-manage-device-logs.md)
- [Start A Remote Desktop Or Remote Shell Session On A Device](./how-to/start-a-remote-desktop-or-remote-shell-session-on-a-device.md)
- [Run A Script On A Device](./how-to/run-a-script-on-a-device.md)

### Architecture Reference

For a deep dive into how the application is structured module by module, start at [Architecture Reference](../reference/architecture/README.md) and the generated [Ecosystem Overview](../reference/architecture/ecosystem.md).

## Community And Support

Flamingo and OpenFrame do not use GitHub Issues or GitHub Discussions for project coordination. Community discussion, questions, and support happen on the OpenMSP Slack community: https://www.openmsp.ai/ (invite: https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).

## License

This project is licensed under **The Flamingo AI Unified License v1.0** (Copyright © 2025 Flamingo AI, Inc. All rights reserved), as published in [`LICENSE.md`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/LICENSE.md).

> The license governs all Flamingo AI products, including OpenFrame, OpenMSP, and the Flamingo Website, and serves as both the license and terms of use. It incorporates upstream components — Fleet (MIT), Osquery (Apache-2.0 OR GPL-2.0-only), and MeshCentral Agent (Apache-2.0) — which remain under their own original licenses. Refer to `LICENSE.md` for the full terms, including the copyleft, contribution-back, and SaaS-restriction provisions.
