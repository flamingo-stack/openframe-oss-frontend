# Chat Types Entities

## Purpose

The Chat Types Entities module defines the typed entity projections exchanged by OpenFrame chat cards and entity-oriented read APIs. It centralizes stable contracts for documents, activity records, tickets, content, programs, roadmap items, Slack messages, and related runtime data used by the frontend.

The primary entity definitions are supplied by the published `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The OpenFrame OSS Frontend consumes those definitions through its web application. Server-side loaders, authorization, source-system synchronization, and card rendering remain outside this module.

## Module Scope

The module contains two closely related contract groups:

- **Chat entity wire shapes**: reduced, card-ready projections such as `DataRoomDocCardItem`, `GitHubActivityItem`, `HubspotTicketItem`, `InvestorUpdate`, `OnboardingGuide`, program items, `RoadmapItem`, and `SlackMessageItem`.
- **Frontend integration runtime types**: MeshCentral device status, remote-desktop display metadata, tunnel lifecycle, desktop settings, and device-store state. These definitions are included because the supplied component set contains them and because they connect entity data to remote-session UI behavior.

Detailed documentation is split into:

- [Entity Wire Shapes](entity_wire_shapes.md)
- [Meshcentral Runtime Types](meshcentral_runtime_types.md)

## Architecture Overview

```mermaid
flowchart LR
    Sources["Source Systems And Content"] --> Mappers["Host And Server Mappers"]
    Mappers --> Visibility["Authorization And Redaction"]
    Visibility --> Contracts["Chat Types Entities"]
    Contracts --> Transport["Chat And Read API Transport"]
    Transport --> Cards["Chat Entity Cards"]
    Cards --> Actions["Navigation And Entity Actions"]
    Contracts --> Runtime["Meshcentral Runtime Contracts"]
    Runtime --> Sessions["Remote Session UI"]
```

The module is a boundary, not a persistence layer. A source record is reduced to a contract before it reaches a card. The contract preserves display identity, optional metadata, timestamps, URLs, and source-specific fields without requiring presentation code to understand every database or vendor schema.

## Entity Families

### Card-Facing Search And Activity Entities

The card-facing projections are intentionally small and composable:

- `DataRoomDocCardItem` identifies a document, its path, preview, source repository, and resolved destination.
- `GitHubActivityItem` unifies commits, pull requests, and reviews through an activity kind and optional repository, timestamp, and URL.
- `HubspotTicketItem` carries ticket status, status label, priority, customer context, and variant-sensitive navigation fields. Restricted fields may be null after server-side redaction.
- `SlackMessageItem` contains the post-RAG message projection: identity, title, sanitized preview, channel, timestamp, and permalink.
- Roadmap contracts expose task presentation data and synchronization freshness for roadmap cards.

These contracts favor safe rendering over reconstruction. Consumers should use a supplied URL when present and should not invent a route when navigation data is absent.

### Content And Publishing Entities

`InvestorUpdate` and `OnboardingGuide` represent richer authored content. They include body and transcript fields, video sources, thumbnails, SEO metadata, publication workflow, authors, audit timestamps, and visibility information.

`InvestorUpdate` also models metric snapshots and categorized highlights. Its pure `formatInvestorUpdatePeriod` helper produces a month-year range and uses `?` for a missing or unreadable endpoint.

`OnboardingGuide` adds ordered sections, filters, list responses, section summaries, tags, platform junctions, and related guides. Its independent video source fields must be interpreted according to product source-selection rules rather than assumed fallback behavior.

### Unified Program Entities

Program types provide one generic model for events, podcasts, and webinars:

```mermaid
flowchart TD
    Base["Base Program Item"] --> Event["Event Item"]
    Base --> Podcast["Podcast Item"]
    Base --> Webinar["Webinar Item"]
    Config["Program Configuration"] --> Base
    Filters["Program Filters"] --> Lists["Typed Program Lists"]
    Event --> Lists
    Podcast --> Lists
    Webinar --> Lists
```

`BaseProgramItem` supplies shared identity, title, description, cover, date, timezone, external URL, and hosts. Specialized items add source-specific fields for Luma events, Podbean episodes, and Livestorm webinars. `ProgramConfig` makes labels, routes, sorting, icons, and card behavior configuration-driven. Typed list and item responses preserve the selected program subtype.

## Data Flow

```mermaid
sequenceDiagram
    participant Source as Source System
    participant Mapper as Source Mapper
    participant Contract as Entity Contract
    participant Chat as Chat Transport
    participant Card as Entity Card
    Source->>Mapper: Provide row or content record
    Mapper->>Mapper: Select fields and apply visibility
    Mapper->>Contract: Produce typed projection
    Contract->>Chat: Deliver entity data
    Chat->>Card: Render card-ready values
    Card->>Card: Apply labels, formatting, and actions
