# Embed Auth Adapter Registry

The Embed Auth Adapter Registry is a small runtime coordination utility from the OpenFrame Frontend Core library. It provides a shared browser-global slot for an embed host's authentication adapter and a cross-bundle notification mechanism for consumers that need to react when that adapter is registered, replaced, or cleared.

The module is consumed by OpenFrame OSS Frontend applications through the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-auth-adapter-registry.ts).

## Purpose and Scope

Embedded OpenFrame experiences can be assembled from multiple library entry points, such as utility and chat entry points. A bundler may place the same source module into more than one chunk. If the adapter were stored in a module-local variable, each copy could observe a different value:

- The host could register an adapter through one bundle copy.
- An authenticated fetch implementation in another copy could read an empty slot.
- Requests could then fall back to same-origin behavior without the host credentials or refresh path supplied by the adapter.

The Embed Auth Adapter Registry avoids that split-brain state by storing both the adapter and its listener set on `globalThis`. Every module copy in the same JavaScript realm therefore reads the same slot and receives the same change notifications.

This module does not define the adapter's shape, perform authentication, make network requests, or persist credentials. It only coordinates registration state. The caller supplies the adapter type at read time, while the registry stores the value as an opaque `unknown`.

## Position in the Frontend Architecture

The registry sits between the embedding host and authentication-aware frontend utilities. The host-side registration mechanism writes the adapter. Consumers such as authenticated asset or request helpers read the adapter and subscribe to changes without importing one another through the registry.

```mermaid
flowchart LR
    Host["Embed Host"] -->|"register, replace, or clear"| Writer["writeRegisteredAdapter"]
    Writer --> Slot["globalThis adapter slot"]
    Writer --> Events["globalThis listener set"]
    Slot --> Reader["readRegisteredAdapter"]
    Events --> Subscriber["subscribeRegisteredAdapter"]
    Reader --> AuthFetch["Embed-authenticated fetch consumers"]
    Subscriber --> AuthFetch
```

The implementation is part of the `openframe-frontend-core` library consumed by this repository. The surrounding module tree identifies authenticated fetching, proxy-auth storage, URL conversion, and embed content fetching as neighboring concerns, but the registry itself remains deliberately independent of those modules.

## Core Design

### Shared Global Slot

The adapter is stored under the `globalThis` property `__embedAuthedFetchAdapter__`. The property is intentionally not exported as a public constant. Callers interact with it through the registry functions.

The slot accepts either an adapter value or `null`. Because the registry does not know the adapter's contract, writes accept `unknown` and reads use a caller-provided generic type. This keeps the registry reusable across hosts while leaving adapter validation and behavior to the integration layer.

### Shared Listener Set

Listeners are stored under the `globalThis` property `__embedAuthedFetchAdapterListeners__`. The set is created lazily the first time subscription or notification handling needs it.

A `Set` gives each callback one registration at a time. Re-adding the same function does not create duplicate entries, and unsubscribe removes that function from the shared set.

### Cross-Entry-Point Coordination

The registry has no imports. This is an architectural property, not just an implementation convenience: authentication-aware readers can use the registry without introducing a dependency between those readers. More importantly, multiple bundled copies converge on the same global slot and listener set.

```mermaid
flowchart TD
    CopyA["Utility bundle copy"] --> GlobalSlot["Shared globalThis state"]
    CopyB["Chat bundle copy"] --> GlobalSlot
    GlobalSlot --> AdapterValue["Registered adapter value"]
    GlobalSlot --> ListenerSet["Registered listener callbacks"]
    AdapterValue --> ReadA["Reader in copy A"]
    AdapterValue --> ReadB["Reader in copy B"]
    ListenerSet --> NotifyA["Subscriber in copy A"]
    ListenerSet --> NotifyB["Subscriber in copy B"]
```

## Public Operations

### `readRegisteredAdapter<T>()`

Reads the currently registered adapter from the shared global slot.

- **Return value:** `T | null`.
- **Empty state:** Missing, `undefined`, or explicitly cleared values are normalized to `null`.
- **Typing:** `T` is selected by the caller because the registry intentionally does not define the adapter contract.
- **Server-safe behavior:** When `globalThis` is unavailable, the function returns `null`.
- **Side effects:** None.

The normalization means consumers can use a single null check for both initial state and cleared state.

### `writeRegisteredAdapter(adapter)`

Stores an adapter value or `null` in the shared global slot and notifies every registered listener.

- **Input:** `unknown`, including `null` to clear the registration.
- **Storage:** The value is assigned to `globalThis.__embedAuthedFetchAdapter__`.
- **Notification:** All listeners currently present in the shared listener set are invoked after the assignment.
- **Server-safe behavior:** When `globalThis` is unavailable, the function returns without storing or notifying.
- **Return value:** `void`.

The function does not compare the new value with the old value. A write is therefore treated as a change notification even when the same adapter is written again.

### `subscribeRegisteredAdapter(listener)`

Adds a callback to the shared listener set and returns an unsubscribe function.

- **Input:** A zero-argument callback.
- **Notification timing:** The callback is not invoked during subscription; it runs on later writes.
- **Return value:** An idempotent-in-practice removal closure that deletes the callback from the set.
- **Server-safe behavior:** When `globalThis` is unavailable, it returns a no-op unsubscribe function.
- **Callback arguments:** None. A listener that needs the current adapter should call `readRegisteredAdapter<T>()` when notified.

## Registration and Notification Flow

The following sequence describes the normal lifecycle without assuming a particular adapter implementation.

