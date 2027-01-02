# Vendor Classification

The Vendor Classification module provides the shared presentation vocabulary for software-vendor classifications. It enriches server-provided classification values with labels, descriptions, groups, and optional icon metadata, while deliberately leaving ownership of the valid vocabulary to the database.

The module is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and is consumed by the OpenFrame OSS Frontend web application. Its implementation is [vendor-classification.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/vendor-classification.ts).

## Purpose And Scope

Vendor classifications describe how a vendor or product should be presented in catalog filters, tags, cards, and other plain-text surfaces. The module has two responsibilities:

- Enrich known values with curated presentation data.
- Provide consistent grouping, OpenFrame-brand detection, and sorting behavior.

It does not define or validate the database vocabulary. The server and database remain authoritative for which classification strings may exist. A new server value remains usable even when this module has no corresponding entry; it simply has no special enrichment.

```mermaid
flowchart LR
    Database["Database classification values"] --> Server["Server responses"]
    Server --> Consumer["Frontend catalog and presentation"]
    Consumer --> Module["Vendor Classification enrichment"]
    Module --> Consumer
    Module --> Icons["Shared icon resolver"]
```

## Architectural Position

The module is a small, presentation-focused utility in the frontend core library. It sits between classification data returned by the application domain and UI code that needs consistent copy or visual metadata.

| Layer | Responsibility | Relationship to Vendor Classification |
| --- | --- | --- |
| Database | Owns the permitted classification vocabulary | Source of truth for valid values |
| Application or API layer | Transports classification strings | Supplies values to the frontend |
| Vendor Classification | Maps selected values to presentation metadata | Enrichment, grouping, detection, and ordering |
| Catalog and UI surfaces | Render filters, tags, cards, and tooltips | Consume labels, descriptions, groups, and icons |
| Shared icon resolver | Resolves icon names into visual icons | Resolves the `name` field in icon configuration |

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package. The frontend application does not need to duplicate the classification copy or sorting rules in each consumer.

## Classification Model

A classification value is represented as a string:

```typescript
export type VendorClassificationValue = string;
```

The module recognizes three presentation groups:

| Group | Meaning | Presentation behavior |
| --- | --- | --- |
| `openframe` | A classification associated with the OpenFrame product or platform | Uses the OpenFrame mark and a one-word `word` value |
| `license` | How the software is licensed | Used for license-oriented tags and filters |
| `lifecycle` | The product's maintenance or support state | Used as a lifecycle tag and filter; it does not replace the license tag on a card |

The `VendorClassificationCopy` contract contains the curated presentation data:

```typescript
export interface VendorClassificationCopy {
  label: string;
  description: string;
  group: VendorClassificationGroup;
  word?: string;
  icon?: VendorClassificationIconConfig;
}
```

The optional `word` is intended for OpenFrame classifications and is the single word rendered next to the OpenFrame mark. The optional icon configuration is presentation data rather than an icon component:

```typescript
export interface VendorClassificationIconConfig {
  name: string;
  tone: 'accent' | 'neutral' | 'warning';
}
```

The icon `name` may be an alias known by the shared resolver, a design-system icon name, or a Lucide icon name. The `tone` communicates the intended visual emphasis: brand accent, neutral secondary text, or warning.

## Curated Classification Catalog

`VENDOR_CLASSIFICATION_COPY` is a read-only record keyed by the exact server value. Its object insertion order also establishes the preferred filter order.

### OpenFrame Classifications

| Server value | Label | Word | Icon | Description |
| --- | --- | --- | --- | --- |
| `openframe_selected` | OpenFrame Selected | Selected | `openframe-logo`, accent | Vendors selected by the OpenFrame team for excellence, community support, and MSP-specific value |
| `openframe_connect` | OpenFrame Connect | Connect | `openframe-logo`, accent | Services OpenFrame connects to and manages for clients, such as Microsoft 365 and Google Workspace |
| `openframe_shipped` | OpenFrame Shipped | Shipped | `openframe-logo`, accent | Tools and OpenFrame products released in the current product, rather than on the roadmap |

