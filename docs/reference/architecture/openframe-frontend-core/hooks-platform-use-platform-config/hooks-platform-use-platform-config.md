# Hooks Platform Use Platform Config

The Hooks Platform Use Platform Config module provides React hooks for loading, caching, transforming, and querying platform configuration data. It is implemented in the OpenFrame Frontend Core library and consumed by the OpenFrame OSS Frontend application.

The module exposes one primary data hook, `usePlatformConfig`, plus two convenience hooks for platform lookup and validation. It retrieves configuration from `/api/config/platforms`, normalizes compatible response shapes, and derives both simple dropdown options and richer icon-bearing selection options.

**Implementation source:** [use-platform-config.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/platform/use-platform-config.ts)

## Module Scope

The module contains four public components:

| Component | Purpose |
| --- | --- |
| `UsePlatformConfigResult` | Describes the state returned by `usePlatformConfig`. |
| `usePlatformConfig` | Fetches and exposes platform configuration and derived options. |
| `usePlatformByValue` | Returns one platform configuration matching a value. |
| `useValidatePlatform` | Checks whether a platform value exists in the loaded configuration. |

The module relies on the following library contracts:

- `PlatformConfig` represents the normalized platform record, including identifiers, labels, color, and description.
- `PlatformOption` represents a minimal `{ value, label }` option for ordinary dropdowns.
- `SelectableOption` represents a richer option that can include an icon, color, description, and selection metadata.
- `transformPlatformConfigsToOptions` converts normalized platform records into rich selectable options.

These contracts are supplied by the OpenFrame Frontend Core artifact rather than redefined by the application.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["React Consumer"] --> ConfigHook["usePlatformConfig"]
    ConfigHook --> Cache["Module Cache"]
    ConfigHook --> Fetch["GET /api/config/platforms"]
    Fetch --> Decode["Response Normalization"]
    Decode --> Configs["PlatformConfig[]"]
    Configs --> Simple["PlatformOption[]"]
    Configs --> Rich["SelectableOption[]"]
    Rich --> Transform["transformPlatformConfigsToOptions"]
    Configs --> Lookup["usePlatformByValue"]
    Configs --> Validate["useValidatePlatform"]
```

The hook is intentionally implemented without a React Query dependency. Its module-level cache and shared in-flight promise coordinate requests among all hook instances in the current JavaScript session.

## Public API

### `UsePlatformConfigResult`

`UsePlatformConfigResult` contains the complete state exposed by the primary hook:

| Property | Type | Description |
| --- | --- | --- |
| `platforms` | `PlatformConfig[]` | Normalized platform records. It is initially an empty array when no cached data is available. |
| `platformOptions` | `PlatformOption[]` | Minimal options prefixed with the `All Platforms` option. |
| `selectableOptions` | `SelectableOption[]` | Rich options with display metadata, icons, colors, and descriptions. |
| `isLoading` | `boolean` | Indicates that the initial configuration request has not completed. |
| `error` | `Error \| null` | The latest loading or decoding failure, if one occurred. |

### `usePlatformConfig`

The primary hook returns configuration and derived options. It performs its request in a `useEffect` with an empty dependency list, so each hook instance initiates its loading logic once during its lifecycle.

The hook has three loading paths:

1. **Cached path:** If `platformCache` already contains an array, the hook commits it without making a request.
2. **Shared request path:** If another hook instance is already fetching, the hook attaches to `fetchPromise`.
3. **Fetch path:** Otherwise, the hook requests `/api/config/platforms`, decodes the response, stores the normalized records, and resolves all waiting consumers.

The returned `platformOptions` value always includes the synthetic option `{ value: 'all', label: 'All Platforms' }` before the configured platform options.

The `selectableOptions` value is generated on every render from the current `platforms` array by calling `transformPlatformConfigsToOptions`. The transformation maps each platform as follows:

| Platform field | Selectable option field |
| --- | --- |
| `id` | `id` |
| `name` | `name` |
| `display_name` | `displayName` |
| `description` | `description` |
| `name` | `icon`, through the platform icon utility |
| `name` | `color`, through the platform color utility |

### `usePlatformByValue`

`usePlatformByValue(value)` composes `usePlatformConfig` and searches the loaded records with strict equality against `platform.value`.

It returns:

- The matching `PlatformConfig` when the value is present.
- `undefined` while the records are empty, while loading, or when no match exists.

This hook does not expose loading or error state independently. Consumers that need those states should call `usePlatformConfig` directly.

### `useValidatePlatform`

`useValidatePlatform(value)` composes `usePlatformConfig` and returns whether at least one loaded record has a matching `platform.value`.

Because it checks the currently loaded array, it returns `false` during the initial empty state and after a failed load.

## Response Normalization

The private `toPlatformConfigs` decoder protects the module-level cache from malformed or incompatible payloads. It accepts either of these response shapes:

```typescript
// Direct list
[
  {
    "id": "platform-id",
    "value": "windows",
    "label": "Windows"
  }
]

