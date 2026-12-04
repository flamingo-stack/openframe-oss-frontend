# Utils Vendor Classification

The Utils Vendor Classification module enriches vendor classification values for consistent presentation across OpenFrame surfaces. It supplies curated labels, descriptions, visual grouping, icon metadata, OpenFrame-specific mark text, and deterministic ordering for classification filters.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this frontend through the pinned package version `0.0.977` preview build. The implementation source is [vendor-classification.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/vendor-classification.ts).

## Purpose And Scope

Vendor classifications originate from the server-side `vendor_classification.classification` value. This module deliberately does not define or validate the server vocabulary. Instead, it enriches selected values that need specialized product copy or presentation.

This separation gives the system two useful properties:

- Any server value remains displayable, even when it has no curated entry.
- A new value receives richer presentation only after an entry is added to `VENDOR_CLASSIFICATION_COPY`; making the value valid remains a database concern.

The module supports three presentation groups:

| Group | Meaning | Presentation Role |
| --- | --- | --- |
| `openframe` | A classification associated with OpenFrame | Uses the OpenFrame mark and a single accompanying word |
| `license` | How the software is licensed | Appears in license-oriented tags and filters |
| `lifecycle` | The product's maintenance or support state | Appears in lifecycle tags and filters |

## Architecture Overview

The module is a small, data-driven policy layer. The server supplies raw classification values, the shared utility resolves known values into copy, and consuming components decide how to render the resulting metadata.

```mermaid
flowchart LR
    Server["Server Classification Value"] --> Resolver["vendorClassificationCopy"]
    Resolver -->|"Known value"| Copy["Curated Copy and Metadata"]
    Resolver -->|"Unknown value"| Fallback["Title-Case Display Fallback"]
    Copy --> Group["Group and OpenFrame Detection"]
    Copy --> Icon["Icon Configuration"]
    Copy --> Sort["Classification Ordering"]
    Group --> Surface["Tags and Filters"]
    Icon --> Surface
    Sort --> Surface
    Fallback --> Surface
```

## Core Data Model

### Vendor Classification Value

`VendorClassificationValue` is an alias for `string`. The alias communicates intent without imposing a closed TypeScript union. This is important because the database owns the classification vocabulary.

### Vendor Classification Group

`VendorClassificationGroup` is a closed union of:

- `license`
- `lifecycle`
- `openframe`

The group is assigned only to values present in `VENDOR_CLASSIFICATION_COPY`. Unknown values have no group.

### Vendor Classification Copy

`VendorClassificationCopy` describes the presentation contract for one enriched classification:

| Field | Type | Description |
| --- | --- | --- |
| `label` | `string` | Text used on tags, filters, and plain-text surfaces |
| `description` | `string` | Meaning shown in a tooltip or explanatory surface |
| `group` | `VendorClassificationGroup` | Presentation category |
| `word` | `string` or absent | One-word label used beside the OpenFrame mark |
| `icon` | `VendorClassificationIconConfig` or absent | Icon name and visual tone |

`word` is intended for the `openframe` group. The curated entries use it to keep the mark treatment compact: `Selected`, `Connect`, or `Shipped`.

### Vendor Classification Icon Configuration

`VendorClassificationIconConfig` is intentionally declarative:

| Field | Type | Description |
| --- | --- | --- |
| `name` | `string` | Name understood by the shared icon resolver |
| `tone` | `accent`, `neutral`, or `warning` | Visual emphasis for the icon |

The module does not render icons. It only supplies icon data for the consuming presentation layer.

## Curated Classification Catalog

`VENDOR_CLASSIFICATION_COPY` is a read-only record keyed by the raw server value. Its object insertion order is also the enriched display order.

### OpenFrame Classifications

| Value | Label | Word | Description Summary | Icon |
| --- | --- | --- | --- | --- |
| `openframe_selected` | OpenFrame Selected | Selected | Vendors selected by the OpenFrame team for excellence, community support, and MSP-specific value | `openframe-logo`, accent |
| `openframe_connect` | OpenFrame Connect | Connect | Services OpenFrame connects to and manages for clients, including Microsoft 365 and Google Workspace | `openframe-logo`, accent |
| `openframe_shipped` | OpenFrame Shipped | Shipped | Tools and OpenFrame products released in the current product, rather than roadmap items | `openframe-logo`, accent |

These entries belong to the `openframe` group and are recognized by `isOpenFrameClassification`.

### License Classifications

| Value | Label | Description | Icon |
| --- | --- | --- | --- |
| `open_source` | Open Source | Released under an OSI-approved open-source license | `code`, accent |
| `source_available` | Source-available | Public source code with restrictions such as SSPL, BSL, Elastic License, company-size limits, or service-offering limits | `file-code`, neutral |
| `commercial` | Commercial | Proprietary software sold by the vendor | `dollar`, neutral |

### Lifecycle Classifications

| Value | Label | Description | Icon |
| --- | --- | --- | --- |
| `end_of_life` | End of life | The product has been discontinued or retired and receives no new releases | `alert-triangle`, warning |
| `end_of_support` | End of support | The vendor no longer provides support or security fixes, although the product remains obtainable | `clock`, warning |
| `unmaintained` | Unmaintained | No release for years and no official end-of-life notice | `pause-circle`, warning |

Lifecycle values are intended for tags and filters. The source comments distinguish lifecycle tagging from a card's primary license tag; this module provides the classification metadata but does not choose the card layout.

## Lookup And Classification Flow

The lookup functions are null-safe and preserve the distinction between an enriched value and an unknown value.

