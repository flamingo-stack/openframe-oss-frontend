# Suggestion Url

The Suggestion Url module provides the shared, server-safe URL composer used by the FAQ and related-content suggestion sections. It centralizes construction of the entity scope, result count, optional extra filters, and optional API base prefix so both consumers emit the same query-string shape.

The module is published by the OpenFrame OSS Library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. Its implementation is pure TypeScript: it does not access browser globals, perform network requests, or depend on application state.

## Purpose and Scope

Suggestion Url addresses a small but important consistency problem. Two suggestion surfaces need to request related records using the same URL conventions, including:

- An optional `apiBaseUrl` for embedded applications, reverse proxies, or alternate API origins.
- An entity scope represented by the paired `entityType` and `entityId` parameters.
- An optional `count` parameter controlling the number of suggestions.
- Consumer-specific query parameters such as an `excludeTypes` deny-list.
- Stable query parameter ordering for the shared parameters.

The module owns URL formatting only. Authentication, request execution, response parsing, caching, and presentation remain responsibilities of the calling application or suggestion section.

## Architecture Overview

```mermaid
flowchart LR
    FaqSection["FAQ Section"] -->|"path and options"| Builder["buildSuggestionUrl"]
    RelatedSection["Related Content Section"] -->|"path and options"| Builder
    Builder --> Options["SuggestionUrlOptions"]
    Builder --> UrlSearchParams["URLSearchParams"]
    Builder --> FetchUrl["Composed Fetch URL"]
    FetchUrl --> Api["Suggestion API or Proxy"]
```

The two suggestion sections share one builder. `SuggestionUrlOptions` defines the supported inputs, while `buildSuggestionUrl` applies the inclusion and ordering rules. The resulting string is then available to the caller for a fetch or another transport mechanism.

## Source And Ownership

