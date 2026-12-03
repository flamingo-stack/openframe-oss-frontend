# Utils Suggestion Url

The Utils Suggestion Url module provides the shared, pure URL composer used by the FAQ and related-content suggestion sections. It centralizes the query-string contract for entity scope, result count, and section-specific parameters so both consumers generate compatible fetch URLs.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by this repository's `apps/web` application. The source file is available in the [OpenFrame Frontend Core suggestion URL implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/suggestion-url.ts).

## Module Role

Utils Suggestion Url is a small boundary utility between suggestion-section configuration and HTTP request construction. It does not fetch data, validate server responses, or perform navigation. Its responsibility is to deterministically compose a path and optional query parameters.

The module exposes two core components:

- `SuggestionUrlOptions`, the TypeScript options contract for URL construction.
- `buildSuggestionUrl`, the pure function that returns the final URL string.

```mermaid
flowchart LR
    Sections["FAQ and Related Content Sections"] --> Composer["buildSuggestionUrl"]
    Composer --> Request["Suggestion Fetch URL"]
    Core["OpenFrame Frontend Core Artifact"] --> Composer
    Proxy["Optional API Base URL"] --> Composer
```

## Architecture Overview

The utility follows a single-stage composition model. Callers provide a fetch path and an optional `SuggestionUrlOptions` object. The function creates a `URLSearchParams` instance, adds parameters in contract order, serializes the query, and joins it to the configured base URL and path.

```mermaid
flowchart TD
    Input["Path and Suggestion URL Options"] --> Scope["Add Complete Entity Scope"]
    Scope --> Count["Add Optional Count"]
    Count --> Extras["Add Non-Empty Extra Parameters"]
    Extras --> Serialize["Serialize URLSearchParams"]
    Serialize --> Join["Join API Base URL and Path"]
    Join --> Output["Final Suggestion URL"]
```

The function is intentionally server-safe and side-effect free. It reads its arguments, allocates local query state, and returns a string without accessing browser globals, application state, or a network service.

## Public Components

### Suggestion Url Options

`SuggestionUrlOptions` describes all supported inputs for `buildSuggestionUrl`.

| Property | Type | Behavior |
| --- | --- | --- |
| `apiBaseUrl` | `string` | Optional URL prefix for third-party embeds or reverse proxies. An omitted value uses an empty prefix. |
| `entityType` | `string` | Entity scope type. It is emitted only when a valid `entityId` is also present. |
| `entityId` | `number \| string` | Entity scope identifier. It is converted to a string before serialization. |
| `count` | `number` | Optional server `count` parameter. Zero is preserved because only `undefined` suppresses it. |
| `extraParams` | `Record<string, string \| undefined>` | Additional parameters appended after the shared parameters. Undefined and empty-string values are skipped. |

Entity scope is all-or-nothing from the URL's perspective: if `entityType` is missing, or if `entityId` is `undefined`, `null`, or an empty string, neither entity parameter is added. This prevents partially scoped requests.

### Build Suggestion Url

`buildSuggestionUrl(path, opts = {})` returns a string built from the following parts:

1. The optional `apiBaseUrl`, defaulting to an empty string.
2. The required `path`.
3. A query string, only when at least one parameter is emitted.

The function uses `URLSearchParams`, so values are stringified and encoded according to standard URL query serialization. The function does not normalize or otherwise alter the supplied base URL or path.

## Query Parameter Contract

Parameters are appended in a stable order:

1. `entityType`
2. `entityId`
3. `count`
4. Entries from `extraParams`, in the iteration order of the supplied record

This order preserves byte-level compatibility with the original FAQ URL builder when only entity scope is present. It also ensures shared parameters precede section-specific additions such as a related-content exclusion list.