```mermaid
flowchart TD
    Input["Raw String, Null, or Undefined"] --> Lookup["vendorClassificationCopy"]
    Lookup --> Check{"Known Enriched Value?"}
    Check -->|"Yes"| Result["VendorClassificationCopy"]
    Check -->|"No"| Missing["Undefined"]
    Result --> GroupLookup["vendorClassificationGroup"]
    GroupLookup --> GroupResult["license, lifecycle, or openframe"]
    Result --> OpenFrameCheck["isOpenFrameClassification"]
    OpenFrameCheck --> OpenFrameResult["true only for openframe group"]
```

### `vendorClassificationCopy`

`vendorClassificationCopy(value)` returns the curated `VendorClassificationCopy` for a value or `undefined` when:

- The input is empty, `null`, or `undefined`.
- The input is not an own property of `VENDOR_CLASSIFICATION_COPY`.

The own-property check avoids treating inherited object properties as classifications.

### `vendorClassificationGroup`

`vendorClassificationGroup(value)` delegates to `vendorClassificationCopy` and returns the matching group, or `undefined` for an unknown value. Consumers can therefore obtain grouping without duplicating the catalog lookup.

### `isOpenFrameClassification`

`isOpenFrameClassification(value)` returns `true` when the resolved group is `openframe`. It does not test the raw string prefix, so OpenFrame presentation remains tied to the curated group metadata rather than naming conventions.

## Ordering Behavior

`compareVendorClassifications(a, b)` provides the comparator used to order classification lists, especially filters.

The algorithm is:

1. Find each value's index in the insertion-ordered keys of `VENDOR_CLASSIFICATION_COPY`.
2. Place an enriched value before an unknown value.
3. Preserve the catalog order for two enriched values.
4. Sort two unknown values with `localeCompare`.

The resulting enriched order is:

1. OpenFrame Selected
2. OpenFrame Connect
3. OpenFrame Shipped
4. Open Source
5. Source-available
6. Commercial
7. End of life
8. End of support
9. Unmaintained
10. Any other server values, alphabetically

```mermaid
flowchart TD
    Values["Classification Values"] --> Enriched["Look Up Catalog Index"]
    Enriched --> Either{"One or More Values Enriched?"}
    Either -->|"Yes"| Priority["Enriched Values First"]
    Either -->|"No"| Alphabetical["localeCompare"]
    Priority --> CatalogOrder["Catalog Insertion Order"]
    CatalogOrder --> Ordered["Ordered Filter List"]
    Alphabetical --> Ordered
```

The comparator returns the catalog index difference for two known values. For an enriched and unknown pair, the enriched value wins regardless of its position in the raw input list.

## Component Interaction

The utility is designed to sit between data access and visual components. A typical interaction uses the lookup for copy, the group helper for layout decisions, the OpenFrame predicate for mark treatment, and the comparator for filter ordering.

```mermaid
sequenceDiagram
    participant Data as Server Data
    participant Consumer as Vendor Surface
    participant Utility as Classification Utility
    participant Icon as Shared Icon Resolver
    Data->>Consumer: Raw classification values
    Consumer->>Utility: vendorClassificationCopy(value)
    Utility-->>Consumer: Copy, group, and icon metadata
    Consumer->>Utility: isOpenFrameClassification(value)
    Utility-->>Consumer: OpenFrame presentation decision
    Consumer->>Icon: Resolve configured icon name
    Icon-->>Consumer: Renderable icon
    Consumer->>Utility: compareVendorClassifications(a, b)
    Utility-->>Consumer: Sort comparator result
```

## Fallback And Extensibility

Unknown classifications are expected rather than exceptional. A consumer can use the raw value and title-case it when `vendorClassificationCopy` returns `undefined`. This allows newly introduced server values to remain usable before they receive curated copy.

To enrich a new value:

1. Add a keyed entry to `VENDOR_CLASSIFICATION_COPY`.
2. Choose the appropriate group.
3. Provide a label and description.
4. Add an icon configuration when the surface needs an icon.
5. Add `word` when the value belongs to the OpenFrame group and must be shown beside the OpenFrame mark.
6. Confirm that its insertion position matches the desired filter order.

Adding an entry here does not create or authorize a database value. Conversely, adding a database value does not automatically provide specialized copy; it receives the consumer's fallback presentation until enriched.

## Dependency And Ownership Boundaries

The module has no runtime network or storage behavior. Its responsibilities stop at metadata enrichment and comparison.

- **Database or server contract:** Owns which raw classification values are valid.
- **Shared frontend core:** Owns the curated presentation catalog and utility functions in `vendor-classification.ts`.
- **Icon system:** Resolves icon names such as `openframe-logo`, `code`, and `alert-triangle`.
- **Feature surfaces:** Decide whether to show labels, descriptions, groups, icons, OpenFrame mark treatment, or lifecycle tags.

This boundary prevents the presentation catalog from becoming a second source of truth for server validation.

## Maintenance Considerations

- Keep labels and descriptions aligned with the product meaning of each classification.
- Preserve the distinction between `openframe`, `license`, and `lifecycle` groups.
- Use a single word for OpenFrame `word` values because the field is rendered beside the OpenFrame mark.
- Avoid using a raw prefix test in consumers; use `isOpenFrameClassification`.
- Treat missing copy as a supported fallback case, not as an invalid state.
- Remember that changing object insertion order changes filter ordering.
- Use icon names known to the shared icon resolver and select tones consistently: `accent` for brand emphasis, `neutral` for secondary content, and `warning` for lifecycle risk.

## Summary

Utils Vendor Classification is a presentation-focused adapter for server-owned vendor classification values. Its immutable catalog enriches selected values, its lookup helpers centralize group and OpenFrame decisions, and its comparator produces a stable filter order. The design keeps database vocabulary ownership separate from frontend copy while allowing the interface to present important OpenFrame, licensing, and lifecycle distinctions consistently.
