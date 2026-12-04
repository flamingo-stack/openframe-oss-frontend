# Utils Local Storage Adapter

The Utils Local Storage Adapter module provides a small, JSON-typed abstraction over browser Web Storage. It gives application features one consistent way to read, write, and remove persisted values while handling server-side rendering, unavailable storage environments, malformed JSON, runtime validation, dynamic key namespaces, and quota or write failures.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/local-storage-adapter.ts). In this repository, the artifact is consumed by the web application rather than implemented locally.

## Module Responsibilities

The Utils Local Storage Adapter module has four primary responsibilities:

- Select `localStorage` or `sessionStorage` at runtime.
- Prevent browser-only storage access from breaking server-side rendering.
- Serialize and deserialize JSON values through a typed adapter interface.
- Fail safely when storage is unavailable, data is malformed, validation rejects a value, or a browser storage operation throws.

The adapter is deliberately infrastructure-oriented. Feature-specific modules choose the key, optional namespace, value validator, diagnostic tag, and storage lifetime; the adapter centralizes the mechanics.

## Package And Runtime Context

| Item | Description |
| --- | --- |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend web application |
| Repository role | Shared frontend library consumed by the application |
| Browser APIs | `window.localStorage`, `window.sessionStorage`, `Storage` |
| Serialization format | JSON text |
| Default backend | `localStorage` |
| Source location | `src/utils/local-storage-adapter.ts` in the OpenFrame OSS Library |

The frontend dependency is pinned in the repository ecosystem data to the package preview version `0.0.977`. The adapter itself has no network, database, NATS, or React dependency; its external runtime boundary is the browser's Web Storage API.

## Architecture Overview

The module separates policy from storage mechanics. Callers provide policy through `LocalStorageAdapterOptions`, while `createLocalStorageAdapter` builds an object that implements the `LocalStorageAdapter` contract. The private `getStorage` helper performs the environment and backend checks.

```mermaid
flowchart TD
    Caller["Feature or Hook"] --> Factory["createLocalStorageAdapter"]
    Options["LocalStorageAdapterOptions"] --> Factory
    Factory --> Adapter["LocalStorageAdapter"]
    Adapter --> Resolve["resolveKey()"]
    Adapter --> StorageGuard["getStorage()"]
    StorageGuard --> Local["window.localStorage"]
    StorageGuard --> Session["window.sessionStorage"]
    Adapter --> Json["JSON serialization"]
    Adapter --> Validation["Optional runtime validation"]
```

### Core Components

#### `LocalStorageAdapter<T>`

`LocalStorageAdapter<T>` is the operational interface returned by the factory. It exposes four methods:

- `load(): T | null` reads and parses the current value.
- `save(value: T): void` serializes and stores a value.
- `clear(): void` removes the current key.
- `resolveKey(): string` returns the key used for the current operation.

The nullable `load` result intentionally treats absence, unavailable storage, malformed data, and failed validation as a non-value rather than requiring every caller to handle storage exceptions.

#### `LocalStorageAdapterOptions<T>`

`LocalStorageAdapterOptions<T>` configures the adapter:

| Option | Required | Behavior |
| --- | --- | --- |
| `key` | Yes | Base storage key. |
| `namespace` | No | Function returning a dynamic prefix. When truthy, the final key is `<namespace>.<key>`. |
| `validate` | No | Type guard applied to parsed JSON. A false result makes `load()` return `null`. |
| `logTag` | No | Prefix for warnings. Defaults to `[local-storage]`. |
| `backend` | No | `local` or `session`; defaults to `local`. |

The namespace function is evaluated on every operation that resolves a key. This supports page-lifetime identity changes, such as a platform or proxy-auth user switch, without recreating the adapter.

#### `createLocalStorageAdapter<T>`

`createLocalStorageAdapter` closes over the supplied options and returns an adapter object. It resolves the backend once from the options, but resolves the storage key lazily through a function. Each public operation independently obtains the current storage object and handles its own failure boundary.

#### `getStorage`

`getStorage` is an internal helper rather than a public module component. It returns `null` when:

- Code is running without a `window`, such as during server-side rendering.
- Accessing the selected storage backend throws, as can happen in sandboxed or restricted browser contexts.

Returning `null` lets all public methods become safe no-ops or null reads in those environments.

## Backend Selection And Data Lifetime

The `backend` option determines how long the browser retains a value:

| Backend | Default | Lifetime | Appropriate Examples |
| --- | --- | --- | --- |
| `local` | Yes | Persists across browser sessions | UI preferences, chat-history metadata, feature-flag opt-ins |
| `session` | No | Cleared when the tab closes | Bearer tokens, act-as identity, proxy credentials, and other auth-adjacent values |

