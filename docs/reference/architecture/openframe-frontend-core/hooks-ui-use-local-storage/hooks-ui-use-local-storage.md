# Hooks Ui Use Local Storage

The Hooks Ui Use Local Storage module provides a React client hook for keeping typed component state backed by browser storage. It initializes state from storage, persists local updates as JSON, validates decoded values when a guard is supplied, and synchronizes changes reported by browser or application-level storage events.

The module is implemented in the OpenFrame Frontend Core library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package. The source file is [use-local-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-local-storage.ts).

## Purpose And Scope

Hooks Ui Use Local Storage is a state-and-persistence boundary for client-side UI preferences and other non-authoritative browser-local values. It combines three concerns:

- A React state tuple with a setter API compatible with `useState`.
- JSON serialization through the shared `createLocalStorageAdapter` utility.
- Synchronization from both native `storage` events and the custom `localStorageUpdate` event.

The hook does not provide server persistence, conflict resolution, encryption, or cross-device synchronization. Values remain subject to browser storage availability, quota, and lifetime rules.

## Architecture Overview

The hook delegates storage mechanics to the library adapter and delegates custom-event payload parsing to the storage-event utility. This keeps decoding, validation, browser-environment checks, and write failure handling in shared code.

```mermaid
flowchart TD
    Caller["React Component"] --> Hook["useLocalStorage Hook"]
    Hook --> State["React State"]
    Hook --> Adapter["createLocalStorageAdapter"]
    Adapter --> Browser["Browser Web Storage"]
    Browser --> Native["Native storage Event"]
    App["Application Storage Writer"] --> Custom["localStorageUpdate Event"]
    Native --> Hook
    Custom --> Parser["readLocalStorageUpdateDetail"]
    Parser --> Hook
```

The adapter and event utility are defined in OpenFrame Frontend Core:

- [`createLocalStorageAdapter`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/local-storage-adapter.ts) provides `load`, `save`, `clear`, and key resolution behavior.
- [`readLocalStorageUpdateDetail`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/storage-event.ts) validates the shape of custom event details.

## Core API

### `UseLocalStorageOptions<T>`

`UseLocalStorageOptions<T>` is the module's documented core component. It accepts one optional property:

| Property | Type | Behavior |
| --- | --- | --- |
| `validate` | `(parsed: unknown) => parsed is T` | Checks every decoded storage value. A false result causes the hook to use `initialValue`. |

The validator is applied on the initial read and on every synchronization read. It should be stable, preferably defined at module scope or memoized with `useCallback`; changing its identity causes the adapter and event subscriptions to be recreated.

### `useLocalStorage`

Although the core component inventory identifies the options interface, the same source file exports the hook used at runtime:

```typescript
useLocalStorage<T>(
  key: string,
  initialValue: T,
  options?: UseLocalStorageOptions<T>,
): [T, (value: T | ((val: T) => T)) => void]
```

Parameters:

- `key`: The browser storage key.
- `initialValue`: The fallback used when storage is unavailable, empty, invalid, or cleared.
- `options`: Optional runtime validation configuration.

The return value is a two-item tuple: the current value and a setter. The setter accepts either a replacement value or an updater function receiving the current value, matching the shape of a React state setter.

## Initialization And Persistence Flow

The hook creates its adapter with `useMemo`, keyed by `key` and the validator identity. State uses a lazy initializer, so the first render synchronously calls `storage.load()` and falls back to `initialValue` when the result is `null`.

```mermaid
flowchart TD
    Start["Component Renders"] --> Create["Create Or Reuse Adapter"]
    Create --> Load["Adapter Loads Raw Value"]
    Load --> Available{{"Storage Available?"}}
    Available -->|"No"| Fallback["Use Initial Value"]
    Available -->|"Yes"| Parse["Parse JSON"]
    Parse --> Valid{{"Validation Passes?"}}
    Valid -->|"No"| Fallback
    Valid -->|"Yes"| Hydrate["Hydrate React State"]
    Fallback --> Hydrate
    Hydrate --> Render["Return State And Setter"]
    Render --> Change["Setter Updates State"]
    Change --> Save["Effect Serializes And Saves"]
```

