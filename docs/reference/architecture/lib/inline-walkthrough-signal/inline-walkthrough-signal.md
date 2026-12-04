# Inline Walkthrough Signal

## Overview

The Inline Walkthrough Signal module coordinates inline walkthrough videos with the app-shell floating walkthrough card. It exposes a small Zustand-backed signal that records how many mounted components are currently rendering a walkthrough video. While the count is greater than zero, consumers can hide the floating card so the user does not see the same walkthrough twice.

The signal is deliberately a counter rather than a boolean. During a route transition, the incoming component tree can mount before the outgoing tree unmounts. Counting claims preserves suppression across that overlap and prevents the floating card from briefly reappearing.

Source: [Inline Walkthrough Signal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/inline-walkthrough-signal.ts)

## Responsibilities

The module has three responsibilities:

- Maintain the number of active inline walkthrough claims.
- Register and unregister a claim according to a component's lifecycle.
- Provide a derived boolean for app-shell consumers that only need to know whether any inline video is mounted.

It does not render a video, identify a route, select a walkthrough asset, or persist state. The component that actually renders the inline video owns the claim.

## Architecture Overview

The implementation consists of one private store and two public hooks:

```mermaid
flowchart LR
    InlineVideo["Inline walkthrough component"] -->|"active=true"| ClaimHook["useInlineWalkthroughClaim"]
    ClaimHook -->|"claim and release"| Store["Zustand signal store"]
    Store -->|"claims greater than zero"| PresenceHook["useHasInlineWalkthrough"]
    PresenceHook -->|"hide when true"| FloatingCard["App-shell floating card"]
```

### Components

| Component | Role | Contract |
|---|---|---|
| `InlineWalkthroughSignalState` | State shape for the private Zustand store | Contains `claims`, `claim`, and `release` |
| `useInlineWalkthroughClaim` | Lifecycle adapter for inline video components | Accepts an `active` flag and manages one claim while active |
| `useHasInlineWalkthrough` | Presence query for shell-level consumers | Returns `true` when at least one claim exists |

`InlineWalkthroughSignalState` is an internal interface. The store itself is not exported; consumers interact through the two hooks.

## State Model

The store begins with `claims: 0`. A claim represents one mounted, active inline walkthrough video block—not one route and not one video identifier.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Occupied: "active component claims"
    Occupied --> Occupied: "another active component claims"
    Occupied --> Occupied: "one component releases while others remain"
    Occupied --> Empty: "last component releases"
    Empty --> Empty: "inactive component does not claim"
```

The observable state is derived as follows:

| State | `claims` | `useHasInlineWalkthrough()` | Floating card behavior |
|---|---:|---:|---|
| No inline video | `0` | `false` | May render, subject to its own rules |
| One inline video | `1` | `true` | Should be suppressed |
| Overlapping inline videos | `2` or greater | `true` | Should remain suppressed |

The counter is expected to remain non-negative. The `release` action uses `Math.max(0, ...)` so an extra cleanup cannot produce a negative count.

## Public API

### `useInlineWalkthroughClaim`

```typescript
useInlineWalkthroughClaim(active: boolean): void
```

Use this hook in the component that renders an inline walkthrough video. When `active` is `true`, the hook claims the signal after the component's effect runs and returns a cleanup that releases the claim. When `active` is `false`, it performs no claim and returns no cleanup.

The `active` value must describe whether a video is actually available for display. A block that exists structurally but has no video must pass `false`; otherwise the floating card could be suppressed while no walkthrough is visible.

The effect depends on `active`. Changes from `false` to `true` create a claim, changes from `true` to `false` release the existing claim, and an unmount releases any active claim.

### `useHasInlineWalkthrough`

```typescript
useHasInlineWalkthrough(): boolean
```

Use this hook in the app shell or floating-card controller. It subscribes to the store's derived condition, `claims > 0`, rather than exposing the count to consumers. The floating card can use the result as its suppression condition.

## Lifecycle And Synchronization

The normal lifecycle is:

```mermaid
sequenceDiagram
    participant Page as "Inline video component"
    participant Hook as "Claim hook"
    participant Store as "Signal store"
    participant Shell as "App shell"
    Page->>Hook: "Render with active=true"
    Hook->>Store: "claim()"
    Store-->>Shell: "claims > 0"
    Shell-->>Shell: "Suppress floating card"
    Page->>Hook: "Unmount or active becomes false"
    Hook->>Store: "release()"
    Store-->>Shell: "Recompute presence"
    Shell-->>Shell: "Allow card when claims reach zero"
```

### Route Transition Overlap

A route transition can temporarily contain both the outgoing and incoming inline video components. The counter handles this sequence safely:

1. The outgoing component has one claim.
2. The incoming component mounts and adds a second claim.
3. The outgoing component unmounts and removes one claim.
4. The incoming component still holds one claim, so suppression continues.
5. The incoming component eventually releases its claim, returning the count to zero.

A boolean would fail in step 3 because the outgoing cleanup could clear the shared flag while the incoming video remained mounted.

```mermaid
flowchart TD
    Start["Outgoing video is mounted"] --> One["claims = 1, card suppressed"]
    One --> Overlap["Incoming video mounts"]
    Overlap --> Two["claims = 2, card remains suppressed"]
    Two --> OutgoingRelease["Outgoing video unmounts"]
    OutgoingRelease --> OneAgain["claims = 1, card remains suppressed"]
    OneAgain --> IncomingRelease["Incoming video unmounts"]
    IncomingRelease --> Zero["claims = 0, card may reappear"]
