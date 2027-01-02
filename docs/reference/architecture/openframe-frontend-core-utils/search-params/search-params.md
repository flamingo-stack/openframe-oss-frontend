# Search Params

The Search Params module is the shared URL-parameter schema engine used by OpenFrame frontend applications. It provides one grammar for parsing integers, one contract for reading typed values, one omission policy for writing URLs, and common pagination helpers. The implementation is supplied by the OpenFrame OSS Library and consumed through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

Source: [Search Params implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/search-params.ts)

## Purpose And Scope

Search Params coordinates the boundary between URL strings and typed application state. It supports both browser and server environments, allowing route handlers, data-access layers, client hooks, list views, and pagination controls to interpret the same query string consistently.

Its responsibilities are:

- Define a schema vocabulary for strings, numbers, integers, booleans, arrays, and JSON objects.
- Parse `URLSearchParams` and record-like server inputs into typed values.
- Apply defaults, absent-value policies, integer floors, and integer ceilings.
- Serialize state back to a compact query string.
- Omit empty values and values equal to their declared defaults.
- Preserve unrelated query parameters while generating links for a requested page.
- Provide shared page-count and page-clamping behavior.

It deliberately does not perform navigation, fetch data, render controls, or validate domain-specific filter semantics. Consumers supply the schema and decide how parsed values drive application behavior.

## Position In The Frontend

The module is a leaf utility in the `openframe-frontend-core` package. The frontend repository consumes that package at the pinned package-preview version recorded in the repository ecosystem metadata. Because the utility is JSX-free, it can be shared by browser code and server-side route or data-access code without introducing a rendering dependency.

```mermaid
flowchart LR
    Browser["Browser URL"] --> Reader["Search Params Reader"]
    Server["Server Request"] --> Reader
    Schema["Parameter Schema"] --> Reader
    Reader --> State["Typed Application State"]
    State --> Writer["Search Params Writer"]
    Writer --> Links["Canonical URLs and Pager Links"]
    Links --> Browser
    Core["OpenFrame Frontend Core"] --> Reader
    Core --> Writer
```

The implementation is defined in the OpenFrame OSS Library rather than in this repository. This repository's apps use the exported utility as part of the library artifact consumed by the frontend.

## Architecture Overview

The module has four logical layers:

1. **Integer Grammar** — `positiveInt`, `pageCount`, and `clampPageToTotal` establish shared numeric and pagination rules.
2. **Schema Model** — `BaseParamConfig`, `IntParamConfig`, `ParamConfig`, and related types describe the accepted input and inferred output shape.
3. **Reader** — `firstParamValue`, array collection, scalar coercion, and `parseSchemaParams` turn URL input into typed state.
4. **Writer** — `shouldIncludeInUrl`, `createSearchParams`, `serializeSchemaParams`, `withQuery`, and `pagedHref` turn state into stable URLs.

```mermaid
flowchart TD
    Grammar["Integer and Pagination Grammar"] --> Schema["Schema Model"]
    Schema --> Reader["Reader Layer"]
    Reader --> Parsed["Parsed Parameters"]
    Parsed --> Writer["Writer Layer"]
    Writer --> Url["Serialized URL"]
    Schema --> Writer
```

## Core Types And Contracts

### JavaScript Type Vocabulary

`JSType` describes the supported schema types:

- `string` produces a string.
- `number` produces a finite number.
- `int` produces a whole number using `positiveInt`.
- `boolean` interprets `true` and `1` as true; other present values become false.
- `array` produces a string array.
- `object` parses a JSON object-shaped value.

`OutputTypeForJSType` maps each vocabulary member to its TypeScript output type. `BaseParamConfig` adds optional `default` and `required` metadata. `IntParamConfig` extends it with `min` and `max` bounds.

The `required` property is descriptive schema metadata. The parser itself resolves absent values according to defaults and the selected absent-value mode; it does not throw a required-field error.

### Schema Inference

`InferParsedParams` derives the result type from a schema:

- Array keys are always represented as `string[]`.
- Keys with a declared default use the default's type and are non-nullable in the inferred result.
- Undefaulted scalar keys include the configured absent value, which is `undefined` by default or `null` when requested.

`defineParamSchema` is an identity helper that preserves literal key and configuration types. `fromKeys` creates a typed record from a key tuple without widening the key union to a generic string index.

## Reading Parameters

### Accepted Inputs

`ParamInput` accepts:

- A browser `URLSearchParams` instance.
- A record whose values are strings, string arrays, or `undefined`, matching common server framework search-parameter shapes.
- `null` or `undefined`, which represent no input.

`firstParamValue` implements the scalar duplicate rule: for `?status=open&status=closed`, the first value, `open`, is used. The same rule applies to record inputs whose value is an array.

### Array Collection

Array parameters use a different rule. Repeated URL keys are collected, so `?tag=a&tag=b` becomes `['a', 'b']`. A single comma-containing value is also split, so `?tag=a,b` becomes `['a', 'b']`. Empty values are removed.

When an array has no values, the parser returns the array's declared default or an empty array. Arrays never resolve to the scalar absent value.

### Scalar Coercion

