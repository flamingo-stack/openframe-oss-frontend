
# First Steps

This page picks up right after you have the OpenFrame OSS Frontend running locally, following either the [Prerequisites](./prerequisites.md) or the [Quick Start](./quick-start.md) guide. It covers the first things to check, the configuration you are most likely to touch, a tour of the key areas of the codebase, and where to ask for help.

> If you have not yet cloned the repository or started the web app, go back to [Introduction](./introduction.md) and [Quick Start](./quick-start.md) first. This page assumes `apps/web` is installed and runnable.

## First 5 Things To Do After Installation

### 1. Confirm The Web App Starts

From `apps/web`, the development server is started with the `dev` script defined in `apps/web/package.json`:

```bash
npm run dev
```

This runs `next dev -p ${PORT:-3000}`, so the app listens on port `3000` unless you export a different `$PORT`. Confirm the app loads in a browser before making any changes.

### 2. Copy And Review The Environment File

The web app ships an example environment file at `apps/web/.env.example`. Copy it to a local `.env` (or your preferred Next.js env file) before relying on any tenant-specific behavior:

```bash
cp apps/web/.env.example apps/web/.env.local
```

Read through every variable before changing it — several control feature flags and tenant mode, described below in [Common Initial Configuration](#common-initial-configuration).

### 3. Run The Linter And Type Checker Once

The repository enforces a fairly strict Oxlint configuration (layered from `@flamingo-stack/openframe-frontend-core`). Run the basic checks once so you know your environment is wired correctly:

```bash
npm run lint
npm run type-check
```

`lint` runs `oxlint .` directly; `type-check` runs `tsc --noEmit`. If either fails immediately after a fresh clone, something is off in your local Node or dependency setup rather than in your code.

### 4. Run The Test Suite

```bash
npm run test
```

This runs `vitest run` followed by `npm run test:node` (which runs `node --test` against `src/lib/*.test.mjs` and `lint-rules/*.test.mjs`). A clean pass confirms your toolchain (Node, npm, vitest) is correctly configured before you start changing application code.

### 5. Generate The Relay Schema Artifacts

The app uses Relay (`react-relay`, `relay-runtime`, `relay-compiler`) against a GraphQL schema. Before editing any component that uses GraphQL fragments or queries, make sure the generated schema enums and Relay artifacts are current:

```bash
npm run generate-enums
npm run relay
```

`generate-enums` runs `scripts/generate-schema-enums.mjs`, and `relay` runs `relay-compiler`. Both are also invoked automatically as part of `npm run build`. If you need to refresh the schema itself from the backend, use `npm run fetch-schema` (`scripts/fetch-schema.mjs`).

For a deeper walkthrough of setting up a full local environment (backend services, ports, and related tooling), see [Local Development](../development/setup/local-development.md) and [Environment Setup](../development/setup/environment.md).

## Common Initial Configuration

Most of the configuration you will touch in the first days lives in `apps/web/.env.example`. The key variables to understand:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_MODE` | Selects `oss-tenant`, `saas-tenant`, or `saas-shared` behavior. For this repository's typical OSS usage, this stays `oss-tenant`. |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | Enables automatic devTicket detection and exchange for SSO authentication. Leave `false` unless you are testing SSO handoff. |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | How often (in milliseconds) authentication status is polled. Defaults to `60000` (one minute). |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | Google Tag Manager container, if you use one. |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | reCAPTCHA Enterprise site key used by the edge firewall to score password signup/reset. Safe to leave unset for local/OSS use. |
| `NEXT_PUBLIC_BREW_CASK` | Homebrew cask name used by the "Add device" Brew command shown in the devices UI. Unset defaults to the production cask. |
| `NEXT_PUBLIC_SUPABASE_HOST` | The Supabase project host whose images are loaded directly rather than through the image proxy. Only set this for a non-default Supabase project. |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | Feature flag for script scheduling. |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | Enables a PR-number field on the signup form; keep this disabled outside dev environments. |

After editing `.env.local`, restart `npm run dev` so Next.js picks up the new values — environment variables are read at process start.

### The `@flamingo-stack/openframe-frontend-core` Dependency

Nearly everything you will look at in `apps/web/src` builds on top of the shared `@flamingo-stack/openframe-frontend-core` package, consumed from the OpenFrame OSS Library at the pinned preview version recorded in `apps/web/package.json`. If you need to iterate on the core library itself alongside this app, the `core:link` / `core:unlink` scripts wire a local `yalc`-linked copy in:

```bash
npm run core:link
npm run core:unlink
```

### Linting Configuration

The repository's lint rules are layered: Oxlint's shared config comes from `@flamingo-stack/openframe-frontend-core`, plus a set of repository-local rules registered in `apps/web/lint-rules/index.mjs` under the `openframe/` namespace (component shape, form label scale, no-graphql-folder, React Hook Form memoization, and Relay visit-key rules). If a lint rule surprises you early on, check that file and the repository's own `apps/web/oxlint.config.mts` / `apps/web/oxlint.ci.mts` before assuming it is a bug.

## Exploring Key Features

Once the app is running and configured, these are the areas worth exploring first.

### Application Routes

The web application's pages live under `apps/web/src/app/(app)/`. Representative areas include:

- **Dashboard** — `apps/web/src/app/(app)/dashboard/` — the customer and device overview landing page, backed by the `useCustomersOverview` hook.
- **Customers** — `apps/web/src/app/(app)/customers/` — customer (organization) management, details tabs, and guardrail settings.
- **Devices** — `apps/web/src/app/(app)/devices/` — device listing, detail tabs (software, hardware, network, security, remote sessions, remote desktop, remote shell, file manager).
- **Cloud Tenant Management** — `apps/web/src/app/(app)/cloud-tenant-management/` — connecting, editing, and disconnecting cloud tenants (see the how-to guide below).
- **Approvals** — `apps/web/src/app/(app)/approvals/` — pending action review and approval.
- **Checkout** — `apps/web/src/app/(app)/checkout/` — billing success/cancel flows.

Walk through a few of these folders to see how pages, components, and hooks are organized per feature area before writing new code.

### Chat And Mingo/Fae

A large portion of the shared `openframe-frontend-core` library is dedicated to the in-product chat experience that powers Mingo (the admin-facing AI agent) and Fae (the client-facing AI agent). The architecture reference documents this in detail, including:

- The [Chat Protocol](../reference/architecture/openframe-frontend-core-chat-protocol/openframe-frontend-core-chat-protocol.md) module, which defines shared message/stream contracts for NATS, SSE, GraphQL history, tool calls, citations, and attachments.
- The [Components](../reference/architecture/openframe-frontend-core-components/openframe-frontend-core-components.md) module, which contains thousands of indexed chat, playbook, ticket, and entity-card components.

If you are exploring chat behavior specifically, start with the chat panel context (`ChatPanelHandle` / `useChatPanel`) and the slash-command suggestions component, both documented in the architecture reference.

### Real-Time Messaging (NATS)

The frontend talks to NATS both from the browser (through `openframe-frontend-core`'s NATS layer) and from the Tauri desktop shell (through the Rust `async_nats` dependency pinned at `0.53.1`). See [Nats Core](../reference/architecture/nats-core/nats-core.md) for the underlying client primitives, and [Openframe Frontend Core Nats](../reference/architecture/openframe-frontend-core-nats/openframe-frontend-core-nats.md) for the browser/Tauri-facing layer, covering connections, reconnection, and JetStream streams.

### Desktop Shell (Tauri)

`apps/desktop` contains the Rust/Tauri console application (`openframe_console`, the one cargo artifact this repository publishes). It wraps the web build for a native desktop experience and depends on `openframe_common` (from the OpenFrame OSS Library, pinned at `v0.0.77`) for authentication-token handling, encrypted persistence, and platform notifications — see [Openframe Common Core](../reference/architecture/openframe-common-core/openframe-common-core.md). Build it with the scripts in `apps/desktop/package.json` (`build:web`, `dev`, `build`), which wrap the Tauri CLI.

### Mobile Shell (Capacitor)

`apps/mobile` wraps the same web export for iOS and Android using Capacitor; see its scripts in `apps/mobile/package.json` (`sync`, `open:ios`, `run:ios`) and the native Android/iOS sources referenced there. It includes its own over-the-air (OTA) update mechanism under `apps/mobile/scripts/ota-*.mjs`.

### Shared Core Library Modules

Most reusable behavior — components, hooks, types, utils, styles, schemas, contexts, embed shims — lives in the `openframe-frontend-core` package and is documented under [Reference Architecture](../reference/architecture/README.md) and its [Ecosystem](../reference/architecture/ecosystem.md) page. A few modules worth a first look:

- [Openframe Frontend Core Hooks](../reference/architecture/openframe-frontend-core-hooks/openframe-frontend-core-hooks.md) — domain, chat, NATS, API, state, and UI hooks.
- [Openframe Frontend Core Types](../reference/architecture/openframe-frontend-core-types/openframe-frontend-core-types.md) — shared TypeScript contracts for devices, tickets, chat, billing, and platform integration.
- [Openframe Frontend Core Config](../reference/architecture/openframe-frontend-core-config/openframe-frontend-core-config.md) and its companion [Oxlint Config](../reference/architecture/openframe-frontend-core-config/oxlint-config.md) page — the shared lint configuration this repository consumes.
- [Openframe Frontend Core Schemas](../reference/architecture/openframe-frontend-core-schemas/openframe-frontend-core-schemas.md) — contact and meeting-booking validation contracts.

### Architecture At A Glance

```mermaid
flowchart TD
    Web["apps/web (Next.js)"] --> Core["openframe-frontend-core"]
    Mobile["apps/mobile (Capacitor)"] --> Core
    Desktop["apps/desktop (Tauri/Rust)"] --> Common["openframe_common"]
    Core --> Components["Components and UI"]
    Core --> Hooks["Hooks and State"]
    Core --> Types["Shared Types"]
    Core --> Chat["Chat Protocol and Engine"]
    Core --> Nats["Frontend NATS Layer"]
    Desktop --> AsyncNats["async_nats 0.53.1"]
    Common --> Auth["Auth and Connection Helpers"]
```

This diagram reflects the repository's published artifact (`openframe_console`) and its two pinned upstream dependencies from the OpenFrame OSS Library (`@flamingo-stack/openframe-frontend-core` and `openframe_common`) and from the NATS Rust Client (`async_nats`). No other repository is currently recorded as a downstream consumer of this one.

## Try A Few Common Tasks

Once you have the app running, these how-to guides continue directly from the exploration above:

- [Connect A Cloud Tenant](./how-to/connect-a-cloud-tenant.md) — walks through the Cloud Tenant Management pages you just explored.
- [Add A New Customer](./how-to/add-a-new-customer.md) — walks through the Customers feature area.
- [Run A Script On A Device](./how-to/run-a-script-on-a-device.md) — uses the device detail tabs and the run-script modal under `apps/web/src/app/(app)/devices/components/run-script/`.
- [Start A Remote Desktop Session](./how-to/start-a-remote-desktop-session.md) — uses the remote-desktop device detail page.
- [Review And Approve A Pending Action](./how-to/review-and-approve-a-pending-action.md) — uses the Approvals feature area.

## Where To Get Help

This project does not use GitHub Issues or GitHub Discussions for day-to-day support. Instead:

- Join the **OpenMSP Slack community** for questions, discussion, and support: [OpenMSP](https://www.openmsp.ai/) or the direct [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).
- For bugs or proposed changes that do need a code-level record, use pull requests against [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend/pulls) — see the [Contributing Guidelines](../development/contributing/guidelines.md) first.
- Browse the generated [Reference Architecture](../reference/architecture/README.md) for deep documentation of individual modules before asking a question — most shared behavior (hooks, types, chat protocol, NATS, config) is already documented there in detail.
- For development environment issues specifically, check [Local Development](../development/setup/local-development.md) and [Environment Setup](../development/setup/environment.md).
- For questions about security practices or reporting a concern, see [Security](../development/security/README.md).
- For questions about the testing setup described above (`npm run test`), see [Testing](../development/testing/README.md).

> Learn more about the wider Flamingo and OpenFrame platform at [flamingo.run](https://flamingo.run) and [openframe.ai](https://openframe.ai).

## Next Steps

From here, a good path is: skim the [Development README](../development/README.md) for repository-wide conventions, read the [Architecture README](../development/architecture/README.md) for how the pieces fit together, and then pick one of the how-to guides above to make your first real change.
