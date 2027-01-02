
# Architecture Overview

OpenFrame OSS Frontend is the application layer of the OpenFrame platform: it combines a Next.js web application, a Capacitor-based mobile shell, and a Rust/Tauri desktop console ("OpenFrame Console") into one set of runnable experiences. It is classified in the organization's repository graph as an **app**, meaning it assembles and ships functionality rather than publishing a reusable library for other repositories to consume.

The repository publishes one artifact — the cargo crate `openframe_console` (version `0.1.0`), the desktop runtime built by `apps/desktop/src-tauri` — and has no other repository recorded as a downstream consumer. Its own functionality is built almost entirely on shared capability it pulls in from elsewhere: the React/TypeScript component, hook, chat, and utility surface published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core`, the Rust helper crate `openframe_common` (also from OpenFrame OSS Library), and the `async_nats` client from the NATS Rust Client fork.

> Index coverage for this repository's ecosystem is **partial**: some upstream repositories (including NATS Rust Client) have no fresh graph snapshot, so the absence of a listed consumer elsewhere does not prove nothing depends on this repository.

## High-Level Architecture

The system separates three runnable surfaces (web, mobile, desktop) from one shared frontend-core library and a thin Rust-native layer for desktop-only concerns (notifications, NATS, OS integration).

```mermaid
flowchart TD
    subgraph Apps["OpenFrame Applications (this repository)"]
        Web["apps/web (Next.js)"]
        Mobile["apps/mobile (Capacitor shell)"]
        Desktop["apps/desktop (Tauri + Rust)"]
    end

    subgraph SharedLib["OpenFrame OSS Library (upstream)"]
        FrontendCore["@flamingo-stack/openframe-frontend-core"]
        CommonRust["openframe_common (Rust)"]
    end

    subgraph NatsUpstream["NATS Rust Client (upstream, stale index)"]
        AsyncNats["async_nats 0.53.1"]
    end

    Web --> FrontendCore
    Mobile --> FrontendCore
    Desktop --> CommonRust
    Desktop --> AsyncNats
    CommonRust --> AsyncNats

    FrontendCore --> Components["Components, Hooks, Types, Utils"]
    FrontendCore --> ChatProtocol["Chat Protocol and Chat Engine"]
    FrontendCore --> FrontendNats["Frontend NATS Layer (nats.ws)"]
    FrontendCore --> Contexts["Runtime Contexts (Chat, Endpoints, Navigation)"]
    FrontendCore --> EmbedShims["Embed Shims (next/dynamic, next/image, next/navigation)"]

    CommonRust --> Auth["Token and Connection Helpers"]
    CommonRust --> Notify["macOS/Windows Notifications"]

    Web --> GraphQLApi["/api/graphql"]
    FrontendNats --> Gateway["NATS-over-WebSocket Gateway"]
    Desktop --> Gateway