```mermaid
sequenceDiagram
    participant Section as Suggestion Section
    participant Builder as buildSuggestionUrl
    participant Params as URLSearchParams
    participant Server as Suggestion Endpoint
    Section->>Builder: Provide path and options
    Builder->>Params: Add complete entity scope
    Builder->>Params: Add count when defined
    Builder->>Params: Add non-empty extra parameters
    Params-->>Builder: Serialized query string
    Builder-->>Section: Base URL plus path and query
    Section->>Server: Fetch composed URL
```

## Processing Rules

### Entity Scope

The function adds `entityType` and `entityId` only when all of the following are true:

- `entityType` is truthy.
- `entityId` is not `undefined`.
- `entityId` is not `null`.
- `entityId` is not the empty string.

When the entity scope is incomplete, the function omits both scope parameters and continues processing `count` and `extraParams`. Therefore, a partial scope does not produce a malformed half-scoped query.

### Count

`count` is added whenever it is not `undefined`. Values are converted with `String`, which means numeric zero is retained as `count=0`. The function does not impose a range, integer, or positivity check; any semantic validation remains the responsibility of the caller or server.

### Extra Parameters

`extraParams` is optional. Each entry is considered independently:

- `undefined` values are skipped.
- Empty-string values are skipped.
- Other string values are added, including values such as `0` or `false` when represented as strings.

Extra parameters are intended for section-specific behavior, such as an exclusion or deny-list parameter.

### Empty Queries

When no parameter is emitted, the result is exactly the supplied base URL followed by `path`. No question mark is appended. This makes the bare-path case stable and avoids producing URLs ending in `?`.

## Data Flow

The following flow shows how the options map to the final URL without any external state or asynchronous work.

```mermaid
flowchart LR
    Path["Suggestion Path"] --> Compose["URL Composition"]
    Base["apiBaseUrl"] --> Compose
    Entity["entityType and entityId"] --> ScopeCheck["Complete Scope Check"]
    ScopeCheck --> Compose
    Count["count"] --> Compose
    Extras["extraParams"] --> Filter["Skip Undefined and Empty Values"]
    Filter --> Compose
    Compose --> Url["Encoded Suggestion URL"]
```

## Integration Boundaries

Utils Suggestion Url is designed to be shared by two suggestion surfaces:

- An FAQ section, which uses the shared entity scope and optional count parameters.
- A related-content section, which can add extra parameters such as `excludeTypes` after the shared parameters.

The module owns only URL shape. The sections remain responsible for deciding which path, entity scope, count, and extra parameters are appropriate. The endpoint remains responsible for interpreting the resulting query.

```mermaid
flowchart TD
    Faq["FAQ Section"] --> Shared["Shared URL Contract"]
    Related["Related Content Section"] --> Shared
    Shared --> Builder["buildSuggestionUrl"]
    Builder --> FaqRequest["FAQ Request URL"]
    Builder --> RelatedRequest["Related Content Request URL"]
```

The current module tree does not provide separate documentation files for these consumers, so this document describes their relationship without creating unverified internal links.

## Usage Patterns

### Bare Path

Use the default options when the endpoint needs no query parameters.

```typescript
const url = buildSuggestionUrl('/api/suggestions');
// /api/suggestions
```

### Entity-Scoped Request

Provide both entity fields to add an entity scope. The resulting order is `entityType`, then `entityId`.

```typescript
const url = buildSuggestionUrl('/api/faqs', {
  entityType: 'customer',
  entityId: 42,
});
// /api/faqs?entityType=customer&entityId=42
```

### Count and Section-Specific Parameters

Use `count` for the shared result limit and `extraParams` for parameters that belong to one suggestion section.

```typescript
const url = buildSuggestionUrl('/api/related-content', {
  entityType: 'ticket',
  entityId: 'abc-123',
  count: 5,
  extraParams: {
    excludeTypes: 'faq,release',
  },
});
// /api/related-content?entityType=ticket&entityId=abc-123&count=5&excludeTypes=faq%2Crelease
```

### Reverse-Proxy Prefix

Set `apiBaseUrl` when the request must target an embed or reverse-proxy prefix.

