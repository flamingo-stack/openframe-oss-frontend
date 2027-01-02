
# Development

This section is the entry point for building, testing and contributing to **OpenFrame OSS Frontend** — the app workspace (bash, java, javascript, rust, tsx, typescript) that ships the OpenFrame web console, desktop console, and mobile shell. Use this page to find the right development guide quickly; each linked document goes deeper into its own topic.

> If you are brand new to the project, start with [Introduction](../getting-started/introduction.md), [Prerequisites](../getting-started/prerequisites.md) and [Quick Start](../getting-started/quick-start.md) before coming back here.

## Overview

OpenFrame OSS Frontend is a multi-app repository built around three surfaces:

| App | Location | Purpose |
|---|---|---|
| Web console | `apps/web` | The Next.js application (`openframe-frontend`), the primary OpenFrame UI |
| Desktop console | `apps/desktop` | The Tauri-based desktop shell (`openframe-console`), published as the `cargo` artifact `openframe_console` |
| Mobile shell | `apps/mobile` | The Capacitor-based native wrapper (`openframe-mobile`) around the web app's static export |

The web app consumes the shared design system and domain logic published from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) as `@flamingo-stack/openframe-frontend-core` (pinned to a `pkg.pr.new` build in `apps/web/package.json`). The desktop console pins `openframe_common` (`v0.0.77`) and `async_nats` (`0.53.1`, via the flamingo fork of the NATS Rust client) in `apps/desktop/src-tauri/Cargo.toml` for OS notifications and the background NATS connection. According to the repository ecosystem graph, no other repository is currently recorded as consuming this repository's published artifact, and coverage of dependents is partial — so absence of a consumer elsewhere is not proof that none exists.

```mermaid
flowchart LR
    Lib["OpenFrame OSS Library"] -->|"npm: openframe-frontend-core"| Web["apps/web (openframe-frontend)"]
    Lib -->|"cargo: openframe_common v0.0.77"| Desktop["apps/desktop (openframe-console)"]
    Nats["NATS Rust Client"] -->|"cargo: async_nats 0.53.1"| Desktop
    Web -->|"static export"| Mobile["apps/mobile (openframe-mobile)"]
    Web -->|"build:web"| Desktop
```

The web app is the source of truth for UI and business logic; the desktop and mobile apps wrap its build output (see `build:web` scripts in `apps/desktop/package.json` and `apps/mobile/package.json`) and add native capabilities — system tray, native auth, push notifications, over-the-air (OTA) bundle updates — around it.

## What Lives In Development Docs

The documents below are grouped by what you need to do:

### Getting Set Up

- [Local Development](./setup/local-development.md) — running the web, desktop and mobile apps on your machine, day to day commands.
- [Environment](./setup/environment.md) — environment variables and configuration needed by the apps.

### Understanding The Codebase

- [Architecture](./architecture/README.md) — how the web, desktop, and mobile apps fit together, and how they relate to the shared `openframe-frontend-core` library.
- The full generated reference lives under [Reference Architecture](../reference/architecture/README.md) and the [Ecosystem](../reference/architecture/ecosystem.md) page, which enumerate every module this frontend is built from — from chat components to NATS client wrappers.

### Quality And Process

- [Testing](./testing/README.md) — how automated checks are organized (`vitest`, Node test runner, lint rules, CI).
- [Contributing Guidelines](./contributing/guidelines.md) — coding conventions and the contribution process.
- [Security](./security/README.md) — how secrets, tokens, and signing material are handled.

### Task-Oriented How-Tos

These guides walk through specific user-facing flows built by this frontend:

- [Connect A Cloud Tenant](../getting-started/how-to/connect-a-cloud-tenant.md)
- [Add A New Customer](../getting-started/how-to/add-a-new-customer.md)
- [Run A Script On A Device](../getting-started/how-to/run-a-script-on-a-device.md)
- [Start A Remote Desktop Session](../getting-started/how-to/start-a-remote-desktop-session.md)
- [Review And Approve A Pending Action](../getting-started/how-to/review-and-approve-a-pending-action.md)

## Quick Navigation

```mermaid
flowchart TD
    Start["New to the repo?"] --> GS["Getting Started docs"]
    GS --> Intro["Introduction"]
    GS --> Prereq["Prerequisites"]
    GS --> QS["Quick Start"]
    Start --> Dev["Development docs (this section)"]
    Dev --> Setup["Setup: local-development.md, environment.md"]
    Dev --> Arch["Architecture: architecture/README.md"]
    Dev --> Test["Testing: testing/README.md"]
    Dev --> Contrib["Contributing: contributing/guidelines.md"]
    Dev --> Sec["Security: security/README.md"]
    Dev --> Ref["Deep reference: reference/architecture/README.md"]
```

