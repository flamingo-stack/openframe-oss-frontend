# Utils Embed Auth Adapter Registry

The Utils Embed Auth Adapter Registry module provides the shared registration slot used by embedded OpenFrame consumers to publish an authentication adapter and by other library utilities to observe changes to that adapter. Its implementation is intentionally small, but it solves an important runtime problem: multiple package entry points or separately bundled chunks must see the same adapter instance and the same change notifications.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is executed by applications in this repository through the library dependency.

## Purpose And Scope

The Utils Embed Auth Adapter Registry module has three responsibilities:

- Read the currently registered authentication adapter.
- Replace or clear the registered adapter.
- Notify subscribers when registration, replacement, or clearing occurs.

The registry does not define the adapter's shape. Instead, `readRegisteredAdapter` is generic and lets the caller provide the expected type. This keeps the registry independent from authentication implementations and prevents the utility from importing application-specific authentication code.

The registry is also not an authentication client. It does not issue credentials, refresh tokens, make network requests, or persist state. It is a cross-bundle coordination mechanism for those features.

## Library Source

The implementation is defined in the OpenFrame OSS Library:

[Embed Auth Adapter Registry source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-auth-adapter-registry.ts)

## Architecture Overview

The registry stores its state on `globalThis` rather than in module-local variables. This makes the state accessible to every copy of the utility that a bundler may place in a different chunk or expose through a different library entry point.

```mermaid
flowchart LR
    Host["Embedded Host"] -->|"writeRegisteredAdapter"| Global["globalThis Registry Slot"]
    Global -->|"readRegisteredAdapter"| Reader["Authentication Consumer"]
    Global -->|"notify listeners"| Subscribers["Registered Subscribers"]
    Subscribers -->|"unsubscribe"| Global
```

### Why Global State Is Required

The library can expose multiple entry points, such as utility and component entry points. A bundler may inline the registry source into more than one output chunk. Each chunk can then have its own module scope.

If the adapter were held in a module-local variable, the following failure could occur:

1. The host registers the adapter through one copy of the module.
2. An authentication-aware fetch helper runs through another copy.
3. The fetch helper reads the local state of its own copy and sees no adapter.
4. Requests omit the expected authentication behavior and cannot coordinate refreshes.

By placing both the adapter and listener set on `globalThis`, all copies converge on the same runtime state.

## Core Components

### `readRegisteredAdapter`

`readRegisteredAdapter<T>()` returns the currently registered adapter as `T | null`.

Behavior:

- Returns `null` when no adapter has been registered.
- Converts an absent or undefined global slot to `null`.
- Returns `null` during environments without `globalThis`, such as an incompatible server or evaluation context.
- Does not validate or inspect the adapter shape.

The caller owns the type parameter because the registry is deliberately unaware of the authentication contract.

### `writeRegisteredAdapter`

`writeRegisteredAdapter(adapter: unknown)` stores an adapter or `null` in the shared global slot.

After storing the value, it invokes every current listener. Notifications are emitted for all writes, including:

- Initial registration.
- Replacement of an existing adapter.
- Clearing the adapter by writing `null`.

The function iterates over a shallow copy of the listener set. This allows listeners to add or remove subscriptions while notifications are being delivered without invalidating the iteration.

### `subscribeRegisteredAdapter`

`subscribeRegisteredAdapter(listener: () => void)` adds a listener to the shared listener set and returns an unsubscribe function.

Behavior:

- A listener is called after every adapter write.
- Duplicate registration of the same function is idempotent because listeners are stored in a `Set`.
- Calling the returned unsubscribe function removes that listener.
- In an environment without `globalThis`, it returns a no-op unsubscribe function.

The subscription callback receives no adapter argument. Subscribers should call `readRegisteredAdapter` when notified so that they read the current value from the same shared slot.

## Runtime State Model

The module uses two well-known keys on `globalThis`:

| Key | Runtime value | Responsibility |
| --- | --- | --- |
| `__embedAuthedFetchAdapter__` | Adapter or `null` | Stores the current host authentication adapter. |
| `__embedAuthedFetchAdapterListeners__` | `Set<() => void>` | Stores listeners that must hear about adapter changes. |

The listener set is created lazily. Reading the adapter does not create it; subscribing creates it only when needed.

```mermaid
flowchart TD
    Start["Registry operation"] --> Check["Is globalThis available?"]
    Check -->|"No"| Safe["Return null or no-op behavior"]
    Check -->|"Yes"| Operation["Read, write, or subscribe"]
    Operation --> Slot["Shared adapter slot"]
    Operation --> Set["Shared listener Set"]
    Slot --> Notify["Notify listeners after writes"]
    Set --> Notify
```

## Registration And Notification Flow

The normal lifecycle begins with a host application registering an adapter. Consumers that depend on authentication changes subscribe once, then reread the registry whenever a notification arrives.