The implementation is located in the OpenFrame OSS Library source file [`suggestion-url.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/suggestion-url.ts).

This repository consumes the implementation from the pinned `@flamingo-stack/openframe-frontend-core` artifact. The library is therefore the source of truth for URL composition, while the application supplies endpoint paths and request-specific options.

## Public API

### `SuggestionUrlOptions`

`SuggestionUrlOptions` is an optional configuration object for `buildSuggestionUrl`.

| Property | Type | Behavior |
| --- | --- | --- |
| `apiBaseUrl` | `string` | Prefixes the path. Defaults to an empty string, producing a same-origin relative URL. |
| `entityType` | `string` | Entity kind used for scoping suggestions. It is emitted only when a valid `entityId` is also supplied. |
| `entityId` | `number \| string` | Entity identifier. It is converted to a string and emitted only as part of a complete entity scope. |
| `count` | `number` | Maps to the server’s `count` query parameter. When omitted, the server’s default applies. |
| `extraParams` | `Record<string, string \| undefined>` | Additional parameters appended after the shared parameters. Undefined and empty-string values are skipped. |

The options object itself is optional. Calling the function without options produces the supplied path unchanged.

### `buildSuggestionUrl`

```typescript
buildSuggestionUrl(path: string, opts: SuggestionUrlOptions = {}): string
```

The function accepts an endpoint `path` and optional `SuggestionUrlOptions`, then returns a URL string. It does not validate whether the path exists, normalize the base URL, or make a request.

## URL Construction Rules

The builder creates a `URLSearchParams` instance and applies values in this order:

1. `entityType`, when both entity scope fields are present and valid.
2. `entityId`, paired with `entityType` and stringified.
3. `count`, whenever it is not `undefined`.
4. Entries from `extraParams`, in the iteration order of the supplied object, excluding `undefined` and empty-string values.

The serialized query is appended only when at least one parameter remains. This means the result never ends with a bare question mark.

```mermaid
flowchart TD
    Start["Receive path and options"] --> Scope{"Complete entity scope?"}
    Scope -->|"Yes"| AddScope["Add entityType and entityId"]
    Scope -->|"No"| Count{"count is defined?"}
    AddScope --> Count
    Count -->|"Yes"| AddCount["Add count"]
    Count -->|"No"| Extras["Inspect extraParams"]
    AddCount --> Extras
    Extras --> ExtraValues{"Value is non-empty?"}
    ExtraValues -->|"Yes"| AddExtra["Add extra parameter"]
    ExtraValues -->|"No"| NextExtra["Skip parameter"]
    AddExtra --> MoreExtras{"More parameters?"}
    NextExtra --> MoreExtras
    MoreExtras -->|"Yes"| ExtraValues
    MoreExtras -->|"No"| QueryExists{"Query is non-empty?"}
    QueryExists -->|"Yes"| AppendQuery["Append question mark and query"]
    QueryExists -->|"No"| BarePath["Return base plus path"]
    AppendQuery --> Result["Return composed URL"]
    BarePath --> Result
```

## Entity Scope Semantics

`entityType` and `entityId` form one logical scope. The builder adds both only when:

- `entityType` is truthy.
- `entityId` is not `undefined`.
- `entityId` is not `null`.
- `entityId` is not an empty string.

A partial scope produces no entity parameters at all. This prevents requests from being sent with only one half of an entity identity.

The check intentionally permits numeric zero because zero is a valid value under the explicit `undefined`, `null`, and empty-string checks. The identifier is converted with `String(entityId)` before serialization.

## Data Flow

```mermaid
sequenceDiagram
    participant Section as Suggestion Section
    participant Builder as buildSuggestionUrl
    participant Params as URLSearchParams
    participant Server as Suggestion Endpoint
    Section->>Builder: Supply path and options
    Builder->>Params: Add complete entity scope when available
    Builder->>Params: Add count when defined
    Builder->>Params: Add non-empty extra parameters
    Params-->>Builder: Serialize query string
    Builder-->>Section: Return composed URL
    Section->>Server: Use URL in its request
    Server-->>Section: Return suggestion data
```

The builder is deliberately outside the request lifecycle. A caller can inspect, log, test, or pass the returned URL to any compatible transport without coupling URL composition to a specific HTTP client.

## Example Inputs And Outputs

The following examples describe the observable behavior of the function. Query parameter encoding is performed by `URLSearchParams`.

```typescript
buildSuggestionUrl('/api/suggestions')
// "/api/suggestions"

buildSuggestionUrl('/api/suggestions', {
  entityType: 'ticket',
  entityId: 42,
})
// "/api/suggestions?entityType=ticket&entityId=42"

buildSuggestionUrl('/api/suggestions', {
  apiBaseUrl: 'https://api.example.test',
  entityType: 'device',
  entityId: 'device-7',
  count: 5,
  extraParams: {
    excludeTypes: 'ticket,article',
  },
})
// "https://api.example.test/api/suggestions?entityType=device&entityId=device-7&count=5&excludeTypes=ticket%2Carticle"

buildSuggestionUrl('/api/suggestions', {
  entityType: 'ticket',
  count: 10,
  extraParams: {
    emptyFilter: '',
    absentFilter: undefined,
  },
})
// "/api/suggestions?count=10"
```

The third example also demonstrates that `apiBaseUrl` is concatenated directly with `path`. Callers should provide a compatible prefix and path combination, including any required slash.

## Compatibility Contract

The implementation documents a byte-parity contract with the former FAQ URL builder:

- When only `entityType` and `entityId` are set, the parameter order is `entityType`, then `entityId`.
- When no query parameters are set, the function returns the bare `path` without `?`.
- Entity identifiers are serialized as strings.
- Extra parameters are placed after the shared parameters.

This contract matters for consumers that compare URLs directly, use them as cache keys, snapshot them in tests, or depend on stable request construction across FAQ and related-content sections.

## Dependency And Integration Boundaries

```mermaid
flowchart TD
    Consumer["Suggestion Consumer"] --> Builder["Suggestion URL Builder"]
    Builder --> NativeUrl["Platform URLSearchParams"]
    Builder --> RelativeOrAbsolute["Relative or Absolute URL"]
    RelativeOrAbsolute --> Transport["Application Request Transport"]
    Transport --> Backend["Suggestion Backend"]
    Backend --> Transport
    Transport --> Consumer
```

The module has no application-level dependencies visible in the implementation. Its only construction dependency is the platform-provided `URLSearchParams` API. The following concerns remain outside the module:

- Selecting the endpoint path.
- Deciding which entity is in scope.
- Choosing a result count.
- Defining the meaning of extra parameters.
- Performing authentication and network requests.
- Handling HTTP errors or decoding responses.

## Operational Considerations

### Base URL Handling

`apiBaseUrl` defaults to `''`, which supports same-origin relative paths. When a base URL is supplied, it is placed directly before `path`; the function does not add or remove separators. Consumers should establish a consistent convention for trailing and leading slashes.

### Query Encoding

All query values are passed through `URLSearchParams`. Reserved characters, spaces, and punctuation are encoded according to the platform serializer. Callers should provide logical values rather than pre-encoding them, because pre-encoding can result in double encoding.

### Empty Values

The shared entity scope rejects an empty entity identifier. Extra parameters reject only `undefined` and the empty string; other strings, including values such as `'0'`, are retained. The `count` field is included whenever it is defined, including numeric zero.

### Server Safety

The function is pure and server-safe. It reads only its arguments and constructs local values. It does not access `window`, `document`, local storage, cookies, or runtime configuration.

## Testing Guidance

Tests for consumers or the library should cover the following cases:

1. A path with default options returns the unchanged path.
2. A same-origin path receives a complete entity scope in the documented order.
3. A partial entity scope emits neither entity parameter.
4. Numeric and string identifiers are serialized consistently.
5. Numeric zero is retained for `entityId` and `count`.
6. An omitted count is not emitted.
7. Extra parameters follow the shared parameters.
8. Undefined and empty-string extra values are omitted.
9. Query values are URL encoded by `URLSearchParams`.
10. A supplied API base is concatenated with the path without implicit slash normalization.
11. A query-less result has no trailing question mark.

## Summary

Suggestion Url is the single URL-composition boundary for FAQ and related-content suggestion requests. `SuggestionUrlOptions` defines the shared contract, and `buildSuggestionUrl` deterministically converts that contract into a relative or prefixed fetch URL. Keeping this logic centralized preserves parameter order, prevents partial entity scopes, ensures consistent omission of empty values, and lets request consumers remain focused on transport and presentation.
