# Openframe Frontend Core Types

## Purpose

Openframe Frontend Core Types is the shared TypeScript contract layer for OpenFrame frontend applications. It centralizes domain models, API payloads, UI-facing props, configuration shapes, response envelopes, and state contracts so application features can exchange consistent data without duplicating definitions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package in the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend. It contains **673 documented components** under:

`openframe-oss-lib/openframe-frontend-core/src/types`

The module is primarily declarative. Most components define interfaces, unions, constants, or derived types rather than implementing persistence, network transport, rendering, or business workflows.

## Architecture Overview

```mermaid
flowchart LR
    Library["OpenFrame Frontend Core Library"] --> Types["Openframe Frontend Core Types"]
    Types --> Domain["Domain Contracts"]
    Types --> Api["API and Transport Contracts"]
    Types --> Ui["UI and Component Contracts"]
    Types --> State["State and Hook Contracts"]
    Types --> App["OpenFrame Frontend Application"]
    Domain --> App
    Api --> App
    Ui --> App
    State --> App
```

The types layer acts as a boundary between shared library definitions and application features. Consumers can adapt these contracts to GraphQL, REST, NATS, forms, hooks, tables, chat interfaces, and other runtime layers while keeping the underlying data vocabulary consistent.

## Core Component Groups

```mermaid
flowchart TD
    Core["Openframe Frontend Core Types"] --> Content["Content and Publishing"]
    Core --> Chat["Chat and Mingo"]
    Core --> Devices["Devices and Remote Sessions"]
    Core --> Settings["Settings and Configuration"]
    Core --> Billing["Billing and Usage"]
    Core --> Platform["Platform and Integration"]
    Core --> Shared["Shared Presentation Contracts"]

    Content --> ContentItems["Blog, Case Studies, Releases, Security Stories, and Authors"]
    Chat --> ChatItems["Chat Messages, Context, Memory, Models, and Dialogs"]
    Devices --> DeviceItems["Devices, Fleet, Remote Access, Recordings, and Logs"]
    Settings --> SettingsItems["AI, Branding, Monitoring, Navigation, and Permissions"]
    Billing --> BillingItems["Plans, Subscriptions, Tokens, and Test Clocks"]
    Platform --> PlatformItems["Users, Vendors, Platforms, Tools, OS, and Shells"]
    Shared --> SharedItems["Media, Icons, Downloads, FAQs, and Navigation"]
```

### Content And Publishing

Core content contracts include:

- Blog and SEO models.
- Case studies and customer interviews.
- Product releases and delivery records.
- Security stories and CVE-related data.
- Authors, profiles, platforms, media, and related-content references.
- Documentation sources, navigation, downloads, FAQs, and waitlist entries.

These types support content management, public presentation, search, filtering, publishing workflows, and related-content views.

### Chat And Mingo

Chat-oriented contracts cover:

- Chat messages, turns, citations, attachments, entities, and processing state.
- Context items and active-view metadata.
- Mingo dialogs, memory, approval rules, model selection, usage, and onboarding.
- Conversation history, chat transport, stream processing, and unified chat state.
- AI configuration, guardrails, quick actions, and customer-facing assistant settings.

These contracts allow the chat engine, Mingo features, settings screens, and entity-card components to share stable representations.

### Devices And Remote Sessions

Device-domain contracts include:

- Normalized devices and Fleet host data.
- Device logs, monitoring queries, policies, and software inventory.
- Remote access policies, approval requests, viewers, and session lifecycle state.
- Remote desktop and shell status.
- Session recordings, recording segments, transcripts, chat history, storage, and retention.
- Device filters, assigned-device rows, and remote-session table models.

The types separate transport-specific data from application-facing read models used by device lists, detail pages, monitoring views, and recording experiences.

### Settings And Configuration

Settings contracts represent configuration and administrative workflows for:

- AI agents, client views, organization overrides, models, guardrails, and quick actions.
- Branding, icon uploads, previews, and draft persistence.
- Monitoring policies, checks, profiles, and queries.
- Navigation, permissions, roles, departments, tenants, and users.
- Email-to-ticket settings, webhooks, and mailbox configuration.

These contracts generally keep form values, API payloads, persisted records, and display models distinct.

### Billing And Usage

Billing-related types support:

- Product and plan selection.
- Subscription updates and checkout.
- AI token pricing, purchases, balances, and automatic top-up.
- Cancellation and retention flows.
- Billing provisioning, test clocks, and seeded test usage.
- Device-plan selection and checkout summaries.

The billing contracts define the shapes exchanged by Relay mutations, hooks, forms, and billing presentation components.

### Platform And Integration

Shared platform contracts include:

- Users, employees, profiles, teams, and departments.
- Vendors, vendor links, stacks, categories, and platform associations.
- Operating systems, shells, tools, and integrations.
- Supabase records and data synchronization metadata.
- Slack and event-oriented integrations.
- NATS-related frontend contracts.

These types provide common identifiers, labels, relationships, and normalized records across application features.

## Component Documentation References

The module's component documentation is organized by the following core areas:

- **Access And Identity:** Access Code Cohorts Types, Auth Types, Employee Types, User Types, Profile Types, Team Types, Department Types, and Tenant Info Types.
- **Content:** Blog Types, Case Study Types, Customer Interview Types, Design Doc Types, Entity Author Types, Entity List Types, Product Release Types, Security Story Types, and Trust Center Types.
- **Chat And AI:** Chat Types, Demo Conversation Types, Mingo Context Types, Mingo Memory Types, Mingo Dialog Model Api Types, Ai Settings Types, Ai Guardrails Types, Ai Agent Config Types, and Ai Supported Models Types.
- **Devices And Monitoring:** Device Types, Fleet Types, Device Logs Types, Logs Types, Monitoring Policies Main Types, Monitoring Queries Main Types, and Monitoring Live Campaign Types.
- **Remote Sessions:** Remote Access Types, Remote Session Chat Types, Session Recording Types, Session Recordings Service Types, Remote Session Watch Api Service Types, and Remote Access Policy Service Types.
- **Settings And Administration:** Navigation Types, Permissions Types, Branding Types, Data Sync Types, Downloads Types, and Supabase Types.
- **Commercial And Platform Data:** Vendor Types, Vendor Links Types, Stack Types, Platform Types, Tool Types, Os Types, Shell Types, and Media Types.

Each component page provides its specific purpose, architectural role, source ownership, and contract details. Components that combine types with hooks or services are documented as integration boundaries rather than as type-only declarations.

## Ownership And Dependency Boundary

OpenFrame OSS Frontend consumes Openframe Frontend Core Types through the pinned frontend-core artifact:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The module therefore serves as a shared compatibility boundary. Changes to exported names, field types, optionality, enum values, or response shapes can affect multiple frontend features and should be treated as library-level contract changes.