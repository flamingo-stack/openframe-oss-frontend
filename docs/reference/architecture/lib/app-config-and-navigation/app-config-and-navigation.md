# App Config And Navigation

The App Config And Navigation module defines the runtime contract for the OpenFrame web shell. It brings together application identity, branding, SEO metadata, layout decisions, footer content, route visibility, sidebar construction, runtime environment access, and the authenticated NATS WebSocket connection configuration.

The module is implemented in four source areas:

- `apps/web/src/lib/app-config.tsx` — application configuration, navigation and footer types, route policy helpers, structured data, and platform asset paths.
- `apps/web/src/lib/navigation-config.tsx` — the shared navigation module table and the flat, grouped, and sectioned sidebar projections.
- `apps/web/src/lib/runtime-config.ts` — safe access to build-time and browser-injected environment values.
- `apps/web/src/lib/nats/nats-app-config.tsx` — authenticated NATS connection URLs, token revisions, reconnect decisions, and provider context.

## Purpose and Scope

The module provides a stable configuration boundary between application code and the shell that renders it. Consumers can ask what application is active, which visual surfaces should be displayed, which routes are allowed, how a route maps to a navigation module, and how the current authenticated session should connect to NATS without duplicating environment or feature-flag logic.

The configuration is intentionally OpenFrame-specific. Both supported app types, `openframe-auth` and `openframe-dashboard`, resolve to the same OpenFrame configuration, while the selected app type remains environment-controlled for compatibility with the shell and authentication flows.

## Architecture Overview

```mermaid
flowchart LR
    Env["Runtime Environment"] --> Runtime["Runtime Configuration"]
    Runtime --> App["App Configuration"]
    App --> Shell["Web Shell"]
    Flags["Feature Flags"] --> Navigation["Navigation Configuration"]
    Routes["Route Definitions"] --> Navigation
    Notifications["Unread Counts"] --> Navigation
    Navigation --> Shell
    Auth["Auth and Token Stores"] --> Nats["NATS App Configuration"]
    Runtime --> Nats
    Nats --> NatsProvider["NATS Provider"]
    NatsProvider --> Realtime["Realtime Features"]
```

The main data paths are:

1. Runtime environment access supplies app mode, app type, tenant origins, public URLs, native-shell settings, and optional integrations.
2. `AppConfig` supplies identity, layout, navigation policy, UI preferences, contact details, and social links.
3. The navigation module table is projected into the shell variant required by the current layout.
4. Authentication and token state produce a current NATS URL and a revision that causes consumers to reacquire the connection when identity or bearer credentials change.

## Core Responsibilities

### Application Identity and Presentation

`AppConfig` describes the configured application name, legal name, description, URL, logo, slogan, OpenFrame platform identifier, brand colors, SEO metadata, and optional blog presentation settings. Its `layout` and `ui` sections let the shell decide whether to render headers, footers, announcements, sidebars, user menus, mobile navigation, search, calls to action, and header actions.

`FooterConfig`, `FooterSection`, `FooterLink`, and `FooterCta` model the optional footer surface. Footer configuration can expose waitlist and call-to-action areas, grouped links, and custom logo, name, or component renderers.

### Route and Component Policy

The application configuration exposes helpers for common shell decisions:

- `getCurrentAppType`, `getAppConfig`, and `getAllAppConfigs` resolve one or all registered configurations.
- `isCurrentApp` and `getCurrentPlatform` provide app and platform checks.
- `shouldShowAdminMenu` restricts the admin menu to configurations that enable it and users with the `super_admin` role.
- `shouldShowComponent` centralizes visibility checks for user menu, mobile navigation, search, platform navigation, and admin navigation.
- `isRouteAllowed` applies restricted-route rules before allowed-route rules. A wildcard restriction changes the policy to an explicit allow list.
- `getHeaderStyle` returns the configured header variant.

### Navigation Composition

`navigation-config.tsx` defines navigation once in `NAV_MODULES`, including each module's label, icon, route, active-path prefixes, optional query-aware matching rules, feature gates, unread-notification category, and beta marker. The table is then arranged into three projections:

- Flat navigation for the classic sidebar.
- Grouped navigation for the Mingo-first sidebar.
- Sectioned navigation for the Manhattan v2 right navigation.

This prevents route labels, icons, gates, badges, and active matching behavior from drifting between shell variants.

### Runtime Environment Resolution

`runtime-config.ts` wraps `next-runtime-env` and provides a browser-safe fallback to an injected `window.process.env` shim or server-side `process.env`. Empty values are normalized to `undefined`, and each public accessor applies its own documented default.

The distinction between `tenantHostUrl` and `pinnedTenantHostUrl` is important. The former can use a host learned by the native shell after login; the latter uses only the build-time tenant pin and is intended when choosing the gateway for a new sign-in. This avoids accidentally reusing a previous tenant's host.

### Authenticated NATS Connectivity

`NatsAppConfigProvider` exposes `NatsAppConfig` through React context. The provider derives a WebSocket URL from the current tenant origin, authentication state, user identity, and optional bearer token. Its `urlRevision` changes when any of those inputs changes, allowing the NATS provider to replace stale connections.

Reconnect decisions are session-aware:

- A known-gone session returns `terminal`.
- A session paused for rejection returns `continue` so the connection's own pause behavior bounds further attempts.
- Otherwise, the API client checks the current session.
- A surviving unauthorized response pauses reconnects.
- After enough consecutive failures, one forced token refresh may be attempted, subject to a 30-minute cooldown, before reconnecting is paused.
- A terminal token refresh failure invokes forced logout.

## Navigation Data Flow

```mermaid
flowchart TD
    Modules["NAV_MODULES"] --> Flat["Flat Layout"]
    Modules --> Grouped["Grouped Layout"]
    Modules --> Sectioned["Sectioned Layout"]
    Flags["Navigation Flags"] --> Gates["Gate Evaluation"]
    Mode["App Mode"] --> Gates
    Gates --> Flat
    Gates --> Grouped
    Gates --> Sectioned
    Unread["Unread Counts"] --> Flat
    Unread --> Grouped
    Unread --> Sectioned
    Path["Current Path"] --> FlatActive["Flat Active Match"]
    Path --> CoreMatch["Core Sidebar Match Rules"]
    Flat --> FlatActive
    Grouped --> CoreMatch
    Sectioned --> CoreMatch
```

`getNavigationItems` computes active state directly from the pathname. `getGroupedNavigationItems` and `getSectionedNavigationItems` pass matching rules to the shared sidebar, which resolves the active item from the current path. Longest-prefix matching in `navModuleOf` independently identifies the most specific module for a page, such as a schedule page under the scripts area.

## Navigation Variants

### Flat Navigation

The classic sidebar follows `FLAT_LAYOUT`. Its primary order includes dashboard, incidents, customers, devices, scripts, monitoring, software, users, logs, tickets, worktime, and integrations. Knowledge Base, Help Center, and Settings form the secondary block. Onboarding is inserted at the top only while onboarding is in progress.

Unread counts are attached when the module has a notification category. Software is intentionally excluded from the flat sidebar's unread badges because that category is grouped-only.

### Grouped Navigation

The Mingo-first sidebar groups entries into Inventory, Service Desk, Automation, and Monitor, followed by Knowledge Base. Dashboard, Help Center, and Settings are deliberately omitted from this tree because the shell renders them elsewhere. Group unread counts are the sum of visible child counts, and beta markers are retained on entries such as Software, Cloud Tenants, Users, and Incidents.

### Sectioned Navigation

The Manhattan v2 navigation uses Service Desk, Monitoring, Assets, Directory, and Automation sections, followed by Knowledge Base, Help Center, and Settings. It uses section-specific labels and icons where the design requires them, such as Cloud Tenants and Scheduled Scripts. Beta stamps are not rendered in this projection.

## Feature Flags and Loading Stability

Navigation gates are show-only gates: a module is included when every required gate is satisfied. The `saas-tenant` gate comes from app mode; the remaining gates come from `NavigationFlags`. The shell is expected to keep navigation in a loading state until feature flags have real values, preventing an unanswered flag from being interpreted as a durable authorization decision.

`NAVIGATION_LOADING_ROWS` and `sectionedNavigationLoadingRows` provide placeholder counts so the shell can reserve approximately the same layout space before navigation is ready. The sectioned placeholder uses all flags enabled to represent the maximum possible visible structure.

## Runtime and Security Considerations

- Environment values are public runtime configuration, not secret storage. Sensitive credentials must remain outside browser-exposed variables.
- `isRouteAllowed` is a client-side UI policy helper, not a substitute for server authorization.
- Bearer tokens are read from the token store when constructing a fresh NATS URL. This avoids a stale React closure immediately after token rotation.
- Token changes are observed through both browser storage events and the token store's own subscription. Native tokens do not rely on local storage.
- Reconnect cooldown and session-health checks prevent repeated token rotation and reconnect loops when a WebSocket endpoint rejects a bearer that REST still accepts.

## Integration Points

The module consumes route definitions, app-mode helpers, authentication and token stores, session-health state, notification counts, and the OpenFrame frontend core's NATS URL builder and sidebar types. It supplies configuration to the application shell, navigation components, authentication/runtime flows, and the NATS provider.

The repository publishes the `openframe_console` Cargo package at version `0.1.0` and consumes the OpenFrame frontend core package at the pinned prerelease URL recorded by the repository ecosystem metadata. The NATS integration also uses the `async_nats` dependency. These libraries provide runtime infrastructure; this module owns the application-specific configuration and policy described above.

## Sub-Module Documentation

The implementation details are split across the generated child documents below:

- [App Configuration](app-configuration.md) — application identity, footer structures, navigation item types, route policy, SEO structured data, and shell visibility helpers.
- [Navigation Configuration](navigation-configuration.md) — the shared module registry, feature gates, active matching, unread badges, and sidebar projections.
- [Runtime And NATS Configuration](runtime-and-nats-configuration.md) — runtime environment access, tenant host selection, token-aware WebSocket URLs, reconnect policy, and provider context.

## Operational Notes

When adding a navigation destination, update the central navigation module table first and then place its identifier in each applicable layout. Define prefixes carefully so nested routes resolve to the intended module, and add a query-aware `match` rule when a tab shares a pathname with another module. If a destination is gated, keep the gate show-only and include it in loading behavior.

When adding an environment variable, decide whether it is build-time or runtime, document its fallback, and preserve the tenant-host distinction. When changing NATS authentication behavior, verify token rotation, cross-tab updates, session deletion, pause thresholds, and forced logout paths together; these behaviors are coupled by the reconnect decision function.