```

Key structural points visible in the repository:

- `apps/web` is the primary Next.js 16 / React 19 application (`apps/web/package.json`), built with `next`, `react-relay`/`relay-runtime` for GraphQL, `zustand` for client state, `@tanstack/react-query` for server-state caching, and CodeMirror for in-app code editing (scripts, file viewers).
- `apps/mobile` wraps the same web export inside a Capacitor shell for iOS/Android; it carries no UI code of its own — see `apps/mobile/package.json` ("No UI code lives here; see docs/").
- `apps/desktop` is a Tauri 2 desktop shell (`apps/desktop/src-tauri/Cargo.toml`) that renders the same web build and adds OS-native capability: tray icon, single-instance enforcement, auto-update, native notifications, and a background NATS connection for push-style events.
- The shared `@flamingo-stack/openframe-frontend-core` package (consumed at the pinned preview version `0.0.1124`) is where almost all product UI, chat behavior, hooks, types, and utilities actually live; this repository's apps are thin hosts that register runtime providers and platform-specific shims around that library.

## Core Components

| Component | Where It Lives | Responsibility |
| --- | --- | --- |
| Web application | `apps/web` | Next.js app directory, GraphQL/Relay data access, route-level pages (dashboard, devices, customers, tickets, settings, cloud-tenant-management, checkout, approvals) |
| Mobile shell | `apps/mobile` | Capacitor wrapper that bundles the web export for iOS/Android, native auth bridge, push notifications, over-the-air (OTA) bundle updates |
| Desktop console | `apps/desktop/src-tauri` | Tauri Rust binary (`openframe_console`): tray, auto-update, native auth callback handling, background NATS notification channel, native OS notifications |
| Frontend Core Components | OpenFrame OSS Library, consumed as `@flamingo-stack/openframe-frontend-core` | ~3,893 indexed React components: chat/Mingo UI, entity cards, approvals, playbooks, tickets, navigation, shared design-system primitives |
| Chat Protocol | same package, `chat-protocol` subtree | Server-safe message/stream contracts: `ChatMessage.parts`, tool calls, approvals, citations, record links, playbooks, ticket events |
| Frontend Hooks | same package, `hooks` subtree | 294 documented hooks for customers, devices, chat, settings, URL/query state, responsive UI, authenticated assets |
| Frontend NATS Layer | same package, `nats` subtree | Browser/Tauri-facing NATS-over-WebSocket client (`nats.ws`), shared-connection lifecycle, JetStream ordered subscriptions, `NatsProvider`/`useNats` |
| Runtime Contexts | same package, `contexts` subtree | Host-supplied seams: `ChatRuntime`, `EndpointsRuntime`, page-record store, page topics, site navigation link renderer |
| Embed Shims | same package, `embed-shims` subtree | Host-adaptation layer so shared components run both inside and outside Next.js (`next/dynamic`, `next/image`, `next/navigation` shims) |
| Lint/Config layer | same package, `oxlint-config` subtree | Shared Oxlint rule blocks (`base`, `next`, `react`, `relay`, `storybook`, `tests`, `typeChecked`) enforced by `apps/web` via `npm run lint` and `npm run lint:ci` |
| Loading Standard | same package, `loading-standard` subtree | Static-analysis engine enforcing consistent loading/skeleton conventions, run by gates such as `npm run check:loading` in `apps/web` |
| Nats Core (Rust) | NATS Rust Client fork, consumed as `async_nats` 0.53.1 | Rust NATS client: connection, auth, JetStream, services, subjects — used by the desktop binary |
| Openframe Common Core (Rust) | OpenFrame OSS Library, consumed as `openframe_common` v0.0.77 | Shared Rust helpers: JWT time-claim inspection, AES-256-GCM token encryption, WebSocket connect-URL/backoff helpers, `ChatSettings`, macOS/Windows notification adapters |

## Data Flow

The following sequence shows a representative round trip: a user interacts with a page in `apps/web`, which reads/writes data through GraphQL and receives live updates through the shared NATS layer, with the desktop shell following an analogous path through its native Rust NATS client.

```mermaid
sequenceDiagram
    participant User as User
    participant WebUI as apps/web (Next.js UI)
    participant Hook as Frontend Core Hook
    participant GraphQL as GraphQL API (/api/graphql)
    participant NatsFE as Frontend NATS Layer (nats.ws)
    participant Gateway as NATS-over-WebSocket Gateway
    participant Desktop as apps/desktop (Rust, async_nats)

    User->>WebUI: Interact with a page (e.g. devices, tickets, chat)
    WebUI->>Hook: Invoke a shared hook or chat engine action
    Hook->>GraphQL: Query or mutate via Relay
    GraphQL-->>Hook: Return typed response
    Hook->>NatsFE: Subscribe for live updates (status, chat stream, notifications)
    NatsFE->>Gateway: Connect over WebSocket, subscribe to subject
    Gateway-->>NatsFE: Deliver message or JetStream entry
    NatsFE-->>Hook: Decode payload, update chat/thread state
    Hook-->>WebUI: Re-render with updated state
    Desktop->>Gateway: Connect via async_nats (background notification channel)
    Gateway-->>Desktop: Deliver user.<id>.notification events
    Desktop-->>User: Post native OS notification
