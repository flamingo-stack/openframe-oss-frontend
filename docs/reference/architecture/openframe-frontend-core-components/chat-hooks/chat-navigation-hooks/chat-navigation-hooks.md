# Chat Navigation Hooks

The Chat Navigation Hooks module provides a navigation-lifecycle hook for chat overlays that remain mounted in the application layout. Its core component, `useCloseOnNavigation`, closes an overlay when the URL pathname changes while preserving the overlay's normal cleanup and transition behavior.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's `apps/web` application. It is router-agnostic: the caller supplies the current pathname, so the same hook can be bound to Next.js, React Router, or another navigation source.

## Purpose and Scope

Layout-mounted modals, drawers, dropdowns, and side panels can survive same-platform route changes because they are siblings of the page content in the root layout. Their local open state therefore remains active after navigation. If an open overlay has disabled scrolling or pointer interaction on the document body, the newly rendered page can inherit those restrictions.

Chat Navigation Hooks addresses that lifecycle mismatch by:

- Comparing the current pathname with the pathname observed on the previous render.
- Skipping the initial render so an overlay is not closed merely because its host mounted.
- Calling the latest supplied close callback only after a real pathname change.
- Leaving the overlay's existing close flow responsible for transition and body-style cleanup.
- Avoiding unnecessary callback-driven effect executions when only the close function identity changes.

The hook is intended for persistent layout shells, not page-level components that already unmount during navigation.

## Source and Ownership

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository.

