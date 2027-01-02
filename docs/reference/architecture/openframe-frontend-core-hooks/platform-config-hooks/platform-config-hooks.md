# Platform Config Hooks

The Platform Config Hooks module provides React hooks for loading, presenting, and validating platform configuration data. It is implemented in the OpenFrame Frontend Core library and consumed by the web application. The module centralizes access to `/api/config/platforms`, converts the response into normalized platform records, derives dropdown-friendly options, and shares successful results across hook instances during the browser session.

Source implementation: [use-platform-config.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/platform/use-platform-config.ts)

## Module Responsibilities

Platform Config Hooks has four primary responsibilities:

- Fetch platform configuration from the application API.
- Normalize supported response shapes and tolerate optional presentation fields.
- Cache successful results at module scope and share an in-flight request between consumers.
- Expose full configuration records, simplified options, rich selectable options, loading state, and errors through a small hook API.

The module is intentionally independent of React Query. Its request lifecycle uses React state and effects together with a module-level cache.

## Position in the Frontend Architecture

The module is part of the `openframe-frontend-core` library rather than an application-specific feature. The web application supplies the API route and renders the returned options through filters, selectors, or other platform-aware controls.

```mermaid
flowchart LR
    WebApp["Web Application"] --> PlatformHook["Platform Config Hooks"]
    PlatformHook --> PlatformApi["GET /api/config/platforms"]
    PlatformHook --> PlatformUtils["Platform Configuration Utilities"]
    PlatformHook --> ReactState["React State and Effects"]
    PlatformHook --> Consumers["Filters, Selectors, and Validators"]
    PlatformApi --> PlatformHook
    PlatformUtils --> Consumers
```

The source file imports the following contracts and helpers:

| Dependency | Role |
|---|---|
| `PlatformConfig` | Full normalized platform record returned by the hook. |
| `PlatformOption` | Simplified platform option representation. |
| `SelectableOption` | Rich option representation for controls that need icons and colors. |
| `platformOptionsOf` | Derives simplified platform options from normalized records. |
| `transformPlatformConfigsToOptions` | Derives rich selectable options from normalized records. |
| React `useState` and `useEffect` | Manages request state and performs the client-side fetch. |

The detailed behavior of the platform utility functions is intentionally not duplicated here. Platform Config Hooks treats them as the presentation boundary after normalization.

## Public API

### `UsePlatformConfigResult`

`UsePlatformConfigResult` describes the value returned by `usePlatformConfig`:

| Property | Type | Description |
|---|---|---|
| `platforms` | `PlatformConfig[]` | Normalized platform records. |
| `platformOptions` | `PlatformOption[]` | Simplified options derived from `platforms`. |
| `selectableOptions` | `SelectableOption[]` | Rich options with icon and color presentation data. |
| `isLoading` | `boolean` | Indicates that the initial request is still pending. |
| `error` | `Error \| null` | The latest request or response-shape error, if one occurred. |

### `usePlatformConfig`

```typescript
function usePlatformConfig(): UsePlatformConfigResult
```

`usePlatformConfig` is the primary hook. On the first render it initializes from the module cache when one exists. Otherwise, it starts in a loading state with an empty platform list. The effect then either uses the cache, waits for an existing request, or starts a new request.

The hook returns derived options on every render from the current normalized platform list. This means consumers can use the same hook result for both record-level access and control-level rendering.

### `usePlatformByValue`

```typescript
function usePlatformByValue(value: string): PlatformConfig | undefined
```

`usePlatformByValue` composes `usePlatformConfig` and returns the first normalized platform whose `value` exactly matches the supplied string. It returns `undefined` while the platform list is empty, during loading, or when no matching value exists.

### `useValidatePlatform`

```typescript
function useValidatePlatform(value: string): boolean
```

`useValidatePlatform` composes `usePlatformConfig` and checks whether any normalized platform has the supplied `value`. Because the check operates on the currently available list, it returns `false` before a successful load and for unknown values.

### `PLATFORM_OPTIONS_SKELETON_COUNT`

```typescript
const PLATFORM_OPTIONS_SKELETON_COUNT = 3
```

The exported constant provides the recommended number of placeholder options while platform data loads. It is intended for consumers such as a filter option row that supports a `skeletonOptionCount` value.

