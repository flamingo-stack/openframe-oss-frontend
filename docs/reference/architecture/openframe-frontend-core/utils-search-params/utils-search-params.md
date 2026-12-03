# Utils Search Params

The Utils Search Params module is the shared URL-parameter schema engine provided by the `@flamingo-stack/openframe-frontend-core` artifact. It gives server routes, data-access code, and client hooks one consistent grammar for reading, validating, normalizing, and serializing query parameters.

The module is a JSX-free utility layer. In this repository it is consumed at runtime through the pinned OpenFrame frontend core preview package. The implementation source is maintained in the [OpenFrame OSS Library search-params source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/search-params.ts).

## Purpose and Scope

Utils Search Params addresses the parts of URL state that commonly drift between browser and server implementations:

- Integer parsing, truncation, minimum validation, and maximum clamping.
- Consistent treatment of absent, empty, duplicated, and repeated query values.
- Schema-driven coercion into strings, numbers, integers, booleans, arrays, and JSON objects.
- TypeScript inference for parsed parameter objects.
- A single omission policy for empty values and values equal to their defaults.
- Serialization of arrays as repeated keys or as a joined value.
- Shared pagination calculations and page clamping.

The central design principle is that a URL should have one meaning regardless of whether it is read by a client hook, a server route, or a data-access layer.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Client Hook or Server Route"] --> Input["URLSearchParams or Query Record"]
    Input --> Reader["parseSchemaParams"]
    Reader --> Grammar["positiveInt and Scalar Coercion"]
    Reader --> Parsed["Typed Parsed Parameters"]
    Parsed --> Domain["Filters, Pagination, and API Requests"]
    Domain --> Writer["serializeSchemaParams or createSearchParams"]
    Writer --> Omission["shouldIncludeInUrl"]
    Omission --> Query["Canonical Query String"]
    Query --> Link["withQuery"]
```

The module has four cooperating areas:

1. **Integer and pagination primitives** normalize numeric inputs.
2. **Schema types and readers** define a contract and parse incoming values.
3. **Writers and omission rules** produce compact, stable query strings.
4. **Path composition** attaches a serialized query to a route safely.

## Runtime Data Flow

```mermaid
flowchart TD
    Start["Incoming URL"] --> Read["Read First Scalar or All Array Values"]
    Read --> Schema["Apply Parameter Schema"]
    Schema --> Type["Coerce by Declared Type"]
    Type --> Default["Use Declared Default or Absent Value"]
    Default --> State["Application State"]
    State --> Change["User Changes Filters or Pagination"]
    Change --> Include["Apply Omission Rule"]
    Include --> Encode["Encode Scalars, Arrays, and Objects"]
    Encode --> Result["Updated Query String"]
```

This round trip is intentionally asymmetric in one useful way: parsing is permissive about supported input representations, while serialization is deterministic. For example, an array can be read from repeated keys or one comma-separated value, but writing uses repeated keys unless an explicit separator is configured.

## Core Types

### `JSType`

`JSType` is the supported schema vocabulary:

- `string`
- `number`
- `int`
- `boolean`
- `array`
- `object`

The vocabulary maps to runtime output types through `OutputTypeForJSType`.

### `BaseParamConfig`

`BaseParamConfig` describes a parameter with:

- `type`: the declared `JSType`.
- `default`: the value used when a scalar is absent or cannot be coerced.
- `required`: metadata for callers that need to mark a parameter as required.

The parser itself does not throw for a missing `required` parameter. A missing value resolves through the configured default or absent-value policy, so required-field enforcement remains the responsibility of the calling layer.

### `IntParamConfig`

`IntParamConfig` extends the base configuration for `int` values with:

- `min`: the smallest accepted parsed value.
- `max`: the largest returned parsed value.

The same integer grammar is used by `positiveInt` and schema parsing, preventing client and server implementations from disagreeing about values such as decimal strings, hexadecimal strings, or malformed text.

### `ParamSchema` and `InferParsedParams`

A `ParamSchema` maps parameter names to configurations. `InferParsedParams` derives the parsed object shape from that schema:

- Array parameters are always represented as `string[]`.
- Parameters with declared defaults are inferred as the default's type.
- Scalar parameters without defaults include the selected absent value, `undefined` by default or `null` when requested.

This preserves a typed contract while retaining the runtime distinction between an unset filter and a meaningful value.

### Input Types

`ParamInput` accepts:

- A native `URLSearchParams` instance.
- A record whose values are strings, string arrays, or `undefined`.
- `null` or `undefined`.

This supports browser APIs, framework-provided server `searchParams`, and plain test fixtures without requiring adapters at every call site.

## Integer Grammar and Pagination

### `positiveInt`

`positiveInt` is the canonical integer parser. Its behavior is:

1. `null`, `undefined`, and the empty string return the fallback.
2. Other values are converted with `Number` and normalized with `Math.trunc`.
3. Non-finite values and values below `min` return the fallback.
4. Parsed values are capped at `max` when a maximum is supplied.
5. Numeric fallbacks are capped as well; non-numeric sentinels such as `undefined` and `null` are returned unchanged.

Consequently, values such as `12.9` become `12`, `0x10` becomes `16`, and `12abc` is rejected rather than partially parsed.

```typescript
const page = positiveInt(rawPage, 1, { min: 1, max: 10_000 })
const pageSize = positiveInt(rawPageSize, 25, { min: 1, max: 100 })
```

The shared `PAGE_PARAM_LIMITS` constant establishes ceilings of `10,000` for pages and `100` for page sizes.

### `pageCount`

`pageCount(total, pageSize)` returns the number of pages using a ceiling division. It always returns at least `1`, including for an empty result set. Invalid totals, invalid page sizes, and non-positive page sizes also resolve to `1`.

### `clampPageToTotal`

`clampPageToTotal(page, totalPages)` constrains a requested page to the range `1..totalPages`. A non-positive or otherwise too-small total-page value is treated as one page through the lower bound.

```mermaid
flowchart TD
    Rows["Total Rows"] --> Count["pageCount"]
    Size["Page Size"] --> Count
    Count --> Total["At Least One Total Page"]
    Requested["Requested Page"] --> Clamp["clampPageToTotal"]
    Total --> Clamp
    Clamp --> Safe["Page in 1..Total Pages"]
