# Types Luma

The Types Luma module defines the shared TypeScript contracts used to represent Luma events, query event data, expose event statistics, and render event-focused user interface elements. It is provided by the OpenFrame Frontend Core library and consumed by applications such as the OpenFrame web app.

The module is intentionally limited to data shapes and component-facing props. It does not fetch data, calculate event status, parse registration questions, format dates, or render components.

## Purpose And Scope

Types Luma provides a common vocabulary for four related concerns:

- **Event domain data**: `LumaEvent`, `LumaEventHost`, and `LumaEventGuest`.
- **Filtering and list responses**: `EventFilters`, `EventStatus`, and `EventsResponse`.
- **Dashboard and card contracts**: `EventStatsResponse`, `EventCardProps`, and `EventsDashboardProps`.
- **Presentation helpers**: `EventTimeInfo`, `EventLocationInfo`, and `EventMedia`.

The contracts support both administrative event management and event presentation surfaces. They keep API records, derived display information, and UI callback requirements explicit at compile time.

## Module Architecture

Types Luma is a leaf type module. Its central record is `LumaEvent`; list, statistics, presentation, and UI contracts depend on that record or on its related host and media types.

```mermaid
flowchart TD
    PlatformTypes["Platform Type"] --> LumaEvent["Luma Event"]
    LumaEvent --> EventResponse["Events Response"]
    LumaEvent --> CardProps["Event Card Props"]
    LumaEvent --> TimeInfo["Event Time Info"]
    LumaEvent --> LocationInfo["Event Location Info"]
    EventFilters["Event Filters"] --> EventResponse
    EventStats["Event Stats Response"] --> DashboardProps["Events Dashboard Props"]
    EventMedia["Event Media"] --> EventSurface["Event Presentation Surface"]
    LumaEvent --> EventSurface
```

### Library Ownership

The implementation is located in `openframe-frontend-core/src/types/luma.ts` in the OpenFrame OSS Library. This repository consumes the library through the `@flamingo-stack/openframe-frontend-core` artifact.

[View the Types Luma source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/luma.ts)

The module imports `PlatformName` from the library's platform type definitions. `PlatformName` constrains the platform associated with an event and with the platform filter; this module does not define or modify that platform vocabulary.

## Core Domain Model

### Luma Event

`LumaEvent` is the primary persisted event model. Its fields combine identifiers, event content, scheduling, venue data, registration metadata, synchronization metadata, and optional relationships.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Internal event identifier. |
| `luma_api_id` | `string` | Identifier of the corresponding Luma API event. |
| `name` | `string` | Event name. |
| `description` | `string` | Plain or application-level event description. |
| `description_md` | `string` | Optional Markdown-formatted description. |
| `cover_url` | `string` | Optional event cover image URL. |
| `event_url` | `string` | Luma event URL. |
| `start_at` | `string` | Event start timestamp. |
| `end_at` | `string` | Event end timestamp. |
| `duration_interval` | `string` | Optional duration representation. |
| `timezone` | `string` | Time zone associated with the event. |
| `geo_address` | object or `null` | Optional Luma venue payload. It guarantees optional `address` and `full_address` fields while permitting additional keys. |
| `geo_latitude` | `number` | Optional geographic latitude. |
| `geo_longitude` | `number` | Optional geographic longitude. |
| `location_name` | `string` | Optional venue or location name. |
| `location_full_address` | `string` | Optional normalized or display-ready address. |
| `visibility` | `string` | Visibility value supplied by the event source. |
| `meeting_url` | `string` | Optional online meeting URL. |
| `registration_questions` | array of records | Optional registration schema passed through without interpretation. |
| `tags` | `string[]` | Event tags. |
| `platform` | `PlatformName` | Platform associated with the event. |
| `hosts` | `LumaEventHost[]` | Optional event hosts. |
| `guest_count` | `number` | Optional attendee or guest count. |
| `created_at` | `string` | Record creation timestamp. |
| `updated_at` | `string` | Last record update timestamp. |
| `last_synced_at` | `string` | Last synchronization timestamp with Luma. |

The timestamps are represented as strings rather than JavaScript `Date` objects. Consumers should therefore apply the application's established date parsing and time-zone policy at the boundary where values are displayed or compared.

`geo_address` is deliberately open-ended because Luma's `geo_address_json` payload may contain venue attributes beyond the two documented address fields. Similarly, `registration_questions` is treated as an opaque array of records so the shared type layer does not become coupled to a particular registration schema.

### Event Hosts And Guests

`LumaEventHost` and `LumaEventGuest` model people associated with an event.

