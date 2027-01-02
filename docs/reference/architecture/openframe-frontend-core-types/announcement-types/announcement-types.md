# Announcement Types

The Announcement Types module defines the shared TypeScript contracts for OpenFrame announcement bars, announcement administration, API requests and responses, icon selection, asset uploads, filtering, and validation. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and consumed by this repository's web application.

The module is type-oriented: it describes the data exchanged between announcement storage or API services, administrative forms, announcement lists, and the runtime announcement bar. Rendering, persistence, fetching, and dismissal behavior are implemented by consumers rather than by these declarations.

## Source And Ownership

The source file is maintained in the OpenFrame OSS Library:

- [Announcement TypeScript Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/announcement.ts)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Role in this repository: shared frontend type dependency

The module imports the platform identity utility for the Flamingo brand label and reuses platform-related types and entity-platform associations. As a result, announcement platform targeting is represented as a set of entity-platform associations rather than as a single platform field on the announcement itself.

## Responsibilities

Announcement Types provides a single contract for the following concerns:

1. **Announcement records** — titles, descriptions, colors, icons, platform associations, visibility, call-to-action configuration, audit metadata, and uploaded assets.
2. **Surface targeting** — whether an announcement may appear on the web, desktop, or mobile surface.
3. **Create and update payloads** — write-oriented shapes for administrative APIs.
4. **Listing and querying** — filters, sorting, pagination, and list responses.
5. **Runtime bar integration** — server-seeded announcements, preview behavior, dismissal configuration, and expanded-state notifications.
6. **Form integration** — controlled form values and form callback props.
7. **Icon management** — built-in icon metadata and uploaded icon responses.
8. **Validation metadata** — required fields, length constraints, color patterns, and valid icon or platform options.

## Architecture Overview

The module sits between announcement data services and the UI surfaces that display or manage announcements. The types deliberately distinguish persisted records, write payloads, form state, and component props so each boundary can evolve independently.

```mermaid
flowchart LR
    PlatformData["Platform And Entity Data"] --> AnnouncementRecord["Announcement Record"]
    AnnouncementRecord --> ListApi["List And Active Announcement APIs"]
    CreatePayload["Create Or Update Payload"] --> ListApi
    ListApi --> AdminList["Administrative List"]
    ListApi --> AnnouncementBar["Announcement Bar"]
    FormState["Announcement Form State"] --> CreatePayload
    IconData["Icon Registry Or Upload"] --> FormState
    Validation["Validation Metadata"] --> FormState
    AnnouncementBar --> Surface["Web, Desktop, Or Mobile Surface"]
```

## Core Data Model

### Announcement Record

`Announcement` is the central persisted and hydrated record. Its required fields are:

- `id` — stable record identifier.
- `title` — primary announcement title.
- `description` — announcement body or supporting message.
- `background_color` — announcement bar background color.
- `is_active` — activation flag used by announcement selection.
- `created_at` and `updated_at` — record timestamps.

The record also supports these optional groups:

| Group | Fields | Purpose |
| --- | --- | --- |
| Icon | `icon_name`, `icon_url`, `icon_props` | Select a registered icon, reference an uploaded icon, and pass additional icon properties. |
| Platform targeting | `announcement_platforms` | Hydrated entity-platform associations, ordered with featured associations first. |
| Compact display | `short_title` | One-line title for constrained placements such as a news pill. |
| Path targeting | `excluded_paths` | Regular-expression path patterns on which the bar is not shown. |
| Surface targeting | `surfaces` | `web`, `desktop`, or `mobile` display surfaces. An absent or empty value means every surface. |
| CTA | `cta_enabled`, `cta_text`, `cta_icon_name`, `cta_show_icon`, `cta_url`, `cta_target` | Optional call-to-action button configuration. |
| CTA colors | `cta_button_background_color`, `cta_button_text_color` | Optional custom hex colors for the CTA button. |
| CTA icon props | `cta_icon_props` | Additional properties passed to the CTA icon component. |
| Audit data | `created_by`, `created_by_user` | Creator identifier and optional hydrated creator details. |
| Assets | `announcement_assets` | Files associated with the announcement. |

The announcement record does not expose a singular `platform` or `platform_id` field. Consumers should use `announcement_platforms` for hydrated associations and the `platforms` array on write payloads.

### Announcement Assets

`AnnouncementAsset` describes a file associated with an announcement:

- `id` and `announcement_id` identify the asset and its parent announcement.
- `file_name`, `file_url`, and `upload_path` describe how the file is named, accessed, and stored.
- `file_size` and `mime_type` describe the uploaded content.
- `created_at` records when the asset was created.

## Surface Targeting

`ANNOUNCEMENT_SURFACES` defines the supported surface values:

- `web` — browser-based websites, web applications, or sign-in pages.
- `desktop` — desktop applications.
- `mobile` — phone applications.

`AnnouncementSurface` is the union derived from that constant. The `surfaces` field is intentionally nullable or optional on records and optional on write payloads. An empty or absent selection means the announcement is eligible for every surface. The host supplies the current surface through `AnnouncementBarProps.surface`, which defaults to `web` when a consumer does not provide one.