```

## Reading Query Parameters

### `firstParamValue`

`firstParamValue` implements the scalar duplicate-key rule. For `?a=1&a=2`, the value is `1`.

- With `URLSearchParams`, it calls `get`.
- With a record, it takes the first item when the value is an array.
- Missing input or missing keys produce `undefined`.

This rule makes scalar parsing deterministic even when a caller supplies duplicate keys.

### Array Collection

Array schema entries use all available values:

- Repeated query keys are collected, such as `tag=a&tag=b`.
- A single comma-containing value is split, such as `tag=a,b`.
- Empty values are removed.
- An absent array resolves to its declared default or `[]`.

The comma interpretation applies only when there is one raw value containing a comma. Multiple repeated values are preserved as individual entries.

### `parseSchemaParams`

`parseSchemaParams` is the primary reader. For each schema entry it:

1. Selects scalar or array collection behavior.
2. Coerces the raw value according to the declared type.
3. Uses a declared default when coercion produces no value.
4. Uses `undefined` for an undeclared scalar by default.
5. Uses `null` instead when called with `{ absent: 'null' }`.
6. Always uses an array for array parameters, never the scalar absent value.

Supported coercion behavior is:

| Declared type | Runtime behavior |
| --- | --- |
| `string` | Preserves the first non-empty raw value. |
| `number` | Uses `Number`; non-finite results become absent. |
| `int` | Uses `positiveInt` with the parameter's bounds and fallback. |
| `boolean` | `true` and `1` become `true`; all other present values become `false`. |
| `array` | Collects repeated or comma-separated strings. |
| `object` | Parses JSON; invalid JSON becomes absent. |

```typescript
const schema = {
  page: { type: 'int', default: 1, min: 1, max: 10_000 },
  pageSize: { type: 'int', default: 25, min: 1, max: 100 },
  search: { type: 'string' },
  archived: { type: 'boolean', default: false },
  tags: { type: 'array' },
} as const

