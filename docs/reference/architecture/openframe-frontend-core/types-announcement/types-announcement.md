# Types Announcement

The Types Announcement module defines the shared TypeScript contract for OpenFrame announcements. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by the frontend application's announcement administration, active-announcement retrieval, announcement bar, icon selection, and asset-upload flows.

The module is located in `openframe-frontend-core/src/types/announcement.ts` in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/announcement.ts). In this repository, the library is consumed through the pinned preview package version `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Purpose

Types Announcement is a contract-only module. It does not fetch data, render a bar, persist dismissals, or upload files itself. Instead, it centralizes the shapes and defaults needed to keep those independently implemented flows compatible:

- Announcement records returned from the data layer.
- Create, update, list, filter, sort, and active-announcement API payloads.
- Admin form and list component properties.
- Announcement bar runtime and preview properties.
- Icon registry and icon-upload contracts.
- Validation metadata and error representation.
- Shared CTA defaults and the available icon catalog.

The module also distinguishes **surfaces** from **platforms**. A platform identifies the brand or product association of an announcement, while a surface identifies where the bar is rendered: web, desktop, or mobile.

## Architectural Position

Types Announcement sits between application features and the shared frontend library's supporting contracts. It imports platform identity for display labels, platform types for filtering and legacy validation, and entity-platform associations for hydrated announcement records.

```mermaid
flowchart LR
    App["Frontend Application"] --> Types["Types Announcement"]
    Types --> Platform["Platform Types and Identity"]
    Types --> Entity["Entity Platform Associations"]
    Types --> Bar["Announcement Bar"]
    Types --> Admin["Announcement Administration"]
    Types --> Api["Announcement API and DAL"]
    Types --> Storage["Announcement Dismissal Utilities"]
    Types --> Icons["Shared Icon Resolver"]
```

The source module is part of the external OpenFrame OSS Library rather than application-local code. Changes to the public contracts therefore affect every consumer of the published frontend-core artifact.

## Core Concepts

### Announcement Record

`Announcement` is the hydrated, read-oriented database and API model. It includes content, presentation, targeting, lifecycle, audit, CTA, and asset information.

| Concern | Fields | Purpose |
| --- | --- | --- |
| Identity and content | `id`, `title`, `description`, `short_title` | Identifies the record and supplies full and compact copy. |
| Visual presentation | `background_color`, `icon_name`, `icon_url`, `icon_props` | Describes the bar background and its primary icon. |
| Targeting | `announcement_platforms`, `excluded_paths`, `surfaces` | Determines associated platforms, paths where the bar is hidden, and rendering surfaces. |
| Lifecycle | `is_active`, `created_at`, `updated_at` | Controls publication and supports ordering or auditing. |
| Audit | `created_by`, `created_by_user` | Identifies the creator and optionally provides hydrated user details. |
| CTA | `cta_enabled`, `cta_text`, `cta_icon_name`, `cta_show_icon`, `cta_url`, `cta_target` | Defines an optional action attached to the announcement. |
| CTA styling | `cta_button_background_color`, `cta_button_text_color`, `cta_icon_props` | Allows explicit CTA colors and icon properties. |
| Assets | `announcement_assets` | Lists uploaded files associated with the announcement. |

The record uses `announcement_platforms?: EntityPlatformAssoc[]`, not a singular platform identifier. This reflects the current multi-platform association model. Create and update payloads use `platforms?: string[]` to represent the selected association keys.

### Surfaces And Path Exclusions

`ANNOUNCEMENT_SURFACES` is the canonical tuple of supported presentation surfaces:

- `web`: browser websites, web applications, and sign-in pages.
- `desktop`: the desktop application shell.
- `mobile`: the phone application shell.

`AnnouncementSurface` is derived from that tuple, so consumers cannot silently introduce an unsupported surface without changing the central contract.

An announcement with a null or empty `surfaces` value is treated as available on every surface. `excluded_paths` contains paths on which the bar must not appear because the current page already presents the announcement content. Runtime matching is performed by the announcement-surface and path-handling consumers; this module only defines the data shape.

```mermaid
flowchart TD
    Record["Announcement Record"] --> Surface["Surface Selection"]
    Surface --> Web["Web"]
    Surface --> Desktop["Desktop"]
    Surface --> Mobile["Mobile"]
    Record --> Excluded["Excluded Paths"]
    Excluded --> Hidden["Bar Collapsed on Matching Path"]
    Record --> Active["Active State"]
    Active --> Visible["Candidate for Rendering"]