| I want to… | Go to |
|---|---|
| Run the web app locally for the first time | [Local Development](./setup/local-development.md) |
| Know which env vars the app needs | [Environment](./setup/environment.md) |
| Understand how `apps/web`, `apps/desktop`, and `apps/mobile` relate | [Architecture](./architecture/README.md) |
| Learn how tests (`vitest`, `node --test`, lint) are organized | [Testing](./testing/README.md) |
| Learn the conventions before opening a PR | [Contributing Guidelines](./contributing/guidelines.md) |
| Understand how auth tokens, keys and secrets flow | [Security](./security/README.md) |
| Dig into a specific component, hook, or module (chat, dashboard, NATS, etc.) | [Reference Architecture](../reference/architecture/README.md) |

## Repository Layout At A Glance

```text
apps/
  web/        # Next.js console (apps/web/package.json → "openframe-frontend")
  desktop/    # Tauri console (apps/desktop/package.json → "openframe-console")
  mobile/     # Capacitor shell (apps/mobile/package.json → "openframe-mobile")
```

- `apps/web` is driven by npm scripts in `apps/web/package.json`: `dev`, `build`, `start`, `lint`, `test`, `type-check`, `relay`, among others.
- `apps/desktop` wraps the web export via `scripts/build-web.sh` and runs through the Tauri CLI (`tauri dev`, `tauri build`), as declared in `apps/desktop/package.json`.
- `apps/mobile` also wraps the web export via `scripts/build-web.sh` and syncs it into the native Capacitor projects (`cap sync`), as declared in `apps/mobile/package.json`. Its Android module config is in `apps/mobile/android/app/build.gradle` and `apps/mobile/android/build.gradle`.

For the exact commands, flags, and day-to-day workflow, see [Local Development](./setup/local-development.md); for what each environment variable controls, see [Environment](./setup/environment.md).

## Key Dependencies To Know

The web app's `apps/web/package.json` pins the stack you will touch most often during development:

| Area | Dependency | Version |
|---|---|---|
| Framework | `next` | 16.4.5 |
| UI runtime | `react` / `react-dom` | 19.2.4 |
| Design system | `@flamingo-stack/openframe-frontend-core` | pinned via `pkg.pr.new` build `@0.0.1124` |
| Data layer | `react-relay` / `relay-runtime` | 20.1.1 |
| Server state | `@tanstack/react-query` | 5.90.21 |
| Forms | `react-hook-form` + `@hookform/resolvers` + `zod` | 7.71.1 / 5.2.2 / 4.6.6 |
| Client state | `zustand` | 5.0.11 |
| Linting | `oxlint` (+ `oxlint-tsgolint`) | 1.100.0 |
| Testing | `vitest` | 5.0.5 |

The desktop console's `apps/desktop/src-tauri/Cargo.toml` pins `tauri` 2.x, `async-nats` (flamingo fork, `0.53.1`, `websockets` feature) and `openframe-common` (`v0.0.77`, `notify` + `connect` features) from the OpenFrame OSS Library.

Full module-by-module documentation of what `openframe-frontend-core` exposes (hooks, components, types, schemas, styles, chat protocol, NATS wrapper) is generated under [Reference Architecture](../reference/architecture/README.md); two concrete examples are the [Software Os Updates Overview Hooks](../reference/architecture/openframe-frontend-core-hooks/software-os-updates-overview-hooks/software-os-updates-overview-hooks.md) module and the [Dashboard Overview Types](../reference/architecture/openframe-frontend-core-types/dashboard-overview-types/dashboard-overview-types.md) module, both consumed directly by `apps/web`.

## Contribution Workflow At A Glance

1. Read [Prerequisites](../getting-started/prerequisites.md) and [Quick Start](../getting-started/quick-start.md) to get the repo running.
2. Follow [Local Development](./setup/local-development.md) for day-to-day commands (dev server, lint, tests, Relay compilation).
3. Check [Architecture](./architecture/README.md) before adding a new module so it lands in the right app and layer.
4. Run the checks described in [Testing](./testing/README.md) before opening a pull request.
5. Follow [Contributing Guidelines](./contributing/guidelines.md) for commit and review conventions.
6. Review [Security](./security/README.md) if your change touches authentication, tokens, OTA signing keys, or secrets.

> This project does not use GitHub Issues or GitHub Discussions for coordination. Questions and discussion happen in the OpenMSP Slack community.

Pull requests are opened directly against [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend/pulls); there is no separate issue tracker workflow to follow first.

## Where To Go Next

Use the table in [Quick Navigation](#quick-navigation) above to jump straight to the guide you need. If you are unsure where a specific piece of frontend behavior lives — a hook, a component, a schema, a style token — the generated [Reference Architecture](../reference/architecture/README.md) index is the most exhaustive map of the codebase and is organized by module (components, hooks, types, schemas, styles, chat protocol, NATS core, and more).
