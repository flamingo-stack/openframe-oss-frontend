
# First Steps

This guide walks through what to do right after you have the OpenFrame OSS Frontend running, how to configure it for your environment, which features to explore first, and where to get help when something is not working. If you have not yet installed the application, start with [Introduction](./introduction.md), [Prerequisites](./prerequisites.md), and [Quick Start](./quick-start.md) before coming back here.

## The First 5 Things To Do After Installation

### 1. Confirm The Web Application Starts

The web console lives in `apps/web` and is a Next.js application. Its `package.json` defines the primary scripts you will use day to day:

```bash
cd apps/web
npm run dev
```

`dev` runs `next dev -p ${PORT:-3000}`, so the console is served on port 3000 unless you override `PORT`. Open the printed local address in a browser and confirm the login screen renders before moving on.

If you intend to run a production-style build instead, use:

```bash
npm run build
npm run start
```

`build` runs schema enum generation, the Relay compiler, and the styles build in sequence; `start` runs `next start -p ${PORT:-3000}`.

### 2. Set Up Your Environment File

Copy `apps/web/.env.example` to your local environment file and review each variable before starting the app. The example file documents the supported settings, including:

- `NEXT_PUBLIC_APP_MODE` — one of `oss-tenant`, `saas-tenant`, or `saas-shared`. For this OSS frontend, `oss-tenant` is the relevant mode.
- `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` — enables the global DevTicket observer used for SSO authentication exchange.
- `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` — how often (in milliseconds) the client checks authentication status; defaults to `60000`.
- `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` — public reCAPTCHA Enterprise site key used by the edge firewall to score password signup and reset; leave unset for OSS and local development.
- `NEXT_PUBLIC_BREW_CASK` — the Homebrew cask name used by the Add Device Brew install command.
- `NEXT_PUBLIC_SUPABASE_HOST` — the hub's Supabase project host for direct image loading; leave unset unless you operate a non-default hub.
- `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` — feature flag for script scheduling functionality.
- `NEXT_PUBLIC_PR_NUMBER_ENABLED` — enables a development-only PR Number field on the signup form; keep this disabled outside dev environments.

> Treat `.env.example` as the source of truth for available variables. Refer to your environment configuration for the actual values used in your deployment; never assume default credentials.

### 3. Verify The Shared Frontend Core Dependency Resolves