```

### Call-To-Action Configuration

CTA fields are optional on persisted records and create/update payloads, but the form model exposes them as explicit controls. A CTA may provide:

- A switch through `cta_enabled`.
- Text through `cta_text`.
- A named icon through `cta_icon_name` and `cta_show_icon`.
- A destination through `cta_url`.
- Navigation behavior through `cta_target`, limited to `_self` or `_blank`.
- Custom button colors through `cta_button_background_color` and `cta_button_text_color`.
- Additional icon properties through `cta_icon_props`.

`ANNOUNCEMENT_CTA_DEFAULTS` centralizes the default pair of `#1A1A1A` for the background and `#FAFAFA` for the text. These are administrator-selected announcement colors, not ODS semantic surface tokens. `ANNOUNCEMENT_DEFAULT_ICON` provides `openframe-logo` when no primary icon is selected.

### Icon Model

The module supports both named icons and uploaded icon URLs:

- `icon_name` and `cta_icon_name` identify icons resolved by the shared icon system.
- `icon_url` supports an externally or internally hosted primary icon.
- `AvailableSvgIcon` describes icon choices exposed to an administrator: `name`, `display_name`, and `component_name`.
- `SvgIcon` describes a registry entry with a `name`, human-readable `label`, and an optional pre-resolved React SVG component.
- `AVAILABLE_SVG_ICONS` is the built-in registry for OpenFrame, OpenMSP, Flamingo, megaphone, bell, information, star, rocket, and package icons.

The registry deliberately stores `component: null` for its built-in entries. Consumers resolve the actual glyph from the icon name, while callers that already carry a component can use the `SvgIcon` slot.

## API Contracts

### Create And Update Payloads

`CreateAnnouncementData` represents the required and optional fields for creating a record. It requires `title`, `description`, `background_color`, and `created_by`; all publication, icon, targeting, CTA, and association fields are optional.

`UpdateAnnouncementData` contains the same mutable fields as optional properties. It does not include identity, timestamps, creator identity, or hydrated assets because those are record-managed fields rather than update inputs.

The create and update models intentionally use `platforms?: string[]`, while the read model uses hydrated `announcement_platforms`. This keeps write operations simple and lets the read side expose the richer association objects.

### List And Active Responses

`AnnouncementListResponse` returns:

- `announcements`: the page of records.
- `pagination.page`: the current page number.
- `pagination.page_size`: the requested or effective page size.
- `pagination.total_count`: the total number of matching records.
- `pagination.total_pages`: the total number of pages.
- `filters`: optional echoed platform and active-state filters.

`AnnouncementResponse` is the typed envelope for the active-announcement endpoint. Its `announcement` property is either one `Announcement` or `null` when no active announcement exists. Keeping the envelope in this module prevents the active route and the announcement bar fetch hook from defining divergent response shapes.

### Query Parameters

`GetAnnouncementsOptions` supports:

| Parameter | Type | Meaning |
| --- | --- | --- |
| `platform` | `PlatformFilter` | Filters by platform, including the `all` option. |
| `is_active` | `boolean` | Limits results to active or inactive records. |
| `page` | `number` | Selects the result page. |
| `pageSize` | `number` | Sets the page size. |
| `sortBy` | `created_at`, `updated_at`, or `title` | Selects the API sort field. |
| `sortOrder` | `asc` or `desc` | Selects ascending or descending order. |

`AnnouncementFilters` is a broader data-layer filter shape. It adds `created_by` and free-text `search` to the platform and active-state filters. `AnnouncementSortOptions` adds `platform` as a sort field and expresses sorting as a `field` plus `direction` pair.

## Form And Component Contracts

### `AnnouncementFormData`

The form model represents the editable state rather than the persisted record. It requires values that the form must always control, including `icon_name`, `platforms`, `is_active`, and all primary CTA controls. JSON-editable properties such as `icon_props` and `cta_icon_props` are strings in this model so a form can edit them before parsing them into record payload objects.

The form also carries `short_title`, `excluded_paths`, and `surfaces`. A form should treat an empty surface selection as the persisted meaning “all surfaces,” even though the form normally keeps an explicit selection while editing.

### `AnnouncementFormProps`

The admin form receives:

- An optional `announcement` for edit mode.
- An asynchronous `onSubmit` callback receiving `AnnouncementFormData`.
- An `onCancel` callback.
- Optional `isLoading` state.
- `availableIcons` for the icon selector.

The type leaves transport, validation execution, and error presentation to the host feature.

### `AnnouncementListProps`

The admin list receives the records and delegates mutations to callbacks:

- `onEdit(announcement)` opens or populates an editor.
- `onDelete(announcementId)` requests deletion.
- `onToggleActive(announcementId, isActive)` changes publication state.
- `isLoading` optionally indicates an in-flight list operation.

This callback boundary keeps list presentation independent from the API client and state-management implementation.

### `AnnouncementBarProps`

The runtime bar supports two operating modes:

1. **SSR-seeded mode**: `initialAnnouncement` is present, including an explicit `null`. The server has already resolved whether anything should show, so the client can seed its fetch state and avoid an unnecessary mount fetch.
2. **Client-only mode**: `initialAnnouncement` is absent. The bar fetches through the Endpoints Runtime provider's configured announcements URL.

Additional behavior is controlled by:

- `previewMode`: renders an inert admin preview without fetch, revalidation, dismissal storage, or real dismissal behavior.
- `dismissible`: controls whether the X button is rendered and defaults to true.
- `surface`: identifies the host surface and defaults to `web`.
- `className`: supplies host styling hooks.
- `onExpandedChange`: reports whether the bar is expanded after arrival, dismissal, deactivation, or path exclusion.

The host supplies `surface` because the bar cannot reliably infer whether it is running in a browser, desktop shell, or mobile shell from the announcement data alone.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Bar as Announcement Bar
    participant Endpoint as Announcements Endpoint
    participant Store as Dismissal Storage
    Host->>Bar: Provide surface and optional initialAnnouncement
    alt SSR seed is present
        Bar->>Bar: Use seeded record or seeded null
    else Client-only mode
        Bar->>Endpoint: Request active announcement
        Endpoint-->>Bar: AnnouncementResponse
    end
    Bar->>Bar: Check active state, surface, and excluded path
    alt Record is eligible
        Bar->>Host: onExpandedChange(true)
        Bar->>Store: Read dismissal state
    else Record is not eligible
        Bar->>Host: onExpandedChange(false)
    end
    Host->>Bar: User dismisses announcement
    Bar->>Store: Persist dismissal outside preview mode
    Bar->>Host: onExpandedChange(false)
```

## Data And Type Relationships

```mermaid
classDiagram
    class Announcement {
        +string id
        +string title
        +string description
        +string background_color
        +boolean is_active
        +AnnouncementSurface[] surfaces
        +AnnouncementAsset[] announcement_assets
    }
    class AnnouncementAsset {
        +string id
        +string announcement_id
        +string file_name
        +string file_url
        +number file_size
        +string mime_type
    }
    class CreateAnnouncementData {
        +string title
        +string description
        +string background_color
        +string[] platforms
        +string created_by
    }
    class UpdateAnnouncementData {
        +string title
        +string description
        +string[] platforms
        +boolean is_active
    }
    class AnnouncementFormData {
        +string title
        +string description
        +string icon_name
        +string[] platforms
        +boolean cta_enabled
        +AnnouncementSurface[] surfaces
    }
    class AnnouncementListResponse {
        +Announcement[] announcements
        +Pagination pagination
    }
    class AnnouncementResponse {
        +Announcement announcement
    }
    class Pagination {
        +number page
        +number page_size
        +number total_count
        +number total_pages
    }
    Announcement "1" o-- "0..*" AnnouncementAsset
    AnnouncementListResponse "1" *-- "1" Pagination
    AnnouncementListResponse "1" o-- "0..*" Announcement
    AnnouncementResponse "1" o-- "0..1" Announcement
    CreateAnnouncementData ..> Announcement : creates
    UpdateAnnouncementData ..> Announcement : updates
    AnnouncementFormData ..> CreateAnnouncementData : maps to
    AnnouncementFormData ..> UpdateAnnouncementData : maps to