```

For chat specifically, the shared Chat Protocol module normalizes every transport (NATS events, SSE UI-message streams, and GraphQL history pages) into the same `ChatMessage.parts` model before it reaches UI state, so the message list, tool calls, approvals, citations, and playbook steps render identically regardless of which transport produced them.

## Key Design Decisions

### Application Shell, Not a Library

This repository is deliberately thin. Product behavior — components, hooks, chat protocol, NATS wiring, design-system rules, and even the Oxlint policy enforced at build time — is owned by the OpenFrame OSS Library and consumed here as a pinned package (`@flamingo-stack/openframe-frontend-core@0.0.1124` for TypeScript, `openframe_common v0.0.77` for Rust). The apps in this repository are responsible for host-specific concerns: routing, authentication wiring, environment configuration, platform shims, and native OS integration. This keeps chat, UI, and protocol logic shared across web, mobile, and desktop without forking it three times.

### Three Hosts, One Build

`apps/web` produces both the served web application and (via `build:export`, see `apps/web/package.json`) the static export consumed by `apps/mobile` and `apps/desktop`. Mobile and desktop therefore do not reimplement UI; their `scripts/make-placeholder-web.mjs` and `scripts/build-web.sh` scripts (present under both `apps/mobile/scripts` and `apps/desktop/scripts`) exist specifically to produce or stand in for that shared web bundle before native packaging.

### Host-Neutral Shared Components via Embed Shims

Because the same component library must run inside Next.js (web) and inside non-Next.js shells (the Tauri webview, and potentially other embeds), the library defines an **Embed Shims** boundary (`next-dynamic`, `next-image`, `next-navigation`) instead of importing Next.js APIs directly everywhere. A host registers the real Next.js implementation at startup; an unregistered host gets a browser-based fallback (React.lazy, a plain `<img>`-equivalent, and History-API-based navigation). This is why chat and UI code can be shared without forcing every host to be a Next.js application.

### Server-Safe Chat Protocol as the Single Source of Truth

The Chat Protocol module keeps an ordered `ChatMessage.parts` array as the one representation for text, tool calls, approvals, citations, record cards, playbooks, and ticket events. Live NATS/SSE streaming, GraphQL history pages, and optimistic UI updates all converge on this model through one accumulator (`applyChunk` / `applyChunkToMessages`), rather than maintaining separate shapes per transport. This was an explicit design choice to make tool-call state, approval resolution, and citation offsets consistent regardless of where a given chunk originated.

### Shared, Reference-Counted NATS Connections

The Frontend NATS Layer uses a shared-connection registry keyed by WebSocket URL rather than letting every consumer dial its own socket. `acquireClient`/`releaseClient` reference-count usage with a grace period before closing, and exactly one "retry owner" schedules reconnect attempts per connection, handing off ownership if that owner unmounts. This avoids duplicate dials, competing backoff timers, and premature connection teardown across React route transitions — a concern that matters because both the web app and the desktop console (via `async_nats`, see `apps/desktop/src-tauri/Cargo.toml`) rely on NATS for live and background events.

### Rust Desktop Layer Kept Separate from Web State

The desktop console (`apps/desktop/src-tauri`) is a genuinely separate Rust codebase, not a wrapper script. It depends directly on `async_nats` (patched from the `flamingo-stack/nats.rs` fork to add `websocket_headers_callback` and `auth_url_callback` for bearer-token handshakes) and on `openframe_common` for OS notifications, token encryption, and WebSocket connect/backoff helpers. This isolates platform-specific code — COM notification activators on Windows, `NSWorkspace` wake handling on macOS, code-signing and update logic — from the React/TypeScript codebase, while still sharing the same authentication and reconnect conventions defined in `openframe_common`.

### Centralized, Override-Resistant Lint and Loading-State Policy

Both the lint configuration (`oxlint-config`) and the loading-state convention (`loading-standard`) are implemented as shared, composable policy engines in the library rather than as local `apps/web` config. `apps/web` composes layered blocks (base, framework, Relay, tests, type-checked) via `defineLint`, and exceptions require an explicit, auditable `oxlint-disable` comment with a reason — there is no blanket suppression mechanism. This keeps architectural conventions (for example, routing through the shared navigation executor, never subscribing to a whole Zustand store, always pairing a data container with its loading state) enforced mechanically across the whole application rather than through code review alone.

### Environment-Aware, Registry-Driven Platform URLs

Rather than hardcoding hostnames throughout the frontend, the shared `platform-domains` module centralizes every platform's canonical URL, environment-variable override, aliases, and cookie-domain behavior in one ordered registry (`PLATFORM_DOMAINS`). This single registry drives production URL resolution, reverse hostname-to-platform lookup, safe redirect target resolution, and cross-subdomain cookie-domain selection, so preview deployments, local development, and production hosts cannot silently diverge in how they resolve "which platform is this."

### CI Delivery as Container Images, Not a Published Library

The delivery chain builds and publishes a container image (`ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`) from both the `test` and `release` GitHub Actions workflows (`.github/workflows/test.yml`, `.github/workflows/release.yml`). Combined with no recorded downstream consumers of this repository's own artifacts, this confirms the repository's role as a terminal application rather than a shared dependency for other services.

## Related Documentation

For a deeper look at the individual shared-library subsystems summarized above, see the architecture reference pages: chat protocol and chat engine behavior, the frontend hooks catalog, the NATS and JetStream layer, runtime contexts, embed shims, the Oxlint configuration, and the loading-state standard, all documented under the reference architecture tree. Setup and environment configuration for running `apps/web` locally are covered separately in the development setup documentation, and contribution conventions (including the lint and loading-state rules referenced above) are covered in the contributing guidelines.