const params = parseSchemaParams(schema, request.url.searchParams)
```

An absent or empty scalar with a default uses that default. An absent or empty scalar without a default uses the selected absent value. An invalid scalar follows the same fallback path because coercion returns `undefined`.

## Writing and URL Canonicalization

### `shouldIncludeInUrl`

`shouldIncludeInUrl` owns the omission rule. It rejects:

- `null` and `undefined`.
- Empty strings.
- Empty arrays.
- Values equal to a declared `default`.
- Values equal to a legacy flattened `defaultValue`.

Everything else is retained. This keeps URLs compact and ensures defaults do not create multiple equivalent URLs.

The function accepts either a schema configuration or a legacy flattened configuration. That compatibility allows existing callers to migrate without duplicating omission logic.

### `createSearchParams`

`createSearchParams` converts a record into `URLSearchParams`:

- Scalars are stringified.
- Objects are JSON-stringified.
- Arrays repeat the key by default.
- Arrays can instead be joined with `arrayJoin`.
- Nullish and empty array elements are removed.
- An array that becomes empty is omitted entirely.

For example, an array may be encoded in either form depending on the caller's API contract:

```text
Repeated keys: tags=remote&tags=offline
Joined value:  tags=remote;offline
```

The joined form is useful for APIs whose list grammar requires a separator, while repeated keys are the default URL representation.

### `serializeSchemaParams`

`serializeSchemaParams` combines schema-aware omission with generic encoding:

1. It evaluates every supplied value with `shouldIncludeInUrl` and its schema entry.
2. It removes nullish, empty, and default-valued entries.
3. It delegates encoding to `createSearchParams`.
4. It returns the final query string without a leading question mark.

This is the preferred writer when a schema is available because it preserves the same default semantics used by the reader.

### `withQuery`

`withQuery(path, queryString)` appends `?queryString` only when the query is non-empty. Empty, `null`, and `undefined` query strings return the original path unchanged.

```mermaid
flowchart LR
    Values["Parameter Values"] --> SchemaWrite["serializeSchemaParams"]
    SchemaWrite --> Filter["Drop Empty and Default Values"]
    Filter --> Encode["createSearchParams"]
    Encode --> Query["Query String Without Question Mark"]
    Path["Path"] --> Join["withQuery"]
    Query --> Join
    Join --> Url["Canonical URL"]
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Route as Client or Server Caller
    participant Reader as parseSchemaParams
    participant Int as positiveInt
    participant State as Application State
    participant Writer as serializeSchemaParams
    participant Encoder as createSearchParams
    Route->>Reader: Supply schema and URL input
    Reader->>Int: Normalize integer fields
    Int-->>Reader: Parsed integer or fallback
    Reader-->>State: Return typed parameter object
    State->>Writer: Supply updated values
    Writer->>Encoder: Encode retained values
    Encoder-->>Writer: URLSearchParams text
    Writer-->>Route: Return canonical query string
```

## Operational Invariants

The module establishes several invariants that downstream features can rely on:

- **One integer grammar:** integer parsing never falls back to an independently implemented `parseInt` variant.
- **One scalar duplicate rule:** scalar keys read their first value.
- **One array rule:** arrays accept repeated keys and a single comma-separated value.
- **One absence model:** callers choose `undefined` or explicit `null` for undeclared scalar absence.
- **One omission rule:** empty and default values are not emitted.
- **One pagination floor:** invalid or empty pagination totals still describe one page.
- **One serializer boundary:** schema-aware filtering occurs before generic query encoding.

These invariants reduce cache-key variation, prevent client/server disagreement, and make links reproducible from application state.

## Edge Cases and Maintenance Guidance

### Empty and Invalid Values

An empty scalar does not become an empty string in parsed state. It follows the default or absent-value path. Invalid numbers, malformed JSON, and invalid integers follow the same fallback behavior.

Boolean parsing is deliberately narrow: only `true` and `1` are truthy. Any other present string, including `false`, resolves to `false`; callers that need to distinguish invalid boolean text must validate before invoking the schema parser.

### Defaults and URL Stability

Defaults are applied during parsing but omitted during serialization. This means a URL without `page=1` still parses to page one, and serializing that state does not add `page=1` unnecessarily.

### Array Defaults

Array parameters use the declared default or an empty array. They do not use the scalar absent policy. When serializing, empty arrays and arrays containing only empty elements are omitted.

### Compatibility with Legacy Callers

`shouldIncludeInUrl` recognizes both schema defaults and legacy `defaultValue` fields. New code should prefer `ParamSchema` entries and `serializeSchemaParams`, while migration code can continue to use flattened configurations until callers are converted.

### Testing Considerations

Tests should cover both accepted input forms and canonical output:

- Missing, empty, malformed, fractional, and hexadecimal integer values.
- Values below `min` and above `max`.
- Duplicate scalar keys and repeated array keys.
- Comma-separated arrays and empty array elements.
- `undefined` versus `null` absent-value mode.
- JSON objects with valid and invalid JSON.
- Default-valued values being omitted.
- Repeated-key and joined-array serialization.
- Invalid pagination totals and page clamping.

## Relationship to the Frontend

Utils Search Params belongs to the shared `@flamingo-stack/openframe-frontend-core` library rather than app-specific UI code. The OpenFrame OSS Frontend consumes that library at the pinned preview version recorded for this repository. Because the utility is JSX-free and shared across execution environments, the same implementation can support browser hooks, server route handlers, and data-access code.

The module should remain focused on query-contract behavior. UI concerns, API-specific field validation, and authorization checks belong in the calling feature layer; they should consume the normalized result rather than reimplementing URL parsing.

## Summary

Utils Search Params is the canonical boundary between URL text and typed application state. Its schema reader, integer grammar, omission policy, serializer, and pagination helpers work together to make query parameters predictable across clients and servers. When adding a new URL-backed filter or pagination field, define its schema once, parse it with `parseSchemaParams`, and serialize it with `serializeSchemaParams` instead of introducing a feature-specific parser.