- Source file: [`use-close-on-navigation.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-close-on-navigation.ts)
- Exported component: `useCloseOnNavigation`
- Runtime framework: React client hook
- Consumer context: OpenFrame web application layout and chat overlays

## Architecture Overview

The module is deliberately small. Navigation state belongs to the host router, while overlay state and cleanup remain with the caller. The hook forms the lifecycle boundary between them.

```mermaid
flowchart LR
    Router["Application Router"] -->|"Current pathname"| Hook["useCloseOnNavigation"]
    Overlay["Layout-Mounted Chat Overlay"] -->|"Close callback"| Hook
    Hook -->|"Pathname comparison"| Decision{{"Pathname changed?"}}
    Decision -->|"No"| Idle["Keep overlay state unchanged"]
    Decision -->|"Yes"| Close["Invoke latest close callback"]
    Close --> Cleanup["Overlay close flow and cleanup"]
    Cleanup --> Page["Navigated page is interactive"]
```

### Module Responsibilities

| Responsibility | Owner |
|---|---|
| Produce the current pathname | Host router or pathname subscription |
| Track the previously observed pathname | `useCloseOnNavigation` |
| Decide whether navigation is real | `useCloseOnNavigation` |
| Store and execute overlay open state changes | Overlay component |
| Run exit animations and remove body locks | Overlay library and overlay cleanup logic |

This separation keeps the hook independent of routing and avoids coupling navigation detection to a particular modal, drawer, or panel implementation.

## Public API

### `useCloseOnNavigation`

```typescript
useCloseOnNavigation(close: () => void, pathname: string | null): void
```

| Parameter | Type | Description |
|---|---|---|
| `close` | `() => void` | Callback that closes the mounted overlay through its normal state-management path. |
| `pathname` | `string \| null` | Current URL pathname supplied by the host router. `null` is treated as a valid value and can represent a server-side or pre-route-resolution state. |

The hook returns `void`. It performs its work through React effects and does not expose overlay state.

## Internal State and Effect Design

The hook maintains three refs:

1. `prevPathnameRef` stores the last pathname used for comparison.
2. `initializedRef` records whether the first render has been observed.
3. `closeRef` stores the newest callback without making callback identity a navigation trigger.

It also uses two effects:

- The callback-refresh effect updates `closeRef.current` after rendering.
- The pathname effect depends only on `pathname`, records the initial pathname, and invokes the callback only when a later pathname differs.

The callback is intentionally not a dependency of the pathname effect. A caller may create a new callback on every render, but that should not close the overlay. Conversely, the callback ref ensures that a genuine navigation invokes the current callback rather than a callback captured during the initial mount.

```mermaid
flowchart TD
    Render["Render with pathname and close callback"] --> Refresh["Refresh closeRef with latest callback"]
    Refresh --> First{{"First render?"}}
    First -->|"Yes"| Record["Record pathname and skip close"]
    First -->|"No"| Compare["Compare previous pathname with current pathname"]
    Compare --> Changed{{"Values differ?"}}
    Changed -->|"No"| Stable["Do nothing"]
    Changed -->|"Yes"| Update["Update previous pathname"]
    Update --> Invoke["Invoke closeRef.current"]
```

## Navigation Behavior

### Initial Mount

On the first render, the hook records the supplied pathname and returns without calling `close`. This prevents a mount-time close from masking an overlay that legitimately starts open.

### Unchanged Pathname

If a render occurs for another reason but the pathname is unchanged, the hook does nothing. This preserves the current overlay state and avoids redundant close calls.

### Changed Pathname

When the pathname differs from the previously recorded pathname, the hook updates its stored pathname and invokes the latest close callback exactly once for that observed change. The callback is expected to update the overlay's own state, allowing its usual exit transition and cleanup effects to run.

### `null` Pathnames

`null` is not used as an implicit sentinel for initialization. The separate `initializedRef` allows the hook to distinguish “not initialized” from “initialized with `null`.” As a result, transitions such as `null` to a resolved pathname, or a resolved pathname back to `null`, are handled as ordinary pathname changes after initialization.

## Detailed Data Flow

```mermaid
sequenceDiagram
    participant Router as Host Router
    participant Shell as Layout Shell
    participant Hook as Navigation Hook
    participant Overlay as Chat Overlay
    participant Cleanup as Overlay Cleanup
    Router->>Shell: Publish current pathname
    Shell->>Hook: Render with pathname and close callback
    Hook->>Hook: Refresh latest close callback
    alt First render
        Hook->>Hook: Store pathname and skip close
    else Pathname unchanged
        Hook->>Hook: Leave overlay state unchanged
    else Pathname changed
        Hook->>Hook: Store new pathname
        Hook->>Overlay: Invoke close callback
        Overlay->>Cleanup: Run close transition and effect cleanup
        Cleanup-->>Shell: Release body locks and backdrop
    end
```

## Why Cleanup Must Flow Through the Overlay

The hook does not directly mutate `document.body`, remove a backdrop, or cancel an animation. It invokes the overlay's supplied close function instead. This is important because overlay implementations may use:

- Radix remove-scroll behavior to manage `overflow` and pointer interaction.
- Motion or another animation system to perform an exit transition.
- Effect cleanup to unregister listeners or release focus management.
- Component-specific state updates for drawers, menus, and dialogs.

Calling the normal close path preserves those invariants. Directly changing body styles in the navigation hook could leave the overlay's internal state inconsistent with the visible UI.

## Integration Pattern

The library hook accepts a pathname explicitly. A router-specific wrapper can bind the router's pathname hook and keep application components independent of the library's routing assumptions.

```typescript
import { usePathname } from 'next/navigation';
import { useCloseOnNavigation as useLibraryCloseOnNavigation } from '@flamingo-stack/openframe-frontend-core';

export function useCloseOnNavigation(close: () => void): void {
  const pathname = usePathname();
  useLibraryCloseOnNavigation(close, pathname);
}
```

The direct, router-agnostic form is useful when the pathname already comes from a parent subscription:

```typescript
useCloseOnNavigation(() => setIsOpen(false), pathname);
```

The wrapper or direct call should live in a persistent layout-mounted overlay, such as a chat drawer or global panel. It should not be added to a page-level component whose unmount already guarantees cleanup during navigation.

## Lifecycle Constraints

### Use the Hook When

- The overlay is rendered from a root or persistent layout.
- The overlay's local open state survives route changes.
- The overlay applies document-level scroll, pointer, focus, or backdrop effects.
- The current pathname can be supplied by the host router.

### Do Not Use the Hook When

- The component unmounts on every navigation and already cleans up through unmount effects.
- The desired behavior is to preserve an overlay across route changes.
- Closing requires a navigation-independent event that should be handled by the overlay itself.

## Correctness Properties

The implementation provides the following behavioral guarantees:

- **No mount-time close:** the first observed pathname never invokes `close`.
- **Pathname-only trigger:** changes to unrelated props or callback identity do not invoke `close`.
- **One close per observed change:** each pathname change updates the stored value before invoking the callback.
- **Latest callback execution:** the callback ref prevents stale closure execution on navigation.
- **Valid `null` handling:** `null` participates in comparisons like any other pathname value after initialization.
- **Router independence:** the hook does not import or call a router API.
- **Normal cleanup preservation:** overlay-specific close behavior remains the source of truth for cleanup.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic focus |
|---|---|---|
| Overlay remains visible after navigation | Hook is not mounted in the persistent overlay shell, or pathname is not changing | Verify the wrapper location and the pathname value supplied to the hook. |
| Page remains unscrollable | The overlay close callback does not execute, or the overlay's own cleanup is incomplete | Check the callback and the overlay library's close and unmount effects. |
| Overlay closes immediately on mount | A custom wrapper does not preserve the library hook, or the overlay is being remounted with unexpected state | Confirm that the first-render guard is present and that the component is not repeatedly remounting. |
| Close uses stale state | The integration bypasses the hook's current callback ref or captures state outside the callback | Pass the current close function on every render and let the hook refresh its ref. |
| Close fires during unrelated renders | The pathname source emits changing values that are not stable pathnames | Log the pathname and ensure it represents only the URL pathname, not a newly allocated object or query-state container. |

## Testing Guidance

Tests for this module should focus on observable lifecycle behavior rather than implementation details:

1. Render with an initial pathname and verify that `close` is not called.
2. Re-render with the same pathname and verify that `close` remains unused.
3. Re-render with a different pathname and verify that `close` is called once.
4. Update the callback without changing the pathname, then change the pathname and verify that the newest callback is called.
5. Initialize with `null`, re-render with `null`, and then change to a pathname to verify that initialization does not repeat.
6. Change from a pathname to `null` and verify that the change invokes the callback after initialization.
7. Verify that the overlay's own cleanup runs after the callback rather than relying on direct body-style mutation by the hook.

## Relationship to the Chat Runtime

Chat Navigation Hooks is a lifecycle utility rather than a transport, message-processing, or state-store module. It complements the broader chat UI by ensuring that persistent navigation shells do not carry stale overlay state into a new route. The hook does not inspect chat messages, subscribe to NATS or SSE streams, resolve records, or modify URL contents. Its only integration contract is the pathname and the overlay's close callback.

## Summary

Chat Navigation Hooks keeps layout-mounted chat overlays synchronized with route changes. `useCloseOnNavigation` records the initial pathname without closing, observes subsequent pathname changes, and invokes the latest close callback only when navigation is real. By delegating cleanup to the overlay's normal close flow, it prevents stale body locks and backdrops without coupling the shared library to a particular router or overlay implementation.
