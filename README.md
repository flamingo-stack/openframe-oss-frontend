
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

OpenFrame OSS Frontend is the web, desktop, and mobile client application for **OpenFrame**, the unified AI-driven platform built by [Flamingo](https://flamingo.run) that brings device management, ticketing, remote access, monitoring, and an embedded AI assistant together behind a single interface for Managed Service Providers (MSPs).

This repository combines a Next.js web application (`apps/web`), a Rust-based Tauri desktop shell (`apps/desktop`), and a Capacitor-based mobile shell (`apps/mobile`), all built around shared capabilities published from the `@flamingo-stack/openframe-frontend-core` library. The repository's own published artifact is the Rust `openframe_console` desktop binary (cargo, version `0.1.0`).

Inside OpenFrame, technicians manage customers and devices, run scripts, start remote desktop sessions, review vulnerabilities and software inventory, and triage tickets — all while an AI assistant ("Mingo" for technicians, "Fae" for clients) can explain findings, propose actions, and wait for human approval before anything risky happens. Learn more about the wider platform at [flamingo.run](https://flamingo.run) and [openframe.ai](https://openframe.ai).

## Features

- **Unified MSP workspace** — customers, devices, tickets, monitoring policies, and software updates presented through one consistent web, desktop, and mobile interface.
- **AI-native chat at the core** — a shared chat protocol (message parts, streaming, tool calls, approvals, citations, record links, and playbooks) is a first-class part of the application rather than a bolted-on widget.
- **Human-in-the-loop approvals** — potentially destructive or sensitive tool calls go through an approval batch flow with optional typed-name confirmation, policy review, and standing "approve for this chat" or "always approve" rules.
- **Remote access and operations** — technicians can start remote desktop sessions, run scripts on a device, and use browser-based file manager and terminal tooling from the devices area of the app.
- **Cloud tenant management** — organizations connect Microsoft 365 and Google Workspace tenants through a guided admin-consent flow, with attribution rules tying cloud resources back to the right customer.
- **Cross-platform delivery** — the same core experience ships to the browser (`apps/web`), to desktop via Tauri (`apps/desktop`, publishing `openframe_console`), and to mobile via Capacitor (`apps/mobile`), which wraps the web application's static export rather than duplicating UI code.
- **Real-time messaging** — the desktop runtime connects to NATS through the pinned `async_nats` dependency for background notifications, chat delivery, and JetStream-backed persistence, while the browser layer uses the frontend-core NATS module over WebSockets.
- **Shared, versioned frontend core** — presentation primitives, hooks, types, utilities, chat protocol, and platform-domain logic are consumed from `@flamingo-stack/openframe-frontend-core` rather than re-implemented locally, keeping web, mobile, and embedded surfaces consistent.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Web application | Next.js, React, TypeScript, Relay (GraphQL), TanStack Query, Zustand, Zod |
| Desktop shell | Rust, Tauri, `openframe_console` (published cargo artifact), `async_nats` |
| Mobile shell | Capacitor, wrapping the web app's static export, with native Android/iOS plugins |
| Shared frontend core | `@flamingo-stack/openframe-frontend-core` — components, hooks, types, chat protocol, NATS layer, utilities, lint config |
| Messaging | NATS / JetStream, via the pinned `async_nats` Rust client and the frontend-core browser NATS module |
| Shared Rust support | `openframe_common` — authentication tokens, encrypted persistence, WebSocket connection setup, platform notifications |
| Tooling | Oxlint (via frontend-core config), Vitest, `node --test` |

## Architecture Overview

```mermaid
flowchart TD
    Web["apps/web (Next.js)"] --> Core["openframe-frontend-core"]
    Mobile["apps/mobile (Capacitor)"] --> Web
    Desktop["apps/desktop (Tauri, openframe_console)"] --> Common["openframe_common (Rust)"]
    Desktop --> Nats["async_nats 0.53.1"]
    Core --> Components["Components and Chat Protocol"]
    Core --> Hooks["Hooks and State"]
    Core --> Types["Shared Types"]
    Core --> PlatformDomains["Platform Domains"]
    Common --> Auth["Auth and Connection Helpers"]
    Common --> Notify["OS Notifications"]
    Nats --> Jetstream["JetStream Streams and KV"]
```

This repository publishes `openframe_console` but currently has no recorded downstream consumers in the organization's dependency graph — it is an application, not a reusable library, and its primary role is assembling shared OpenFrame frontend and desktop capabilities into runnable web, mobile, and console experiences. It pins two dependencies from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) — `@flamingo-stack/openframe-frontend-core` (npm, pinned preview `@0.0.1124`) and `openframe_common` (cargo, `v0.0.77`) — plus `async_nats` (cargo, `0.53.1`) from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs).

## Quick Start

The primary application to run locally is the Next.js web app under `apps/web`.

1. Confirm your tooling against `./docs/getting-started/prerequisites.md` — notably Node.js `26` (pinned in `.nvmrc`) and npm `>=11.11.0`.
2. Install dependencies and copy the example environment file:

   ```bash
   cd apps/web
   npm ci
   cp .env.example .env.local
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

   This runs `next dev -p ${PORT:-3000}`, so the app listens on port `3000` unless a different `$PORT` is exported.

4. Verify your setup with the linter, type checker, and test suite:

   ```bash
   npm run lint
   npm run type-check
   npm run test
   ```

5. Refresh the Relay/GraphQL artifacts before editing components that use GraphQL fragments or queries:

   ```bash
   npm run generate-enums
   npm run relay
   ```

For the desktop shell (`apps/desktop`, Rust/Tauri, publishing `openframe_console`) and the mobile shell (`apps/mobile`, Capacitor), see the full prerequisites and quick-start guides linked below — each has its own toolchain and build scripts.

## Documentation

📚 See the [Documentation](./docs/README.md) for comprehensive guides, including:

- [Introduction](./docs/getting-started/introduction.md) — what OpenFrame OSS Frontend is and how its applications relate.
- [Prerequisites](./docs/getting-started/prerequisites.md) — required tooling, versions, environment variables, and account access.
- [Quick Start](./docs/getting-started/quick-start.md) — get the app running locally.
- [First Steps](./docs/getting-started/first-steps.md) — orientation once the app is running, including key routes and shared modules.
- How-to guides: [connect a cloud tenant](./docs/getting-started/how-to/connect-a-cloud-tenant.md), [add a new customer](./docs/getting-started/how-to/add-a-new-customer.md), [run a script on a device](./docs/getting-started/how-to/run-a-script-on-a-device.md), [start a remote desktop session](./docs/getting-started/how-to/start-a-remote-desktop-session.md), and [review and approve a pending action](./docs/getting-started/how-to/review-and-approve-a-pending-action.md).
- [Development README](./docs/development/README.md), [Architecture](./docs/development/architecture/README.md), [Contributing Guidelines](./docs/development/contributing/guidelines.md), [Environment Setup](./docs/development/setup/environment.md), [Local Development](./docs/development/setup/local-development.md), [Testing](./docs/development/testing/README.md), and [Security](./docs/development/security/README.md).
- Deep architecture reference generated from the codebase: [Reference Architecture](./docs/reference/architecture/README.md) and its [Ecosystem](./docs/reference/architecture/ecosystem.md) page, covering the chat protocol, hooks, types, NATS layer, and shared Rust common core in detail.

## Community

This project does not use GitHub Issues or GitHub Discussions. For questions, discussion, and support, join the **OpenMSP Slack community**: [openmsp.ai](https://www.openmsp.ai/) or the [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA). For code-level changes, open a pull request against [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend/pulls).

## License

This repository is licensed under **The Flamingo AI Unified License v1.1** (see [LICENSE.md](LICENSE.md)), copyright Flamingo AI, Inc.

---
<div align="center">
  Built with 💛 by the <a href="https://www.flamingo.run/about"><b>flamingo</b></a> team
</div>
