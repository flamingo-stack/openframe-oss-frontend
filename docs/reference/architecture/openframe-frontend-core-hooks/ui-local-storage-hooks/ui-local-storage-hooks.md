# Ui Local Storage Hooks

The Ui Local Storage Hooks module provides a React hook for keeping typed component state synchronized with browser `localStorage`. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame web application through the frontend core hooks package.

The module currently exposes one public type, `UseLocalStorageOptions`, alongside the `useLocalStorage` hook implementation in the upstream source file: [use-local-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-local-storage.ts).

## Purpose And Scope

`useLocalStorage` presents a state API shaped like React's `useState` while adding persistence and synchronization behavior:

- Reads the initial value from `localStorage` during the first render.
- Falls back to the supplied `initialValue` when no usable stored value is available.
- Persists subsequent state changes through the shared local-storage adapter.
- Responds to native browser `storage` events.
- Responds to the application-specific `localStorageUpdate` event.
- Reuses the adapter for decoding, validation, and writes rather than duplicating storage logic in the hook.
- Prevents a state update received from storage from being written back as a new storage mutation.

The hook is a client-side browser primitive. It does not provide server persistence, cross-device synchronization, or schema migration by itself.

## Module Architecture

The hook separates React lifecycle concerns from storage concerns. React owns the in-memory value and subscriptions, while the shared adapter owns the storage read and write path. The event utility extracts the key from custom update events.

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useLocalStorage Hook"]
    Hook --> State["React State"]
    Hook --> Adapter["Local Storage Adapter"]
    Adapter --> Browser["Browser localStorage"]
    Browser --> Native["Native storage event"]
    EventBus["localStorageUpdate event"] --> EventReader["Storage Event Detail Reader"]
    Native --> Hook
    EventReader --> Hook
    Hook --> State
```

The adapter and event-detail reader are implementation dependencies of the upstream library. Their internal APIs are intentionally not reimplemented in this module.

## Public API

### `UseLocalStorageOptions<T>`

The public options interface contains one optional runtime guard:

```typescript
interface UseLocalStorageOptions<T> {
  validate?: (parsed: unknown) => parsed is T;
}
```

`validate` is applied to values decoded from storage during the initial load and during synchronization updates. When the guard returns `false`, the stored value is discarded and the hook falls back to `initialValue`.

A validator should be stable, preferably declared at module scope or memoized with `useCallback`. The hook includes the validator in the memoization key for its storage adapter, so an inline predicate can recreate the adapter and re-register listeners on every render.

### `useLocalStorage<T>`

```typescript
function useLocalStorage<T>(
  key: string,
  initialValue: T,
  options?: UseLocalStorageOptions<T>,
): [T, (value: T | ((val: T) => T)) => void]
```

Parameters:

- `key`: The browser `localStorage` key to read and write.
- `initialValue`: The in-memory fallback when the key is absent or the stored payload fails validation.
- `options`: Optional configuration, currently limited to the `validate` type guard.

Returns:

- The current stored-or-fallback value.
- A setter accepting either a direct value or an updater function, matching the useful calling forms of React's state setter.

## Initialization And Persistence Flow

Initialization is synchronous from the hook's perspective. The `useState` initializer calls the adapter's `load` method once for the initial state and uses `initialValue` when the result is nullish. The initial value itself is also retained in a ref so that a later key removal can reset state without causing listener re-registration when callers pass object or array literals.

```mermaid
flowchart TD
    Render["Initial Render"] --> Load["Adapter load"]
    Load --> Available{{"Stored value available?"}}
    Available -->|"Yes"| Stored["Initialize with stored value"]
    Available -->|"No"| Fallback["Initialize with initialValue"]
    Stored --> Effects["Register effects"]
    Fallback --> Effects
    Effects --> Change{{"State changes?"}}
    Change -->|"Normal update"| Save["Adapter save"]
    Change -->|"Storage-originated update"| Skip["Skip write-back"]
```

The persistence effect runs after initialization and saves normal state changes. The implementation marks updates received from storage events with a ref; the next persistence effect consumes that marker and returns without saving. This prevents an event loop in which an external update is immediately written again.

## Cross-Context Synchronization

The hook subscribes to two window events for the selected key:

1. The browser `storage` event.
2. The application-specific `localStorageUpdate` event.

Both paths use the same sequence:

1. Ignore events for another key.
2. Read the current value again through the adapter.
3. Mark the update as storage-originated.
4. Update React state with the loaded value or the latest `initialValue` fallback.
5. Let the persistence effect skip the corresponding write.

This design makes the adapter the single decode and validation path for both first reads and updates.

```mermaid
sequenceDiagram
    participant Source as External Context
    participant Window as Browser Window
    participant Hook as useLocalStorage
    participant Adapter as Storage Adapter
    participant React as React State

    Source->>Window: Change selected key
    Window-->>Hook: storage or localStorageUpdate event
    Hook->>Hook: Check event key
    Hook->>Adapter: load()
    Adapter-->>Hook: Valid value or null
    Hook->>React: Set value and mark storage origin
    React-->>Hook: Persistence effect runs
    Hook->>Hook: Skip write-back