## Response Normalization

The API decoder accepts either of these response shapes:

```json
[
  {
    "id": "windows",
    "value": "windows",
    "label": "Windows",
    "name": "windows",
    "display_name": "Windows",
    "default_color": "#0078d4",
    "description": "Microsoft Windows"
  }
]
```

```json
{
  "platforms": [
    {
      "value": "macos",
      "display_name": "macOS"
    }
  ]
}
```

Each row is decoded with the following rules:

1. The top-level `platforms` property is used when present. Otherwise, the payload itself is treated as the row list.
2. The selected row list must be an array. A non-array payload is rejected.
3. Non-object rows are skipped rather than causing the complete response to fail.
4. `value` is read first, with `name` as a fallback. Rows without either non-empty string are skipped.
5. `label` is read first, with `display_name` as a fallback and then `value` as a final fallback.
6. `id` falls back to `value`.
7. `name` falls back to `value`.
8. `display_name` falls back to the normalized label.
9. `default_color` and `description` fall back to empty strings.

The decoder only accepts non-empty strings for the identifying and display fields it reads. This prevents malformed values from propagating into filter and selector controls while preserving rows that lack optional presentation metadata.

## Request Lifecycle

The request lifecycle has three mutually exclusive paths after the component mounts:

```mermaid
flowchart TD
    Mount["Hook Mounts"] --> CacheCheck{{"Successful Cache Exists?"}}
    CacheCheck -->|"Yes"| CommitCache["Commit Cached Platforms"]
    CacheCheck -->|"No"| RequestCheck{{"Shared Request Exists?"}}
    RequestCheck -->|"Yes"| AwaitRequest["Await Shared Request"]
    RequestCheck -->|"No"| StartRequest["Fetch Platform Configuration"]
    StartRequest --> HttpCheck{{"HTTP Response Is Successful?"}}
    HttpCheck -->|"No"| RequestFailure["Create Request Error"]
    HttpCheck -->|"Yes"| Decode["Decode and Normalize Payload"]
    Decode --> ShapeCheck{{"Platform List Is Valid?"}}
    ShapeCheck -->|"No"| ShapeFailure["Create Shape Error"]
    ShapeCheck -->|"Yes"| SaveCache["Save Module Cache"]
    SaveCache --> CommitSuccess["Commit Platforms and Stop Loading"]
    AwaitRequest --> CommitSuccess
    CommitCache --> CommitSuccess
    RequestFailure --> ClearRequest["Clear In Flight Request"]
    ShapeFailure --> ClearRequest
    ClearRequest --> CommitFailure["Set Error and Stop Loading"]
```

### Cache Path

When `platformCache` contains a successful result, the hook commits that array and does not issue another network request. The initial state already references the cached array, so the identity comparison prevents an unnecessary state update in the normal cached path.

### Shared In-Flight Request Path

When another hook instance is already loading data, a new instance attaches success and failure handlers to `fetchPromise`. It does not start a second request. This prevents duplicate calls when several components mount at the same time.

### New Request Path

When neither a successful cache nor an in-flight request exists, the hook calls `/api/config/platforms`. A non-OK HTTP response becomes an error containing the response status text. A successful HTTP response is decoded and normalized before it is cached.

### Failure Path

Failures are not cached. The in-flight promise is cleared after a request or decoding failure, while the module cache remains empty. A later hook mount can therefore retry instead of inheriting a malformed or failed result for the rest of the session.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as "Platform-Aware View"
    participant Hook as "usePlatformConfig"
    participant Cache as "Module Cache"
    participant API as "Platform API"
    participant Utils as "Platform Utilities"

    View->>Hook: Mount hook
    Hook->>Cache: Check cached records and in-flight request
    alt Cached records exist
        Cache-->>Hook: Return normalized records
    else Request is in flight
        Cache-->>Hook: Share existing promise
    else No cache or request
        Hook->>API: GET /api/config/platforms
        API-->>Hook: JSON payload
        Hook->>Hook: Normalize and validate rows
        Hook->>Cache: Store successful records
    end
    Hook->>Utils: Derive platform options
    Hook-->>View: Return records, options, loading, and error