The persistence effect intentionally skips writes caused by a storage event. Without that guard, an external update would be read, placed into state, and immediately written back by the receiving instance.

## Cross-Context Synchronization

The hook registers two listeners while mounted:

1. `storage`, the browser event used for native storage changes.
2. `localStorageUpdate`, an application-level event whose `detail` contains a storage `key` and serialized `newValue`.

Both listeners only react when the reported key matches the hook's `key`. The event payload is not decoded directly. Instead, the hook calls `storage.load()`, which gives initial reads and event-driven reads the same JSON parsing and validation behavior.

```mermaid
sequenceDiagram
    participant Writer as "Writing Context"
    participant Storage as "Browser Storage"
    participant Event as "Storage Event System"
    participant Hook as "Hooks Ui Use Local Storage"
    participant React as "React State"

    Writer->>Storage: "Write serialized value"
    Writer->>Event: "Report native or custom update"
    Event-->>Hook: "Event identifies changed key"
    Hook->>Storage: "Load and validate current value"
    Storage-->>Hook: "Typed value or null"
    Hook->>React: "Set value without write-back"
    React-->>Hook: "Persistence effect skips storage-event update"
```

A removed key is represented by `null` from the adapter. The hook then resets state to the latest `initialValue` held in `initialValueRef`, rather than the value captured when the listener was first registered. This avoids re-registering listeners when callers provide a new object or array as the initial value.

The effect cleanup removes both listeners when the key or adapter changes and when the component unmounts.

## Storage Adapter Contract

The hook constructs `createLocalStorageAdapter<T>` with the requested key, the optional validator, and a diagnostic log tag in the form `[useLocalStorage:<key>]`. The adapter exposes this contract:

| Operation | Result | Hook Usage |
| --- | --- | --- |
| `load()` | `T` or `null` | Lazy initialization and event synchronization |
| `save(value)` | `void` | Persistence effect after local state changes |
| `clear()` | `void` | Available through the adapter contract; not called by the hook setter |
| `resolveKey()` | Resolved key string | Adapter utility and diagnostics |

The adapter checks for an available storage backend before accessing browser APIs. It parses JSON on reads, returns `null` for missing or invalid values, and catches parse, write, and clear failures with `console.warn` diagnostics. The hook therefore degrades to in-memory React state when storage is unavailable or cannot be used.

The adapter also supports options such as dynamic namespaces and a session-storage backend, but Hooks Ui Use Local Storage invokes it with the default local-storage backend and a fixed key.

## Runtime Validation And Versioning

TypeScript's generic parameter does not validate data already present in a browser's storage. A stale deployment, another application writer, or a manually edited value can leave JSON with the wrong shape. The `validate` predicate is the runtime boundary for those cases.

A guard should return `true` only for values that are safe to use as `T`:

```typescript
const isPanelPreferences = (value: unknown): value is PanelPreferences => {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.compact === 'boolean';
};

const [preferences, setPreferences] = useLocalStorage(
  'panel-preferences',
  { compact: false },
  { validate: isPanelPreferences },
);
```

If validation fails, `load()` returns `null`, and the hook uses `initialValue`. The same fallback applies to missing keys, malformed JSON, unavailable storage, and storage reads that throw.

## Setter Behavior

The returned setter supports both forms below:

```typescript
setPreferences({ compact: true });
setPreferences((current) => ({ ...current, compact: false }));
```

The setter computes the next value from the current render's `storedValue` and calls `setStoredValue`. The persistence effect then serializes the resulting state. If the updater function throws, the setter catches the error and reports it with `console.error`; state is not updated by that failed call.

Storage write errors are handled separately by the adapter. A failed write does not prevent the React state update, so the UI can continue operating even when persistence is unavailable.

## Lifecycle And State Guards

The implementation uses three refs to control lifecycle behavior:

- `initialValueRef` stores the latest fallback for a key-cleared event without making the listener effect depend on object or array identity.
- `isInitialized` records that the lazy `useState` initializer has already loaded storage. It is initialized to `true` because initialization occurs synchronously in that initializer.
- `isFromStorageEvent` marks state changes originating from either synchronization event so the save effect does not echo them back to storage.

The adapter is memoized by `[key, validate]`. Consequently, changing the key or validator creates a new adapter and causes the synchronization and persistence effects to follow that new storage target.

## Failure And Edge-Case Behavior

| Situation | Result |
| --- | --- |
| Key does not exist | `initialValue` is returned; the normal persistence effect can save it. |
| Storage API is unavailable | Reads return `null` and writes are ignored; React state still works. |
| Stored JSON is malformed | Adapter logs a warning and returns `null`. |
| `validate` rejects decoded data | The value is discarded and the hook falls back to `initialValue`. |
| Storage write exceeds quota or throws | Adapter logs a warning; the in-memory state update remains available. |
| Matching native storage event arrives | Current storage is reloaded and validated, then state is replaced. |
| Matching custom event has malformed detail | Event parser returns `null`, so the hook ignores it. |
| Matching key is removed | State resets to the latest `initialValue`. |
| Unrelated key changes | The event is ignored. |
| Setter updater throws | The setter logs an error and leaves state unchanged. |

## Integration Guidance

Use Hooks Ui Use Local Storage for values that are useful across reloads within the same browser storage scope, such as UI display preferences, dismissed local prompts, or lightweight view settings.

Recommended practices:

- Use a namespaced, stable key to avoid collisions.
- Supply `validate` whenever the stored shape can change between releases or can be written by more than one producer.
- Keep `validate` identity stable to avoid repeated adapter creation and listener re-subscription.
- Treat `initialValue` as a recovery value, not as a migration system. If older data needs transformation, validate and migrate it before passing it to the hook or use a versioned payload guard.
- Do not store secrets, credentials, or authoritative business records in browser local storage.
- Keep persisted values JSON-serializable because the adapter uses `JSON.stringify` and `JSON.parse`.
- Remember that persistence is best-effort and browser-scoped; callers should remain correct if the value disappears.

## Testing Considerations

Tests should cover both the React contract and the adapter boundary:

- First render with no stored key returns `initialValue`.
- A valid serialized value hydrates state.
- Malformed JSON and rejected validation both fall back safely.
- Direct setter calls persist the next value.
- Functional setters receive the current value.
- Native `storage` events update only matching keys.
- Valid `localStorageUpdate` events update state through a fresh adapter read.
- Invalid custom event details are ignored.
- A removed key restores the latest initial value.
- Event listeners are removed on unmount or key change.
- Storage write failures do not prevent React state updates.

Because the hook is marked `'use client'` and the adapter checks for browser storage before access, server-rendering environments should exercise the fallback path rather than assuming a `window` or storage backend exists.

## Module Boundaries And Dependencies

Hooks Ui Use Local Storage has a deliberately small runtime boundary:

- **React:** `useEffect`, `useMemo`, `useRef`, and `useState` provide lifecycle, memoization, mutable references, and state.
- **OpenFrame Frontend Core local-storage adapter:** owns storage access, JSON encoding, validation invocation, backend availability, and diagnostics.
- **OpenFrame Frontend Core storage-event parser:** validates custom event details before the hook responds.
- **Browser event system:** supplies native `storage` and application-dispatched `localStorageUpdate` notifications.

The consuming application receives the hook through the repository's pinned OpenFrame Frontend Core dependency. The implementation itself belongs to the OpenFrame Frontend Core library, so changes to adapter semantics or event-detail validation should be reviewed as library changes rather than duplicated in application code.

## Summary

Hooks Ui Use Local Storage presents local browser persistence as a React state tuple. Its key design decisions are lazy initialization, one shared adapter decode path, optional runtime shape validation, explicit event filtering, and suppression of write-back for externally sourced updates. Together these behaviors make local UI state convenient while preserving safe fallbacks when stored data or browser storage cannot be trusted.