```

For a removed key, the adapter read returns no value and the hook resets to the current fallback held in `initialValueRef`. The listener cleanup removes both event subscriptions when the key or memoized adapter changes or when the component unmounts.

## Setter Behavior

The returned setter accepts either of these forms:

- A direct value of type `T`.
- A function receiving the current value and returning the next value.

The setter computes the next value and updates React state. Storage persistence is deliberately performed by the state-change effect rather than directly inside the setter. This keeps direct and functional updates on the same persistence path and allows storage-originated updates to be excluded consistently.

If computing the next value throws, the setter catches the error and logs it with the affected key instead of allowing the exception to escape from the setter call.

## Validation And Data Integrity

TypeScript generics describe the expected value at compile time, but values in `localStorage` are serialized data and can be changed by older application versions, another writer, or browser tooling. The `validate` option supplies the runtime boundary check.

Use a validator when:

- The persisted value is an object or array.
- The payload has versioned or evolving fields.
- More than one application version may write the key.
- The key can be modified outside the component that owns the hook.

Without a validator, the hook trusts the decoded JSON to have the expected shape, as documented by the public option comments. A failed validation uses the supplied fallback; the hook does not perform migration or repair of the invalid payload.

## Lifecycle And Dependency Model

The implementation uses these React primitives:

- `useRef` stores the latest fallback and event-origin marker without triggering renders.
- `useEffect` updates the fallback ref, installs and removes listeners, and persists normal state changes.
- `useMemo` keeps one adapter instance for a stable `key` and `validate` pair.
- `useState` performs the lazy first read and stores the current value.

The listener effect depends on `key` and the memoized adapter. The persistence effect depends on the adapter and current state. Keeping `validate` stable is therefore important for predictable subscription lifetime and avoids unnecessary storage adapter recreation.

## Operational Considerations

### Browser And Server Rendering

The hook is declared as a client module. The adapter owns the storage access boundary and the source comments identify it as the location for the server-rendering guard. Consumers should use the hook only in client-capable React code and should not assume that server rendering can access browser storage.

### Storage Quota And Write Failures

The source delegates quota-safe writes to the local-storage adapter. Consumers should treat persistence as best effort: the in-memory React state remains the immediate source of rendered state even when browser storage cannot accept a write.

### Key Design

Keys should be stable, intentionally namespaced, and associated with one value shape. Changing the shape behind an existing key should be paired with a validator and, where needed, an application-level migration or a new key.

### Sensitive Data

`localStorage` is readable by JavaScript running in the same origin and is not an appropriate location for secrets, credentials, or other data requiring confidentiality. This hook provides convenience persistence, not encryption or access control.

## Example Usage

The following example shows a stable validator for a small persisted preference object:

```typescript
import { useLocalStorage } from '@flamingo-stack/openframe-frontend-core'

type PanelPreferences = {
  collapsed: boolean
}

const isPanelPreferences = (value: unknown): value is PanelPreferences => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return typeof candidate.collapsed === 'boolean'
}

function Panel() {
  const [preferences, setPreferences] = useLocalStorage<PanelPreferences>(
    'openframe.panel-preferences',
    { collapsed: false },
    { validate: isPanelPreferences },
  )

  return {
    collapsed: preferences.collapsed,
    toggle: () => setPreferences((current) => ({
      collapsed: !current.collapsed,
    })),
  }
}
```

The example uses the published frontend-core package because the hook is supplied by the upstream `openframe-oss-lib` repository rather than defined locally in this application repository.

## Failure And Recovery Behavior

| Situation | Result |
|---|---|
| Key is absent on first render | State uses `initialValue`. |
| Stored JSON is rejected by `validate` | Adapter load is treated as unusable and state falls back to `initialValue`. |
| Another context updates the selected key | The hook reloads through the adapter and updates React state. |
| Another context removes the selected key | The hook resets to the latest `initialValue`. |
| State came from a storage event | The next persistence effect skips its write. |
| Functional setter calculation throws | The hook logs an error and does not apply the calculated update. |
| Browser storage cannot persist a write | The adapter handles the storage write path; rendered React state remains managed in memory. |

## Relationship To The Frontend Platform

Ui Local Storage Hooks is one of the UI hook groups in `openframe-frontend-core-hooks`. It is adjacent in the module tree to other UI concerns such as document theme, responsive breakpoints, focus management, and window sizing, but it is independent of those hooks. Its direct storage-related collaborators are the frontend-core local-storage adapter and storage-event utility.

At the repository level, this application consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview version recorded in the repository ecosystem metadata. The hook's implementation and source ownership remain in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), while this repository runs it from its web application.

## Source Reference

- [Upstream `use-local-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-local-storage.ts)