```

## Registration Semantics

The signal is component-owned rather than route-owned. This distinction matters for setup content: an Initial Setup card can disappear after setup completes even if the user remains on the dashboard. If suppression were keyed only to the pathname, the floating card could remain hidden for the rest of the dashboard session.

The component that knows whether it has an actual inline video must therefore call `useInlineWalkthroughClaim(active)` directly. Route identity and page visibility are not substitutes for video presence.

## Effect And Cleanup Behavior

The hook uses a React effect to align the store with the mounted component lifecycle:

- `active === false`: the effect exits without changing the store.
- `active === true`: the effect obtains the store actions, calls `claim`, and returns `release` as cleanup.
- `active` changes: React cleans up the previous effect before running the new one, preventing a stale claim from remaining active.
- Component unmount: React runs the cleanup for an active claim.

The cleanup guard is important in development. React Strict Mode can invoke effect setup and cleanup more than once while checking component behavior. Clamping at zero makes a duplicate cleanup harmless instead of allowing invalid negative state.

## Data Flow And Boundaries

```mermaid
flowchart LR
    VideoAvailability["Video availability"] --> ActiveFlag["active boolean"]
    ActiveFlag --> Lifecycle["React effect lifecycle"]
    Lifecycle --> Increment["Increment claims"]
    Lifecycle --> Decrement["Decrement claims"]
    Increment --> SharedState["Shared in-memory state"]
    Decrement --> SharedState
    SharedState --> DerivedPresence["claims > 0"]
    DerivedPresence --> Suppression["Floating-card suppression"]
```

The module is an in-memory coordination mechanism. Its state is local to the running frontend instance and is not sent to an API, stored in browser persistence, or synchronized between browser tabs.

## Usage Pattern

An inline video component should claim only when it can render a video:

```typescript
import { useInlineWalkthroughClaim } from '@/lib/inline-walkthrough-signal';

function InlineWalkthrough({ videoUrl }: { videoUrl?: string }) {
  const active = Boolean(videoUrl);
  useInlineWalkthroughClaim(active);

  if (!videoUrl) return null;

  return <WalkthroughVideo url={videoUrl} />;
}
```

The app-shell floating card can consume the derived presence signal:

```typescript
import { useHasInlineWalkthrough } from '@/lib/inline-walkthrough-signal';

function FloatingWalkthroughCard() {
  const hasInlineWalkthrough = useHasInlineWalkthrough();

  if (hasInlineWalkthrough) return null;

  return <WalkthroughCard />;
}
```

The snippets illustrate the module contract. The actual component names, import aliases, and rendering rules should follow the surrounding application code.

## Design Invariants

The following invariants define correct use of the module:

1. **Claims represent active inline video instances.** A claim must not be tied only to a route or a page visit.
2. **Inactive blocks do not suppress the card.** Pass `false` when no video is available.
3. **Every claim has one matching release.** The hook provides this pairing through effect cleanup.
4. **Suppression is presence-based.** Consumers should use `useHasInlineWalkthrough()` instead of depending on the internal count.
5. **The count never falls below zero.** The release guard protects this invariant during repeated cleanup.
6. **The signal is transient.** A full page reload or a separate browser tab starts with no claims.

## Failure Scenarios And Safeguards

| Scenario | Risk | Safeguard |
|---|---|---|
| Route transition mounts two trees | Floating card flashes between videos | Counter preserves both claims until the final release |
| Initial Setup disappears without route change | Route-based suppression hides the card permanently | Claim ownership belongs to the video-rendering component |
| Block has no video URL | User sees neither inline nor floating video | Pass `active=false` |
| Strict Mode repeats cleanup | Negative claim count | `Math.max(0, claims - 1)` clamps the result |
| Component forgets lifecycle registration | Duplicate videos can appear | Inline video components must use the claim hook |
| Claim and release become unbalanced | Card remains hidden or appears too early | Keep registration inside the effect-managed hook |

## Testing Considerations

Tests for consumers of this module should cover behavior rather than the private store implementation:

- An inactive inline block does not suppress the floating card.
- One active inline block suppresses the floating card.
- Releasing the only active block allows the floating card again.
- Two simultaneous active blocks keep the card suppressed when either one releases.
- A transition from one active component to another does not create a visible unsuppressed gap.
- Repeated cleanup does not create a negative-state failure or prevent the card from becoming visible after all active claims are gone.
- Changing `active` from `false` to `true` and back produces one balanced claim lifecycle.

Because the store is not exported, integration tests should exercise components using the hooks. If lower-level store assertions are needed, they should be treated as implementation-specific tests and updated if the state-management mechanism changes.

## Operational Notes

The signal has no network, authentication, persistence, or configuration dependencies. Its only runtime coordination boundary is between inline walkthrough components and the app-shell floating card. This keeps walkthrough suppression deterministic and avoids coupling the behavior to route names, API responses, or browser storage.

When diagnosing a card that is unexpectedly hidden, inspect the components that call `useInlineWalkthroughClaim` and verify that `active` reflects actual video availability. When diagnosing duplicate walkthroughs, verify that every inline video renderer registers a claim and that the floating card reads `useHasInlineWalkthrough` before rendering.
