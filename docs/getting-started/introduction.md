
# Introduction

## What Is OpenFrame OSS Frontend?

OpenFrame OSS Frontend is the web, desktop, and mobile client application for **OpenFrame**, the unified AI-driven platform that brings together the tools a Managed Service Provider (MSP) needs to run IT support — device management, ticketing, remote access, monitoring, and an embedded AI assistant — behind a single interface. OpenFrame is built by [Flamingo](https://flamingo.run), an AI-powered MSP platform that replaces expensive proprietary software with open-source alternatives enhanced by intelligent automation.

This repository is the part of OpenFrame that people actually see and click on. It is a Next.js web application (`apps/web`) packaged with a Rust-based Tauri desktop shell (`apps/desktop`) and a Capacitor-based mobile shell (`apps/mobile`), all built around shared capabilities published from the `@flamingo-stack/openframe-frontend-core` library. The repository's own published artifact is the Rust `openframe_console` desktop binary, version `0.1.0`.

Inside OpenFrame, technicians manage customers and devices, run scripts, start remote desktop sessions, review vulnerabilities and software inventory, and triage tickets — all while an AI assistant ("Mingo" for technicians, "Fae" for clients) can explain findings, propose actions, and wait for human approval before anything risky happens.

> This document describes the frontend application only. Backend services, agents (MeshAgent, MeshCentral, osquery) and the shared component library (OpenFrame OSS Library) live in their own repositories.

## Key Features And Benefits

- **Unified MSP Workspace** — customers, devices, tickets, monitoring policies, and software updates are presented through one consistent web, desktop, and mobile interface instead of a patchwork of point tools.
- **AI-Native Chat At The Core** — the chat protocol (message parts, streaming, tool calls, approvals, citations, record links, and playbooks) is a first-class part of the application, not a bolted-on widget. See `docs/reference/architecture/openframe-frontend-core-chat-protocol/openframe-frontend-core-chat-protocol.md` for the underlying contract.
- **Human-In-The-Loop Approvals** — potentially destructive or sensitive tool calls (for example, wiping a device) go through an approval batch flow with optional typed-name confirmation, policy review, and standing "approve for this chat" or "always approve" rules.
- **Remote Access And Operations** — technicians can start remote desktop sessions, run scripts on a device, and use a browser-based file manager and terminal, all from the devices area of the app.
- **Cloud Tenant Management** — organizations connect Microsoft 365 and other cloud tenants through a guided consent flow, with attribution rules tying cloud resources back to the right customer.
- **Cross-Platform Delivery** — the same core experience ships to the browser (`apps/web`), to desktop via Tauri (`apps/desktop`, publishing `openframe_console`), and to mobile via Capacitor (`apps/mobile`), which wraps the web application's static export rather than duplicating UI code.
- **Real-Time Messaging** — the desktop runtime connects to NATS (through the pinned `async_nats` dependency) for background notifications, chat delivery, and JetStream-backed persistence, and the browser layer uses the frontend-core NATS module over WebSockets.
- **Shared, Versioned Frontend Core** — presentation primitives, hooks, types, utilities, chat protocol, and platform-domain logic are consumed from the `@flamingo-stack/openframe-frontend-core` package rather than re-implemented locally, keeping the web, mobile, and embedded surfaces consistent.

## Target Audience

This documentation set is for people who work directly with this repository:

- **Frontend engineers** building or maintaining React/Next.js pages, components, and hooks under `apps/web`.
- **Desktop/Rust engineers** working on the Tauri shell in `apps/desktop/src-tauri`, including NATS connectivity, notifications, and auto-update behavior.
- **Mobile engineers** working on the Capacitor wrapper in `apps/mobile`, including its native Android/iOS plugins and over-the-air update mechanism.
- **MSP technicians and administrators** who want to understand what the application does conceptually before using it day to day.
- **Contributors** evaluating the codebase, its architecture, and its license before opening a change.

## Quick Overview

The diagram below shows how this repository's applications relate to the shared frontend-core library and upstream infrastructure dependencies.

```mermaid
flowchart TD
    Web["apps/web (Next.js)"] --> Core["openframe-frontend-core"]
    Mobile["apps/mobile (Capacitor)"] --> Web
    Desktop["apps/desktop (Tauri, openframe_console)"] --> Common["openframe_common (Rust)"]
    Desktop --> Nats["async_nats (Rust NATS client)"]
    Core --> Components["Components and Chat Protocol"]
    Core --> Hooks["Hooks and State"]
    Core --> Types["Shared Types"]
    Core --> PlatformDomains["Platform Domains"]
    Common --> Auth["Auth and Connection Helpers"]
    Common --> Notify["OS Notifications"]
    Nats --> Jetstream["JetStream Streams and KV"]
    Web --> Backend["OpenFrame Backend Services"]
    Desktop --> Backend
```

The repository publishes no artifact consumed by other repositories in the graph (it is an application, not a library), and it pins two dependencies from the **OpenFrame OSS Library**: `@flamingo-stack/openframe-frontend-core` for the TypeScript/React layer and `openframe_common` for the Rust desktop layer, plus `async_nats` from the **NATS Rust Client** repository for Rust-side messaging.

## Repository Layout At A Glance

| Area | Role |
| --- | --- |
| `apps/web` | The Next.js web application; the primary UI surface (package `openframe-frontend`) |
| `apps/desktop` | The Tauri desktop shell; publishes the `openframe_console` Rust binary |
| `apps/mobile` | The Capacitor mobile shell; wraps the web app's static export, adds native auth, push, and over-the-air update plugins |

For a deeper architectural walkthrough — including the chat protocol, hooks, types, NATS layer, and platform-domain resolution supplied by the frontend-core library — see `../development/architecture/README.md` and `../reference/architecture/README.md`.

## Where To Go Next

- New to the project? Start with `./prerequisites.md` to confirm your tooling, then `./quick-start.md` to get the application running.
- Already running it? Walk through `./first-steps.md` to get oriented in the interface.
- Ready to set up a full local environment? See `../development/setup/local-development.md` and `../development/setup/environment.md`.
- Want to understand the codebase structure before contributing? See `../development/README.md`, `../development/architecture/README.md`, and `../development/contributing/guidelines.md`.
- Need to test your changes? See `../development/testing/README.md`.
- Curious about security practices? See `../development/security/README.md`.

### Common Task Guides

Several task-focused "how-to" guides are available for day-to-day MSP workflows:

- `./how-to/connect-a-cloud-tenant.md` — connecting a Microsoft 365 or other cloud tenant to an organization.
- `./how-to/add-a-new-customer.md` — creating a new customer/organization.
- `./how-to/run-a-script-on-a-device.md` — running a script against a managed device.
- `./how-to/start-a-remote-desktop-session.md` — opening a remote desktop session to a device.
- `./how-to/review-and-approve-a-pending-action.md` — reviewing and approving or rejecting a pending AI-proposed action.

## License

This repository is licensed under **The Flamingo AI Unified License v1.1** (see `LICENSE.md`), copyright Flamingo AI, Inc. The license governs the source code in this repository and across the flamingo-stack organization's OpenFrame repositories. It does not govern the hosted OpenFrame service, OpenMSP, or the Flamingo website, which are covered separately by the Flamingo AI Terms of Service.

The license requires that forks, modifications, and redistributions — including via network use — remain licensed under the same terms, and that modifications published by others may be reused by Flamingo AI. It does not permit offering the software as a competing commercial managed service without a separate commercial license. Some upstream components referenced by the broader OpenFrame platform (such as Fleet, osquery, and the MeshCentral agent) remain under their own original licenses, as listed in the license's appendix; those upstream terms apply only to those components, not to this repository's own code.

> This project is community-supported through the OpenMSP Slack community rather than GitHub Issues or Discussions. Join at [openmsp.ai](https://www.openmsp.ai/) or via the [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).