```typescript
const url = buildSuggestionUrl('/api/faqs', {
  apiBaseUrl: 'https://proxy.example.test',
  count: 3,
});
// https://proxy.example.test/api/faqs?count=3
```

The example demonstrates the composition rule only. The utility does not verify whether a supplied origin or route exists.

## Edge Cases And Invariants

| Input condition | Result |
| --- | --- |
| No options | The bare `path` is returned. |
| Only `entityType` | Entity scope is omitted. |
| Only `entityId` | Entity scope is omitted. |
| Empty-string `entityId` | Entity scope is omitted. |
| Numeric `entityId` | The value is stringified. |
| `count: 0` | `count=0` is emitted. |
| `count: undefined` | The count parameter is omitted. |
| Undefined extra value | That extra key is omitted. |
| Empty-string extra value | That extra key is omitted. |
| No emitted parameters | No trailing `?` is added. |

The most important invariants are:

- Entity scope never becomes partially serialized.
- Shared parameters precede extra parameters.
- Empty values do not create empty query assignments.
- URL creation is deterministic for the same inputs.
- The function has no network, browser, or persistence side effects.

## Operational Considerations

### Encoding

Because the implementation delegates query serialization to `URLSearchParams`, callers should pass logical values rather than pre-encoded query fragments. Pre-encoding a value can result in encoded percent signs in the final URL.

### Base URL And Path Joining

The function concatenates `apiBaseUrl` and `path` directly. Callers should provide a compatible combination, including any required slash between the prefix and path. The utility deliberately does not rewrite slashes or parse origins.

### Server Defaults

Omitting `count` allows the server's default count behavior to apply. Passing a count changes the request explicitly, including when the value is zero.

### Compatibility

The documented parameter order is part of the byte-parity contract for the original FAQ URL builder. Changes to insertion order, omission rules, or empty-query handling can affect snapshots, caches, signatures, or tests that compare complete URL strings.

## Testing Guidance

Tests for Utils Suggestion Url should focus on observable strings and the contract boundaries:

- Bare path output with default options.
- Entity type and identifier ordering.
- Omission of partial entity scope.
- String conversion for numeric identifiers.
- Preservation of `count: 0`.
- Omission of an undefined count.
- Filtering undefined and empty extra values.
- Stable placement of extra parameters after shared parameters.
- Correct query encoding through `URLSearchParams`.
- Optional API base URL composition.
- Absence of a trailing question mark when the query is empty.

No browser environment, router, HTTP mock, or provider setup is required to test the function because it is pure and server-safe.

## Maintenance Notes

When extending this module:

1. Preserve the shared parameter order unless the compatibility contract is intentionally revised.
2. Keep entity scope atomic so callers cannot accidentally issue partially scoped requests.
3. Add new shared parameters before `extraParams` so section-specific parameters remain at the end.
4. Keep omission behavior explicit for `undefined` and empty-string values.
5. Update consumer tests when changing URL shape.
6. Keep the utility free of fetch, navigation, storage, and browser-only dependencies.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. Utils Suggestion Url is therefore library-owned code assembled into the frontend application rather than an implementation local to the application repository.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] --> Artifact["openframe-frontend-core Artifact"]
    Artifact --> Module["Utils Suggestion Url"]
    Module --> App["OpenFrame OSS Frontend apps/web"]
    App --> Endpoint["FAQ or Related Content Endpoint"]
```

The artifact version recorded for this repository is `@flamingo-stack/openframe-frontend-core@0.0.977` from the package preview URL documented in the repository ecosystem facts. The implementation source link above points to the specific library commit associated with the provided component code.

## Summary

Utils Suggestion Url is the canonical URL-construction point for suggestion requests. `SuggestionUrlOptions` defines the input contract, while `buildSuggestionUrl` deterministically produces an encoded URL with optional proxy prefix, complete entity scope, count, and filtered extra parameters. Its small, pure design makes it suitable for both browser and server execution and protects the FAQ and related-content sections from drifting query-string behavior.