This application depends on `@flamingo-stack/openframe-frontend-core`, published from the OpenFrame OSS Library repository and currently pinned in `apps/web/package.json` to the preview build `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. After your first `npm install`, confirm this package resolved correctly — most UI primitives, chat components, navigation, and feature constants used throughout the app come from this package. If you are developing against a local checkout of that library, the `core:link` and `core:unlink` scripts in `apps/web/package.json` wire up and tear down a `yalc`-based local link.

### 4. Generate The GraphQL Schema Artifacts

The web app uses Relay and a generated schema. Before your first meaningful build, run:

```bash
npm run fetch-schema
npm run generate-enums
npm run relay
```

`fetch-schema` runs `scripts/fetch-schema.mjs`, `generate-enums` runs `scripts/generate-schema-enums.mjs`, and `relay` invokes the Relay compiler. The ordinary `build` script already runs enum generation and the Relay compiler for you, but running them explicitly the first time helps you catch a misconfigured GraphQL endpoint early, before a build failure obscures the cause.

### 5. Run Lint And Tests Once Before You Start Changing Code

Confirm your toolchain is healthy before editing anything:

```bash
npm run lint
npm run test
npm run type-check
```

`lint` runs ESLint with the repository's cache enabled and zero tolerated warnings. `test` runs `vitest run` followed by the Node-based tests under `src/lib/*.test.mjs`. `type-check` runs `tsc --noEmit`. A clean run here confirms your Node version, dependencies, and environment file are compatible with the codebase before you start exploring features or making changes. For a deeper look at the testing setup, see [Testing](../development/testing/README.md).

## Common Initial Configuration

### Application Mode

`NEXT_PUBLIC_APP_MODE=oss-tenant` is the mode this frontend is built around. The application mode affects which routes are reachable at all: the [Route Guard](../reference/architecture/route-guard/route-guard.md) component reads the current application mode and shell context to decide whether a given pathname should render. For example, `/settings/architecture` is denied outside OSS tenant mode, and `/auth` routes are handled differently depending on whether the app is running in the ordinary browser shell or a native app shell. If a page unexpectedly shows "Access restricted," check `NEXT_PUBLIC_APP_MODE` first.

### Ports And Local URLs

Both `dev` and `start` respect the `PORT` environment variable, defaulting to `3000`. If you run multiple OpenFrame services locally, set `PORT` explicitly to avoid collisions.

### Authentication Behavior

Authentication is handled by the [Auth](../reference/architecture/auth/auth.md) module under `apps/web/src/app/(auth)/auth`. Two initial configuration points matter most:

- `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` controls whether the app watches for a devTicket during SSO exchanges. Enable this only if your authentication flow requires it.
- `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` controls how aggressively the client re-verifies the session. The default of one minute is a reasonable starting point; lower it only if you are debugging session-expiry behavior.

Session verification itself is driven by the `useAuthSession` hook, which calls `/me` and distinguishes a definitive signed-out response (HTTP 401/403) from a transient failure. Keep this distinction in mind if you are troubleshooting a user who appears "stuck" on a loading screen rather than being redirected to login.

### Feature Flags

`NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` and `NEXT_PUBLIC_PR_NUMBER_ENABLED` are compile-time feature flags read from the environment file. Confirm these match your intended deployment before building for anything beyond local development — in particular, leave `NEXT_PUBLIC_PR_NUMBER_ENABLED` disabled outside dev environments, per the comment in `.env.example`.

### Linking A Local Copy Of The Shared Core Package

If you are iterating on `@flamingo-stack/openframe-frontend-core` alongside this frontend, use:

```bash
npm run core:link
# ... make your changes in the core package ...
npm run core:unlink
```

These map to `yalc add @flamingo-stack/openframe-frontend-core` and `yalc remove @flamingo-stack/openframe-frontend-core` respectively, defined in `apps/web/package.json`.

For a complete walkthrough of environment variables and local tooling, see [Environment Setup](../development/setup/environment.md) and [Local Development](../development/setup/local-development.md).

## Exploring Key Features

Once the console is running and authenticated, these are the areas worth exploring first. Each links to its architecture reference for a deeper dive.

### Dashboard

The [Dashboard](../reference/architecture/dashboard/dashboard.md) is the landing surface after login. Its [Customer Overview](../reference/architecture/dashboard/customer_overview.md) widget ranks organizations by managed-device footprint, and the [Dashboard API Service](../reference/architecture/dashboard/dashboard_api_service.md) aggregates device and ticket statistics into the cards you see there. This is a good first screen to check because it exercises authentication, GraphQL, and REST paths simultaneously.

### Customers

The [Customers](../reference/architecture/customers/customers.md) area covers the customer directory, workspace, editing, and [policy configuration](../reference/architecture/customers/customer_policy_configuration.md) — including per-customer AI Assistant appearance, AI guardrails, and device remote-access guardrails, each of which can inherit tenant defaults or be overridden per organization. To add your first customer end to end, follow [Add and Manage a Customer](./how-to/add-and-manage-a-customer.md).

### Devices

The [Devices](../reference/architecture/devices/devices.md) module covers fleet inventory, remote access, file management, logs, software, and vulnerabilities. Two common follow-on tasks once a device is enrolled are running a script against it and opening a remote session:

- [Run a Script on a Device](./how-to/run-a-script-on-a-device.md)
- [Start a Remote Desktop or Remote Shell Session on a Device](./how-to/start-a-remote-desktop-or-remote-shell-session-on-a-device.md)
- [Review and Manage Device Logs](./how-to/review-and-manage-device-logs.md)

### Cloud Tenant Management

The [Cloud Tenant Management](../reference/architecture/cloud-tenant-management/cloud-tenant-management.md) module provides provider-neutral directory connection, consent, reconnect, pause, disconnect, and deletion flows for cloud tenants such as Microsoft 365. Walk through your first connection with [Connect a Microsoft 365 Tenant for Cloud Tenant Management](./how-to/connect-a-microsoft-365-tenant-for-cloud-tenant-management.md).

### Tickets And Approvals

[Tickets](../reference/architecture/tickets/tickets.md) covers service-desk workflows: board and table views, assignments, notes, attachments, approvals, email intake, and client chat. The [Approvals](../reference/architecture/approvals/approvals.md) module provides the unified technician approval inbox, combining approval requests from notifications, Mingo conversations, and tickets waiting in the Tech Required lane into one deduplicated view. If you see an approval badge in the sidebar, this is the module behind it.

### Mingo AI Workspace

[Mingo](../reference/architecture/mingo/mingo.md) is the technician-facing AI workspace, built on shared chat-engine capabilities from the frontend core package. It surfaces policy-review prompts, quick actions, and conversation history, and is tightly integrated with the Approvals inbox for any action that requires a human decision.

### Monitoring, Scripts, And Software

[Monitoring](../reference/architecture/monitoring/monitoring.md) exposes fleet policies and osquery queries through the Fleet API client. [Scripts](../reference/architecture/scripts-script/scripts-script.md) and its related [Scripts Schedule](../reference/architecture/scripts-schedule/scripts-schedule.md) and [Scripts Shared](../reference/architecture/scripts-shared/scripts-shared.md) modules cover authoring, scheduling, execution history, and script editing. [Software](../reference/architecture/software/software.md) covers inventory, vulnerabilities, and update actions.

### Knowledge Base

The [Knowledge Base](../reference/architecture/knowledge-base/knowledge-base.md) module covers article authoring ([Article Form](../reference/architecture/knowledge-base/article-form.md)), folder listing ([Listing and Folders](../reference/architecture/knowledge-base/listing-and-folders.md)), and [Assignments and Archive](../reference/architecture/knowledge-base/assignments-and-archive.md) behavior. Articles can be assigned to organizations, devices, tickets, and other articles through the shared [Assignments](../reference/architecture/assignments/assignments.md) module.

### Settings

The settings area is split by concern: [Settings AI](../reference/architecture/settings-ai/settings-ai.md) for tenant-wide AI Assistant defaults and guardrails, [Settings Core](../reference/architecture/settings-core/settings-core.md) for general tenant configuration, [Settings Billing and Usage](../reference/architecture/settings-billing-usage/settings-billing-usage.md), [Settings Email to Ticket](../reference/architecture/settings-email-to-ticket/settings-email-to-ticket.md), [Settings Troubleshooting](../reference/architecture/settings-troubleshooting/settings-troubleshooting.md), and [Settings Types](../reference/architecture/settings-types/settings-types.md) for the shared type contracts across these screens. Tenant-level values set here are frequently what customer-level policy screens inherit from by default.

### Mobile And Desktop Shells

Beyond the web console, this repository also ships:

- An Android mobile shell under `apps/mobile`, which wraps the web export using Capacitor. It has its own `package.json` with `web:placeholder`, `build:web`, `sync`, `open:ios`, and `run:ios` scripts, plus OTA (over-the-air) update tooling documented in [Mobile Core](../reference/architecture/mobile-core/mobile-core.md), [Mobile OTA](../reference/architecture/mobile-core/mobile-ota.md), and [Mobile Tests](../reference/architecture/mobile-core/mobile-tests.md).
- A desktop console under `apps/desktop`, built with Tauri (`apps/desktop/src-tauri/Cargo.toml`) and the `openframe_console` Cargo package. Its `package.json` exposes `dev`, `build`, and `build:web` scripts. The desktop shell depends on the `async_nats` crate from the [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) repository for its background notification plane.

You do not need to run either shell to use the web console day to day, but it is useful to know they exist if you are investigating a cross-platform behavior difference.

### Architecture Reference

For a bird's-eye view of how all of the above fits together — pages, GraphQL, REST and Fleet clients, NATS, and the shared frontend core package — see the [Architecture Overview](../development/architecture/README.md) and the generated [Repository Ecosystem](../reference/architecture/ecosystem.md) page, which lists this repository's published artifact (`openframe_console` 0.1.0, cargo) and its upstream dependencies on the NATS Rust Client and OpenFrame OSS Library.

```mermaid
flowchart TD
    User["Technician or Administrator"] --> Shell["OpenFrame Application Shell"]
    Shell --> Dashboard["Dashboard"]
    Shell --> Customers["Customers and Cloud Tenants"]
    Shell --> Devices["Devices and Remote Sessions"]
    Shell --> Tickets["Tickets and Approvals"]
    Shell --> Mingo["Mingo AI Workspace"]
    Shell --> KnowledgeBase["Knowledge Base"]
    Shell --> Settings["Settings"]
    Dashboard --> Core["OpenFrame Frontend Core"]
    Customers --> Core
    Devices --> Core
    Tickets --> Core
    Mingo --> Core
    KnowledgeBase --> Core
    Settings --> Core
```

## Where To Get Help

This project does not use GitHub Issues or GitHub Discussions for support. Instead:

- Join the OpenMSP Slack community at [openmsp.ai](https://www.openmsp.ai/) to ask questions, report problems, and talk with other operators and maintainers. You can join directly through the [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).
- Learn more about the broader Flamingo platform at [flamingo.run](https://flamingo.run) and about OpenFrame specifically at [openframe.ai](https://openframe.ai) and the [OpenFrame product page](https://www.flamingo.run/openframe).
- For contribution standards, coding conventions, and how changes are reviewed, see [Contributing Guidelines](../development/contributing/guidelines.md).
- For security-related concerns and practices, see [Security](../development/security/README.md).
- For development environment details beyond this quick setup, see [Development](../development/README.md), [Environment Setup](../development/setup/environment.md), and [Local Development](../development/setup/local-development.md).

> If you believe you have found a bug or want to propose a change, raise it in the OpenMSP Slack community rather than opening a GitHub issue — this repository's workflow is managed there, not through GitHub's issue tracker.

## Summary Checklist

| Step | Command or Action | Where |
| --- | --- | --- |
| Start the web app | `npm run dev` | `apps/web` |
| Configure environment | Copy and edit `.env.example` | `apps/web/.env.example` |
| Verify shared core dependency | Check `@flamingo-stack/openframe-frontend-core` resolved | `apps/web/package.json` |
| Generate schema artifacts | `npm run fetch-schema && npm run generate-enums && npm run relay` | `apps/web` |
| Validate toolchain | `npm run lint && npm run test && npm run type-check` | `apps/web` |

Once these are in place, continue with the how-to guides linked above for specific workflows, or dive into the architecture reference pages for a deeper understanding of any module.