```mermaid
flowchart TD
    StoredSurfaces["Stored Surfaces"] --> SurfaceCheck{"Surface Listed?"}
    SurfaceCheck -->|"Yes"| ShowSurface["Announcement May Show"]
    SurfaceCheck -->|"No"| HideSurface["Announcement Is Collapsed"]
    EmptySurfaces["Null Or Empty Surfaces"] --> AllSurfaces["Eligible On Every Surface"]
```

## Create And Update Contracts

`CreateAnnouncementData` is the write shape for a new announcement. It requires the content fields `title`, `description`, `background_color`, and `created_by`. Other values are optional and can establish activation, targeting, icon, CTA, and custom color settings.

`UpdateAnnouncementData` is a partial write shape. Every field is optional, allowing consumers to send only changed values. It does not include `created_by`, because updating an announcement does not require replacing its creator.

Both payloads use:

- `platforms?: string[]` for multi-platform selection.
- `excluded_paths?: string[]` for paths where the bar should not render.
- `surfaces?: AnnouncementSurface[]` for surface targeting.
- `_self` or `_blank` for `cta_target`.
- `Record<string, unknown>` for extensible icon properties.

The write payloads and hydrated record intentionally differ: writes accept platform identifiers in `platforms`, while reads expose hydrated `announcement_platforms` associations.

## API Listing And Query Contracts

### List Response

`AnnouncementListResponse` contains:

- `announcements` — the returned `Announcement` records.
- `pagination.page` — the current page number.
- `pagination.page_size` — the requested or applied page size.
- `pagination.total_count` — the total number of matching records.
- `pagination.total_pages` — the number of available pages.
- `filters` — optional legacy filter information for `platform` and `is_active`.

`AnnouncementResponse` models the active-announcement endpoint envelope. Its `announcement` property is either one active announcement or `null` when no announcement should be shown. This keeps the `{ announcement }` wire shape explicit for both route handlers and announcement-bar consumers.

### Query Options

`GetAnnouncementsOptions` supports:

- `platform` — a `PlatformFilter`, including the `all` option.
- `is_active` — restrict results to active or inactive records.
- `page` and `pageSize` — pagination controls.
- `sortBy` — `created_at`, `updated_at`, or `title`.
- `sortOrder` — ascending or descending order.

`AnnouncementFilters` adds administrative filtering by `created_by` and free-text `search`. `AnnouncementSortOptions` additionally permits `platform` as a sort field and expresses sorting as a `field` plus `direction` pair.

## Form Contracts

`AnnouncementFormData` represents controlled form state rather than a database record. It makes the principal fields explicit and requires the common interactive values:

- `title`, `description`, and `background_color`.
- `icon_name` and the selected `platforms`.
- `is_active`.
- CTA enablement, text, icon, visibility, URL, and target.

Form-only representations account for browser editing needs:

- `cta_icon_props` and `icon_props` are JSON strings while editing, rather than object values.
- `surfaces` contains the checked surface values. The form should not use an empty selection to mean “no surfaces”; stored empty values mean “all surfaces.”
- `short_title` and `excluded_paths` support compact and path-aware display configuration.

`AnnouncementFormProps` connects the form to its host. It accepts an optional existing announcement for edit mode, an asynchronous `onSubmit` callback, an `onCancel` callback, an optional loading state, and the available icon list.

## Announcement Bar Integration

`AnnouncementBarProps` captures the host integration boundary for the announcement bar:

- `initialAnnouncement` supports SSR seeding. `null` means the server resolved that nothing should display, while `undefined` indicates client-only mode and permits a mount-time fetch.
- `previewMode` creates an inert, render-only preview for administrative experiences. Preview mode does not fetch, revalidate, write dismissal state, or perform storage side effects.
- `dismissible` controls whether the dismiss button is rendered and defaults to true.
- `surface` identifies the host surface used for targeting and defaults to `web`.
- `className` permits host styling.
- `onExpandedChange` reports whether the bar is currently visible after arrival, dismissal, deactivation, or path exclusion.

The expected runtime decision flow is:

```mermaid
flowchart TD
    Seed["Optional SSR Announcement"] --> PreviewCheck{"Preview Mode?"}
    PreviewCheck -->|"Yes"| RenderPreview["Render Inert Preview"]
    PreviewCheck -->|"No"| FetchCheck{"Announcement Seed Present?"}
    FetchCheck -->|"No"| FetchActive["Fetch Active Announcement"]
    FetchCheck -->|"Yes"| Evaluate["Evaluate Announcement"]
    FetchActive --> Evaluate
    Evaluate --> ActiveCheck{"Active And Eligible?"}
    ActiveCheck -->|"No"| NotifyHidden["Report Collapsed State"]
    ActiveCheck -->|"Yes"| RenderBar["Render Announcement Bar"]
    RenderBar --> DismissCheck{"Dismissed?"}
    DismissCheck -->|"Yes"| NotifyHidden
    DismissCheck -->|"No"| NotifyVisible["Report Expanded State"]
```

