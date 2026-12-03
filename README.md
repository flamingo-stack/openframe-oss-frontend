
<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771371901777-lc3cse-logo-openframe-full-dark-bg.png">
    <source media="(prefers-color-scheme: light)" srcset="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771372526604-k3y1w-logo-openframe-full-light-bg.png">
    <img alt="OpenFrame" src="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771372526604-k3y1w-logo-openframe-full-light-bg.png" width="400">
  </picture>
</div>

<p align="center">
  <a href="LICENSE.md"><img alt="License" src="https://img.shields.io/badge/LICENSE-FLAMINGO%20AI%20Unified%20v1.0-%23FFC109?style=for-the-badge&labelColor=white"></a>
</p>

# OpenFrame OSS Frontend

OpenFrame OSS Frontend is the application layer for [OpenFrame](https://openframe.ai) ([product page](https://www.flamingo.run/openframe)), the unified, AI-driven MSP operations platform built by [Flamingo](https://flamingo.run). It brings device management, customers, tickets, incidents, monitoring, scripts, software, logs, knowledge management, billing, onboarding, notifications, approvals, and Mingo AI assistance into one console for managed-service-provider technicians and administrators.

This repository is a multi-surface **app** combining several languages and runtimes: TypeScript/TSX for the Next.js web console, Java for the Android native shell, Rust for the desktop (Tauri) runtime and NATS client integration, and shell scripts for build tooling. Its primary deliverable is the Next.js application in `apps/web`, supplemented by an Android Capacitor shell in `apps/mobile` and a Tauri-based desktop runtime in `apps/desktop`.

Flamingo replaces expensive proprietary MSP software with open-source alternatives enhanced by intelligent automation — Mingo AI for technicians and Fae for clients. OpenFrame is the platform where that automation meets day-to-day IT support operations.

## Features

- **Unified operations console** — customers, devices, tickets, incidents, monitoring, scripts, software, logs, and knowledge base in one shell, under `apps/web/src/app/(app)`.
- **Mingo AI assistance** — a technician-facing AI workspace that surfaces chat-driven guidance, policy review, approvals, and quick actions throughout the console.
- **Cloud Tenant Management** — provider-neutral connection, consent, pause, reconnect, and disconnect flows for customer cloud directories such as Microsoft 365 and Google Workspace.
- **Unified approvals inbox** — a single, deduplicated view that merges approval requests from notifications, Mingo conversations, and tickets awaiting technician action.
- **Customer directory and policy configuration** — customer-level AI Assistant appearance, AI guardrails, and device remote-access guardrails, each able to inherit tenant defaults or be overridden per organization.
- **Remote access and recordings** — remote desktop, remote shell, file management, and session recording/playback for managed devices.
- **GraphQL and Relay data layer** — Relay-backed fragments, mutations, and normalization keep assignment, dashboard, and customer data consistent across views.
- **Real-time connectivity** — an authenticated NATS/JetStream connection powers live notifications, chat streaming, and desktop background events.
- **Cross-platform delivery** — the same web console is reused by a native Android shell and a native desktop (Tauri) runtime, keeping UI logic in one place.
- **Shared frontend core** — common UI primitives, chat protocols, navigation, forms, and domain features are consumed from `@flamingo-stack/openframe-frontend-core` rather than duplicated per surface.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Web console (`apps/web`) | Next.js `16.4.5`, React `19.2.4`, TypeScript, Relay/GraphQL, Zustand, Tailwind CSS |
| Android shell (`apps/mobile`) | Capacitor, Java native plugins, Gradle |
| Desktop shell (`apps/desktop`) | Tauri (Rust), publishing the `openframe_console` Cargo artifact at version `0.1.0` |
| Real-time runtime | `async_nats` (NATS Rust Client) and NATS/JetStream for live chat, notifications, and desktop events |
| Shared UI/domain library | `@flamingo-stack/openframe-frontend-core`, consumed from the OpenFrame OSS Library |

### Upstream Dependencies

Per the repository's dependency graph, OpenFrame OSS Frontend pins:

| Dependency | Source Repository | Pinned Reference |
| --- | --- | --- |
| `@flamingo-stack/openframe-frontend-core` | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| `async_nats` | [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) | Consumed via the desktop Cargo workspace |

No downstream consumer is currently recorded for this repository in the dependency graph (index coverage is partial, so this is not proof that none exists).

## Architecture Overview

OpenFrame OSS Frontend follows a host-and-platform architecture: an authenticated application shell hosts feature modules that read data through GraphQL/Relay, REST, Fleet APIs, and NATS, while shared infrastructure handles authentication, navigation, caching, and native integration across the web, mobile, and desktop surfaces.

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

Repository-level dependency graph (what this repository publishes and consumes):

```mermaid
flowchart LR
  nats["NATS Rust Client"]
  frontend["OpenFrame OSS Frontend"]
  lib["OpenFrame OSS Library"]
  frontend -->|"npm openframe-frontend-core preview"| lib
  frontend -->|"cargo async_nats"| nats
```

### Repository Layout At A Glance

- `apps/web` — the Next.js web console (`openframe-frontend`), including application routes under `apps/web/src/app`, GraphQL/Relay code under `apps/web/src/graphql`, shared client infrastructure under `apps/web/src/lib`, and Zustand stores under `apps/web/src/stores`.
- `apps/mobile` — the Android Capacitor shell (`openframe-mobile`), native plugins under `apps/mobile/android/app/src/main/java/ai/openframe/mobile`, and the OTA pipeline under its `ota` subpackage.
- `apps/desktop` — the Tauri desktop console (`openframe-console`), with its Rust implementation under `apps/desktop/src-tauri/src`. It publishes the `openframe_console` Cargo artifact at version `0.1.0`.
- `nats.rs/async-nats/src` — the asynchronous Rust NATS client used by the desktop runtime.

## Quick Start

These steps bring up the web console (`apps/web`), the primary entry point for working with OpenFrame OSS Frontend. For full details, see [Quick Start](./docs/getting-started/quick-start.md) and [Prerequisites](./docs/getting-started/prerequisites.md).

### Before You Start

- Node.js version `26` (see the repository's `.nvmrc`)
- npm version `11.11.0` or newer

```bash
node --version
npm --version
```

### 1. Clone The Repository

```bash
git clone https://github.com/flamingo-stack/openframe-oss-frontend.git
cd openframe-oss-frontend/apps/web
```

### 2. Install Dependencies

```bash
npm ci
```

`npm ci` installs the exact dependency versions pinned in `apps/web/package.json`, including `next` `16.4.5`, `react` `19.2.4`, and the shared `@flamingo-stack/openframe-frontend-core` package consumed from its pinned preview build.

### 3. Configure Environment Variables

```bash
cp .env.example .env.local
```

Leave `NEXT_PUBLIC_APP_MODE` at its default, `oss-tenant`, for an open-source tenant setup. Refer to your environment configuration for tenant-specific values such as gateway hosts and credentials; no default credentials are defined in this repository.

### 4. Generate The Relay Schema Artifacts

```bash
npm run generate-enums
```

### 5. Start The Development Server

```bash
npm run dev
```

This runs `next dev -p ${PORT:-3000}`. Open `http://localhost:3000` in your browser to see the running console.

### Verify Your Setup

```bash
npm run type-check
npm run lint
npm run test
```

### Building For Production

```bash
npm run build
npm run start
```

A static export variant (used by the desktop and mobile shells) is available via:

```bash
npm run build:export
```

### Other Repository Pieces

The desktop shell (`apps/desktop`, Tauri) and mobile shell (`apps/mobile`, Capacitor) wrap the same web console. See [Quick Start](./docs/getting-started/quick-start.md) for their build commands, and [Prerequisites](./docs/getting-started/prerequisites.md) for the additional tooling (Rust, Xcode, Android Studio, Firebase) each surface requires.

## How-To Guides

- [Add And Manage A Customer](./docs/getting-started/how-to/add-and-manage-a-customer.md)
- [Connect A Microsoft 365 Tenant For Cloud Tenant Management](./docs/getting-started/how-to/connect-a-microsoft-365-tenant-for-cloud-tenant-management.md)
- [Review And Manage Device Logs](./docs/getting-started/how-to/review-and-manage-device-logs.md)
- [Run A Script On A Device](./docs/getting-started/how-to/run-a-script-on-a-device.md)
- [Start A Remote Desktop Or Remote Shell Session On A Device](./docs/getting-started/how-to/start-a-remote-desktop-or-remote-shell-session-on-a-device.md)

## Documentation

📚 See the [Documentation](./docs/README.md) for comprehensive guides, including [Introduction](./docs/getting-started/introduction.md), [Prerequisites](./docs/getting-started/prerequisites.md), [Quick Start](./docs/getting-started/quick-start.md), [First Steps](./docs/getting-started/first-steps.md), and the generated [Architecture Reference](./docs/reference/architecture/README.md) and [Ecosystem Overview](./docs/reference/architecture/ecosystem.md).

Development-focused material is available under [Development](./docs/development/README.md), [Environment Setup](./docs/development/setup/environment.md), [Local Development](./docs/development/setup/local-development.md), [Architecture](./docs/development/architecture/README.md), [Testing](./docs/development/testing/README.md), [Security](./docs/development/security/README.md), and [Contributing Guidelines](./docs/development/contributing/guidelines.md).

## Community And Support

Flamingo and OpenFrame do not use GitHub Issues or GitHub Discussions for project coordination. Community discussion, questions, and support happen on the [OpenMSP](https://www.openmsp.ai/) Slack community — [join here](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).

## License

This project is licensed under **The Flamingo AI Unified License v1.0** (Copyright © 2025 Flamingo AI, Inc. All rights reserved), as published in [`LICENSE.md`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/LICENSE.md).

---
<div align="center">
  Built with 💛 by the <a href="https://www.flamingo.run/about"><b>flamingo</b></a> team
</div>
