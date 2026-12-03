# OpenFrame OSS Frontend Documentation

Welcome to the documentation for **OpenFrame OSS Frontend**, the application layer for [OpenFrame](https://openframe.ai), the unified, AI-driven MSP operations platform built by [Flamingo](https://flamingo.run). This repository contains the Next.js web console, Android mobile shell, and native desktop runtime that together deliver OpenFrame's experience to technicians and administrators.

## 📚 Table of Contents

### Getting Started

- [Introduction](./getting-started/introduction.md) - What OpenFrame OSS Frontend is and how it fits into the OpenFrame platform
- [Prerequisites](./getting-started/prerequisites.md) - What you need installed and configured before working with this repository
- [Quick Start](./getting-started/quick-start.md) - Get the web console running locally
- [First Steps](./getting-started/first-steps.md) - What to do right after you have OpenFrame OSS Frontend running

**How-to guides:**

- [How to Add and Manage a Customer](./getting-started/how-to/add-and-manage-a-customer.md) - Add, update, archive, and restore a customer organization
- [How to Connect a Microsoft 365 Tenant for Cloud Tenant Management](./getting-started/how-to/connect-a-microsoft-365-tenant-for-cloud-tenant-management.md) - Connect a customer's Microsoft 365 directory from Cloud Tenant Management
- [How to Review and Manage Device Logs](./getting-started/how-to/review-and-manage-device-logs.md) - Filter and inspect a device's recent log activity
- [How to Run a Script on a Device](./getting-started/how-to/run-a-script-on-a-device.md) - Execute a saved script against one managed device
- [How to Start a Remote Desktop or Remote Shell Session on a Device](./getting-started/how-to/start-a-remote-desktop-or-remote-shell-session-on-a-device.md) - Open a live remote support session on a managed device

### Development

- [Development](./development/README.md) - Hub for environment setup, local development workflows, and project conventions
- [Architecture Overview](./development/architecture/README.md) - How the multi-target application (web, desktop, mobile) is structured
- [Contributing Guidelines](./development/contributing/guidelines.md) - How to contribute to the Next.js web client, Tauri desktop shell, and Capacitor mobile shell
- [Security](./development/security/README.md) - Authentication, authorization, data-handling, and secure-coding practices
- [Environment Setup](./development/setup/environment.md) - Local tooling, IDE configuration, environment variables, and editor extensions
- [Local Development](./development/setup/local-development.md) - Cloning, installing dependencies, and running each app locally
- [Testing](./development/testing/README.md) - Test suites for `apps/web`, `apps/desktop`, and `apps/mobile`

### Reference

Reference docs are generated from the source code and live in `./reference/architecture/`.

**Core**

- [OpenFrame OSS Frontend](./reference/architecture/README.md) - Top-level architecture overview
- [Ecosystem: OpenFrame OSS Frontend](./reference/architecture/ecosystem.md) - Published artifacts, upstream dependencies, and delivery chain

**Application Modules**

- [Approvals](./reference/architecture/approvals/approvals.md) - Unified approval inbox for technician-facing actions
- [Assignments](./reference/architecture/assignments/assignments.md) - Associating tickets, articles, and incidents with organizations and devices
- [Auth](./reference/architecture/auth/auth.md) - Client-side authentication boundary
- [Billing Notices](./reference/architecture/billing-notices/billing-notices.md) - Presentation-ready view of active billing notifications
- [Cloud Tenant Management](./reference/architecture/cloud-tenant-management/cloud-tenant-management.md) - Connecting and operating customer cloud-directory integrations
- [Core Components](./reference/architecture/core-components/core-components.md) - Application-level composition layer for OpenFrame's web shell
- [Customer Directory](./reference/architecture/customers/customer_directory.md) - Customer-list experience
- [Customer Editing](./reference/architecture/customers/customer_editing.md) - Create, update, archive, and restore customer organizations
- [Customer Policy Configuration](./reference/architecture/customers/customer_policy_configuration.md) - Customer-level policy controls
- [Customer Workspace](./reference/architecture/customers/customer_workspace.md) - Customer-detail experience
- [Customers](./reference/architecture/customers/customers.md) - Customer-directory experience overview
- [Customer Overview](./reference/architecture/dashboard/customer_overview.md) - Customer summary shown on the dashboard
- [Dashboard](./reference/architecture/dashboard/dashboard.md) - Operational summary surface
- [Dashboard API Service](./reference/architecture/dashboard/dashboard_api_service.md) - Dashboard data-access boundary for metrics
- [Devices](./reference/architecture/devices/devices.md) - Device-management surface
- [Feature Flags](./reference/architecture/feature-flags/feature-flags.md) - Server-provided feature configuration
- [Graphql](./reference/architecture/graphql/graphql.md) - Boundary between the web experience and the Relay-backed GraphQL API
- [Hooks](./reference/architecture/hooks/hooks.md) - Reusable client-side React hooks
- [Incidents](./reference/architecture/incidents/incidents.md) - Investigating device and organization health signals
- [Notifications](./reference/architecture/notifications/notifications.md) - Authenticated notification inbox
- [Onboarding](./reference/architecture/onboarding/onboarding.md) - Guided setup experience for users and workspaces
- [Monitoring](./reference/architecture/monitoring/monitoring.md) - Defining, assigning, testing, and reviewing endpoint monitoring workloads
- [Mingo](./reference/architecture/mingo/mingo.md) - Technician-facing AI workspace

**Knowledge Base & Logs**

- [Article Form](./reference/architecture/knowledge-base/article-form.md) - Create and edit workflow for knowledge-base articles
- [Assignments and Archive](./reference/architecture/knowledge-base/assignments-and-archive.md) - Associating articles with customers or devices
- [Knowledge Base](./reference/architecture/knowledge-base/knowledge-base.md) - Full knowledge-base experience overview
- [Listing and Folders](./reference/architecture/knowledge-base/listing-and-folders.md) - Browsing model and folder management
- [Data Retrieval](./reference/architecture/log-details/data-retrieval.md) - Loading a single log entry
- [JSON Presentation](./reference/architecture/log-details/json-presentation.md) - Formatting and presenting log payloads
- [Log Details](./reference/architecture/log-details/log-details.md) - Payload and metadata for one operational log event
- [Payload Processing](./reference/architecture/log-details/payload-processing.md) - Parsing serialized log details
- [Logs Page](./reference/architecture/logs-page/logs-page.md) - Searchable, filterable view of operational log events

**Mobile & Desktop**

- [Mobile Core](./reference/architecture/mobile-core/mobile-core.md) - Android runtime shell for OpenFrame
- [Mobile OTA](./reference/architecture/mobile-core/mobile-ota.md) - Over-the-air web bundle update policy and validation
- [Mobile Tests](./reference/architecture/mobile-core/mobile-tests.md) - Android instrumentation-test suite
- [Mobile Ota](./reference/architecture/mobile-ota/mobile-ota.md) - Android-side validation, staging, and lifecycle state layer
- [Mobile Tests](./reference/architecture/mobile-tests/mobile-tests.md) - Instrumentation-test suite for the OTA update system
- [Shared Ota Instrumented Tests](./reference/architecture/mobile-tests/shared-ota-instrumented-tests.md) - Shared OTA test support
- [Update Store Instrumented Tests](./reference/architecture/mobile-tests/update-store-instrumented-tests.md) - Test-support slice of the mobile test area

**ESLint Config & Scripts**

- [Base Configuration](./reference/architecture/eslint-config-and-scripts/base-configuration.md) - Framework-independent ESLint foundation
- [Build And Delivery Scripts](./reference/architecture/eslint-config-and-scripts/build-and-delivery-scripts.md) - Build-time and delivery-time helpers
- [Eslint Config And Scripts](./reference/architecture/eslint-config-and-scripts/eslint-config-and-scripts.md) - Shared development-tooling layer
- [Framework Integrations](./reference/architecture/eslint-config-and-scripts/framework-integrations.md) - Framework-specific flat ESLint configurations
- [Specialized Checks](./reference/architecture/eslint-config-and-scripts/specialized-checks.md) - Relay GraphQL and other focused checks

**NATS Rust Client (`async_nats`, upstream dependency)**

- [Nats Rs](./reference/architecture/nats-rs/nats-rs.md) - Rust NATS client module overview
- [Core Auth](./reference/architecture/nats-rs/core-auth/core-auth.md) - Authentication-state container
- [Core Client](./reference/architecture/nats-rs/core-client/core-client.md) - Asynchronous, cloneable client handle
- [Core Connection](./reference/architecture/nats-rs/core-connection/core-connection.md) - Framed, asynchronous transport layer
- [Core Connector](./reference/architecture/nats-rs/core-connector/core-connector.md) - Connection-orchestration layer
- [Core Datetime](./reference/architecture/nats-rs/core-datetime/core-datetime.md) - Backend-neutral time abstraction
- [Core Header](./reference/architecture/nats-rs/core-header/core-header.md) - Header model for NATS messages
- [Core Lib](./reference/architecture/nats-rs/core-lib/core-lib.md) - Public top-level module
- [Core Message](./reference/architecture/nats-rs/core-message/core-message.md) - Wire-level message containers
- [Core Options](./reference/architecture/nats-rs/core-options/core-options.md) - `ConnectOptions` builder
- [Core Status](./reference/architecture/nats-rs/core-status/core-status.md) - Typed status-code abstraction
- [Core Subject](./reference/architecture/nats-rs/core-subject/core-subject.md) - Immutable subject value
- [Jetstream Account](./reference/architecture/nats-rs/jetstream-account/jetstream-account.md) - Account-level usage and quota models
- [Jetstream Consumer Pull](./reference/architecture/nats-rs/jetstream-consumer-pull/jetstream-consumer-pull.md) - Pull-based message consumption
- [Jetstream Consumer Push](./reference/architecture/nats-rs/jetstream-consumer-push/jetstream-consumer-push.md) - Push-based consumer delivery
- [Jetstream Consumer](./reference/architecture/nats-rs/jetstream-consumer/jetstream-consumer.md) - Core consumer-management API
- [Jetstream Context](./reference/architecture/nats-rs/jetstream-context/jetstream-context.md) - High-level coordination layer
- [Jetstream Kv Bucket](./reference/architecture/nats-rs/jetstream-kv-bucket/jetstream-kv-bucket.md) - Status view for a key-value bucket
- [Jetstream Kv](./reference/architecture/nats-rs/jetstream-kv/jetstream-kv.md) - Key-value abstraction
- [Jetstream Message](./reference/architecture/nats-rs/jetstream-message/jetstream-message.md) - Message-modeling and acknowledgement layer
- [Jetstream Mod](./reference/architecture/nats-rs/jetstream-mod/jetstream-mod.md) - Public entry point for JetStream
- [Jetstream Object Store](./reference/architecture/nats-rs/jetstream-object-store/jetstream-object-store.md) - Asynchronous blob store on JetStream
- [Jetstream Publish](./reference/architecture/nats-rs/jetstream-publish/jetstream-publish.md) - Acknowledgment value returned after publishing
- [Jetstream Response](./reference/architecture/nats-rs/jetstream-response/jetstream-response.md) - Low-level result envelope
- [Jetstream Stream](./reference/architecture/nats-rs/jetstream-stream/jetstream-stream.md) - Stream-management layer
- [Service Core](./reference/architecture/nats-rs/service-core/service-core.md) - Service-management layer
- [Service Endpoint](./reference/architecture/nats-rs/service-endpoint/service-endpoint.md) - Per-endpoint runtime boundary

**OpenFrame Frontend Core (`@flamingo-stack/openframe-frontend-core`, upstream dependency)**

This is the largest group of reference docs, covering the shared component library consumed from the OpenFrame OSS Library: agent identity and branding (e.g. [Agent Identity](./reference/architecture/openframe-frontend-core/agent-identity/agent-identity.md), [Agent Mark](./reference/architecture/openframe-frontend-core/agent-mark/agent-mark.md)), the chat system (e.g. [Chat Engine](./reference/architecture/openframe-frontend-core/chat-engine/chat-engine.md), [Chat Protocol Core](./reference/architecture/openframe-frontend-core/chat-protocol-core/chat-protocol-core.md), [Chat Stream](./reference/architecture/openframe-frontend-core/chat-stream/chat-stream.md)), entity cards, navigation, layout primitives, hooks (`hooks-ui-*`, `hooks-state-*`), authentication UI (`features-auth`), video and media components, NATS browser integration (e.g. [Nats Core](./reference/architecture/openframe-frontend-core/nats-core/nats-core.md), [Nats Provider](./reference/architecture/openframe-frontend-core/nats-provider/nats-provider.md)), and dozens of other feature and utility modules. Browse the full set under `./reference/architecture/openframe-frontend-core/` — each module page documents one cohesive area of the shared library, such as [Chat Hooks](./reference/architecture/openframe-frontend-core/chat-hooks/chat-hooks.md), [Entity Cards](./reference/architecture/openframe-frontend-core/entity-cards/entity-cards.md), [Navigation Navigation Sidebar](./reference/architecture/openframe-frontend-core/navigation-navigation-sidebar/navigation-navigation-sidebar.md), and [Features Video](./reference/architecture/openframe-frontend-core/features-video/features-video.md).

**Shared `lib/` Utilities**

- [Lib](./reference/architecture/lib/lib.md) - Overview of shared frontend infrastructure under `apps/web/src/lib`
- [Ai Balance And Attribution](./reference/architecture/lib/ai-balance-and-attribution/ai-balance-and-attribution.md) - AI token balance and attribution tracking
- [Announcement And Session Health](./reference/architecture/lib/announcement-and-session-health/announcement-and-session-health.md) - Client-side state and persistence utilities protecting the application shell
- [Api Client Core](./reference/architecture/lib/api-client-core/api-client-core.md) - Web application's HTTP boundary
- [App Config And Navigation](./reference/architecture/lib/app-config-and-navigation/app-config-and-navigation.md) - Runtime contract for the OpenFrame web shell
- [Cookies And Filter Utils](./reference/architecture/lib/cookies-and-filter-utils/cookies-and-filter-utils.md) - Browser-facing cookie and filter utilities
- [Deployment And Version Check](./reference/architecture/lib/deployment-and-version-check/deployment-and-version-check.md) - Runtime capabilities for deployment and version checks
- [Desktop Sign In And Force Logout](./reference/architecture/lib/desktop-sign-in-and-force-logout/desktop-sign-in-and-force-logout.md) - Security-sensitive browser experiences for the desktop app
- [Dialog Messages And Query State](./reference/architecture/lib/dialog-messages-and-query-state/dialog-messages-and-query-state.md) - Frontend infrastructure for dialogs and query state
- [Facet Options And List Refresh](./reference/architecture/lib/facet-options-and-list-refresh/facet-options-and-list-refresh.md) - Keeping paginated interfaces correct as data changes
- [Inline Walkthrough Signal](./reference/architecture/lib/inline-walkthrough-signal/inline-walkthrough-signal.md) - Coordinating inline walkthrough videos with the app shell
- [Iso Countries](./reference/architecture/lib/iso-countries/iso-countries.md) - Canonical ISO 3166-1 alpha-2 country codes
- [Meshcentral Core](./reference/architecture/lib/meshcentral-core/meshcentral-core.md) - Browser-side transport and protocol layer for MeshCentral sessions
- [Meshcentral File Management](./reference/architecture/lib/meshcentral-file-management/meshcentral-file-management.md) - Browser-side file-management runtime for remote MeshCentral devices
- [Meshcentral Recording](./reference/architecture/lib/meshcentral-recording/meshcentral-recording.md) - Offline playback pipeline for `.mcrec` session recordings
- [Native Integration](./reference/architecture/lib/native-integration/native-integration.md) - Typed boundary to the OpenFrame mobile and desktop shells
- [Navigation And Router](./reference/architecture/lib/navigation-and-router/navigation-and-router.md) - Shared navigation primitives across web, mobile, and desktop
- [Posthog Events](./reference/architecture/lib/posthog-events/posthog-events.md) - Analytics boundary for signup-funnel tracking
- [Recaptcha](./reference/architecture/lib/recaptcha/recaptcha.md) - Google reCAPTCHA Enterprise integration
- [Relay Id](./reference/architecture/lib/relay-id/relay-id.md) - Boundary between raw entity identifiers and Relay-style global identifiers
- [Relay Provider](./reference/architecture/lib/relay-provider/relay-provider.md) - Application-wide Relay context
- [Runtime And Token Refresh](./reference/architecture/lib/runtime-and-token-refresh/runtime-and-token-refresh.md) - Coordination layer for renewing OpenFrame access credentials

> Note: many of the modules above appear twice in the reference tree (once nested under a parent module and once as a direct entry) — both links point to real, generated files and may be explored interchangeably.

### Diagrams

Visual documentation - View Mermaid diagrams in: `./diagrams/architecture/`

Every major reference module has one or more accompanying `.mmd` diagram files (for example `./diagrams/architecture/chat-engine.mmd`, `./diagrams/architecture/auth.mmd`, and `./diagrams/architecture/navigation-navigation-sidebar.mmd`), rendered alongside their corresponding reference pages above.

## 🏗️ Ecosystem Context

OpenFrame OSS Frontend publishes a `cargo` artifact, `openframe_console` (version `0.1.0`), used by its desktop runtime. It pins two upstream dependencies:

- **`async_nats`** from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) — the Rust NATS client used by the desktop shell for real-time messaging
- **`@flamingo-stack/openframe-frontend-core`** from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) — the shared React component and hook library documented extensively under [Reference](#reference) above

Per the current repository graph, no other repository is recorded as a downstream consumer of OpenFrame OSS Frontend's published artifacts; graph coverage is partial, so this does not rule out unindexed consumers.

## 📖 Quick Links

- [Project README](../README.md) - Main project README
- [Contributing](../CONTRIBUTING.md) - How to contribute
- [License](../LICENSE.md) - License information

---
*Documentation generated by [🦩 flamingo Code Documentation](https://flamingo.run)*
