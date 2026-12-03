# Utils Extract Items

The Utils Extract Items module provides pure, server-safe normalizers for list-API responses used by OpenFrame frontend applications. It converts several endpoint-specific response shapes into a common item array, extracts stable record identifiers, and adapts single-record card endpoints so that downstream loaders can use the same matching flow as list endpoints.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The dependency is pinned to the package preview URL recorded for this application: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Scope

Utils Extract Items contains three exported functions and one internal mapping:

- `extractItems` normalizes supported collection response shapes.
- `extractItemId` reads a stable string identifier from a fetched item.
- `extractCardItems` applies type-aware normalization, including the special single-record Trust Center case.
- `SINGLE_RECORD_CARD_IDS` maps single-record card types to their fixed card identifiers.

The source implementation is maintained in the [OpenFrame OSS Library extract-items source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/extract-items.ts).

## Architectural Role

The module sits at the boundary between heterogeneous API payloads and consumers that render or match related content cards. It deliberately has no React, query-library, browser, or network dependency. This makes it safe to reuse in server-side rendering, loaders, tests, and application code without pulling the chat hooks chunk into the bundle.

```mermaid
flowchart LR
    ApiPayloads["Endpoint Response Payloads"] --> CardNormalizer["extractCardItems"]
    CardNormalizer --> CollectionNormalizer["extractItems"]
    CardNormalizer --> SingleRecordAdapter["Single-Record Adapter"]
    CollectionNormalizer --> ItemArray["Normalized Item Array"]
    SingleRecordAdapter --> ItemArray
    ItemArray --> IdentifierReader["extractItemId"]
    IdentifierReader --> CardMatcher["Card Loader Matching"]
```

The implementation was hoisted from private copies in chat-card loading code so that related-content code can share one normalization implementation without importing the chat hooks package or its React Query dependency. The library also exposes the same behavior for the hub's entity-list API utilities.

## Response Normalization

### Collection Response Shapes

`extractItems` accepts `unknown` and returns `unknown[]`. It checks payloads in a fixed order:

1. `items`
2. `posts`
3. `campaigns`
4. `faqs`
5. `completed` and `inProgress`, flattened into one array
6. `data`
7. The payload itself, when it is already an array
8. An empty array for unsupported, null, primitive, or otherwise unrecognized values

The order is significant. If an object contains more than one recognized property, the first matching property wins. The function does not validate the shape of individual elements; it preserves them as unknown values for later type-specific handling.

```mermaid
flowchart TD
    Start["Receive Unknown Payload"] --> IsObject{"Object or Array?"}
    IsObject -->|"No"| Empty["Return Empty Array"]
    IsObject -->|"Yes"| Items["Read items"]
    Items -->|"Missing"| Posts["Read posts"]
    Posts -->|"Missing"| Campaigns["Read campaigns"]
    Campaigns -->|"Missing"| Faqs["Read faqs"]
    Faqs -->|"Missing"| Delivery["Flatten completed and inProgress"]
    Delivery -->|"Missing"| Data["Read data"]
    Data -->|"Missing"| ArrayPayload["Use Payload When It Is an Array"]
    ArrayPayload -->|"Missing"| Empty
    Items -->|"Found"| Result["Return Normalized Items"]
    Posts -->|"Found"| Result
    Campaigns -->|"Found"| Result
    Faqs -->|"Found"| Result
    Delivery -->|"Found"| Result
    Data -->|"Found"| Result
    ArrayPayload -->|"Found"| Result
```

The delivery response is the only shape that combines multiple properties. Missing or non-array `completed` and `inProgress` values are treated as empty arrays, so a partial delivery response still normalizes safely.

### Single-Record Responses

Some card types are backed by an endpoint that returns one object rather than a collection. The Trust Center document is currently represented by the internal `SINGLE_RECORD_CARD_IDS` mapping. Its fixed identifier comes from the Trust Center type definitions:

- Type: `TRUST_CENTER_DOCUMENT_TYPE`
- Card identifier: `TRUST_CENTER_CARD_ID`

For this type, `extractCardItems` rejects null, primitive, and array payloads, then returns a one-element array containing the original object with its `id` overwritten by the fixed card identifier. This prevents a nested property such as `faqs` from being mistaken for the card collection.

For every other type, `extractCardItems` delegates directly to `extractItems`.

```mermaid
flowchart TD
    CardInput["Type and Payload"] --> KnownType{"Single-Record Type?"}
    KnownType -->|"No"| ListPath["Call extractItems"]
    KnownType -->|"Yes"| ValidObject{"Non-Array Object?"}
    ValidObject -->|"No"| NoCard["Return Empty Array"]
    ValidObject -->|"Yes"| AddFixedId["Copy Object and Set Fixed Card ID"]
    ListPath --> Normalized["Normalized Card Items"]
    AddFixedId --> Normalized
    NoCard --> Normalized
```

