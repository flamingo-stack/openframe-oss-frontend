# Location Hash Hooks

The Location Hash Hooks module provides the React read side of same-page hash navigation. Its `useLocationHash` hook exposes the current URL fragment without the leading `#`, keeps consuming components synchronized with browser navigation and programmatic hash updates, and remains safe during server rendering and hydration.

The implementation is supplied by the OpenFrame Frontend Core library and is used at runtime by the OpenFrame OSS Frontend web application. The source of truth is [`use-location-hash.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-location-hash.ts).

## Purpose And Scope

Location Hash Hooks addresses a narrow coordination problem: several parts of the application may read or write the browser's same-page location hash, while React components need a consistent, reactive value.

The module is responsible for:

- Subscribing to browser `hashchange` events.
- Responding to `popstate` so browser back and forward navigation updates React state.
- Responding to the library's `LOCATION_HASH_SYNC_EVENT`, which announces silent hash replacements.
- Normalizing the raw hash fragment before exposing it.
- Decoding percent-encoded fragments when decoding succeeds.
- Returning an empty value on the server and during hydration until the browser value is available.

The module does not perform scrolling, select a tab, or decide whether a hash change represents navigation. Those behaviors belong to consumers and to the surrounding same-page navigation utilities.

## Position In The Frontend

The hook is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. It forms the read side of a small browser-location synchronization boundary:

```mermaid
flowchart LR
    Browser["Browser Location"] --> Events["Browser Events"]
    Writers["Hash Writers"] --> SyncEvent["Location Hash Sync Event"]
    Events --> Subscribe["useLocationHash Subscription"]
    SyncEvent --> Subscribe
    Subscribe --> Store["React External Store"]
    Store --> Consumer["Anchor Aware Consumer"]
```

The broader application may use the value for anchor-aware UI such as a tab group, while a separate scrolling mechanism can use the same fragment to move the viewport. The hook intentionally remains presentation-agnostic.

## Architecture Overview

`useLocationHash` is a thin adapter around React's `useSyncExternalStore`. It supplies three pieces of the external-store contract:

1. `subscribe`, which registers and unregisters listeners for all supported synchronization events.
2. `readHash`, which reads, normalizes, removes the leading hash marker, and decodes the browser fragment.
3. A server snapshot function that returns `''`, because the server cannot observe the browser's location hash.

```mermaid
flowchart TD
    Hook["useLocationHash"] --> ExternalStore["useSyncExternalStore"]
    ExternalStore --> Subscribe["subscribe"]
    ExternalStore --> Read["readHash"]
    ExternalStore --> Server["Server Snapshot"]
    Subscribe --> HashChange["hashchange"]
    Subscribe --> PopState["popstate"]
    Subscribe --> Sync["Location Hash Sync Event"]
    Read --> Normalize["Normalize Hash Fragment"]
    Normalize --> RemoveMarker["Remove Leading Hash Marker"]
    RemoveMarker --> Decode["Decode Fragment"]
    Server --> Empty["Empty String"]
```

## Core Components

### `useLocationHash`

`useLocationHash(): string` returns the URL hash without its leading `#`.

Expected results include:

| Browser location | Returned value |
| --- | --- |
| No hash | `''` |
| `/#overview` | `overview` |
| `/#ticket%20123` | `ticket 123` when decoding succeeds |
| An invalid percent-encoding | The normalized raw fragment |

The return value is initially `''` for the server snapshot and may remain empty during hydration. After the browser-side store is read, the hook returns the actual fragment.

## Event Synchronization

The hook listens to three event names. Each event covers a different update path:

| Event | Update path | Why it matters |
| --- | --- | --- |
| `hashchange` | A hash navigation changes the location | Captures ordinary same-page hash changes and navigation helpers that dispatch this browser event. |
| `popstate` | The user moves through browser history | Captures back and forward transitions that affect the URL state. |
| `LOCATION_HASH_SYNC_EVENT` | A library helper silently replaces the hash | Captures updates that do not produce a native `hashchange` event, such as a scroll spy or a tab naming itself. |

The subscription adds one listener per event and returns a cleanup function that removes the same listeners. This makes the hook compatible with React's external-store lifecycle and prevents listeners from accumulating when components mount and unmount.

```mermaid
sequenceDiagram
    participant Writer as Hash Writer
    participant Window as Browser Window
    participant Hook as Location Hash Hook
    participant React as React Consumer
    Writer->>Window: Update URL hash
    alt Native hash navigation
        Window-->>Hook: hashchange
    else Browser history navigation
        Window-->>Hook: popstate
    else Silent library replacement
        Writer-->>Window: Location hash sync event
        Window-->>Hook: Custom synchronization event
    end
    Hook->>Window: Read and normalize hash
    Hook-->>React: Publish current fragment
```

## Hash Reading And Normalization

The `readHash` function applies the following sequence:

1. Read `window.location.hash`.
2. Pass the raw value through `normalizeHashFragment`.
3. Remove the first leading `#` from the normalized value.
4. Attempt `decodeURIComponent`.
5. If decoding throws, return the undecoded normalized value instead.

This gives consumers a usable fragment identifier while preserving a safe fallback for malformed URL encoding. The hook does not throw because of an invalid hash.

```mermaid
flowchart TD
    Start["Read window.location.hash"] --> Normalize["Normalize Fragment"]
    Normalize --> Strip["Strip Leading Hash Marker"]
    Strip --> Decode["Attempt URI Decoding"]
    Decode --> Valid{{"Decoding Succeeds?"}}
    Valid -->|"Yes"| Decoded["Return Decoded Fragment"]
    Valid -->|"No"| Raw["Return Normalized Raw Fragment"]
```

## Server Rendering And Hydration

The hook uses a dedicated server snapshot that returns an empty string. This is necessary because the server does not receive the browser's current hash as part of the rendered location state.

The resulting lifecycle is:

```mermaid
stateDiagram-v2
    [*] --> ServerSnapshot
    ServerSnapshot: Return empty fragment
    ServerSnapshot --> BrowserSubscription: Hydrate in browser
    BrowserSubscription: Register hash listeners
    BrowserSubscription --> BrowserRead: Read current location hash
    BrowserRead --> Synchronized: Publish fragment to consumers
    Synchronized --> BrowserRead: A supported event fires
    Synchronized --> [*]: Consumer unmounts and unsubscribes
```

Consumers should therefore tolerate an empty fragment during the initial render. They should not assume that the browser hash is available in server-rendered output.

## Integration Contract

A component that follows the current anchor can use the hook as a read-only input:

```typescript
const locationHash = useLocationHash();
const isSelected = locationHash === anchorName;
```

The hook itself does not expose a setter. Hash writes remain the responsibility of navigation or location utilities. This separation keeps the hook reusable for components that only need to observe URL state.

A typical interaction is:

1. A user activates an anchor link or a control updates the URL.
2. The browser or a library helper emits one of the supported events.
3. `useLocationHash` invalidates its external-store snapshot.
4. React calls `readHash` again.
5. The consuming component re-renders with the normalized fragment.

## Dependency Relationships

The module has a small dependency surface:

- **React** supplies `useSyncExternalStore`, which manages subscription, snapshot reads, and server rendering compatibility.
- **Same-page hash navigation utilities** supply `LOCATION_HASH_SYNC_EVENT` and `normalizeHashFragment`.
- **The browser window** supplies `location.hash` and the event target used for subscriptions.

```mermaid
flowchart LR
    React["React useSyncExternalStore"] --> Hook["Location Hash Hooks"]
    HashUtils["Same Page Hash Navigation Utilities"] --> Hook
    Browser["Browser Window and Location"] --> Hook
    Hook --> App["OpenFrame Frontend Consumers"]
```

The same-page hash navigation utilities are intentionally referenced by behavior rather than duplicated here: they define how hash values are written and normalized, while this module defines how React observes them.

## Lifecycle And Cleanup

The subscription function follows a symmetric lifecycle:

- On subscription, register `onChange` for `hashchange`, `popstate`, and `LOCATION_HASH_SYNC_EVENT`.
- On cleanup, remove `onChange` for each of those same events.

This symmetry is important for long-lived application shells and for React development behavior that may repeatedly mount and unmount subscriptions. No listener is retained after the consumer unsubscribes.

## Error Handling And Edge Cases

### Malformed Percent Encoding

`decodeURIComponent` can throw for malformed percent-encoded input. The hook catches that error and returns the normalized raw fragment. As a result, an unusual URL hash does not break rendering of the consuming component.

### Empty Hash

When the URL has no fragment, the normalized and stripped value is empty. This is also the server snapshot value, so consumers can use an empty string as the no-anchor state.

### Silent Hash Replacement

A library operation that replaces the hash without a native `hashchange` event must dispatch `LOCATION_HASH_SYNC_EVENT` for React consumers to observe the change. The hook subscribes to this event specifically to support that contract.

### Browser-Only Access

`window` is accessed by the client-side subscription and snapshot reader, while the server snapshot avoids browser globals. The source file is marked as a client module, and the server snapshot provides the hydration-safe fallback.

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- The initial server snapshot is `''`.
- A `hashchange` causes the returned value to update.
- A `popstate` causes the returned value to update.
- `LOCATION_HASH_SYNC_EVENT` causes silent replacements to become visible.
- The leading `#` is removed.
- Percent-encoded fragments are decoded.
- Malformed encodings fall back to the normalized raw value.
- Event listeners are removed during unsubscribe.

When testing in a DOM environment, set `window.location.hash` before dispatching the relevant event and verify the consumer's rendered value after React processes the external-store update.

## Operational Guidance

Use Location Hash Hooks when a component needs reactive access to the current same-page anchor. Prefer the hook over reading `window.location.hash` directly inside render logic because the hook provides event-driven updates and a server snapshot.

Do not use the hook as a replacement for:

- Anchor scrolling behavior.
- URL-writing or navigation APIs.
- Route parsing unrelated to the hash fragment.
- Persistence of application state beyond the current browser location.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library and consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` dependency. Refer to the verified source file for implementation changes, event names, and normalization behavior:

- [`use-location-hash.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-location-hash.ts)

This module documentation describes the component supplied to the OpenFrame OSS Frontend application; it does not duplicate the implementation of the library's hash-writing or scrolling helpers.