// Envelope
{
  "platforms": [
    {
      "id": "platform-id",
      "name": "windows",
      "display_name": "Windows"
    }
  ]
}
```

The decoder applies these rules:

- The payload must be an array, either directly or under the `platforms` property.
- Non-object rows are skipped.
- A row must provide a non-empty `value` or `name` string.
- `label` falls back to `display_name`, then to the resolved value.
- `id` falls back to the resolved value.
- `name` falls back to the resolved value.
- `display_name` falls back to the resolved label.
- `default_color` and `description` fall back to empty strings.

A payload with no valid array is rejected. In particular, an envelope such as `{ "platforms": null }` is not cached as though it were a valid platform list.

## Data-Loading Flow

```mermaid
sequenceDiagram
    participant Component as "React Consumer"
    participant Hook as "usePlatformConfig"
    participant Cache as "Module Cache"
    participant API as "Platform API"

    Component->>Hook: Mount
    Hook->>Cache: Check platformCache
    alt Cache contains platforms
        Cache-->>Hook: PlatformConfig[]
        Hook-->>Component: Commit cached state
    else Another request is active
        Hook->>Cache: Check fetchPromise
        Cache-->>Hook: Shared promise
        API-->>Hook: Shared result
        Hook-->>Component: Commit shared result
    else No cache or active request
        Hook->>API: GET /api/config/platforms
        API-->>Hook: HTTP response
        Hook->>Hook: Check response status
        Hook->>Hook: Normalize payload
        alt Valid platform list
            Hook->>Cache: Store platformCache
            Hook-->>Component: Commit platforms
        else Invalid payload or request failure
            Hook-->>Component: Set error and stop loading
            Hook->>Cache: Leave cache empty
        end
    end
```

## Caching and Concurrency

Two module-level variables coordinate requests:

- `platformCache` stores the successfully normalized `PlatformConfig[]` for the session.
- `fetchPromise` stores the currently active request and allows multiple hook instances to await the same operation.

The cache is populated only after all of the following succeed:

1. The HTTP response has an OK status.
2. The response body can be read as JSON.
3. The body contains an array or an envelope containing an array.
4. At least the required platform identity fields can be decoded for valid rows.

On a successful request, `fetchPromise` is cleared after `platformCache` is assigned. On failure, the error handler clears `fetchPromise` and leaves `platformCache` empty, allowing a later mount to retry.

The internal `commit` callback uses an identity check before updating the platform state. This avoids scheduling an unnecessary render when a component's initial state already references the same cached array, while still allowing a component to adopt data fetched by another instance between render and effect execution.

## Error Handling

The hook reports failures through the `error` property and sets `isLoading` to `false`.

Failure cases include:

- A non-OK HTTP response, reported as `Failed to fetch platform config: <status text>`.
- A response that does not contain a platform list, reported as `Platform config response did not contain a platform list`.
- A rejected fetch, JSON parsing failure, or other thrown value.

Non-`Error` rejection values are converted to `Error` instances before they are placed in state. The failed payload is never cached, so a later consumer can retry.

The implementation also logs request lifecycle information to the console. These messages identify the single-fetch behavior, successful platform count, and request failure, but they are diagnostic output rather than part of the hook's public API.

## Derived Option Models

### Simple Options

`platformOptions` is intended for controls that need only a value and visible label:

```typescript
const { platformOptions } = usePlatformConfig();