| Type | Required fields | Optional fields | Domain-specific field |
| --- | --- | --- | --- |
| `LumaEventHost` | `id`, `name` | `avatar_url`, `email` | None |
| `LumaEventGuest` | `id`, `name`, `registration_date`, `status` | `avatar_url`, `email` | `status` is `registered`, `attended`, or `cancelled` |

A guest's `registration_date` is a string timestamp. Guest status is a closed union, allowing consumers to render registration state without accepting arbitrary values.

## Filtering And API Contracts

### Event Status And Filters

`EventStatus` defines the supported event-list states:

- `upcoming`: Events whose start time is still ahead.
- `past`: Events whose end time has elapsed.
- `live`: Events currently in progress.
- `cancelled`: Events that have been cancelled.
- `all`: An unfiltered status view.

`EventFilters` groups list controls into one request-friendly object:

- `platform` accepts a `PlatformName` or the special value `all`.
- `status` accepts the `EventStatus` union.
- `search` carries a free-text search term.
- `page` identifies the requested page.
- `pageSize` controls the requested page size.

Every filter is optional, allowing a caller to represent an initial unfiltered query or to update only one control at a time.

### Events Response

`EventsResponse` contains the event collection and a complete page summary:

- `events`: the current page of `LumaEvent` records.
- `pagination.currentPage`: the current page number.
- `pagination.totalPages`: the number of available pages.
- `pagination.totalCount`: the total matching record count.
- `pagination.pageSize`: the number of records represented by the page size.

The pagination object is nested and uses camelCase keys, while the persisted event model retains source and database-oriented names such as `luma_api_id` and `created_at`.

### Event Statistics Response

`EventStatsResponse` provides aggregate dashboard values:

- `total_events`
- `upcoming_events`
- `past_events`
- `total_attendees`

These fields are required and use snake_case, matching the aggregate response contract rather than the UI prop naming convention.

## Presentation Contracts

### Event Time Info

`EventTimeInfo` is a derived display model. It does not replace the timestamps on `LumaEvent`; instead, it gives a presentation layer the results of its own time interpretation:

- `isUpcoming`, `isPast`, and `isLive` expose mutually meaningful status flags.
- `timeUntilStart` is optional and is useful before an event begins.
- `timeSinceEnd` is optional and is useful after an event ends.
- `displayDate` and `displayTime` contain already prepared display values.

The type does not prescribe how status is calculated or how dates are localized. Those choices remain with the consuming feature.

### Event Location Info

`EventLocationInfo` separates location classification from raw event fields:

- `isOnline` indicates an online event surface.
- `isInPerson` indicates an in-person venue surface.
- `displayLocation` is the text intended for the user interface.
- `meetingUrl` is optional for online access.
- `address` is optional for an in-person location.

A consumer can use this contract to render one location component for both online and in-person events without making every component understand the full `geo_address` payload.

### Event Media

`EventMedia` describes media associated with an event:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Media identifier. |
| `event_id` | `string` | Associated event identifier. |
| `media_type` | `'image' \| 'video'` | Media kind. |
| `media_url` | `string` | Media resource URL. |
| `display_order` | `number` | Ordering value for presentation. |
| `title` | `string` | Optional media title. |
| `description` | `string` | Optional media description. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Update timestamp. |
| `created_by` | `string` | Identifier of the creator. |

`media_type` is a closed union, so consumers can handle image and video cases explicitly.

## UI Component Contracts

### Event Card Props

`EventCardProps` defines the minimum contract for an event card:

- `event` supplies the complete `LumaEvent` record.
- `onViewInLuma` receives the event selected by the user and is responsible for navigation or external opening.
- `className` is optional styling input.

The callback accepts the full event rather than only an identifier, allowing the parent feature to decide whether to use `event_url`, an internal route, or additional event metadata.

### Events Dashboard Props

`EventsDashboardProps` currently contains only an optional `className`. The dashboard's data dependencies are intentionally not embedded in this prop type; data loading, filtering state, and statistics assembly can remain internal to the dashboard feature or be supplied through another application-level contract.

## Data And Interaction Flow

The following flow shows how the contracts typically participate in an event list and dashboard experience. Types Luma defines the boundaries; it does not implement the operations shown.

```mermaid
sequenceDiagram
    participant User as User
    participant Dashboard as Events Dashboard
    participant Query as Event Query Layer
    participant API as Event API
    participant Card as Event Card
    User->>Dashboard: Select filter or page
    Dashboard->>Query: Provide Event Filters
    Query->>API: Request event page
    API-->>Query: Return Events Response
    Query-->>Dashboard: Provide events and pagination
    Dashboard->>Card: Provide Event Card Props
    Card-->>User: Display event summary
    User->>Card: Select View In Luma
    Card->>Dashboard: Invoke onViewInLuma
```

