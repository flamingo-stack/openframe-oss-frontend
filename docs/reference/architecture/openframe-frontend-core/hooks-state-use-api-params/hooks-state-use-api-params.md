# Hooks State Use Api Params

The Hooks State Use Api Params module provides typed URL state management for REST API filters, pagination, sorting, and other request parameters. It is implemented in the OpenFrame Frontend Core library and consumed by applications such as OpenFrame OSS Frontend.

The hook uses a manually declared parameter schema to parse values from the browser query string, coerce them to application types, omit canonical defaults when writing, and expose URL parameters for `fetch` or Axios requests. It provides the URL as the source of truth while also tracking the latest uncommitted user intent during router transitions.

## Module Location and Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Library source:** [use-api-params.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/use-api-params.ts)
- **Application role:** Shared client-side hook for REST-oriented URL state
- **Related implementation areas:** search-parameter schema parsing, URL serialization, flattened parameter metadata, and the navigation adapter

The OpenFrame OSS Frontend consumes this library artifact at the pinned package preview version recorded by the repository ecosystem metadata.

## Purpose and Responsibilities

Hooks State Use Api Params is designed for pages where API request state should be addressable, shareable, and navigable through the URL. Its responsibilities are:

1. Read the current query string through the navigation adapter.
2. Parse each declared key according to its schema type.
3. Apply schema defaults, requiredness, and URL inclusion rules consistently.
4. Expose strictly typed values to React consumers.
5. Serialize updates back into the query string without disturbing unrelated keys.
6. Support atomic multi-parameter updates and filter-driven reset keys.
7. Preserve stable object, array, and callback references when values have not changed.
8. Track writes that have been requested but have not yet appeared in a committed URL.

The module does not define a REST endpoint or perform a network request itself. It prepares state and serialized parameters for the caller to use with an API client.

## Architectural Position

The hook sits between React components and the browser navigation layer. Search-parameter utilities own parsing and serialization rules, while the hook owns lifecycle behavior, type inference, batching, prefixing, and navigation history.

```mermaid
flowchart LR
    Component["React component"] --> Hook["useApiParams hook"]
    Hook --> Schema["Manual parameter schema"]
    Hook --> Parser["Schema parser and URL serializer"]
    Hook --> Navigation["Navigation adapter"]
    Navigation --> Browser["Browser query string"]
    Hook --> Request["REST request construction"]
    Request --> Api["REST API"]
```

### Dependency Boundaries

The module relies on the following conceptual collaborators:

| Collaborator | Responsibility | Relationship to Hooks State Use Api Params |
| --- | --- | --- |
| Navigation adapter | Supplies the current search parameters and router methods | Reads the committed URL and performs `push` or `replace` navigation |
| Search-parameter utilities | Parse schema values, serialize values, and decide whether a value belongs in the URL | Centralizes coercion, encoding, defaults, and omission behavior |
| Flattened parameter metadata | Represents schema properties in the metadata shape expected by URL inclusion checks | Connects manually declared REST parameters to shared URL rules |
| React state and memoization | Coordinates stable values and callbacks across renders | Prevents unnecessary effects, recomputation, and consumer churn |
| REST client or request code | Sends the resulting parameters to a server | Consumes `urlSearchParams` or the typed `params` object; it is outside this module |

## Core Public Types

### `UseApiParamsOptions`

Configures parsing, URL naming, reset behavior, and diagnostics.

| Option | Type | Behavior |
| --- | --- | --- |
| `debug` | `boolean` | Logs parsed values, URL writes, and resets when enabled |
| `absent` | `'undefined' \| 'null'` | Controls how absent scalar values without defaults are represented |
| `prefix` | `string` | Prefixes URL keys while preserving schema names in returned objects and setters |
| `resetKeys` | `readonly string[]` | Lists pager or related keys that should be cleared when an owned parameter changes |
| `resetHistory` | `'push' \| 'replace'` | Chooses the default history behavior when a reset key is cleared |

### `ApiParamsWriteOptions`

Controls history behavior for one write. `replace` is the default, which avoids adding a history entry for every filter change. `push` is useful for page moves or changes that should be recoverable with the Back button.

### `ParamValue`

Represents values accepted by the generic URL writer. It includes strings, numbers, booleans, arrays, objects, `null`, and `undefined`. Schema-specific setters narrow this broad union to the input type for the selected key.

### `InferParamsFromSchema`

Maps each schema entry to its output type. For example, a `number` schema entry is read as a number, an `array` entry as a string array, and an `object` entry as a record.

### `InferInputParamsFromSchema`

Maps schema entries to their write type. Inputs are intentionally more permissive than outputs: scalar values can be cleared with `null` or `undefined`, and array entries can contain nullable values that are filtered by the serialization layer.

## Hook Return Contract

`useApiParams` returns the following values and operations:

| Member | Purpose |
| --- | --- |
| `params` | Typed values parsed from the committed URL |
| `pendingParams` | Typed values representing the latest write issued by this hook while navigation is still pending; falls back to `params` when nothing is pending |
| `urlSearchParams` | A `URLSearchParams` object suitable for `fetch`, Axios adapters, or request builders |
| `setParam` | Updates one schema key with a type-safe key and value |
| `setParams` | Updates multiple schema keys in one navigation |
| `clearParams` | Removes selected schema keys |
| `resetParams` | Removes all managed parameters, or all query parameters for an unprefixed hook |

The URL remains authoritative. `pendingParams` is an intent view, not a second source of truth. This distinction is important when a component makes a second decision before the router has committed the first navigation.

## Parameter Schema Model

The schema is supplied by the consumer. A typical REST list page may declare search text, a page number, and repeated tags.

```typescript
const { params, urlSearchParams, setParam, setParams } = useApiParams({
  search: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  tags: { type: 'array', default: [] },
});

fetch(`/api/items?${urlSearchParams.toString()}`);
```

The schema determines all of the following:

- How a raw query value is coerced.
- Which default is returned when a key is absent.
- Whether a value is scalar, repeated, or JSON-encoded.
- Which values are omitted from canonical URLs.
- Which TypeScript values consumers read and write.

The hook converts the schema into flattened metadata with the schema key, type, default value, requiredness, and array status. This lets the shared URL inclusion logic apply the same omission rules when reading request parameters and writing them.

## Read Path

The read path starts with the committed search string. The hook deliberately uses the string representation rather than the `ReadonlyURLSearchParams` object identity because navigation adapters may return a new object on every render.

```mermaid
flowchart TD
    Url["Committed browser URL"] --> SearchString["Canonical search string"]
    SearchString --> SchemaParser["parseSchemaParams"]
    SchemaParser --> Coerce["Coerce and apply schema defaults"]
    Coerce --> StableArrays["Reuse unchanged array references"]
    StableArrays --> Params["Typed params"]
    Params --> RequestParams["urlSearchParams"]
```

### Read Semantics

1. The navigation adapter supplies the current query string.
2. The schema is stabilized by serialized content, so an inline object literal does not invalidate all consumers on every parent render.
3. The parser applies the configured absent-value policy.
4. Prefixes are translated from URL names back to schema names before the result is exposed.
5. Array references are reused when their shallow contents are unchanged.
6. The resulting object is memoized as the committed `params` snapshot.

The same parser is used when deriving `pendingParams`. This prevents a pending value from being coerced differently from its eventual committed value.

## Write Path

Writes are normalized through one URL update path so `setParam`, `setParams`, and `clearParams` share behavior.

```mermaid
sequenceDiagram
    participant User as React component
    participant Hook as useApiParams
    participant Queue as Pending write queue
    participant Router as Navigation adapter
    participant URL as Committed URL
    User->>Hook: setParam, setParams, or clearParams
    Hook->>Hook: Apply schema inclusion and omission rules
    Hook->>Queue: Append serialized target URL
    Hook->>Router: push or replace target URL
    Router-->>URL: Commit navigation
    URL-->>Hook: New search string
    Hook->>Queue: Drain committed entries
    Hook-->>User: Update params and pendingParams
```

### Update Merge Rules

The writer preserves query parameters that are not managed by this hook. It then:

1. Uses the most recently issued write as its base when multiple writes occur before a router commit.
2. Removes explicitly cleared keys.
3. Removes keys being updated.
4. Adds new scalar values and repeated array values.
5. Applies reset-key behavior when an owned value changes.
6. Skips a no-op when the resulting query string equals the current write base.
7. Uses `replace` by default or `push` when requested.

Using the latest issued write as the base prevents a rapid sequence of updates from losing the first update when the router has not committed it yet.

## URL Encoding and Omission

Serialization is delegated to the shared search-parameter utilities. The module does not duplicate encoding rules in each setter.

The effective rules are:

- `null` and `undefined` are omitted.
- Empty values are omitted when the schema inclusion policy says they should not be represented.
- Values equal to their schema defaults are omitted when appropriate, producing canonical URLs.
- Arrays are emitted as repeated query keys.
- Objects are serialized according to the shared object encoding rule.
- Scalar values are converted to URL strings.

For example, the logical value below can be represented as repeated keys:

```text
search=laptop&page=2&tags=electronics&tags=sale
```

The returned `params` object remains typed and structured:

```json
{
  "search": "laptop",
  "page": 2,
  "tags": ["electronics", "sale"]
}
```

## Prefixing Multiple State Domains

A prefix lets multiple independent instances share one query string without colliding. The hook uses schema names for its public API and prefixed names only in the URL.

```mermaid
flowchart LR
    SchemaA["search"] --> UrlA["cveSearch"]
    SchemaB["search"] --> UrlB["softwareSearch"]
    UrlA --> Query["One shared query string"]
    UrlB --> Query
```

With `prefix: 'cve'`, the schema key `search` is written as `cveSearch`. The returned object still exposes `params.search`, and callers still invoke `setParam('search', value)`.

A prefixed `resetParams` clears only that hook's managed keys. An unprefixed `resetParams` replaces the current path without a query string, thereby resetting the whole URL query state.

