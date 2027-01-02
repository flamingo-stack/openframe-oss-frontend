# Extract Items

The Extract Items module is a small, pure normalization layer in the `@flamingo-stack/openframe-frontend-core` package. It converts several list and single-record API response shapes into the arrays and stable identifiers expected by card loaders and related-content consumers. The implementation is server-safe and does not depend on the chat hooks or their React Query dependency.

The source is maintained in the [OpenFrame OSS Library `extract-items.ts` file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/extract-items.ts). OpenFrame OSS Frontend consumes this library artifact at the version recorded in its dependency graph.

## Purpose And Scope

The module provides three related operations:

- `extractItems` converts supported collection response envelopes into `unknown[]`.
- `extractItemId` obtains the stable identifier used to match a fetched item to a requested record.
- `extractCardItems` adds type-aware handling for card types whose endpoint returns one object instead of a collection.

These functions deliberately perform shape normalization only. They do not fetch data, validate domain-specific fields, mutate inputs, or render cards.

## Architecture Overview

The module sits between endpoint-specific response formats and consumers that need one predictable representation. The library also exposes the normalized helpers to the application-facing code that loads related content and chat card items.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["OpenFrame Frontend Core package"]
    Package --> Extract["Extract Items module"]
    Extract --> Collections["Collection response normalization"]
    Extract --> Identity["Stable item identity extraction"]
    Extract --> Single["Single-record card adaptation"]
    Collections --> Consumers["Card and related-content loaders"]
    Identity --> Consumers
    Single --> Consumers
    Extract --> Trust["Trust Center type constants"]
```

The implementation was hoisted from private chat-hook copies so that related-content code can reuse the same response-shape normalization without importing the chat hooks chunk. The module remains independent of runtime UI state and data-fetching libraries.

## Public API

### `extractItems`

`extractItems(data: unknown): unknown[]` returns the first supported item collection found in the response. It accepts unknown input so callers can safely pass an untyped network result or an unexpected value.

The lookup order is significant:

1. `items`
2. `posts`
3. `campaigns`
4. `faqs`
5. The concatenation of `completed` and `inProgress`
6. `data`
7. The input itself, when the input is already an array
8. An empty array for all other values

The function returns the selected array without transforming its elements. For delivery responses, it creates a new flattened array in completed-then-in-progress order. If only one delivery array exists, the missing side contributes no elements.

```typescript
const posts = extractItems({ posts: [{ id: "post-1" }] });
// [{ id: "post-1" }]

const deliveries = extractItems({
  completed: [{ id: "done-1" }],
  inProgress: [{ id: "active-1" }],
});
// [{ id: "done-1" }, { id: "active-1" }]
```

#### Response Shapes

| Input shape | Result | Intended use |
| --- | --- | --- |
| `{ items: [...] }` | `items` | Generic list endpoints |
| `{ posts: [...] }` | `posts` | Post or article lists |
| `{ campaigns: [...] }` | `campaigns` | Campaign lists |
| `{ faqs: [...] }` | `faqs` | FAQ lists |
| `{ completed: [...], inProgress: [...] }` | Flattened arrays | Delivery endpoints |
| `{ data: [...] }` | `data` | Data-wrapped list endpoints |
| `[...]` | The input array | Bare collection endpoints |
| `null`, primitives, or objects without a supported array | `[]` | Defensive fallback |

Because the function returns `unknown[]`, downstream code must perform any domain-specific narrowing or mapping. This keeps the normalizer generic and prevents it from making assumptions about unrelated endpoint contracts.

### `extractItemId`

`extractItemId(type: string, item: unknown): string | null` returns the identifier used to match an item to a card or requested record.

For `roadmap_item`, `delivery_item`, and `internal_task`, the function first checks `external_id` when it is a string. For all types, it then checks `id`, accepting either a string or a number. Numeric identifiers are converted to strings so callers receive one stable return type. Invalid, missing, or non-object input returns `null`.

```typescript
extractItemId("delivery_item", { external_id: "delivery-42" });
// "delivery-42"

extractItemId("article", { id: 42 });
// "42"

extractItemId("article", { title: "No identifier" });
// null
```

The type-specific precedence preserves ClickUp-backed identity semantics. A roadmap-shaped response may expose the external identifier as `id` after an API-boundary mapping, so both `external_id` and `id` remain valid candidates for those records.

### `extractCardItems`

`extractCardItems(type: string, data: unknown): unknown[]` is the card-loader entry point when the response type may represent either a collection or one record.

For ordinary types, it delegates directly to `extractItems`. For a single-record card type, it instead:

1. Looks up the fixed card identifier for the type.
2. Rejects null, primitive, and array payloads.
3. Copies the response object into a new object.
4. Overwrites `id` with the fixed card identifier.
5. Returns the object in a one-element array.

The current single-record mapping is the Trust Center document type, using `TRUST_CENTER_DOCUMENT_TYPE` and `TRUST_CENTER_CARD_ID` imported from the library's Trust Center types. This prevents a nested `faqs` array in a Trust Center object from being mistaken for the card's item list.

```typescript
const trustCenterCard = extractCardItems(TRUST_CENTER_DOCUMENT_TYPE, {
  title: "Security and Trust",
  faqs: [{ question: "..." }],
});