### Dashboard Aggregation Flow

A dashboard can combine `EventsResponse` for the event list with `EventStatsResponse` for aggregate cards. `EventTimeInfo`, `EventLocationInfo`, and `EventMedia` can then be produced by feature-specific adapters before rendering.

```mermaid
flowchart LR
    Filters["Event Filters"] --> ListRequest["List Request"]
    ListRequest --> EventsResponse["Events Response"]
    EventsResponse --> EventRecords["Luma Event Records"]
    StatsRequest["Statistics Request"] --> StatsResponse["Event Stats Response"]
    EventRecords --> TimeAdapter["Time Presentation Adapter"]
    EventRecords --> LocationAdapter["Location Presentation Adapter"]
    EventRecords --> MediaAdapter["Media Presentation Adapter"]
    TimeAdapter --> EventCard["Event Card"]
    LocationAdapter --> EventCard
    MediaAdapter --> EventCard
    StatsResponse --> DashboardMetrics["Dashboard Metrics"]
    EventCard --> Dashboard["Events Dashboard"]
    DashboardMetrics --> Dashboard
```

## Design Decisions And Invariants

### Source Fidelity

The persisted model preserves source-oriented field names and values. Consumers should not silently rename fields when passing API data into shared types; transformation belongs at an explicit adapter boundary.

### Optional External Data

Venue details, meeting links, cover images, host lists, guest counts, registration questions, and duration values are optional because external event records may be incomplete. Consumers should provide empty, hidden, or fallback UI states for absent values.

### Opaque Payloads

Two fields intentionally avoid over-modeling external payloads:

- `geo_address` permits unknown keys.
- `registration_questions` is an array of unknown-key records.

This protects the shared library from breaking when Luma adds fields that the frontend does not yet interpret.

### Explicit Unions

Status and media type values use literal unions. This improves exhaustiveness in UI branches and prevents unsupported status or media values from entering code that relies on these contracts.

### Separation Of Raw And Derived Data

`LumaEvent` contains source and persistence data, while `EventTimeInfo` and `EventLocationInfo` contain display-oriented results. Keeping these concerns separate prevents presentation decisions from being baked into the storage model.

## Consumer Guidance

When adding a feature that uses Types Luma:

1. Treat `LumaEvent` timestamps as serialized values and apply one consistent parsing and time-zone strategy.
2. Handle optional fields before rendering images, meeting links, addresses, hosts, guests, or registration metadata.
3. Preserve the closed unions for event status, guest status, and media type.
4. Keep `registration_questions` opaque unless the feature explicitly owns a versioned schema for those questions.
5. Use `EventFilters` for list controls rather than duplicating platform, status, search, and pagination fields.
6. Use `EventTimeInfo` and `EventLocationInfo` when a component needs display-ready data, rather than adding derived fields to `LumaEvent`.
7. Keep the `onViewInLuma` callback responsible for navigation policy; the type only guarantees that the selected event is available.

## Error And Empty-State Considerations

Types Luma does not define error, loading, or empty-state contracts. A consuming feature should decide how to represent:

- an unavailable event response;
- an empty result set;
- missing or stale synchronization data;
- events without a location or meeting URL;
- events without hosts, media, or guest counts;
- malformed external timestamps or incomplete Luma payloads.

These states should be handled at the API, state-management, or UI feature layer rather than by weakening the shared interfaces with broad `any` values.

## Testing Considerations

Tests for consumers of Types Luma should cover:

- each `EventStatus` branch, including `cancelled` and `all`;
- filter serialization for platform, search, page, and page size;
- pagination rendering from `EventsResponse`;
- dashboard totals from `EventStatsResponse`;
- online and in-person location presentation;
- missing optional fields such as `cover_url`, `meeting_url`, `hosts`, and `geo_address`;
- each guest status and media type;
- event-card callback behavior, including forwarding the selected `LumaEvent`.

Because the module contains interfaces and type aliases only, its own runtime test surface is intentionally minimal. The main verification target is the behavior of the features that consume these contracts.

## Summary

Types Luma is the shared type boundary for Luma event functionality. It connects persisted event records to filtering, pagination, aggregate statistics, presentation adapters, event cards, dashboards, hosts, guests, and media. The module remains deliberately behavior-free: it defines stable contracts while leaving fetching, transformation, time calculations, navigation, and rendering to the consuming application layers.