## Reset Keys and Pagination Safety

Filter changes commonly invalidate a cursor or page number. `resetKeys` makes the filter update and pager reset one navigation rather than two separate navigations.

```typescript
const state = useApiParams(
  {
    search: { type: 'string', default: '' },
    page: { type: 'number', default: 1 },
  },
  {
    resetKeys: ['page'],
    resetHistory: 'replace',
  },
);
```

When an owned parameter changes, the hook checks whether a reset key is present. If so, it removes that key from the same final URL. The reset write uses `resetHistory` unless the individual operation supplies an explicit history option.

This prevents a request from observing a new filter together with an obsolete page or cursor and keeps the navigation model atomic.

## Pending Intent and Navigation Ordering

A router write may not commit synchronously. During that interval, the browser URL can still describe the previous state. The hook maintains a queue of serialized writes and exposes the last queued write as `pendingParams`.

```mermaid
stateDiagram-v2
    [*] --> Committed
    Committed --> Pending: Issue navigation write
    Pending --> Pending: Issue another write
    Pending --> Committed: Matching URL commits
    Pending --> Committed: Foreign navigation invalidates queue
    Committed --> Committed: No-op write
```

The queue behavior is deliberately conservative:

- A no-op write is not queued because an identical navigation may produce no commit.
- When a committed URL matches a queued entry, that entry and earlier entries are drained.
- Later queued entries remain available for subsequent commits.
- A commit matching no queued entry is treated as a foreign navigation, such as Back, Forward, or another writer changing the URL; the queue is cleared.

This allows adapters and UI logic to compare current server data with the user's latest intent rather than with a stale committed URL.

## Reference Stability

Reference stability is a first-class feature of the module. It protects consumers that use `params`, array fields, or setter functions in `useMemo` and `useEffect` dependency lists.

The implementation stabilizes:

- The schema by serialized content.
- Parsed results by the canonical search string.
- Array fields by shallow element equality.
- Setter callbacks by value-stable dependencies.
- Pending values by the queued serialized URL.

The hook uses React's state-adjustment pattern during render for committed caches. This ensures a discarded concurrent render cannot publish an object or array reference that no committed consumer observed.

## Debugging and Diagnostics

Set `debug: true` to log:

- Parsed parameter values.
- URL updates and their chosen history behavior.
- Full resets.

Unknown keys passed to `setParam` or `setParams` produce a warning and are ignored. Unknown keys do not get copied into the hook's managed portion of the URL, which prevents accidental duplication of external query parameters.

## Usage Guidance

### Use `params` for Committed State

Use `params` when rendering data that corresponds to the URL currently recognized by the router. It is the stable, committed snapshot.

### Use `pendingParams` for Latest User Intent

Use `pendingParams` when an adapter must reconcile rapid user actions or compare an in-flight request against the most recent requested filters.

### Use `urlSearchParams` for Requests

Use `urlSearchParams` when the request should follow the hook's canonical serialization rules. This avoids reconstructing arrays, defaults, and object values manually.

### Prefer Batched Writes

Use `setParams` when several values change together. It creates one merged URL and one navigation rather than temporarily exposing intermediate combinations.

### Choose History Deliberately

Use `replace` for filter, search, and sort changes that should not fill the browser history. Use `push` for page changes or user actions that should be revisited with Back.

## Behavioral Guarantees

Hooks State Use Api Params provides these guarantees to callers:

- Schema-defined values are parsed consistently for committed and pending state.
- Defaults are not unnecessarily materialized in canonical URLs.
- Unmanaged query parameters survive managed updates.
- Array parameters round-trip as repeated URL keys.
- A prefixed instance does not reset another prefixed instance's state.
- Filter changes can clear pagination state atomically.
- Setter callbacks do not churn when URL and schema content are unchanged.
- Rapid writes are based on the latest issued intent rather than only the last committed URL.
- Foreign navigations invalidate stale pending intent.

## Testing Considerations

Tests for consumers of this module should cover:

1. Parsing absent scalar, array, boolean, number, integer, and object values.
2. Applying defaults and the selected absent-value policy.
3. Omitting empty and default values from serialized output.
4. Repeated array keys and nullable array inputs.
5. Preservation of unrelated query parameters.
6. Prefix translation between schema keys and URL keys.
7. Atomic reset-key behavior for filters and pagination.
8. `push` versus `replace` history selection.
9. No-op writes that should not create pending queue entries.
10. Multiple writes issued before navigation commits.
11. Back, Forward, or foreign navigation while writes are pending.
12. Reference stability for unchanged arrays, params, and callbacks.

## Summary

Hooks State Use Api Params is the REST-oriented URL state boundary for OpenFrame Frontend Core. A manual schema defines the type contract, shared search-parameter utilities define serialization, and the hook coordinates React stability with browser navigation. The result is a typed and canonical query-string state model that supports shareable pages, predictable API requests, safe pagination resets, and reliable behavior during asynchronous router transitions.
