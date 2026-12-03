# Lib

The **Lib** module provides shared frontend infrastructure for the OpenFrame web application. Located under `apps/web/src/lib`, it contains 133 components spanning API access, authentication, runtime configuration, navigation, native-shell integration, analytics, remote-session protocols, Relay, attribution, and reusable browser utilities.

Lib is framework-aware where necessary, but most components expose narrow, reusable boundaries for application features. It coordinates browser and native runtimes without owning page-level UI.

## Purpose and Responsibilities

Lib provides common services for:

- Tenant, authentication, Fleet, GraphQL, Relay, and NATS communication.
- Access-token refresh, forced logout, session health, and subscription state.
- Runtime configuration, deployment detection, navigation, and application-shell behavior.
- Native mobile and desktop integration, including login, updates, files, notifications, and window behavior.
- MeshCentral control sessions, file management, remote sessions, recordings, and protocol handling.
- Attribution, analytics, reCAPTCHA, cookies, country selection, filtering, and query-state utilities.
- Shared signals for walkthroughs, list refreshes, announcements, and other cross-feature state.

## Architecture Overview

Lib is organized as a shared boundary layer between application features, browser or native capabilities, and external services.

```mermaid
flowchart LR
    Features["OpenFrame Feature Modules"] --> Lib["Lib Shared Infrastructure"]

    Lib --> Config["Configuration and Navigation"]
    Lib --> Auth["Authentication and Token Refresh"]
    Lib --> Network["API, GraphQL, Relay, and NATS"]
    Lib --> Native["Native Shell Integration"]
    Lib --> Remote["MeshCentral Remote Sessions"]
    Lib --> Utilities["Browser Utilities and Signals"]

    Config --> Runtime["Browser and Runtime Environment"]
    Auth --> Services["Authentication Services"]
    Network --> Backend["Tenant and Shared Backends"]
    Native --> Shells["Mobile and Desktop Shells"]
    Remote --> MeshCentral["MeshCentral Gateway"]
    Utilities --> Browser["Browser APIs"]
```

## Module Structure

```mermaid
flowchart TD
    Root["apps/web/src/lib"] --> Balance["AI Balance and Attribution"]
    Root --> Clients["API Client Core"]
    Root --> Runtime["Runtime and Token Refresh"]
    Root --> Navigation["App Config and Navigation"]
    Root --> Native["Native Integration"]
    Root --> Mesh["MeshCentral Modules"]
    Root --> Data["Relay and Query Utilities"]
    Root --> Support["Analytics, Security, and Browser Utilities"]

    Mesh --> Core["MeshCentral Core"]
    Mesh --> Files["MeshCentral File Management"]
    Mesh --> Recording["MeshCentral Recording"]

    Data --> Relay["Relay Provider and Relay ID"]
    Data --> Dialog["Dialog Messages and Query State"]

    Support --> Analytics["PostHog Events"]
    Support --> Captcha["reCAPTCHA"]
    Support --> Signals["Session, Refresh, and Walkthrough Signals"]
```

## Core Component Documentation

### Configuration and Navigation

- [App Config and Navigation](app-config-and-navigation/app-config-and-navigation.md) defines application identity, branding, route visibility, sidebar construction, runtime environment access, and NATS configuration.
- [Navigation and Router](navigation-and-router/navigation-and-router.md) provides shared navigation, shell detection, and pagination capabilities.
- [Deployment and Version Check](deployment-and-version-check/deployment-and-version-check.md) classifies deployments and manages mobile version policies.
- [Cookies and Filter Utils](cookies-and-filter-utils/cookies-and-filter-utils.md) provides cookie access and defensive filter normalization.

### API, Authentication, and Runtime

- [API Client Core](api-client-core/api-client-core.md) centralizes tenant, authentication, and Fleet API requests.
- [Runtime and Token Refresh](runtime-and-token-refresh/runtime-and-token-refresh.md) coordinates credential renewal, refresh serialization, retry behavior, and cross-tab state.
- [Desktop Sign In and Force Logout](desktop-sign-in-and-force-logout/desktop-sign-in-and-force-logout.md) manages desktop authentication wait state and defensive session cleanup.
- [Announcement and Session Health](announcement-and-session-health/announcement-and-session-health.md) handles announcement caching, tenant session state, and subscription-lock signals.
- [Recaptcha](recaptcha/recaptcha.md) provides best-effort reCAPTCHA Enterprise token acquisition for protected requests.
- [Relay Provider](relay-provider/relay-provider.md) exposes the shared Relay environment to React descendants.
- [Relay Id](relay-id/relay-id.md) encodes, decodes, and normalizes Relay-style global identifiers.

### Native and Remote-Session Integration

- [Native Integration](native-integration/native-integration.md) bridges browser code with mobile and desktop shell capabilities.
- [MeshCentral Core](meshcentral-core/meshcentral-core.md) provides MeshCentral control connections, relay tunnels, desktop rendering, and input handling.
- [MeshCentral File Management](meshcentral-file-management/meshcentral-file-management.md) manages remote directories, searches, uploads, downloads, and file operations.
- [MeshCentral Recording](meshcentral-recording/meshcentral-recording.md) loads and replays `.mcrec` recordings through desktop and terminal renderers.

### Data, Attribution, and Analytics

- [AI Balance and Attribution](ai-balance-and-attribution/ai-balance-and-attribution.md) defines AI balance presentation and browser-based registration and visit attribution.
- [Dialog Messages and Query State](dialog-messages-and-query-state/dialog-messages-and-query-state.md) fetches persisted dialog messages and derives render-safe query states.
- [PostHog Events](posthog-events/posthog-events.md) defines analytics events, signup-funnel tracking, and cross-domain session handoff.
- [Inline Walkthrough Signal](inline-walkthrough-signal/inline-walkthrough-signal.md) suppresses the floating walkthrough card while inline walkthrough content is active.
- [Facet Options and List Refresh](facet-options-and-list-refresh/facet-options-and-list-refresh.md) preserves selected facet options and coordinates targeted list refreshes.
- [ISO Countries](iso-countries/iso-countries.md) provides validated ISO 3166-1 alpha-2 country codes and display options.

## Related Dependencies

Lib consumes the shared `@flamingo-stack/openframe-frontend-core` package for reusable frontend, chat, navigation, and platform capabilities. The repository pins the package to the prerelease version recorded in the project ecosystem metadata.

Lib also participates in the application's NATS-based runtime and MeshCentral integrations. Network ownership remains with the relevant client or protocol layer; Lib supplies the shared adapters, lifecycle coordination, and browser or native boundaries used by feature modules.