### License Classifications

| Server value | Label | Icon | Description |
| --- | --- | --- | --- |
| `open_source` | Open Source | `code`, accent | Released under an OSI-approved open-source license |
| `source_available` | Source-available | `file-code`, neutral | Public source code whose license restricts use, such as SSPL, BSL, the Elastic License, or restrictions on company size or hosted service offerings |
| `commercial` | Commercial | `dollar`, neutral | Proprietary software sold by the vendor |

### Lifecycle Classifications

| Server value | Label | Icon | Description |
| --- | --- | --- | --- |
| `end_of_life` | End of life | `alert-triangle`, warning | The vendor discontinued or retired the product and publishes no new releases |
| `end_of_support` | End of support | `clock`, warning | The vendor no longer provides support or security fixes, although the product can still be obtained |
| `unmaintained` | Unmaintained | `pause-circle`, warning | No release for years and no official end-of-life notice |

## Public API

### `vendorClassificationCopy`

```typescript
vendorClassificationCopy(
  value: string | null | undefined,
): VendorClassificationCopy | undefined
```

Returns the curated copy for an exact key in `VENDOR_CLASSIFICATION_COPY`. It returns `undefined` when the input is nullish, empty, or not present in the catalog.

This function is the normal entry point when a consumer needs a label, tooltip description, group, word, or icon. Consumers should treat `undefined` as the supported fallback path for values introduced by the server before the frontend adds special copy.

### `vendorClassificationGroup`

```typescript
vendorClassificationGroup(
  value: string | null | undefined,
): VendorClassificationGroup | undefined
```

Returns the group from the classification's curated copy. Unknown, empty, and nullish values return `undefined`.

### `isOpenFrameClassification`

```typescript
isOpenFrameClassification(
  value: string | null | undefined,
): boolean
```

Returns `true` only when the classification resolves to the `openframe` group. It is intentionally derived from the group rather than from string-prefix matching, so the group definition remains the source of truth.

### `compareVendorClassifications`

```typescript
compareVendorClassifications(a: string, b: string): number
```

Provides a comparator for classification lists:

1. Known values appear in the catalog's declaration order.
2. A known value sorts before an unknown value.
3. Unknown values sort alphabetically using `localeCompare`.
4. Two known values retain their relative position from `DISPLAY_ORDER`.

The resulting known-value order is OpenFrame Selected, OpenFrame Connect, OpenFrame Shipped, Open Source, Source-available, Commercial, End of life, End of support, and Unmaintained.

## Lookup And Fallback Flow

The lookup functions distinguish between a known enriched value and an unknown server value without rejecting the latter.

```mermaid
flowchart TD
    Start["Receive classification value"] --> Present{{"Value is present?"}}
    Present -->|"No"| Empty["Return undefined"]
    Present -->|"Yes"| Known{{"Exact catalog key exists?"}}
    Known -->|"Yes"| Copy["Return curated copy"]
    Known -->|"No"| Unknown["Return undefined"]
    Copy --> Group["Expose group, word, icon, and description"]
    Unknown --> Fallback["Consumer applies its generic presentation"]
```

The module does not perform title casing itself. The source comment defines title-case labeling as the expected generic presentation for an un-enriched value, but the implementation returns `undefined`; the consuming surface is responsible for applying that fallback.

## Sorting Behavior

The comparator uses the keys of `VENDOR_CLASSIFICATION_COPY` as `DISPLAY_ORDER`. Because JavaScript preserves insertion order for these non-integer object keys, the record declaration is also the product decision for filter ordering.

