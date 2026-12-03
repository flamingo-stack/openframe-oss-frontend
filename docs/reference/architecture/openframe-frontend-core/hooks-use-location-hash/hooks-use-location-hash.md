# Hooks Use Location Hash

The Hooks Use Location Hash module provides a React hook for reading the browser's current same-page URL fragment as reactive component state. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application's web frontend and is implemented by the `useLocationHash` hook.

The hook is intentionally read-only: hash-writing behavior remains in the shared same-page hash navigation utilities, while this module subscribes to the events those utilities and the browser emit.

## Purpose and Scope

Hooks Use Location Hash solves a narrow synchronization problem:

- Read the current `window.location.hash` without the leading `#`.
- Decode percent-encoded fragment values when decoding succeeds.
- Re-render consumers when the fragment changes through navigation, history traversal, or a silent internal hash replacement.
- Return a stable empty value during server rendering and hydration.

It is useful for components whose state follows an anchor in the current document, such as a tab group whose active tab is named by a link. It does not perform scrolling, select a tab, or write to the URL itself.

## Architecture Overview

The module is a small adapter between browser location state, shared hash-navigation events, and React's external-store subscription API.

```mermaid
flowchart LR
    Browser["Browser Location"] -->|"hashchange or popstate"| Subscription["Hash Event Subscription"]
    HashWriter["Shared Hash Writers"] -->|"location hash or sync event"| Subscription
    Subscription --> ReactStore["React External Store"]
    ReactStore --> Hook["useLocationHash Hook"]
    Hook --> Consumer["Anchor-Aware Component"]
    HashWriter --> ScrollBehavior["Anchor Navigation and Scroll Behavior"]
```

### Runtime Context