`parseSchemaParams` delegates scalar conversion by declared type:

- **Integer:** Uses `positiveInt` with the schema's `min` and `max`.
- **Number:** Converts with `Number` and rejects non-finite results.
- **Boolean:** Returns true only for `true` or `1`.
- **Object:** Parses JSON and returns `undefined` for invalid JSON.
- **String:** Keeps the raw string.

An absent or empty scalar first attempts the declared default. If no default exists, the parser returns `undefined`, or `null` when `absent: 'null'` is selected.

```mermaid
flowchart TD
    Input["URL or Record Input"] --> Key["Read Schema Key"]
    Key --> ArrayCheck{{"Array Type?"}}
    ArrayCheck -->|"Yes"| Collect["Collect Repeated or Comma-Separated Values"]
    ArrayCheck -->|"No"| First["Read First Value"]
    First --> Coerce["Coerce by Declared Type"]
    Coerce --> Valid{{"Parsed Value Exists?"}}
    Valid -->|"Yes"| ScalarOut["Use Parsed Scalar"]
    Valid -->|"No"| Default["Use Default or Absent Value"]
    Collect --> ArrayOut["Use Values, Default, or Empty Array"]
    ScalarOut --> Result["Typed Result"]
    Default --> Result
    ArrayOut --> Result
```

### Absent Values And Defaults

`ParseSchemaOptions.absent` controls the representation of an undefaulted scalar that is absent or invalid:

- Omitted or unspecified: `undefined`.
- `absent: 'null'`: `null`.

A declared default has precedence over the absent mode. This makes it possible to distinguish an unset filter from a filter with an explicit default while keeping the distinction visible in the inferred TypeScript type.

## The Integer Grammar

`positiveInt` is the single integer grammar for URL parameters, environment-style values, and page sizes. It follows these rules:

1. `null`, `undefined`, and the empty string return the fallback.
2. Other input is converted with `Number` and truncated with `Math.trunc`.
3. Non-finite values and values below `min` return the fallback.
4. Parsed values and numeric fallbacks are capped at `max` when a maximum exists.
5. A non-numeric fallback, such as `null` or `undefined`, is returned unchanged.

This accepts values such as `'12'`, `12`, `'12.9'` as `12`, and `'0x10'` as `16`. It rejects `'12abc'` and `'abc'`, avoiding the partial-prefix behavior associated with `parseInt`.

The distinction between parsed values and fallback values matters when the fallback is a sentinel. A numeric fallback is capped, but a non-numeric fallback remains the exact sentinel supplied by the caller.

## Writing Parameters

### Omission Rule

`shouldIncludeInUrl` is the shared omission predicate. It excludes:

- `null` and `undefined`.
- Empty strings.
- Empty arrays.
- Values equal to a declared `default` in a schema entry.
- Values equal to a legacy `defaultValue` in a flattened parameter configuration.

This produces canonical URLs that carry meaningful deviations from defaults rather than duplicating application defaults in every link.

### Creating Search Parameters

`createSearchParams` builds a `URLSearchParams` object from a value record. By default, arrays repeat the key; for example, `['a', 'b']` becomes `?tag=a&tag=b`. The optional `arrayJoin` setting instead stores the filtered values as one delimited value, which supports consumers that require a joined list format.

Objects are serialized with `JSON.stringify`. Scalar values are converted with `String`. Nullish and empty array elements are removed before an array is written, and an array that becomes empty is omitted entirely.

`serializeSchemaParams` adds schema-aware default omission before delegating to `createSearchParams`. Use it when the output must omit both empty values and values equal to schema defaults. Use `createSearchParams` directly when only the general emptiness rule is needed.

### Building Paths

`withQuery` appends `?queryString` only when the query string is non-empty. It leaves the path unchanged for an empty, null, or undefined query.

`pagedHref` parses the existing query, changes only the requested page parameter, and preserves all other parameters. Page 1 is canonicalized by removing the page parameter, so the list's base path represents its first page. A custom page parameter can be supplied when a list uses a name other than `page`.

```mermaid
sequenceDiagram
    participant View as List View
    participant Schema as Schema
    participant Serialize as Serializer
    participant Pager as Pager Link Builder
    participant URL as Browser URL
    View->>Schema: Provide values and defaults
    Schema->>Serialize: Filter omitted and default values
    Serialize->>URL: Write canonical query
    View->>Pager: Request another page
    Pager->>URL: Preserve filters and replace page
    URL-->>View: Read query on navigation
```

## Pagination Utilities

`PAGE_PARAM_LIMITS` defines shared ceilings: `maxPage` is `10_000` and `maxPageSize` is `100`. These constants are available for consumers that need to bound list controls or API requests.

`pageCount(total, pageSize)` returns the number of pages using ceiling division and always returns at least one page. Invalid or non-positive totals and page sizes also resolve to one page. Consequently, an empty result set is represented as page 1 of 1 rather than page 0 of 0.

`clampPageToTotal(page, totalPages)` limits a requested page to the range ending at the greater of 1 and `totalPages`. Callers should normally pass a positive page value produced by `positiveInt`; this helper primarily enforces the upper bound and the minimum available page count.