```

## Validation And Errors

`AnnouncementValidation` describes validation policy rather than validation results. It defines required flags, length bounds, a regular-expression pattern for `background_color`, valid icon options, and valid legacy platform options for the platform field.

The validation contract is intentionally metadata-driven, allowing an admin form or shared validation layer to render constraints without duplicating them in component code. The `platform` validation property uses the singular legacy name because it preserves compatibility with the existing validation model, even though current create and update payloads support multiple `platforms`.

`AnnouncementError` provides a common error envelope with:

- `code`: machine-readable classification.
- `message`: user-facing or diagnostic summary.
- `details`: optional extended context.

The module does not prescribe HTTP status handling, toast behavior, or field-level error mapping.

## Asset Upload Contracts

`IconUploadData` contains the `File` to upload and an optional `announcement_id`. The identifier is optional so the same contract can support both pre-create icon uploads and uploads associated with an existing record.

`IconUploadResponse` reports `success` and, on success, optional file metadata: URL, name, and size. On failure it may include an `error` string. MIME type and upload path are represented on persisted `AnnouncementAsset` records, not on this upload response.

```mermaid
flowchart TD
    Select["Select Icon File"] --> UploadData["IconUploadData"]
    UploadData --> Upload["Icon Upload Endpoint"]
    Upload --> Result["IconUploadResponse"]
    Result --> Success{{"Upload Succeeded?"}}
    Success -->|"yes"| Url["Use file_url"]
    Success -->|"no"| Error["Display error"]
    Url --> Record["Persist icon_url or asset association"]
```

## Defaults And Constants

| Symbol | Value or role |
| --- | --- |
| `ANNOUNCEMENT_SURFACES` | `web`, `desktop`, and `mobile`. |
| `ANNOUNCEMENT_DEFAULT_ICON` | `openframe-logo`. |
| `ANNOUNCEMENT_CTA_DEFAULTS.background` | `#1A1A1A`. |
| `ANNOUNCEMENT_CTA_DEFAULTS.text` | `#FAFAFA`. |
| `AVAILABLE_SVG_ICONS` | Built-in named-icon registry for announcement and CTA choices. |

`AVAILABLE_SVG_ICONS` uses `BRAND_NAME` from platform identity to label the Flamingo icon. This means the display label follows the configured product identity while the underlying icon name remains stable.

## Runtime And Integration Guidance

### Rendering An Active Announcement

A host should provide the bar with the correct `surface`, and either an SSR result or no initial value. The host or shared runtime is responsible for resolving the endpoint URL. The bar can then apply active-state, surface, path-exclusion, and dismissal rules using the shared announcement and storage contracts.

### Building An Admin Editor

An editor should map persisted `Announcement` values into `AnnouncementFormData`, preserve JSON strings for `icon_props` and `cta_icon_props`, and map the submitted form back to create or update payloads. It should use `AVAILABLE_SVG_ICONS` or a supplied `availableIcons` list rather than duplicating icon names.

### Handling Platform Associations

New code should use `platforms: string[]` for writes and `announcement_platforms` for hydrated reads. Avoid adding a new singular `platform` or `platform_id` field to the current record contract unless the persistence model is intentionally changed across all consumers.

### Handling Dismissals

Dismissal persistence belongs to the announcement storage utilities, not to this module. Preview mode must remain side-effect free, while normal runtime mode may consult and write the configured dismissal storage.

## Compatibility And Maintenance Notes

- The source file imports both current platform filtering types and legacy platform types. Preserve that distinction when changing query or validation contracts.
- `AnnouncementResponse` should remain the single typed home for the active endpoint envelope.
- Surface semantics are separate from platform semantics and should not be collapsed into one enum.
- CTA custom colors are optional persisted values; consumers should fall back to `ANNOUNCEMENT_CTA_DEFAULTS` when absent.
- `component` on `SvgIcon` is nullable by design. Do not assume every registry entry has a pre-resolved React component.
- `AnnouncementFormData` is not wire-compatible with `Announcement`: JSON strings and required form controls must be normalized before API submission.
- Changes to these exported interfaces are library API changes and must be checked against the frontend application, admin components, announcement bar, upload flow, and any other consumers of the published frontend-core artifact.

## Summary

Types Announcement provides the shared vocabulary for authoring, retrieving, targeting, displaying, dismissing, and auditing OpenFrame announcements. Its most important boundaries are the distinction between hydrated read models and write payloads, between platform associations and rendering surfaces, and between runtime bars and side-effect-free previews. Centralizing these contracts prevents the announcement administration and delivery surfaces from drifting apart as new icons, CTA options, surfaces, and asset workflows are introduced.