The source file is supplied by the OpenFrame OSS Library, not defined locally in the frontend application:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming application: OpenFrame OSS Frontend's web application
- Source file: [`use-location-hash.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-location-hash.ts)

The hook imports two capabilities from the library's same-page hash navigation utility:

- `LOCATION_HASH_SYNC_EVENT`, a custom event used to announce hash writes that do not trigger the browser's normal `hashchange` event.
- `normalizeHashFragment`, which provides the common normalization policy for location fragments.

## Core Component

### `useLocationHash`

`useLocationHash` has no arguments and returns a string:

```typescript
useLocationHash(): string
```

Its return value is the normalized URL fragment without `#`:

| Browser state | Returned value |
| --- | --- |
| No hash | `''` |
| `#overview` | `overview` |
| `#customer%20details` | `customer details` when decoding succeeds |
| Malformed percent-encoding | The normalized raw fragment, without throwing |
| Server rendering or hydration | `''` until the client store is available |

The hook uses `useSyncExternalStore` with three functions:

1. `subscribe` registers and unregisters listeners for all supported hash-related events.
2. `readHash` reads, normalizes, and decodes the current fragment.
3. The server snapshot returns `''`, because the server cannot observe a browser URL hash.

## Event Model

The subscription listens for three event types:

| Event | Origin | Why it matters |
| --- | --- | --- |
| `hashchange` | Browser or normal same-page navigation | Detects a changed fragment in the current document. |
| `popstate` | Browser back and forward navigation | Detects history traversal that can restore a previous URL state. |
| `LOCATION_HASH_SYNC_EVENT` | Shared hash utility | Detects silent hash replacements, such as scroll-spy or tab-label updates. |

The hook does not assume that every hash update produces the same browser event. Listening to all three sources keeps the returned value synchronized with both native navigation and application-managed URL updates.

## Data Flow

```mermaid
flowchart TD
    Start["URL Fragment Changes"] --> Source{"Change Source?"}
    Source -->|"Browser anchor navigation"| HashChange["hashchange Event"]
    Source -->|"Back or forward"| PopState["popstate Event"]
    Source -->|"Silent application write"| SyncEvent["Location Hash Sync Event"]
    HashChange --> Notify["Notify React Store Subscribers"]
    PopState --> Notify
    SyncEvent --> Notify
    Notify --> Read["Read window.location.hash"]
    Read --> Normalize["Normalize Fragment"]
    Normalize --> Decode["Decode URI Component"]
    Decode --> Render["Re-render Hook Consumers"]
```

The event callback does not parse or store a separate value. It signals React that the external store may have changed. React then calls `readHash`, which makes the browser location the single source of truth.

## Subscription Lifecycle

```mermaid
sequenceDiagram
    participant Component as "React Component"
    participant Hook as "useLocationHash"
    participant Window as "Browser Window"
    participant Location as "window.location"
    Component->>Hook: "Subscribe during render lifecycle"
    Hook->>Window: "Add hashchange, popstate, and sync listeners"
    Window-->>Hook: "Change notification"
    Hook->>Location: "Read current hash"
    Location-->>Hook: "Raw fragment"
    Hook->>Hook: "Normalize and decode fragment"
    Hook-->>Component: "Updated string snapshot"
    Component->>Hook: "Unmount or resubscribe"
    Hook->>Window: "Remove all three listeners"
```

The `subscribe` function returns a cleanup function. Cleanup removes exactly the listeners that were installed, preventing stale component instances from receiving future notifications.

## Read and Normalization Behavior

`readHash` applies the following steps:

1. Read `window.location.hash`.
2. Pass the value through `normalizeHashFragment`.
3. Remove a leading `#` from the normalized result.
4. Attempt `decodeURIComponent` on the remaining value.
5. Return the decoded value when valid.
6. Return the raw normalized value when decoding throws.

The fallback is important for resilience. A malformed fragment should remain readable by the component rather than causing a render-time exception.

## Server Rendering and Hydration

The hook supplies `''` as its server snapshot. This reflects the platform boundary: a server render has no browser location and therefore cannot know the eventual fragment.

After hydration, React reads the client snapshot from `window.location.hash`. Consumers should therefore tolerate an initial empty value and update their anchor-dependent state when the client snapshot becomes available.

This design also avoids directly reading `window` during server rendering. The browser-specific read and event registration are provided through the external-store interface.

## Integration Pattern

A component can use the hook to derive state from the current fragment without implementing its own event listeners:

```tsx
import { useLocationHash } from '@flamingo-stack/openframe-frontend-core'

function SectionTabs() {
  const hash = useLocationHash()
  const activeTab = hash || 'overview'

  return renderTabs(activeTab)
}
```

The exact import path can vary with the consuming application's package exports. The behavioral contract is the `useLocationHash` hook exported by the OpenFrame frontend core artifact.

## Relationship to Hash Navigation

Hooks Use Location Hash is the read side of same-page anchor navigation:

- Shared navigation helpers write or replace the URL hash.
- The hook observes browser and library-level notifications.
- A separate scroll-to-hash behavior can scroll to a target when the change represents navigation.
- Components consume the resulting string to reflect the current anchor.

This separation keeps URL mutation, scrolling, and component state synchronization independently testable and prevents the hook from causing navigation side effects.

## Operational Considerations

### Event Coverage

Code that changes the hash silently must dispatch `LOCATION_HASH_SYNC_EVENT`; otherwise, the hook will not receive a notification for that write. Normal browser hash changes should continue to produce `hashchange`, while history traversal is covered by `popstate`.

### Decoding

Consumers receive a decoded value when the fragment is validly percent-encoded. Consumers should not assume that the returned value still contains the leading `#` or encoded escape sequences.

### Empty Values

An empty string can mean either that no hash is present or that the hook is still using its server or hydration snapshot. Components should use an explicit default when an anchor is required.

### Cleanup

The hook owns listener cleanup through `useSyncExternalStore`. Consumers should not add duplicate `hashchange`, `popstate`, or custom sync listeners around it.

## Summary

Hooks Use Location Hash is a focused reactive location reader. It treats `window.location.hash` as an external store, supports native and application-generated navigation signals, safely decodes fragments, and remains compatible with server rendering by exposing an empty server snapshot. Its single component, `useLocationHash`, provides the synchronization primitive that anchor-aware UI needs without owning navigation or scrolling behavior.