```mermaid
sequenceDiagram
    participant Host as Embed Host
    participant Writer as Registry Writer
    participant Global as Shared globalThis State
    participant Consumer as Auth Consumer
    participant Listener as Change Listener

    Consumer->>Listener: subscribeRegisteredAdapter(callback)
    Listener->>Global: Add callback to shared Set
    Host->>Writer: writeRegisteredAdapter(adapter)
    Writer->>Global: Store adapter in shared slot
    Writer->>Global: Snapshot listener Set
    Global-->>Listener: Invoke callback
    Listener->>Global: readRegisteredAdapter<T>()
    Global-->>Listener: Return adapter or null
    Consumer->>Global: readRegisteredAdapter<T>()
    Global-->>Consumer: Return current adapter
```

The writer snapshots the listener set before iterating by using a shallow copy. This allows listener callbacks to unsubscribe or otherwise alter the live set without changing the collection being traversed for the current notification cycle.

## State Model

The registry has three meaningful states:

1. **Uninitialized:** The adapter property is absent. A read returns `null`.
2. **Registered:** The adapter property contains the opaque adapter value supplied by the host. A read returns that value under the caller's chosen type.
3. **Cleared:** The writer stores `null`. A read returns `null`, and listeners are still notified.

The listener set is independent of the adapter state. Clearing the adapter does not clear subscribers, so long-lived consumers can remain subscribed across host re-authentication or adapter replacement.

```mermaid
stateDiagram-v2
    [*] --> Uninitialized
    Uninitialized --> Registered: "write adapter"
    Registered --> Registered: "replace adapter"
    Registered --> Cleared: "write null"
    Cleared --> Registered: "write adapter"
    Cleared --> Cleared: "write null"
    Uninitialized --> Uninitialized: "read returns null"
```

## Runtime and Bundling Considerations

### JavaScript Realm Boundary

The shared state is global to the JavaScript realm in which the code runs. Separate browser tabs, workers, or isolated realms do not automatically share the slot. The registry is designed to solve duplicate module copies within one realm, not to provide cross-context synchronization.

### Server Rendering and Non-Browser Execution

Every public operation checks for `globalThis` before using it. Reads return `null` without a global object, writes do nothing, and subscriptions return a no-op cleanup function. Consumers can therefore initialize or clean up subscriptions without adding a separate environment guard around these registry calls.

### Adapter Opacity

The registry performs no runtime validation and makes no assumptions about methods, credentials, refresh behavior, or transport. Integrations should ensure that the value written by the host matches the contract expected by the consuming authentication utility. The generic read type is a compile-time assertion, not a runtime check.

## Error and Callback Behavior

The registry does not catch exceptions thrown by listeners. A listener exception can interrupt the remaining listener iteration and propagate to the caller of `writeRegisteredAdapter`. Listener implementations should therefore be small and defensive, especially when they perform follow-up work.

The registry also does not queue notifications, debounce writes, or replay the current value to a newly subscribed listener. Consumers that need the current state should combine an immediate read with a subscription:

1. Read the adapter during initialization.
2. Subscribe for subsequent writes.
3. Read again inside the callback.
4. Unsubscribe when the consumer is disposed.

## Integration Guidance

### For Host Integrations

- Register the adapter through the public writer used by the host integration rather than mutating the global property directly.
- Use `null` to clear a registration when the host session or authentication bridge is no longer available.
- Treat replacement as a normal operation; consumers are notified for every write.
- Keep the adapter object compatible with the contract expected by the authentication-aware consumer.

### For Consumers

- Use `readRegisteredAdapter<T>()` for the current value.
- Subscribe only while the consuming component, hook, or service is active.
- Always retain and call the returned unsubscribe function during teardown.
- Re-read the adapter in the callback instead of relying on a stale closure.
- Handle `null` as a normal unauthenticated or unavailable state.

```typescript
const adapter = readRegisteredAdapter<HostAuthAdapter>();
const unsubscribe = subscribeRegisteredAdapter(() => {
  const currentAdapter = readRegisteredAdapter<HostAuthAdapter>();
  // Reconfigure the consumer for the current adapter state.
});

// Call unsubscribe when the consumer is disposed.
```

The `HostAuthAdapter` name in this example is illustrative; this registry file does not export or define that type. The concrete adapter type must come from the integration contract used by the consuming application.

## Operational Invariants

The implementation relies on the following invariants:

- All copies in one JavaScript realm use the same adapter property name.
- All copies in one JavaScript realm use the same listener property name.
- A missing adapter and an explicitly cleared adapter are both observed as `null`.
- A successful write notifies the listeners that were registered at notification time.
- Unsubscribing removes only the supplied callback and does not affect the adapter value or other listeners.
- The registry remains free of imports, preventing an authentication utility dependency cycle through this coordination layer.

## Testing and Troubleshooting Checklist

When diagnosing an embed authentication integration, verify the following in order:

1. The host writes through the expected registration path.
2. The writer and reader execute in the same JavaScript realm.
3. Both bundled entry points resolve the same global property names.
4. A reader observes a non-null value after registration.
5. A subscribed consumer receives a callback after replacement and clearing.
6. The consumer calls the unsubscribe function during teardown.
7. The adapter contract used by the consumer matches the object supplied by the host.

A null value observed by one bundle copy but not another usually indicates direct mutation outside the registry, different realm boundaries, or an integration that bypasses the shared writer. A value that is present but unusable points to an adapter contract mismatch, which this deliberately opaque registry cannot detect.

## Source Ownership and Dependency Context

The implementation documented here belongs to the OpenFrame OSS Library's `openframe-frontend-core` package, not to application-specific frontend code. OpenFrame OSS Frontend consumes that package at the pinned prerelease dependency recorded for the repository. The module's neighboring embed utilities provide request, content, URL, and proxy-auth behavior; this registry supplies only the shared adapter state and change signal those behaviors can use.
