# Local Storage Adapter

The Local Storage Adapter is a small, JSON-typed wrapper around browser Web Storage. It gives frontend features one consistent interface for reading, writing, and clearing structured values while centralizing server-side rendering safeguards, unavailable-storage handling, JSON parsing, runtime validation, dynamic key namespacing, and diagnostic logging.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by applications in OpenFrame OSS Frontend. Its source is [`local-storage-adapter.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/local-storage-adapter.ts).

## Purpose and Scope

The adapter addresses the repeated edge cases that otherwise appear in each feature-specific storage utility:

- Browser storage is unavailable during server-side rendering.
- Access to `localStorage` or `sessionStorage` can throw in sandboxed or restricted browser contexts.
- Stored values are strings and require JSON serialization.
- Old, malformed, or incompatible values need to be rejected safely.
- Storage quotas and write failures should not break the user interface.
- Values may need to be partitioned by platform, tenant, or currently active user.
- Authentication-adjacent data should not persist beyond the browser tab.

It is intentionally a thin adapter. It does not provide encryption, synchronization, migration, expiration, eviction, or cross-tab state management. Consumers remain responsible for choosing an appropriate key, value shape, validation predicate, and storage lifetime.

## Architecture Overview

The adapter has three layers: a caller-provided contract, a lazy key resolver, and a guarded Web Storage boundary.

```mermaid
flowchart TD
    Caller["Feature storage utility"] --> Factory["createLocalStorageAdapter"]
    Factory --> Contract["LocalStorageAdapter contract"]
    Factory --> Resolver["Lazy key resolver"]
    Factory --> Guard["Storage access and error guard"]
    Resolver --> Key["Namespace plus base key"]
    Guard --> Backend{{"Selected backend?"}}
    Backend --> Local["window.localStorage"]
    Backend --> Session["window.sessionStorage"]
    Local --> Json["JSON serialization"]
    Session --> Json
    Json --> Validation["Optional runtime validation"]
    Validation --> Result["Value or null"]
```

### Runtime Boundaries

The adapter runs in a browser when a storage backend can be acquired. In server-side rendering, or when browser storage access throws, operations become safe no-ops:

- `load()` returns `null`.
- `save()` does nothing.
- `clear()` does nothing.
- `resolveKey()` still returns the calculated key because it only evaluates the configured namespace and base key.

```mermaid
flowchart LR
    Operation["load, save, or clear"] --> Environment{{"Browser window available?"}}
    Environment -->|"No"| Noop["Return safely"]
    Environment -->|"Yes"| Access["Acquire selected storage"]
    Access --> Available{{"Storage access succeeds?"}}
    Available -->|"No"| Noop
    Available -->|"Yes"| Execute["Perform guarded operation"]
    Execute --> Failure{{"Operation throws?"}}
    Failure -->|"Yes"| Warn["Warn and preserve application flow"]
    Failure -->|"No"| Complete["Return or complete"]
```

## Public API

### `WebStorageBackend`

The backend type accepts two values:

| Value | Storage lifetime | Recommended use |
| --- | --- | --- |
| `local` | Persists across browser sessions | UI preferences, chat-history metadata, and feature opt-ins |
| `session` | Cleared when the browser tab closes | Bearer tokens, act-as identity, proxy credentials, and other auth-adjacent values |

The default is `local`.

### `LocalStorageAdapter<T>`

The factory returns an adapter parameterized by the value type `T`.

| Method | Return type | Behavior |
| --- | --- | --- |
| `load()` | `T \| null` | Reads the current key, parses JSON, validates the result when configured, and returns `null` for missing or invalid data. |
| `save(value)` | `void` | Serializes `value` as JSON and writes it to the current key. |
| `clear()` | `void` | Removes the current key. |
| `resolveKey()` | `string` | Resolves the key for the current call, including the current namespace when one is configured. |

The interface deliberately represents missing, invalid, and unavailable data with `null` from `load()`. Callers do not need to distinguish between those conditions to safely recover a default value.

### `LocalStorageAdapterOptions<T>`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` | Required | Base storage key. |
| `namespace` | `() => string \| null \| undefined` | None | Optional function whose result is prepended to the base key with a dot separator. |
| `validate` | `(parsed: unknown) => parsed is T` | None | Runtime shape guard. A false result makes `load()` return `null`. |
| `logTag` | `string` | `[local-storage]` | Prefix used for parse, write, and clear warnings. |
| `backend` | `WebStorageBackend` | `local` | Selects persistent local storage or tab-scoped session storage. |

### `createLocalStorageAdapter<T>()`

The factory captures the options and returns an object implementing `LocalStorageAdapter<T>`. It does not access browser storage while the adapter is created. Storage access and namespace evaluation are deferred until `load()`, `save()`, or `clear()` is called.

## Key Resolution

The base key is used directly when no namespace is configured. When the namespace function returns a truthy string, the adapter constructs the key as `<namespace>.<key>`.

```mermaid
flowchart TD
    Start["Resolve key"] --> Namespace["Evaluate namespace function"]
    Namespace --> Present{{"Truth-y namespace?"}}
    Present -->|"Yes"| Qualified["namespace dot base key"]
    Present -->|"No"| Base["base key"]
    Qualified --> Return["Return resolved key"]
    Base --> Return
```

The namespace function is called on every operation rather than only once at factory creation. This supports a page whose active platform, tenant, or user identity changes during its lifetime. A later call can therefore read or write a different partition without creating a new adapter.

Because the namespace is evaluated repeatedly, it should be inexpensive and side-effect free. Consumers should also define a stable policy for empty strings and identity transitions so that data is not accidentally written to an unpartitioned key.

## Read Flow

`load()` follows this sequence:

1. Select the configured backend.
2. Return `null` if the browser or backend is unavailable.
3. Resolve the key for the current call.
4. Read the raw string with `getItem()`.
5. Return `null` when the key is absent or the stored string is empty.
6. Parse the string as JSON.
7. Run `validate()` when supplied.
8. Return the parsed value when valid.
9. Warn and return `null` if storage access, parsing, or validation throws.

```mermaid
flowchart TD
    Load["load()"] --> Storage["Get selected storage"]
    Storage --> Missing{{"Storage available?"}}
    Missing -->|"No"| NullOne["Return null"]
    Missing -->|"Yes"| Read["Read resolved key"]
    Read --> Empty{{"Value present?"}}
    Empty -->|"No"| NullTwo["Return null"]
    Empty -->|"Yes"| Parse["Parse JSON"]
    Parse --> Parsed{{"Parse succeeds?"}}
    Parsed -->|"No"| Warn["Warn and return null"]
    Parsed -->|"Yes"| Check{{"Validator configured?"}}
    Check -->|"No"| Value["Return parsed value"]
    Check -->|"Yes"| Validate["Run runtime validator"]
    Validate --> Valid{{"Shape valid?"}}
    Valid -->|"No"| NullThree["Return null"]
    Valid -->|"Yes"| Value
```

A failed validation is treated as an expected invalid-data result, not as an exception. The implementation returns `null` without warning for a normal falsey validator result. Exceptions raised by the validator are caught by the same read guard and produce a warning.

## Write and Clear Flows

`save(value)` resolves the current key, serializes the value with `JSON.stringify()`, and writes the resulting string. `clear()` resolves the current key and removes it. Both operations return `void`, and both suppress storage failures after emitting a diagnostic warning.

```mermaid
sequenceDiagram
    participant Feature as Feature utility
    participant Adapter as Local Storage Adapter
    participant Resolver as Key resolver
    participant Storage as Web Storage
    Feature->>Adapter: save(value)
    Adapter->>Resolver: Resolve current key
    Resolver-->>Adapter: Qualified or base key
    Adapter->>Storage: setItem(key, JSON value)
    alt Write fails
        Storage-->>Adapter: Throw storage or quota error
        Adapter-->>Feature: Warn and return
    else Write succeeds
        Storage-->>Adapter: Complete
        Adapter-->>Feature: Return
    end
    Feature->>Adapter: clear()
    Adapter->>Resolver: Resolve current key
    Resolver-->>Adapter: Qualified or base key
    Adapter->>Storage: removeItem(key)
    Storage-->>Adapter: Complete or throw
```

The adapter does not remove malformed data automatically during `load()`. This avoids making a read operation destructive and leaves cleanup or migration decisions to the feature that owns the stored value.

## Error Handling and SSR Safety

The implementation protects both storage acquisition and individual operations.

### Storage Acquisition

The internal storage selector first checks whether `window` exists. If it does not, it returns `null`, which makes the adapter safe to instantiate and call during server-side rendering.

If accessing `window.localStorage` or `window.sessionStorage` throws, the selector treats storage as unavailable. This covers browser modes where a storage object exists conceptually but is blocked by sandboxing, privacy settings, or policy restrictions.

### Operation Failures

Each operation has its own `try` and `catch` boundary:

- Read and JSON parse failures produce a warning and return `null`.
- Write failures produce a warning and do not throw to the caller.
- Clear failures produce a warning and do not throw to the caller.

Warnings include the configured diagnostic tag and the resolved key. Consumers should avoid placing secrets directly in keys because those keys can appear in console output when an operation fails.

## Backend Selection and Security Guidance

Persistent local storage is convenient but remains available after the browser session ends. Session storage limits the lifetime of a value to the current tab, reducing the period during which a stolen browser-side value can be recovered.

Use `backend: 'session'` for auth-adjacent values such as bearer tokens, impersonation identity, and proxy credentials. This is a lifetime reduction, not encryption or complete XSS protection. The adapter does not protect values from JavaScript executing in the same origin.

Use `backend: 'local'` for non-sensitive preferences and metadata that should survive a browser restart. A feature should not store secrets merely because the adapter makes persistence easy.

## Usage Pattern

The following example shows a typed preference adapter with runtime validation and a dynamic tenant namespace.

```typescript
import { createLocalStorageAdapter } from '@flamingo-stack/openframe-frontend-core/utils/local-storage-adapter'

type PanelPreferences = {
  compact: boolean
}

const panelPreferences = createLocalStorageAdapter<PanelPreferences>({
  key: 'panel-preferences',
  namespace: () => activeTenantId(),
  validate: (value): value is PanelPreferences => {
    return (
      typeof value === 'object' &&
      value !== null &&
      'compact' in value &&
      typeof value.compact === 'boolean'
    )
  },
})

const preferences = panelPreferences.load() ?? { compact: false }
panelPreferences.save({ compact: true })
panelPreferences.clear()
```

For an auth-adjacent value, select session storage explicitly and use a diagnostic tag that identifies the owning feature without exposing sensitive content.

```typescript
const proxyCredential = createLocalStorageAdapter<string>({
  key: 'proxy-credential',
  namespace: () => activeUserId(),
  backend: 'session',
  logTag: '[proxy-auth]',
  validate: (value): value is string => typeof value === 'string' && value.length > 0,
})
```

The import path shown above is illustrative of the library export shape. Consumers should use the package export configured by their application build rather than reaching into an unpublished source path.

## Integration Responsibilities

The adapter is a library utility rather than an application store. The consuming feature owns the following decisions:

- **Schema:** Define the TypeScript type and runtime validator.
- **Defaults:** Apply fallback values when `load()` returns `null`.
- **Migrations:** Detect and rewrite older schemas when compatibility is required.
- **Partitioning:** Select a namespace that prevents tenant or user data collisions.
- **Lifetime:** Choose local storage only when persistence is appropriate.
- **Secret handling:** Avoid sensitive values where possible and use session storage for auth-adjacent data when browser storage is required.
- **Concurrency:** Decide how to respond when another tab changes the same key.
- **Testing:** Use `resolveKey()` to assert key partitioning and mock the browser storage boundary.

## Testing Considerations

The public surface makes the important behaviors directly testable:

1. Mock `window.localStorage` and `window.sessionStorage` independently.
2. Verify the default backend is local storage.
3. Verify `backend: 'session'` uses session storage.
4. Verify `resolveKey()` changes when the namespace function changes.
5. Verify absent keys return `null`.
6. Verify valid JSON is returned unchanged in shape.
7. Verify malformed JSON returns `null` and emits a warning.
8. Verify a validator rejection returns `null`.
9. Verify `save()` serializes values with JSON.
10. Verify `clear()` removes only the currently resolved key.
11. Verify storage access, quota, and removal exceptions do not escape the adapter.
12. Verify calls made without `window` are safe.

A test should reset storage and mock call history between cases because the adapter intentionally uses the browser's global storage objects.

## Limitations and Non-Goals

- Values are JSON-only; functions, symbols, and other non-JSON values are not preserved.
- There is no built-in expiration or version field.
- There is no encryption or secret isolation.
- There is no automatic schema migration.
- There is no `storage` event subscription or cross-tab synchronization.
- There is no retry or quota eviction policy.
- A namespace change changes the key immediately; it does not migrate data between namespaces.
- A validator rejection does not delete the rejected value.

These constraints keep the adapter predictable and small. Features that need richer lifecycle behavior should layer it above this primitive rather than assuming the adapter provides it.

## Source Reference

The implementation and its inline design notes are maintained in the OpenFrame OSS Library:

- [`openframe-frontend-core/src/utils/local-storage-adapter.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/local-storage-adapter.ts)

The Local Storage Adapter is consumed as part of the pinned `@flamingo-stack/openframe-frontend-core` dependency of OpenFrame OSS Frontend.