// The first option is always available for an all-platform filter.
// Remaining options correspond to the loaded configuration.
```

The `All Platforms` option is synthesized by the hook and is not required to be present in the API response.

### Rich Selectable Options

`selectableOptions` is intended for selectors that support visual and descriptive metadata. Each option receives an icon from the platform icon registry and a color from the platform configuration utilities. Unknown platform names use the utility's universal icon fallback.

The rich options preserve platform identity in two ways:

- `id` carries the database identifier, falling back to the platform value during normalization.
- `name` carries the platform name used by the icon and color utilities.

This allows a selector to display friendly labels while retaining stable identity for matching.

## Component Interaction

```mermaid
flowchart TD
    Mount["Hook Mount"] --> State["Initialize Local State"]
    State --> Load["Load Platform Config"]
    Load --> Records["Normalized Platform Records"]
    Records --> Basic["Build Basic Options"]
    Records --> Visual["Build Rich Options"]
    Records --> Search["Lookup by Value"]
    Records --> Check["Validate Value"]
    Basic --> Dropdown["Dropdown Consumer"]
    Visual --> Selector["Rich Selector Consumer"]
    Search --> Detail["Platform Detail Consumer"]
    Check --> Filter["Filter or Guard Consumer"]
```

## Usage Guidance

Use `usePlatformConfig` when a component needs any combination of records, options, loading state, or error state:

```typescript
function PlatformFilter() {
  const { platformOptions, isLoading, error } = usePlatformConfig();

  if (error) {
    return null;
  }

  return renderPlatformSelect(platformOptions, isLoading);
}
```

Use `usePlatformByValue` when a component already has a platform value and needs the corresponding record. Use `useValidatePlatform` when only a boolean validity result is needed.

For components that must distinguish “not loaded yet” from “loaded but not found,” prefer `usePlatformConfig`, because the convenience hooks intentionally collapse both situations into `undefined` or `false`.

## Operational Considerations

- The cache lifetime is the lifetime of the JavaScript module instance, typically the current browser session or application runtime.
- There is no explicit cache invalidation or refetch API in this module.
- A malformed response does not poison the cache; the next mount can attempt another request.
- Rows without a usable platform value are ignored rather than surfaced as invalid records.
- Missing presentation fields do not remove an otherwise valid platform. They are normalized to safe fallbacks.
- The endpoint path is fixed inside the hook and is not passed as a configuration parameter.
- The hook assumes it runs in a React environment where `useState` and `useEffect` are available.

## Testing and Maintenance Focus

Changes to this module should preserve the following behaviors:

1. Only one request is active when multiple consumers mount before the first request completes.
2. A successful response is reused by later consumers without another request.
3. A non-OK response produces an error and leaves the cache retryable.
4. Direct-array and enveloped-array payloads normalize consistently.
5. Invalid envelopes are rejected instead of being cached.
6. Missing optional display fields receive safe fallbacks.
7. `platformOptions` always starts with `All Platforms`.
8. `selectableOptions` retains identity, display, description, icon, and color metadata.
9. Lookup and validation compare against `platform.value` using exact matching.

## Related Library Responsibilities

The module focuses on orchestration and state. The following responsibilities remain in adjacent OpenFrame Frontend Core components:

- Platform record and option shapes are defined by the platform types.
- Rich selector metadata is defined by the selectable-option contract.
- Platform icons and colors are resolved by platform configuration utilities.
- The API endpoint and server response are outside this hook's implementation boundary.

For the authoritative implementation and neighboring library definitions, use the source link at the beginning of this document.