// [{ title: "Security and Trust", faqs: [...], id: TRUST_CENTER_CARD_ID }]
```

The original payload is not mutated. The spread copy also means the fixed identifier wins if the source object already contains another `id` value.

## Data Flow

```mermaid
flowchart TD
    Request["Card or related-content request"] --> Response["Endpoint response"]
    Response --> CardItems["extractCardItems"]
    CardItems --> SingleCheck{{"Single-record type?"}}
    SingleCheck -->|"Yes"| ObjectCheck{{"Non-array object?"}}
    ObjectCheck -->|"Yes"| FixedId["Copy object and assign fixed card id"]
    ObjectCheck -->|"No"| Empty["Return empty array"]
    SingleCheck -->|"No"| Items["extractItems"]
    Items --> Envelope["Select supported response array"]
    Envelope --> ItemArray["Normalized item array"]
    FixedId --> ItemArray
    ItemArray --> Match["extractItemId for record matching"]
    Match --> CardLoader["Card or related-content loader"]
```

The normal path is intentionally non-throwing. A malformed response becomes an empty result or a missing identifier, allowing the caller to decide whether to display an empty state, retry, or report an endpoint problem.

## Component Interaction

```mermaid
sequenceDiagram
    participant Loader as Card loader
    participant Adapter as Extract Items
    participant Endpoint as Endpoint payload
    participant Matcher as Record matcher
    Loader->>Endpoint: Receive unknown response
    Loader->>Adapter: extractCardItems(type, data)
    Adapter->>Adapter: Check single-record mapping
    alt Collection response
        Adapter->>Adapter: extractItems(data)
    else Single-record response
        Adapter->>Adapter: Copy object and assign fixed id
    end
    Adapter-->>Loader: Return normalized unknown array
    Loader->>Adapter: extractItemId(type, item)
    Adapter-->>Matcher: Return string id or null
    Matcher-->>Loader: Match item to requested record
```

## Processing Rules

### Defensive Input Handling

All three functions accept values that may not have the expected shape:

- Falsy values and primitives do not cause property access errors.
- Arrays are treated as collections by `extractItems` but are rejected for the single-record branch of `extractCardItems`.
- Missing arrays produce an empty result rather than an exception.
- Missing identifiers produce `null` rather than a fabricated key.

### Precedence And Ambiguity

`extractItems` stops at the first matching array according to its documented order. If an object contains multiple supported fields, earlier fields win. Delivery fields are considered together and are flattened only when either `completed` or `inProgress` is an array.

`extractItemId` gives `external_id` precedence only for the three explicitly recognized types. For other types, `id` is the only identifier source.

### Immutability

The normalizer does not modify response objects or their item elements. The delivery branch returns a new outer array, and the single-record branch returns a shallow copy of the payload with a normalized `id`.

## Integration Boundaries

The module has two important boundaries:

- **Upstream:** endpoint responses may use different envelope names or return one record instead of a list.
- **Downstream:** card loaders need an array and a comparable string identifier, but they retain responsibility for domain mapping and presentation.

The only domain-specific dependency inside the module is the Trust Center constants used by `extractCardItems`. The remaining behavior is generic and can support additional endpoint shapes if they are added deliberately to the normalization rules.

## Extension Guidelines

When adding a new response shape:

1. Confirm that the endpoint is consumed by the card or related-content loading path.
2. Add the new envelope case to `extractItems` in a deliberate precedence position.
3. Keep the return type `unknown[]` unless the module is intentionally redesigned around a shared domain type.
4. Add or update tests for valid, empty, malformed, and ambiguous payloads.
5. Preserve the non-throwing behavior for unknown inputs.

When adding a new single-record card type:

1. Add its type-to-fixed-id mapping beside `SINGLE_RECORD_CARD_IDS`.
2. Import the canonical constants from the relevant type module rather than duplicating literal identifiers.
3. Verify that the endpoint returns an object and that a nested collection cannot be mistaken for the card itself.
4. Confirm that the fixed id matches the value expected by `extractItemId` and the consuming loader.

When changing identifier behavior, check the precedence between `external_id` and `id`, especially for ClickUp-backed records. Changing that precedence can make an otherwise valid fetched item appear missing to a caller.

## Operational Characteristics

- **Purity:** The functions are deterministic for the same inputs and have no network, storage, or UI side effects.
- **Runtime safety:** The implementation is server-safe and suitable for shared application and server-facing code paths.
- **Error behavior:** Invalid shapes degrade to `[]` or `null`; no exceptions are intentionally thrown for malformed input.
- **Complexity:** Normalization is linear in the number of elements only when delivery arrays are flattened. Identifier extraction and single-record adaptation are constant-time with respect to the payload's top-level fields.
- **Memory:** Delivery normalization allocates a new outer array; single-record adaptation allocates a shallow object copy. Other recognized arrays are returned as-is.

## Summary

Extract Items provides the common contract between heterogeneous list APIs and record-oriented card consumers. `extractItems` normalizes collection envelopes, `extractItemId` standardizes matching keys, and `extractCardItems` protects single-record card types from being misread as list responses. Together, the functions keep response-shape knowledge in one reusable, dependency-light module.