```mermaid
flowchart LR
    Total["Total Rows"] --> Count["pageCount"]
    Size["Page Size"] --> Count
    Count --> Pages["At Least One Page"]
    Requested["Requested Page"] --> Clamp["clampPageToTotal"]
    Pages --> Clamp
    Clamp --> Current["Renderable Page"]
```

## End-To-End Data Flow

A typical list flow uses the module in both directions:

1. A request arrives with a query string.
2. The list schema describes filters, sort values, page size, and page number.
3. `parseSchemaParams` reads the request and applies type conversion, defaults, and absent handling.
4. The application uses the typed result to request or display data.
5. The list computes its total page count.
6. `pagedHref` creates navigation links while preserving active filters.
7. `serializeSchemaParams` creates links or redirects for changed filters, omitting empty and default values.

```mermaid
flowchart TD
    Request["Incoming Request"] --> Parse["parseSchemaParams"]
    Parse --> Typed["Typed List State"]
    Typed --> Query["Data Query"]
    Query --> Rows["Rows and Total"]
    Rows --> PageCount["pageCount"]
    PageCount --> Pager["Pagination Controls"]
    Typed --> FilterLinks["Filter or Sort Links"]
    FilterLinks --> Serialize["serializeSchemaParams"]
    Pager --> Paged["pagedHref"]
    Serialize --> NextURL["Canonical Query URL"]
    Paged --> NextURL
```

## Usage Pattern

The following example illustrates the contract without depending on a particular router or UI framework.

```typescript
import {
  defineParamSchema,
  pageCount,
  pagedHref,
  parseSchemaParams,
  serializeSchemaParams,
} from '@flamingo-stack/openframe-frontend-core/utils/search-params'

const schema = defineParamSchema({
  query: { type: 'string', default: '' },
  page: { type: 'int', default: 1, min: 1, max: 10_000 },
  pageSize: { type: 'int', default: 25, min: 1, max: 100 },
  tags: { type: 'array' },
  includeClosed: { type: 'boolean', default: false },
})

const params = parseSchemaParams(schema, requestUrl.searchParams)
const totalPages = pageCount(totalRows, params.pageSize)
const nextPageUrl = pagedHref('/tickets', requestUrl.searchParams, params.page + 1)
const filterQuery = serializeSchemaParams(schema, {
  ...params,
  query: nextQuery,
  page: 1,
})
```

The import path shown above is illustrative of the published package's utility export. Confirm the package export map used by the application before adding a new import path; the implementation source is linked above.

## Design Invariants

The module's central invariants are:

- **One integer grammar:** integer parsing is not reimplemented by individual hooks or route handlers.
- **One first-value rule:** scalar duplicates consistently use the first value.
- **One array rule:** repeated keys are collected, with a comma-separated fallback for single values.
- **One omission rule:** nullish, empty, and default values are not needlessly placed in URLs.
- **One page-one address:** page 1 omits the page parameter.
- **One schema contract:** the same schema can describe parsing and serialization.
- **One server/client interpretation:** URL meaning does not change between server code and browser code.

These invariants reduce hydration differences, inconsistent API requests, unstable canonical URLs, and pagination links that accidentally discard active filters.

## Edge Cases And Operational Guidance

- Use an explicit `max` for user-controlled page numbers and page sizes. The shared pagination ceilings provide safe common bounds.
- Prefer schema defaults for values that should be stable across server rendering, client hydration, and link generation.
- Choose `absent: 'null'` when a serialized or JSON-facing contract must preserve the distinction between unset and undefined.
- Do not assume `required: true` performs runtime rejection. Apply domain validation after parsing if a missing value is invalid.
- Remember that booleans are intentionally narrow: any present value other than `true` or `1` parses as false.
- Treat object parameters as JSON transport values and handle the absent result when malformed JSON is supplied.
- Use `serializeSchemaParams` rather than manually concatenating query strings so defaults and empty values follow the shared policy.
- Use `pagedHref` instead of rebuilding a list URL so filters, sorting, and unrelated query parameters survive page changes.

## Dependency And Ownership Summary

The Search Params module is not implemented in the application repository. It comes from the OpenFrame OSS Library's `openframe-frontend-core` package, which this frontend consumes at the ecosystem-recorded package-preview version. The source link above points to the exact implementation revision used for this documentation.

At runtime, the application assembles this utility with other frontend-core functionality. Search Params has no UI, network, storage, or NATS dependency of its own; its inputs and outputs are ordinary URL values and typed records.

## Maintenance Checklist

When changing the module or consuming it in a new list surface:

1. Update the schema and inferred output together.
2. Check both absent and malformed inputs.
3. Test numeric floors, ceilings, truncation, and sentinel fallbacks.
4. Test repeated and comma-separated arrays.
5. Test default omission and empty-value omission independently.
6. Verify that object serialization remains valid JSON.
7. Verify that page 1 removes the page parameter.
8. Verify that a page change preserves every unrelated query parameter.
9. Exercise the same URL through server and client entry points.
10. Keep source references pointed to the owning OpenFrame OSS Library implementation.
