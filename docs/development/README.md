
# Development

This section is the hub for everyone building, testing, and extending the OpenFrame OSS Frontend. It covers environment setup, local development workflows, the codebase's architecture, testing practices, security expectations, and contribution guidelines across the repository's three applications: the Next.js web app (`apps/web`), the Capacitor mobile shell (`apps/mobile`), and the Tauri desktop console (`apps/desktop`).

> If you have not yet cloned the repository or installed prerequisites, start with [Prerequisites](../getting-started/prerequisites.md) and [Quick Start](../getting-started/quick-start.md) before coming back here.

## Overview

OpenFrame OSS Frontend is structured as a multi-app workspace:

| App | Path | Role |
| --- | --- | --- |
| Web | `apps/web` | The primary Next.js application (package name `openframe-frontend`) that ships the OpenFrame UI: dashboard, customers, devices, scripts, tickets, knowledge base, settings, and more. |
| Mobile | `apps/mobile` | A Capacitor shell (`openframe-mobile`) that wraps the web app's static export for iOS/Android, with native plugins for auth, push notifications, and over-the-air updates. |
| Desktop | `apps/desktop` | A Tauri shell (`openframe-console`) that wraps the web app for macOS/Windows/Linux, with native notification, auto-start, and updater integration. |

The web app depends on `@flamingo-stack/openframe-frontend-core`, published by the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository, for shared UI components, hooks, and feature modules. The desktop app's Rust layer depends on `async_nats`, a fork maintained at [NATS Rust Client](https://github.com/flamingo-stack/nats.rs), for the background NATS notification plane. No other repository is currently recorded as consuming artifacts published from this one.

```mermaid
flowchart LR
  Frontend["OpenFrame OSS Frontend"]
  Lib["OpenFrame OSS Library core package"]
  Nats["NATS Rust Client async_nats"]
  Frontend -->|"npm dependency"| Lib
  Frontend -->|"cargo dependency"| Nats
```

Because this repository has no recorded downstream consumers, changes here are generally safe to make without hunting for external breakage — but any change to the public contract with `@flamingo-stack/openframe-frontend-core` (how the web app consumes it) should be checked against that library's own repository.

## What Lives In This Section

| Document | What It Covers |
| --- | --- |
| [Environment Setup](./setup/environment.md) | Required tools, environment variables, and per-app configuration needed before running any app locally. |
| [Local Development](./setup/local-development.md) | Day-to-day commands for running the web app, mobile shell, and desktop console, including the npm scripts defined in each `package.json`. |
| [Architecture](./architecture/README.md) | How the web app, shared core library, and native shells fit together: routing, data layer, state, and feature module boundaries. |
| [Testing](./testing/README.md) | How to run and write tests across the workspace (Vitest, Node test runner, and native instrumented/unit tests). |
| [Security](./security/README.md) | Secrets handling, signing keys, token storage, and other security-sensitive practices used across the apps. |
| [Contributing Guidelines](./contributing/guidelines.md) | Code style, lint rules, commit conventions, and the expectations for a change before it merges. |

## Quick Navigation

Use this guide to jump to the right place depending on what you're trying to do.

### "I Want To Run The App Locally"

1. Confirm you have the required tooling: see [Prerequisites](../getting-started/prerequisites.md).
2. Follow [Quick Start](../getting-started/quick-start.md) to get a working checkout.
3. Read [Environment Setup](./setup/environment.md) for the environment variables each app expects.
4. Use [Local Development](./setup/local-development.md) for the exact commands (`npm run dev`, `npm run build`, etc.) per app.

### "I Want To Understand How The Code Fits Together"

- Start with [Architecture](./architecture/README.md) for the high-level shape of the web app, native shells, and shared library.
- For feature-specific deep dives, the reference architecture documents cover individual modules in detail — for example [Dashboard](../reference/architecture/dashboard/dashboard.md), [Devices](../reference/architecture/devices/devices.md), [Customers](../reference/architecture/customers/customers.md), [Scripts](../reference/architecture/scripts-script/scripts-script.md), [Auth](../reference/architecture/auth/auth.md), and [GraphQL](../reference/architecture/graphql/graphql.md). The full catalog lives under [Reference Architecture](../reference/architecture/README.md), and the ecosystem-level dependency map is in [Ecosystem](../reference/architecture/ecosystem.md).

### "I Want To Write Or Run Tests"

- Go to [Testing](./testing/README.md) for how the web app's Vitest suite, the Node-based `test:node` script, and the mobile app's native test suites are organized and invoked.

### "I Need To Handle Secrets, Tokens, Or Signing Keys"

- Go to [Security](./security/README.md). This covers things like the mobile app's over-the-air (OTA) update signing keys (`apps/mobile/android/app/build.gradle` reads `../../ota/keys.json`), desktop auth token handling, and release signing configuration for Android.

### "I Want To Submit A Change"

- Read [Contributing Guidelines](./contributing/guidelines.md) first. It documents the lint, format, and type-check commands (`npm run lint`, `npm run format`, `npm run type-check` in `apps/web`) and the expectations the review process applies.

### "I'm Looking For End-User, Not Developer, Documentation"

If you're trying to understand a product feature rather than build the codebase, the [Getting Started](../getting-started/introduction.md) section and its how-to guides are a better fit, for example [Add and Manage a Customer](../getting-started/how-to/add-and-manage-a-customer.md), [Run a Script on a Device](../getting-started/how-to/run-a-script-on-a-device.md), [Start a Remote Desktop or Remote Shell Session](../getting-started/how-to/start-a-remote-desktop-or-remote-shell-session-on-a-device.md), [Review and Manage Device Logs](../getting-started/how-to/review-and-manage-device-logs.md), and [Connect a Microsoft 365 Tenant](../getting-started/how-to/connect-a-microsoft-365-tenant-for-cloud-tenant-management.md).

## Repository Layout At A Glance

```text
apps/
  web/        Next.js app (openframe-frontend) — the main OpenFrame UI
  mobile/     Capacitor shell (openframe-mobile) — iOS/Android wrapper
  desktop/    Tauri shell (openframe-console) — macOS/Windows/Linux wrapper
docs/
  getting-started/   Product-facing onboarding and how-to guides
  development/       This section
  reference/          Generated architecture reference per module
```

Each app keeps its own `package.json` and scripts:

- `apps/web/package.json` defines the web app's `dev`, `build`, `test`, `lint`, and `relay` scripts, and pins the `@flamingo-stack/openframe-frontend-core` dependency.
- `apps/mobile/package.json` defines Capacitor sync/build scripts (`sync`, `build:web`, `inject-env`) and OTA tooling (`ota:fixtures`).
- `apps/desktop/package.json` defines the Tauri `dev` and `build` scripts, plus `web:placeholder` for building a stand-in web bundle before native builds.

The desktop app's native layer is defined in `apps/desktop/src-tauri/Cargo.toml`, and the mobile app's Android native layer is defined in `apps/mobile/android/app/build.gradle` and `apps/mobile/android/build.gradle`.

> **Note:** This repository has no `pom.xml` and no Docker Compose files — there is no Java backend or containerized local stack defined in this repository. All local development here is frontend/native-shell tooling (npm scripts, Gradle, Cargo/Tauri CLI).

## Where To Go Next

Pick the document above that matches your task. If you only remember one thing: [Environment Setup](./setup/environment.md) comes before [Local Development](./setup/local-development.md), and both come before touching [Architecture](./architecture/README.md) or opening a pull request against [Contributing Guidelines](./contributing/guidelines.md).