```

## Data Flow and State Model

The module maintains two module-level values and five result-level values:

| State | Scope | Purpose |
|---|---|---|
| `platformCache` | Module | Stores the successful normalized array for reuse. Initially `null`. |
| `fetchPromise` | Module | Represents the shared request while loading. Initially `null`. |
| `platforms` | Hook instance | Current normalized records rendered by a component. |
| `isLoading` | Hook instance | Starts as `true` only when no cache exists and becomes `false` on success or failure. |
| `error` | Hook instance | Starts as `null` and receives request or decoding failures. |
| `platformOptions` | Derived | Simplified options computed from `platforms`. |
| `selectableOptions` | Derived | Rich control options computed from `platforms`. |

```mermaid
flowchart LR
    Payload["API Payload"] --> Decoder["toPlatformConfigs"]
    Decoder --> Records["PlatformConfig[]"]
    Records --> Cache["platformCache"]
    Records --> HookState["platforms State"]
    HookState --> SimpleOptions["platformOptions"]
    HookState --> RichOptions["selectableOptions"]
    HookState --> Lookup["Value Lookup and Validation"]
    RequestError["HTTP or Shape Error"] --> ErrorState["error State"]
```

A successful request stores the same normalized array in the module cache and passes it to each waiting hook instance. The hook uses identity-aware state commits so receiving the exact same cached array does not trigger avoidable updates.

## Error Handling

The module handles errors at three boundaries:

- **Transport boundary:** A non-OK response throws an error using the response status text.
- **Payload boundary:** A payload without an array of platform rows throws a platform-list error.
- **Consumer boundary:** A non-`Error` rejection is converted to an `Error` before it is exposed through the result.

Malformed rows are handled more leniently than malformed payloads. Invalid rows are skipped, while a valid array containing no usable rows is still treated as a successfully decoded empty list. This distinction lets the hook reject structurally invalid responses without discarding a structurally valid response that happens to contain no recognized platform records.

## Consumer Guidance

### Loading States

Use `isLoading` to show the platform selector skeleton. The exported `PLATFORM_OPTIONS_SKELETON_COUNT` provides a consistent placeholder count. Do not infer loading from `platforms.length`, because an empty platform list can be a valid loaded result.

### Error States

Check `error` before presenting a failed platform-dependent control. A failed request leaves `platforms` empty and does not poison the module cache, so a later mount can retry.

### Lookups and Validation

Use `usePlatformByValue` for retrieving the complete configuration associated with a value. Use `useValidatePlatform` when only membership is required. Both hooks perform exact value comparisons and share the same underlying platform cache.

### Multiple Consumers

It is safe for several components to call `usePlatformConfig` concurrently. The first instance creates the request and later instances subscribe to the same promise. Successful data is reused for subsequent mounts during the session.

## Operational Characteristics

- **Request scope:** One successful fetch per JavaScript module instance.
- **Concurrency:** Concurrent mounts share one in-flight promise.
- **Retry behavior:** Failed requests can be retried by a later mount because failures clear the in-flight request and are not cached.
- **Cache invalidation:** No public cache reset or refresh function is exposed in this module. A full page reload or a new JavaScript module instance is required to discard a successful cache.
- **Rendering model:** Data fetching begins in `useEffect`, so the first render may contain an empty platform list and `isLoading: true` when no cache exists.
- **Matching semantics:** Platform lookup and validation use exact string equality on `PlatformConfig.value`.

## Maintenance Considerations

Changes to the API response contract should be reflected in `toPlatformConfigs` first. Preserve the distinction between structural payload errors and optional row fields so malformed envelopes do not enter the module-level cache, while incomplete but usable rows remain available to consumers.

When changing option presentation, update or review the platform utility functions used by `platformOptionsOf` and `transformPlatformConfigsToOptions` rather than duplicating conversion logic in this hook. When changing request or cache behavior, consider the effects on concurrent mounts, retry behavior, and components that read the derived options immediately after loading.

## Summary

Platform Config Hooks is the frontend boundary for platform metadata. It converts `/api/config/platforms` into stable normalized records, shares successful data and in-flight work across React consumers, exposes both simple and rich option forms, and provides exact-value lookup and validation helpers. Its tolerant row decoder supports compatible field spellings while its strict payload validation prevents invalid envelopes from becoming session-wide cached state.