Session storage is not a replacement for secure credential handling. It only shortens the persistence window. Values stored in either Web Storage backend remain accessible to JavaScript running in the page, so callers must consider XSS exposure and must not treat this adapter as encryption or a secret vault.

```mermaid
flowchart LR
    Policy["Caller storage policy"] --> Choice{{"Which lifetime?"}}
    Choice -->|"Persistent UI state"| Local["localStorage"]
    Choice -->|"Auth-adjacent session state"| Session["sessionStorage"]
    Local --> Browser["Browser Web Storage"]
    Session --> Browser
```

## Key Resolution And Namespacing

The adapter always starts with the required base `key`. If `namespace` is absent or returns an empty, null, or undefined value, the base key is used unchanged. Otherwise, the namespace is prepended with a period:

```text
resolved key = namespace() + "." + key
```

For example, a base key of `chat.preferences` and a namespace of `tenant-42` resolve to `tenant-42.chat.preferences`.

Because the resolver runs for every operation, a single adapter can follow an identity change:

```mermaid
sequenceDiagram
    participant Feature as Feature
    participant Adapter as Adapter
    participant Namespace as Namespace resolver
    participant Storage as Web Storage
    Feature->>Adapter: load()
    Adapter->>Namespace: namespace()
    Namespace-->>Adapter: user-a
    Adapter->>Storage: getItem(user-a.key)
    Storage-->>Adapter: JSON value or null
    Feature->>Adapter: save(value)
    Adapter->>Namespace: namespace()
    Namespace-->>Adapter: user-b
    Adapter->>Storage: setItem(user-b.key, JSON value)
```

This behavior prevents values from being accidentally shared between partitions when the current platform or user changes, provided the namespace function accurately represents the intended partition.

## Read Flow

`load()` follows this sequence:

1. Call `getStorage` with the configured backend.
2. Return `null` if the backend is unavailable.
3. Resolve the current key.
4. Read the raw string with `getItem`.
5. Return `null` when no raw value exists.
6. Parse the raw value with `JSON.parse`.
7. Run `validate` when supplied.
8. Return the parsed value when validation succeeds or no validator exists.
9. Warn and return `null` if parsing, key resolution, validation, or the storage read throws.

```mermaid
flowchart TD
    Start["load()"] --> Backend["Get selected storage backend"]
    Backend --> Available{{"Storage available?"}}
    Available -->|"No"| Empty["Return null"]
    Available -->|"Yes"| Key["Resolve current key"]
    Key --> Read["Read raw string"]
    Read --> Present{{"Value present?"}}
    Present -->|"No"| Empty
    Present -->|"Yes"| Parse["Parse JSON"]
    Parse --> Validated{{"Validator accepts value?"}}
    Validated -->|"No"| Empty
    Validated -->|"Yes"| Result["Return typed value"]
    Parse -.->|"Exception"| Warn["Warn and return null"]
    Read -.->|"Exception"| Warn
```

A validator is the module's runtime protection against structurally incorrect JSON. TypeScript's generic parameter describes the expected type at compile time, but it does not validate data already stored in the browser. Callers should provide a type guard when persisted data can become stale or may have been written by an earlier version.

## Write Flow

`save(value)` obtains the selected backend, resolves the current key, serializes the value, and calls `setItem`. If storage is unavailable, it returns without writing. If serialization or writing fails, it emits a warning using the configured diagnostic tag and does not rethrow.

Potential write failures include quota exhaustion, restricted storage access, circular values passed to `JSON.stringify`, and browser-specific storage errors.

```mermaid
flowchart TD
    Start["save(value)"] --> Backend["Get selected storage backend"]
    Backend --> Available{{"Storage available?"}}
    Available -->|"No"| Done["Return without writing"]
    Available -->|"Yes"| Key["Resolve current key"]
    Key --> Encode["JSON.stringify(value)"]
    Encode --> Write["setItem(key, encoded value)"]
    Write --> Done
    Encode -.->|"Exception"| Warn["Warn and return"]
    Write -.->|"Exception"| Warn
```

## Clear Flow

`clear()` obtains the selected backend and removes the currently resolved key. It is safe when storage is unavailable and logs a warning instead of throwing if removal fails.

The key is resolved at clear time, so a namespace change means `clear()` removes the value belonging to the current namespace, not necessarily a value saved under a previous namespace.

## Error Handling Model

The adapter intentionally uses silent operational fallback with diagnostics:

| Situation | `load()` | `save()` | `clear()` |
| --- | --- | --- | --- |
| Server-side rendering | Returns `null` | No-op | No-op |
| Storage access unavailable | Returns `null` | No-op | No-op |
| Missing key | Returns `null` | Not applicable | No-op |
| Invalid JSON | Warns and returns `null` | Not applicable | Not applicable |
| Validator rejects value | Returns `null` | Not applicable | Not applicable |
| Serialization, quota, or storage failure | Warns and returns `null` | Warns and returns | Warns and returns |

Warnings include the configured `logTag`, the operation that failed, and the key resolved for that call. Diagnostic logging is intentionally limited to `console.warn`; the adapter does not throw storage errors into UI code.

## Typical Integration Pattern

A feature normally creates one adapter with a stable base key and, when needed, a namespace and validator. The concrete feature data shape is owned by the caller.

```typescript
import { createLocalStorageAdapter } from '@flamingo-stack/openframe-frontend-core'

type ViewPreferences = {
  density: 'comfortable' | 'compact'
}

const viewPreferences = createLocalStorageAdapter<ViewPreferences>({
  key: 'view.preferences',
  namespace: () => currentUserId,
  validate: (value): value is ViewPreferences => {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Partial<ViewPreferences>
    return candidate.density === 'comfortable' || candidate.density === 'compact'
  },
})

const preferences = viewPreferences.load()
viewPreferences.save({ density: 'compact' })
viewPreferences.clear()
```

The example demonstrates the adapter contract and validation strategy. The actual package export path and application-specific identity source should be confirmed against the consuming application's package configuration before integration.

## Design Decisions

### Lazy Key Resolution

Resolving the namespace at call time avoids stale identity partitioning. It is especially important for embedded or proxy-authenticated experiences where the effective user can change without a full page reload.

### JSON-Only Values

The adapter stores values with `JSON.stringify` and reads them with `JSON.parse`. This keeps the contract portable and predictable, but excludes values that JSON cannot faithfully represent, such as functions, symbols, class instances, and cyclic object graphs. Dates are stored as strings and require caller-side conversion.

### Optional Runtime Validation

Validation is optional to support simple primitive or trusted shapes, but it is the recommended boundary for versioned persisted state. A rejected value is treated as absent; the adapter does not automatically delete the rejected raw entry.

### No Automatic Migration

The module does not version, migrate, or repair stored values. Feature code that evolves its persisted schema must decide whether to validate, migrate, clear, or replace old data.

### No Cross-Tab Synchronization

The adapter performs direct storage operations only. It does not subscribe to browser `storage` events, publish update notifications, or synchronize in-memory state. A feature that needs cross-tab updates must add that behavior separately.

## Testing Considerations

Tests should exercise the adapter at its public contract boundary rather than relying only on the browser implementation:

- Verify the default backend is local storage.
- Verify `backend: 'session'` uses session storage.
- Verify `resolveKey()` returns the base key without a namespace.
- Verify a namespace is evaluated for each operation.
- Verify missing values return `null`.
- Verify valid JSON is returned unchanged in shape.
- Verify a validator rejection returns `null`.
- Verify malformed JSON does not throw and emits a warning.
- Verify unavailable storage makes reads return `null` and writes and clears no-op.
- Verify quota and storage exceptions are caught and logged.
- Verify `clear()` targets the key resolved at clear time.

The public `resolveKey()` method exists in part to make dynamic key behavior directly observable in tests.

## Security And Privacy Guidance

Use the adapter only for values appropriate for JavaScript-readable browser storage:

- Prefer `session` for auth-adjacent data when browser storage is required, reducing persistence after tab closure.
- Do not store long-lived secrets when a safer server-managed or HttpOnly-cookie design is available.
- Use namespaces to prevent data from leaking across users, tenants, platforms, or proxy identities.
- Avoid placing sensitive values in warning messages or storage keys.
- Treat stored JSON as untrusted input and validate it before use.
- Do not assume session storage prevents XSS access; it only changes lifetime and tab scoping.

## Operational Limitations

The adapter is intentionally thin and does not provide:

- Encryption.
- Compression or quota management.
- Expiration or time-to-live handling.
- Schema migration.
- Cross-tab synchronization.
- Conflict resolution.
- Server persistence or backup.

Those concerns belong in a higher-level feature utility when required. Keeping them outside this module preserves a small, predictable storage boundary for the rest of the frontend.

## Source Reference

The implementation documented here is defined in the OpenFrame OSS Library at [`openframe-frontend-core/src/utils/local-storage-adapter.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/local-storage-adapter.ts). The source file is the authoritative reference for signatures and implementation details.
