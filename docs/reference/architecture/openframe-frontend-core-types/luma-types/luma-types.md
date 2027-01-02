# Luma Types

The Luma Types module defines the shared TypeScript contracts used to represent Luma events, event participants, event listings, dashboard responses, and presentation metadata. It is implemented in the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is intentionally declarative: it contains interfaces and type aliases, but no API client, persistence logic, date calculations, validation functions, or rendering components. Its contracts provide a stable boundary between event data, event queries, dashboard summaries, and UI presentation layers.

## Source And Ownership

- **Source file:** [`openframe-frontend-core/src/types/luma.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/luma.ts)
- **Owning library:** `@flamingo-stack/openframe-frontend-core`
- **Primary domain:** Luma event management and display across administrative interfaces
- **Local role:** Shared types imported by application code; the definitions themselves are supplied by the upstream OpenFrame frontend core library

## Responsibilities

The module covers five related contract groups:

1. **Event records** — `LumaEvent`, `LumaEventHost`, and `LumaEventGuest` describe the event and its participants.
2. **Filtering and status** — `EventFilters` and `EventStatus` describe event-list queries and status categories.
3. **Collection and summary responses** — `EventsResponse` and `EventStatsResponse` describe list pagination and aggregate dashboard metrics.
4. **Presentation inputs** — `EventCardProps` and `EventsDashboardProps` describe the inputs expected by event-oriented UI surfaces.
5. **Derived display metadata** — `EventTimeInfo`, `EventLocationInfo`, and `EventMedia` represent values prepared for display or media management.

## Architecture Overview

Luma Types sits between upstream event data and application features. The event model is the central contract. Query filters select event records, response types package records for list or dashboard views, and presentation types adapt records into card, time, location, and media displays.

```mermaid
flowchart LR
    Source["Luma Event Source"] --> Model["LumaEvent"]
    Filters["EventFilters"] --> Listing["EventsResponse"]
    Model --> Listing
    Model --> Card["EventCardProps"]
    Model --> Time["EventTimeInfo"]
    Model --> Location["EventLocationInfo"]
    Model --> Participants["LumaEventHost and LumaEventGuest"]
    Stats["EventStatsResponse"] --> Dashboard["EventsDashboardProps"]
    Listing --> Dashboard
    Media["EventMedia"] --> Dashboard
```

The diagram represents type relationships rather than runtime calls. The module does not define the source adapter, fetch operation, dashboard implementation, or transformation functions.

## Core Event Model

### LumaEvent

`LumaEvent` is the canonical event record. It combines provider identity, descriptive content, scheduling, location, visibility, registration metadata, participants, synchronization metadata, and platform information.

| Field | Type | Required | Meaning |
|---|---|---:|---|
| `id` | `string` | Yes | Application-side event identifier. |
| `luma_api_id` | `string` | Yes | Luma-side event identifier. |
| `name` | `string` | Yes | Event name. |
| `description` | `string` | Yes | Event description. |
| `description_md` | `string` | No | Optional Markdown-formatted description. |
| `cover_url` | `string` | No | Optional cover image URL. |
| `event_url` | `string` | Yes | Public or provider event URL. |
| `start_at` | `string` | Yes | Event start timestamp. The type does not prescribe a timestamp encoding. |
| `end_at` | `string` | Yes | Event end timestamp. |
| `duration_interval` | `string` | No | Optional duration representation. |
| `timezone` | `string` | Yes | Time zone associated with the event schedule. |
| `geo_address` | object or `null` | No | Provider address payload. It permits `address`, `full_address`, and additional unknown keys. |
| `geo_latitude` | `number` | No | Optional geographic latitude. |
| `geo_longitude` | `number` | No | Optional geographic longitude. |
| `location_name` | `string` | No | Optional venue or location name. |
| `location_full_address` | `string` | No | Optional display-ready full address. |
| `visibility` | `string` | Yes | Event visibility value. The module does not constrain its vocabulary. |
| `meeting_url` | `string` | No | Optional online meeting URL. |
| `registration_questions` | array of records | No | Provider registration schema passed through without interpretation by this library. |
| `tags` | `string[]` | Yes | Event tags. |
| `platform` | `PlatformName` | Yes | Platform classification imported from the platform type definitions. |
| `hosts` | `LumaEventHost[]` | No | Optional event hosts. |
| `guest_count` | `number` | No | Optional attendee or guest count. |
| `created_at` | `string` | Yes | Record creation timestamp. |
| `updated_at` | `string` | Yes | Record update timestamp. |
| `last_synced_at` | `string` | Yes | Last synchronization timestamp. |

The model distinguishes application identity (`id`) from provider identity (`luma_api_id`). It also preserves provider-specific data in `geo_address` and `registration_questions` without imposing a narrower schema. Consumers should therefore treat those fields as integration payloads rather than assuming that every provider key is present.

## Event Status And Filtering

### EventStatus

`EventStatus` is a string union with five supported values:

- `upcoming`
- `past`
- `live`
- `cancelled`
- `all`

The type expresses the query vocabulary, but it does not calculate status from `start_at`, `end_at`, or the current time. Status calculation belongs to the consuming service or UI logic.

### EventFilters

`EventFilters` describes optional event-list query controls:

- `platform` accepts a `PlatformName` value or the special value `all`.
- `status` accepts an `EventStatus` value.
- `search` carries free-text search input.
- `page` selects a page number.
- `pageSize` selects the requested page size.

Because every property is optional, an empty object is a valid representation of an unfiltered event query. The module does not define default page values, bounds, search semantics, or sorting behavior.

```mermaid
flowchart TD
    Query["EventFilters"] --> Platform["Optional platform filter"]
    Query --> Status["Optional status filter"]
    Query --> Search["Optional search text"]
    Query --> Page["Optional page and page size"]
    Platform --> Result["Event listing request"]
    Status --> Result
    Search --> Result
    Page --> Result
```

## Collection And Dashboard Responses

### EventsResponse

`EventsResponse` packages a collection of `LumaEvent` records with pagination metadata:

- `events` contains the records returned for the current page.
- `pagination.currentPage` identifies the current page.
- `pagination.totalPages` identifies the total number of pages.
- `pagination.totalCount` identifies the total number of matching records.
- `pagination.pageSize` identifies the page size represented by the response.

The response contract keeps pagination nested, which allows list consumers to pass the event collection and navigation metadata independently while retaining a single API response shape.

### EventStatsResponse

`EventStatsResponse` provides aggregate counters for dashboards:

- `total_events`
- `upcoming_events`
- `past_events`
- `total_attendees`

These names use the snake-case convention present in the response contract, unlike the camel-case pagination fields. Consumers should preserve the exact field names at the API boundary and map them explicitly if an application state model uses another naming convention.

## Participant Types

### LumaEventHost

`LumaEventHost` represents an event host with:

- required `id` and `name`
- optional `avatar_url`
- optional `email`

Hosts are embedded on `LumaEvent` through the optional `hosts` array. The type permits an event record to omit hosts when the source has not supplied them or when a list endpoint intentionally returns a reduced representation.

### LumaEventGuest

`LumaEventGuest` represents a registered event participant with:

- required `id` and `name`
- optional `avatar_url` and `email`
- required `registration_date`
- required `status`

Guest status is constrained to `registered`, `attended`, or `cancelled`. Unlike hosts, guests are not directly embedded in `LumaEvent`; they are an independent contract for participant-oriented views or responses.

## Presentation Contracts

### EventCardProps

`EventCardProps` is the input contract for an event card. It requires:

- `event`, containing a complete `LumaEvent`
- `onViewInLuma`, a callback receiving the selected `LumaEvent`

It also accepts an optional `className`. The callback contract indicates that navigation or provider-link behavior is supplied by the parent rather than implemented by the type module.

### EventsDashboardProps

`EventsDashboardProps` currently contains one optional property, `className`. It establishes a stable props type for a dashboard surface while allowing the dashboard to obtain its event data through its own application integration.

## Derived Display Metadata

### EventTimeInfo

`EventTimeInfo` captures time values prepared for presentation:

- Boolean state flags: `isUpcoming`, `isPast`, and `isLive`
- Optional relative strings: `timeUntilStart` and `timeSinceEnd`
- Required display strings: `displayDate` and `displayTime`

The contract deliberately separates display values from the raw `start_at`, `end_at`, and `timezone` fields on `LumaEvent`. A formatter can use the raw event schedule to produce localized or user-facing values without changing the persisted event model.

### EventLocationInfo

`EventLocationInfo` normalizes location presentation into:

- `isOnline`
- `isInPerson`
- `displayLocation`
- optional `meetingUrl`
- optional `address`

The two Boolean flags are not declared as mutually exclusive. Consumers should not infer exclusivity from the interface alone; the transformation that creates this object defines how hybrid or incomplete location data is represented.

### EventMedia

`EventMedia` represents media associated with an event:

- `id` identifies the media record.
- `event_id` associates it with an event.
- `media_type` is either `image` or `video`.
- `media_url` identifies the media resource.
- `display_order` controls ordering.
- `title` and `description` are optional descriptive fields.
- `created_at`, `updated_at`, and `created_by` provide record metadata.

Media is modeled separately from `LumaEvent`, allowing galleries or media-management features to load and order assets independently of the main event record.

## Data Flow

The following flow shows how the contracts can be composed by an application without implying that the type module performs any of these steps:

```mermaid
sequenceDiagram
    participant UI as "Event UI"
    participant Query as "Query Layer"
    participant Source as "Luma Source"
    participant Mapper as "Display Mapper"
    UI->>Query: "Provide EventFilters"
    Query->>Source: "Request filtered event data"
    Source-->>Query: "Return EventsResponse and EventStatsResponse"
    Query-->>UI: "Expose LumaEvent records and statistics"
    UI->>Mapper: "Convert schedule and location data"
    Mapper-->>UI: "Return EventTimeInfo and EventLocationInfo"
    UI->>UI: "Render EventCardProps and dashboard content"
```

## Type Relationships

```mermaid
classDiagram
    class LumaEvent {
        +string id
        +string luma_api_id
        +string name
        +string start_at
        +string end_at
        +string timezone
        +PlatformName platform
        +LumaEventHost[] hosts
    }
    class LumaEventHost {
        +string id
        +string name
        +string avatar_url
        +string email
    }
    class LumaEventGuest {
        +string id
        +string name
        +string registration_date
        +GuestStatus status
    }
    class EventFilters {
        +PlatformName platform
        +EventStatus status
        +string search
        +number page
        +number pageSize
    }
    class EventsResponse {
        +LumaEvent[] events
        +Pagination pagination
    }
    class EventCardProps {
        +LumaEvent event
        +function onViewInLuma
        +string className
    }
    LumaEvent "1" o-- "0..*" LumaEventHost : hosts
    EventsResponse "1" o-- "0..*" LumaEvent : contains
    EventCardProps --> LumaEvent : displays
    EventFilters --> EventsResponse : selects
```

The class diagram is a conceptual view of the TypeScript contracts. `Pagination`, `GuestStatus`, and `PlatformName` are shown as supporting concepts; only `GuestStatus` is represented inline by the guest status union, while `PlatformName` is imported from the platform type definitions.

## Integration Guidance

### Reading Event Records

Treat `LumaEvent` as an integration-facing record. Use the required identity, content, schedule, platform, and synchronization fields as the stable base. Check optional fields before rendering cover media, meeting links, coordinates, hosts, or provider payloads.

### Building Event Queries

Construct `EventFilters` incrementally. Pass `platform: 'all'` or `status: 'all'` only where the receiving query layer supports those sentinel values; the type makes them legal but does not implement their interpretation.

### Rendering Time And Location

Do not use `EventTimeInfo` or `EventLocationInfo` as replacements for the source record. They are display-oriented projections. Keep the source timestamps and location fields available when actions, refreshes, auditing, or provider navigation require the original event data.

### Handling Provider Payloads

`geo_address` may be `null`, omitted, or extended with arbitrary keys. `registration_questions` is an array of unknown records and is documented as pass-through data. Code that displays or edits these values should narrow their shapes at the feature boundary rather than assuming fields not guaranteed by this module.

### Preserving API Boundaries

The response field naming is part of the contract. In particular, retain `total_events`, `upcoming_events`, `past_events`, and `total_attendees` when handling `EventStatsResponse`, and retain the nested `pagination` object in `EventsResponse` until an explicit application mapping is performed.

## Design Characteristics And Limitations

- **Type-only responsibility:** No runtime behavior is implemented here.
- **Flexible provider fields:** Luma-specific address and registration payloads intentionally remain open-ended.
- **Optional enrichment:** Hosts, guest counts, media, meeting URLs, and display projections may be unavailable depending on the data source or endpoint.
- **No validation policy:** Required fields and union members are compile-time contracts; runtime payload validation must be supplied by the API or application layer.
- **No date policy:** Timestamp formats, time zones, locale formatting, and live-state calculation are not defined by this module.
- **No navigation policy:** `onViewInLuma` receives an event, but the destination and navigation mechanism are chosen by the caller.

## Summary

Luma Types provides the shared vocabulary for event management in OpenFrame's frontend. `LumaEvent` anchors the domain model, `EventFilters` and response types define data exchange boundaries, participant types model event people, presentation props support reusable UI surfaces, and the time, location, and media contracts keep display concerns separate from persisted event data. The module is therefore a contract layer: it enables consistent integration across application features while leaving fetching, transformation, validation, and rendering to their respective consumers.