```mermaid
flowchart TD
    Input["Two classification values"] --> FirstKnown{{"First value is curated?"}}
    FirstKnown -->|"No"| SecondKnown{{"Second value is curated?"}}
    FirstKnown -->|"Yes"| SecondKnownAfter["Compare curated positions"]
    SecondKnown -->|"Yes"| UnknownAfter["Place unknown first value after curated value"]
    SecondKnown -->|"No"| Alpha["Compare unknown values alphabetically"]
    SecondKnownAfter --> Result["Return comparator result"]
    UnknownAfter --> Result
    Alpha --> Result
```

This ordering is useful for filter lists because the most important OpenFrame-specific classifications appear first, followed by licensing classifications, lifecycle classifications, and finally any values that the server knows but the frontend has not yet enriched.

## Component Interaction

A typical consumer performs a lookup, uses the group to choose the rendering treatment, and uses the optional metadata to render the label and icon.

```mermaid
sequenceDiagram
    participant Surface as "Catalog surface"
    participant Utility as "Vendor Classification"
    participant Resolver as "Shared icon resolver"
    Surface->>Utility: "vendorClassificationCopy(value)"
    Utility-->>Surface: "Copy or undefined"
    alt "Curated classification"
        Surface->>Utility: "vendorClassificationGroup(value)"
        Utility-->>Surface: "license, lifecycle, or openframe"
        Surface->>Resolver: "Resolve optional icon name"
        Resolver-->>Surface: "Icon definition"
        Surface-->>Surface: "Render label, description, and group treatment"
    else "Unknown classification"
        Surface-->>Surface: "Render generic fallback"
    end
```

For OpenFrame values, consumers can additionally call `isOpenFrameClassification` to select the OpenFrame-mark treatment. The curated `word` field supplies the one-word text shown beside that mark.

## Data Ownership And Extension Rules

The module intentionally separates data ownership from presentation enrichment:

- To make a classification valid, add it to the database vocabulary and the server-side data model as required.
- To give a valid classification a special label, description, group, or icon, add an entry to `VENDOR_CLASSIFICATION_COPY`.
- Do not treat the TypeScript record as the validation list.
- Do not infer OpenFrame membership from a name prefix; use `isOpenFrameClassification` or the resolved group.
- Preserve the intended display order when adding a curated entry. New entries are inserted into the filter order at their object position.
- Use an OpenFrame `word` only for values in the `openframe` group.
- Choose icon names that the shared icon resolver supports and select a tone consistent with the visual meaning.

This design allows the server to introduce a value without breaking the frontend while making the presentation contract explicit for values that need branded or explanatory treatment.

## Edge Cases And Invariants

| Input or condition | Result |
| --- | --- |
| `null`, `undefined`, or an empty string | Lookup and group functions return `undefined`; OpenFrame detection returns `false` |
| Known key with curated copy | Returns the corresponding immutable-record entry |
| Unknown non-empty server value | Lookup and group functions return `undefined`; consumers may apply generic presentation |
| Known OpenFrame key | Group is `openframe`; OpenFrame detection returns `true`; copy includes `word` and the OpenFrame logo icon |
| Known license or lifecycle key | OpenFrame detection returns `false` |
| Unknown values compared with each other | Sorted with `localeCompare` |
| Known value compared with unknown value | Known value sorts first |

The record is declared `Readonly`, which communicates that consumers should not mutate the shared catalog. The functions perform exact, case-sensitive key lookups; values with different casing are not treated as aliases.

## Maintenance And Testing Guidance

Changes to this module should be reviewed as presentation-contract changes rather than database-schema changes unless the corresponding server vocabulary is changed separately.

Recommended checks include:

- Verify every curated key matches the exact value emitted by the server.
- Verify each group has the expected rendering behavior.
- Verify OpenFrame entries have a one-word `word` and the OpenFrame logo icon.
- Verify unknown values remain supported through the generic fallback path.
- Verify filter ordering when adding or reordering catalog entries.
- Verify nullish and empty inputs do not throw.
- Verify icon names remain resolvable by the shared icon system.

The authoritative implementation and source history are available in the [OpenFrame OSS Library vendor-classification.ts file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/vendor-classification.ts).