The type contract describes this integration but does not prescribe the fetch client, storage implementation, route, or rendering library. Those responsibilities remain with the consuming application and shared announcement utilities.

## Call-To-Action Configuration

CTA fields are available on the record, create payload, update payload, and form state. The configuration supports:

- Optional enablement through `cta_enabled`.
- Button text through `cta_text`.
- An optional icon name and `cta_show_icon` flag.
- Navigation through `cta_url`.
- Same-window or new-window behavior through `cta_target`.
- Optional custom background and text colors.
- Extensible icon props through `cta_icon_props`.

`ANNOUNCEMENT_CTA_DEFAULTS` centralizes the default CTA color pair:

- Background: `#1A1A1A`
- Text: `#FAFAFA`

These are announcement-specific admin-selected colors, not design-system surface tokens. Consumers should use the shared defaults rather than duplicating the color literals.

## Icon Registry And Uploads

`AVAILABLE_SVG_ICONS` is the built-in registry exposed to forms and icon selectors. It includes OpenFrame and platform logo entries plus common Lucide-style choices such as megaphone, bell, info, star, rocket, and package.

`SvgIcon` contains:

- `name` — stable resolver key.
- `label` — human-readable display label.
- `component` — an optional pre-resolved SVG component. The current registry uses `null`, allowing consumers to resolve icons by name through their shared icon resolver.

`AvailableSvgIcon` is a UI-facing description with `name`, `display_name`, and `component_name`. The two icon shapes serve different boundaries: `SvgIcon` represents the shared registry, while `AvailableSvgIcon` represents the list supplied to an announcement form.

`IconUploadData` carries a browser `File` and optionally an `announcement_id`. `IconUploadResponse` reports success and may return the uploaded URL, name, size, or an error message.

`ANNOUNCEMENT_DEFAULT_ICON` provides the fallback icon key, `openframe-logo`, for records that do not select another icon.

## Validation And Errors

`AnnouncementValidation` provides declarative validation metadata for the main editable fields:

- `title` and `description` specify required status and minimum and maximum lengths.
- `background_color` specifies required status and a `RegExp` pattern.
- `icon_name` specifies required status and valid icon options.
- `platform` specifies required status and valid legacy platform values.

The interface contains rules and options, not a validation engine. A consumer can use the metadata to build form validation while keeping the constraints centralized.

`AnnouncementError` gives consumers a consistent error shape with a machine-readable `code`, user-facing `message`, and optional `details`.

## Administrative List Contracts

`AnnouncementListProps` defines the list-management boundary:

- `announcements` supplies the records to render.
- `onEdit` receives the selected announcement.
- `onDelete` receives an announcement identifier.
- `onToggleActive` receives an identifier and the requested active state.
- `isLoading` optionally controls loading presentation.

The list type does not embed mutation or confirmation behavior. The host owns those policies and passes callbacks into the list.

## Data Flow Summary

```mermaid
sequenceDiagram
    participant Admin as "Administrator"
    participant Form as "Announcement Form"
    participant Api as "Announcement API"
    participant Store as "Announcement Storage"
    participant Bar as "Announcement Bar"
    participant Host as "Surface Host"
    Admin->>Form: Enter content, targeting, and CTA values
    Form->>Api: Submit create or update payload
    Api->>Store: Persist announcement and assets
    Store-->>Api: Return announcement record
    Api-->>Form: Return success or error
    Host->>Bar: Provide surface and optional SSR seed
    Bar->>Api: Request active announcement when needed
    Api-->>Bar: Return announcement envelope or null
    Bar->>Bar: Check active state, path, surface, and dismissal
    Bar-->>Host: Report expanded or collapsed state
```

## Consumer Guidance

When integrating the module:

1. Use `Announcement` for hydrated records returned from APIs or storage.
2. Use `CreateAnnouncementData` and `UpdateAnnouncementData` at write boundaries instead of passing records directly.
3. Convert between `AnnouncementFormData` and write payloads at the form adapter boundary, including JSON parsing for icon properties.
4. Treat missing or empty `surfaces` as all surfaces, and use the host-provided `surface` for the final eligibility check.
5. Preserve the distinction between `platforms` write identifiers and `announcement_platforms` hydrated read associations.
6. Use `ANNOUNCEMENT_CTA_DEFAULTS` and `ANNOUNCEMENT_DEFAULT_ICON` rather than duplicating fallback values.
7. Keep preview mode free of fetch and storage side effects.
8. Propagate `AnnouncementError` data without assuming that `details` is present.

## Limitations And Non-Responsibilities

Announcement Types does not define:

- API route implementations or HTTP clients.
- Database queries, persistence, or asset storage.
- Announcement selection algorithms beyond the data needed to evaluate eligibility.
- Dismissal-cookie or local-storage implementations.
- Icon rendering or SVG resolution.
- Form validation execution.
- UI layout, styling, accessibility behavior, or navigation handling.

Those concerns belong to the application and shared runtime modules that consume these contracts. This module's value is consistency across those boundaries.