## Identifier Extraction

`extractItemId(type, item)` returns `string | null`. It first requires an object-like item. Non-objects, null values, and objects without a usable identifier return `null`.

For `roadmap_item`, `delivery_item`, and `internal_task`, the function first checks `external_id` when it is a string. This supports ClickUp-backed records whose external identifier is the stable key used for matching.

The general fallback then checks `id`:

- String IDs are returned unchanged.
- Numeric IDs are converted to strings.
- Missing, null, or unsupported ID values return `null`.

The roadmap path also supports API-boundary mapping where `external_id` has already been renamed to `id`. The result is therefore tolerant of both representations without requiring callers to know which endpoint produced the item.

```mermaid
flowchart TD
    IdentifierInput["Type and Item"] --> ObjectCheck{"Object?"}
    ObjectCheck -->|"No"| NullResult["Return null"]
    ObjectCheck -->|"Yes"| SpecialType{"Roadmap, Delivery, or Internal Task?"}
    SpecialType -->|"Yes"| ExternalId["Check external_id"]
    ExternalId -->|"String"| StableId["Return external_id"]
    ExternalId -->|"Other"| IdField["Check id"]
    SpecialType -->|"No"| IdField
    IdField -->|"String"| StableId
    IdField -->|"Number"| StringId["Convert Number to String"]
    IdField -->|"Other"| NullResult
```

## End-To-End Matching Flow

A typical consumer fetches a payload for a card type, passes it through `extractCardItems`, and then uses `extractItemId` to find the item corresponding to the card's known record identifier. The consumer can therefore treat list and single-record endpoints uniformly.

```mermaid
sequenceDiagram
    participant Loader as Card Loader
    participant Normalizer as Utils Extract Items
    participant Endpoint as API Endpoint
    Loader->>Endpoint: Fetch record payload
    Endpoint-->>Loader: Return endpoint-specific shape
    Loader->>Normalizer: extractCardItems(type, payload)
    Normalizer->>Normalizer: Select list or single-record path
    Normalizer-->>Loader: Return normalized item array
    Loader->>Normalizer: extractItemId(type, item)
    Normalizer-->>Loader: Return stable ID or null
    Loader->>Loader: Match ID to card record
```

## API Reference

### `extractItems`

```typescript
function extractItems(data: unknown): unknown[]
```

Use this function when the endpoint returns a collection or a known collection wrapper. It never throws for malformed input and returns an empty array when no supported collection is found.

### `extractItemId`

```typescript
function extractItemId(type: string, item: unknown): string | null
```

Use this function to obtain the identifier used to match an item back to a card or record. Pass the record type because ClickUp-backed types have an `external_id`-first lookup rule.

### `extractCardItems`

```typescript
function extractCardItems(type: string, data: unknown): unknown[]
```

Use this function as the preferred entry point when the response belongs to a card loader. It preserves ordinary collection behavior while adding the type-aware single-record adaptation.

## Design Constraints And Edge Cases

- **Defensive input handling:** All public functions accept unknown runtime values and avoid throwing for null, primitive, malformed, or unsupported payloads.
- **Stable matching:** Identifier extraction supports both string and numeric `id` values and the external identifiers used by ClickUp-backed records.
- **No accidental nested-array selection:** Single-record card types bypass generic collection extraction, preventing unrelated nested arrays from being interpreted as card items.
- **No mutation of input objects:** The single-record path creates a shallow copy before assigning the fixed identifier.
- **Shallow normalization:** The module selects and combines top-level properties but does not validate, clone, or transform individual records.
- **Shared implementation:** Consumers should use these functions rather than maintaining endpoint-specific copies, preserving consistent behavior across chat and related-content flows.

## Testing And Maintenance Guidance

Tests should cover each supported collection property, precedence when multiple properties are present, delivery flattening, direct arrays, invalid input, and identifier conversion. The Trust Center path should additionally verify that an object payload becomes exactly one item with the fixed card ID and that an array payload is rejected for the single-record type.

When adding a new endpoint response shape, update `extractItems` only when the shape is a reusable top-level collection convention. When adding a single-record card type, extend the internal fixed-ID mapping and keep its adaptation in `extractCardItems`; do not make generic collection extraction aware of nested endpoint details.

## Dependency Summary

Utils Extract Items depends on Trust Center type constants from the same OpenFrame Frontend Core library. It is consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The frontend application also uses NATS-related functionality, but that dependency is outside this module's normalization boundary and is not required to execute these pure utilities.
