# Project Documentation

Welcome to the documentation for **OpenFrame OSS Frontend** — the web, desktop, and mobile client application for OpenFrame, the AI-driven MSP platform from [Flamingo](https://flamingo.run).

## 📚 Table Of Contents

### Getting Started

- [Introduction](./getting-started/introduction.md) — OpenFrame OSS Frontend is the web, desktop, and mobile client application for **OpenFrame**, the unified AI-driven platform that brings together the tools a Managed Service Provider needs.
- [Prerequisites](./getting-started/prerequisites.md) — This page lists what you need installed, configured, and accessible before working with the OpenFrame OSS Frontend repository (`flamingo-stack/openframe-oss-frontend`).
- [Quick Start](./getting-started/quick-start.md) — Get up and running with OpenFrame OSS Frontend quickly.
- [First Steps](./getting-started/first-steps.md) — This page picks up right after you have the OpenFrame OSS Frontend running locally, following either the Prerequisites or the Quick Start guide.

#### How-To Guides

- [How to Add a New Customer](./getting-started/how-to/add-a-new-customer.md) — This task registers a new customer organization in OpenFrame, complete with its contact details and address information, carried out by a technician or an administrator.
- [How to Connect a Cloud Tenant](./getting-started/how-to/connect-a-cloud-tenant.md) — This tutorial walks an MSP operator through connecting a customer's Microsoft 365 or Google Workspace directory to OpenFrame as a new cloud tenant.
- [How to Review and Approve a Pending Action](./getting-started/how-to/review-and-approve-a-pending-action.md) — This task walks a technician or administrator through reviewing a pending action Mingo (or a technician) has prepared, and deciding to approve or reject it.
- [How to Run a Script on a Device](./getting-started/how-to/run-a-script-on-a-device.md) — This task lets a technician dispatch a saved script to a single managed device from that device's details page, then confirm it was sent and check the result.
- [How to Start a Remote Desktop Session](./getting-started/how-to/start-a-remote-desktop-session.md) — A technician opens a live, interactive screen-share with a managed device from the OpenFrame web app, so they can see and control that device to help its user.

### Development

- [Development](./development/README.md) — This section is the entry point for building, testing and contributing to **OpenFrame OSS Frontend** — the app workspace (bash, java, javascript, rust, tsx, typescript).
- [Architecture Overview](./development/architecture/README.md) — OpenFrame OSS Frontend is the application layer of the OpenFrame platform: it combines a Next.js web application, a Capacitor-based mobile shell, and a Rust/Tauri desktop runtime.
- [Contributing Guidelines](./development/contributing/guidelines.md) — OpenFrame OSS Frontend (`flamingo-stack/openframe-oss-frontend`) is the unified web, desktop, and mobile frontend for OpenFrame, the AI-driven MSP platform behind Flamingo.
- [Security](./development/security/README.md) — This document describes the security model for the OpenFrame OSS Frontend repository (`flamingo-stack/openframe-oss-frontend`): how authentication and authorization work.
- [Development Environment Setup](./development/setup/environment.md) — This guide covers the local tools, editor configuration, and environment variables needed to work on OpenFrame OSS Frontend.
- [Local Development](./development/setup/local-development.md) — This guide covers cloning OpenFrame OSS Frontend, installing dependencies, running each app locally, enabling hot reload, and configuring debugging for the web, desktop, and mobile targets.
- [Testing](./development/testing/README.md) — OpenFrame OSS Frontend is a monorepo-style app repository (`flamingo-stack/openframe-oss-frontend`) containing a Next.js web app (`apps/web`), a Tauri desktop shell, and related tooling.

### Reference

Reference docs are generated from the actual source code and live under `./reference/architecture/`.

- [OpenFrame OSS Frontend](./reference/architecture/README.md) — OpenFrame OSS Frontend is the desktop and web frontend application for the OpenFrame platform. It combines a Rust desktop runtime with TypeScript and React-based surfaces.
- [Ecosystem: OpenFrame OSS Frontend](./reference/architecture/ecosystem.md) — OpenFrame OSS Frontend is a **app** (bash, java, javascript, rust, tsx, typescript), describing its published artifacts and upstream dependencies.

The reference architecture docs are organized into two major areas, each with many focused module pages:

- **`nats-core/`** — the Rust NATS client layer (`async_nats`) used by the desktop runtime, covering connection management, JetStream streams, consumers, key-value buckets, object storage, and service endpoints. Start at [Nats Core](./reference/architecture/nats-core/nats-core.md).
- **`openframe-common-core/`** — the shared Rust support layer consumed via the `openframe_common` artifact. See [Openframe Common Core](./reference/architecture/openframe-common-core/openframe-common-core.md).
- **`openframe-frontend-core-assets-and-fixtures/`**, **`openframe-frontend-core-chat-protocol/`**, and **`openframe-frontend-core-components/`** — the large TypeScript/React component library consumed from `@flamingo-stack/openframe-frontend-core`, covering chat, playbooks, security stories, author profiles, shared UI primitives (badges, cards, tables, menus, tooltips), icon resolution, and dozens of other feature areas.

Given the size of this component library (1000+ reference pages), browse by the module names above; each module page documents its purpose, its place in the OpenFrame chat, security-story, and UI ecosystems, and how it is consumed elsewhere in the frontend.

### Diagrams

Visual documentation is available as Mermaid diagrams. View them in: `./diagrams/architecture/`. These diagrams illustrate module-level relationships for the components and modules documented under `./reference/architecture/`, including the NATS core client, the shared OpenFrame component library, chat engine internals, and UI primitives.

## 📖 Quick Links

- [Project README](../README.md) - Main project README
- [Contributing](../CONTRIBUTING.md) - How to contribute
- [License](../LICENSE.md) - License information

## About This Repository

OpenFrame OSS Frontend ([flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend)) publishes the `openframe_console` cargo artifact (version 0.1.0) and depends on:

- `async_nats` (0.53.1) from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) repository
- `@flamingo-stack/openframe-frontend-core` from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository (npm)
- `openframe_common` (v0.0.77) from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository (cargo)

No downstream consumers of this repository's published artifacts are currently recorded in the graph; graph coverage is partial, so this is not proof that none exist.

---
*Documentation generated by [🦩 flamingo Code Documentation](https://flamingo.run)*