```

A typical flow is:

1. A source system or content store produces a row.
2. A server or host mapper selects the fields required by the chat surface.
3. Authorization and variant-specific redaction are applied before delivery.
4. The chat or read API transports the typed projection.
5. A card renders optional values defensively.
6. Navigation delegates to a supplied URL or shared action resolver.

The module does not perform database access, permissions checks, synchronization, card layout, or route construction.

## Cross-Module Relationships

The entity contracts interact with adjacent chat layers in the following way:

```mermaid
flowchart TD
    EntityTypes["Chat Types Entities"] --> MessageTypes["Chat Message Types"]
    EntityTypes --> ComponentTypes["Chat Component Types"]
    EntityTypes --> CardComponents["Chat Entity Cards"]
    MessageTypes --> CardComponents
    ComponentTypes --> Composer["Chat Composer And Views"]
    CardComponents --> Engine["Chat Engine And Stream"]
    Engine --> Nats["NATS And Stream Transport"]
```

- Message types decide how entity cards appear inside message parts.
- Component types describe props for chat containers, message lists, sidebars, and composer surfaces.
- Entity-card components consume the projections and provide visual treatment and actions.
- Chat engine and stream layers deliver entities as part of turns, records, or history.
- NATS and other transports carry stream data but do not replace the entity contracts.

## Optionality, Nullability, And Redaction

The contracts distinguish omitted properties from explicit `null` values:

- Optional properties commonly represent partial projections or fields that do not apply to a source variant.
- Nullable properties represent a known field that is unavailable, intentionally redacted, or not applicable.
- Required properties define the minimum valid identity or response shape.

This distinction matters for HubSpot tickets, where anonymous and self-ticket variants intentionally remove fields such as customer company or administrative URLs. Consumers must treat missing restricted data as redaction, not as permission to substitute another value.

## Date And Media Conventions

Activity and message entities accept ISO timestamps or millisecond epochs where the source can provide either form. Investor-update periods use date-only endpoints and the shared date formatter. Program items carry an ISO date and may include an IANA timezone.

Content entities preserve independent media fields rather than collapsing them into one inferred URL. Video processing data can include transcripts, subtitles, thumbnails, highlight clips, and video bites. Consumers should follow the owning feature's source-selection and fallback rules.

## Runtime Integration

The supplied runtime definitions document the MeshCentral side of the frontend boundary:

- `MeshCentralDeviceInfo` normalizes REST device status into safe online and last-seen values.
- `DisplayInfo` describes remote monitor geometry and primary-display selection.
- `MeshTunnel` exposes relay lifecycle, handshake, text, control, and binary callbacks.
- `RemoteDesktopSettings` encodes quality, scaling, frame-rate, and input settings for the desktop protocol.
- `Device`, `DeviceFilter`, and `DevicesState` provide the broader device-list model and Zustand store contract.

See [Meshcentral Runtime Types](meshcentral_runtime_types.md) for the complete lifecycle, protocol, and state-flow documentation.

## Ownership And Dependency Boundary

The core chat entity files belong to the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) and are consumed by this repository through the pinned frontend-core package. The MeshCentral runtime files belong to the OpenFrame OSS Frontend application itself.

The entity contracts depend on shared content, author, tag, video, and date-format types. They are designed to be imported by cards and host mappers without importing server-side data-access modules. This keeps the public type boundary reusable across chat, read APIs, and application-specific surfaces.

## Maintenance Guidance

When extending the module:

1. Add only fields that are part of a verified wire or runtime contract.
2. Preserve source-specific distinctions such as activity kind, program subtype, media source, and visibility.
3. Keep authorization and redaction in the server or host mapper.
4. Prefer nullable fields for intentionally unavailable values and optional fields for partial projections.
5. Keep pure formatting helpers deterministic and free of transport or state access.
6. Update the relevant detailed document when a contract changes.

For implementation details, use the verified source links in [Entity Wire Shapes](entity_wire_shapes.md) and [Meshcentral Runtime Types](meshcentral_runtime_types.md).