```mermaid
sequenceDiagram
    participant Host as Embedded Host
    participant Registry as Registry
    participant Consumer as Auth Consumer
    Host->>Registry: writeRegisteredAdapter(adapter)
    Registry->>Registry: Store adapter on globalThis
    Registry-->>Consumer: Invoke subscribed listener
    Consumer->>Registry: readRegisteredAdapter()
    Registry-->>Consumer: Return current adapter
    Host->>Registry: writeRegisteredAdapter(null)
    Registry-->>Consumer: Invoke listener for clear
    Consumer->>Registry: readRegisteredAdapter()
    Registry-->>Consumer: Return null
```

## Cross-Module Relationships

The registry is designed to remain dependency-free. The source file has no imports, which prevents authentication utilities from becoming coupled to one another through the registry.

The code comments identify two important consumers or integration points:

- The embed authentication-aware fetch functionality reads the registered adapter to coordinate authenticated requests and credential behavior.
- Application-origin handling can read the registry without importing the fetch implementation, preserving a one-way and low-coupling utility boundary.

The related `embed-authed-fetch` functionality is responsible for request behavior; this module only supplies the shared adapter state and change signal that such functionality can consume.

## Data Flow Across Multiple Bundles

The key invariant is that all module copies use the same global keys.

```mermaid
flowchart LR
    EntryA["Utils Entry Point"] -->|"write or subscribe"| Shared["globalThis Shared State"]
    EntryB["Chat Entry Point"] -->|"read or subscribe"| Shared
    EntryC["Another Bundled Copy"] -->|"read or write"| Shared
    Shared --> Adapter["One Current Adapter"]
    Shared --> ListenerSet["One Listener Set"]
```

This arrangement supports the following cases:

- A host registers through one entry point and a consumer reads through another.
- A listener registered by one bundled copy receives a write performed by another copy.
- Clearing or replacing the adapter updates all consumers consistently.

## Environment Safety

The functions guard access to `globalThis`:

- `readRegisteredAdapter` returns `null` when the global object is unavailable.
- `writeRegisteredAdapter` exits without storing or notifying when the global object is unavailable.
- `subscribeRegisteredAdapter` returns a no-op cleanup function when the global object is unavailable.

This makes the module safe to evaluate in server-side rendering, build-time tooling, or other non-browser contexts where a browser global may not be available. The registry still does not persist data across processes or page loads; its state is scoped to the current JavaScript runtime.

## Lifecycle And Cleanup

A consumer should retain the unsubscribe function returned by `subscribeRegisteredAdapter` and call it when the consumer no longer needs notifications. This is especially important for long-lived applications, hot module replacement, and components whose subscriptions are created and destroyed repeatedly.

The registry itself does not remove listeners automatically. Cleanup is therefore the subscriber's responsibility.

Because listener storage uses a `Set`, cleanup is safe to call more than once. Removing an already removed listener has no further effect.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. The adapter slot and listener set must remain global rather than module-local.
2. The global keys must remain stable across package entry points and bundled copies.
3. Every adapter write must notify current listeners, including writes of `null`.
4. Notifications must occur after the new adapter value is stored.
5. Subscription must return a reliable cleanup function.
6. The registry must remain independent of concrete authentication implementations.
7. Server-safe behavior must not assume browser-only globals.

Violating the first two invariants can recreate the cross-chunk split-brain failure that this module exists to prevent.

## Testing Considerations

Tests for the Utils Embed Auth Adapter Registry should cover:

- Reading an empty registry returns `null`.
- Reading after registration returns the same adapter value.
- Writing `null` clears the value.
- A subscribed listener runs after registration.
- A subscribed listener runs after replacement.
- A subscribed listener runs after clearing.
- Unsubscribed listeners no longer run.
- Registering the same listener more than once does not cause duplicate callbacks.
- Multiple imported or simulated copies observe the same global slot and listener set.
- Missing `globalThis` produces safe null, no-op, or cleanup behavior rather than an exception.
- A listener can unsubscribe during notification without interrupting delivery to the remaining listeners.

Tests should restore the global registry keys between cases so state does not leak between test files.

## Security And Privacy Notes

The registry can hold an authentication adapter, so applications should treat the global slot as sensitive runtime state:

- Do not place raw access tokens directly in the registry unless the adapter contract explicitly requires it.
- Keep credential acquisition and refresh policy inside the adapter or its owning authentication layer.
- Avoid exposing the adapter through logs, diagnostics, or serialized application state.
- Clear the adapter when the host session ends or the embedded authentication context is revoked.

The registry itself provides no access control. Any code running in the same JavaScript realm that knows the global key can access the slot, which is consistent with its role as an internal coordination primitive rather than a security boundary.

## Summary

The Utils Embed Auth Adapter Registry module is a cross-bundle synchronization primitive for embedded authentication. It stores an opaque adapter and its listeners on `globalThis`, exposes typed reads, supports registration and clearing, and notifies all current subscribers after each update. Its small API keeps authentication consumers decoupled while ensuring that separately bundled library entry points share one consistent runtime state.
