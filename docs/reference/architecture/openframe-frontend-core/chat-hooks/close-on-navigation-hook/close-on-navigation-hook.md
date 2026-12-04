# Close On Navigation Hook

The Close On Navigation Hook is a small, router-agnostic React hook from the OpenFrame Frontend Core library. It closes an overlay when the URL pathname changes, while preserving the overlay's normal close lifecycle and intentionally skipping the initial render.

The hook is designed for overlays mounted in a persistent root layout, such as chat drawers, modals, dropdowns, and side panels. These components can remain mounted while the application navigates between routes, so their open state and body-level interaction locks may otherwise survive into the next page.

## Module Scope

| Item | Details |
| --- | --- |
| Export | `useCloseOnNavigation` |
| Source library | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend applications under `apps/web` |
| Source file | [`use-close-on-navigation.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-close-on-navigation.ts) |
| Runtime dependency | React `useEffect` and `useRef` |
| Router dependency | None; the caller supplies the current pathname |
| Published dependency version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |

## Purpose and Problem

A root-layout overlay is a sibling of the routed page content rather than a child that is discarded during navigation. Consequently, a same-platform route change does not necessarily unmount the overlay or reset its internal `isOpen` state.

While open, an overlay may apply document-level behavior such as:

- Preventing page scrolling with `overflow: hidden`.
- Preventing pointer interaction with `pointer-events: none`.
- Leaving a backdrop or other floating surface above the newly rendered page.
- Registering cleanup through a component-specific close transition or effect.

If navigation occurs without closing the overlay, those behaviors can leak into the next route. The Close On Navigation Hook detects the pathname transition and invokes the supplied close callback so the overlay can execute its own cleanup path.

## Architecture Overview

The hook sits between the application router and a persistent overlay. The router-specific layer obtains a pathname, the hook detects changes, and the overlay owns the actual close operation.

```mermaid
flowchart LR
    Router["Application Router"] -->|"Current pathname"| Hook["useCloseOnNavigation"]
    Hook -->|"close() on pathname change"| Overlay["Persistent Overlay"]
    Overlay -->|"Normal close lifecycle"| Cleanup["Body Style and Backdrop Cleanup"]
    Page["New Route Content"] --> Layout["Persistent Root Layout"]
    Overlay --> Layout
    Router --> Page
```

The implementation is intentionally not tied to Next.js, React Router, or a particular navigation API. A caller adapts its router state into the `pathname: string | null` argument.

## API Reference

### `useCloseOnNavigation`

```typescript
useCloseOnNavigation(close: () => void, pathname: string | null): void
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `close` | `() => void` | Callback that closes the overlay. It should invoke the overlay's normal state transition and cleanup behavior. |
| `pathname` | `string \| null` | Current URL pathname supplied by the host application. `null` is supported as a legitimate pre-resolution or server-side value. |

#### Return Value

The hook returns `void`. Its effect is the callback invocation on a real pathname change.

## Internal State and Effects

The hook uses three refs, each with a separate responsibility:

| Ref | Responsibility |
| --- | --- |
| `prevPathnameRef` | Stores the pathname most recently observed after initialization. |
| `initializedRef` | Records whether the initial render has been processed. This is separate from the pathname value so `null` remains a valid pathname. |
| `closeRef` | Holds the latest `close` callback without making the callback an effect dependency. |

There are also two effects:

1. The callback-refresh effect updates `closeRef.current` after renders. This prevents a stale callback from being used later.
2. The pathname effect compares the current pathname with the stored pathname. It skips the first render and invokes the latest callback only when the pathname differs.

## Pathname Change Flow

```mermaid
flowchart TD
    Start["Render with pathname"] --> Initialized{{"Initialized?"}}
    Initialized -->|"No"| Record["Mark initialized and record pathname"]
    Record --> EndInitial["Do not close"]
    Initialized -->|"Yes"| Compare["Compare previous and current pathname"]
    Compare --> Changed{{"Pathname changed?"}}
    Changed -->|"No"| EndStable["No action"]
    Changed -->|"Yes"| Update["Store new pathname"]
    Update --> Close["Invoke latest close callback"]
    Close --> Lifecycle["Overlay runs normal close lifecycle"]
    Lifecycle --> Clean["Release body locks and stale backdrop"]
```

### Initial Render

The first render only establishes a baseline. The hook records the supplied pathname and does not call `close()`.

This behavior matters when an overlay legitimately starts open. Calling `close()` immediately on mount would be surprising and could hide an incorrect default state. It would also make the hook behave as though a navigation had occurred when none had.

### Stable Pathname

When a subsequent render provides the same pathname, the hook takes no action. Changes to unrelated component state, callback identity, or other props do not close the overlay.

### Changed Pathname

When a subsequent render provides a different pathname, the hook updates its stored pathname and calls the current close callback exactly once for that observed transition. The overlay then performs its own close animation and cleanup.

### `null` Pathnames

`null` is not treated as an uninitialized sentinel. For example, the sequence `null` → `/tickets` is a real observed pathname change after initialization and therefore invokes `close()`. The explicit `initializedRef` prevents repeated `null` values from resetting first-render behavior.

## Component Interaction

```mermaid
sequenceDiagram
    participant Router as Application Router
    participant Layout as Root Layout
    participant Hook as Close On Navigation Hook
    participant Overlay as Overlay
    participant Body as Document Body

    Router->>Layout: Render current pathname
    Layout->>Hook: Provide close callback and pathname
    Hook->>Hook: Record initial pathname or compare change
    Router->>Layout: Navigate to a different pathname
    Layout->>Hook: Provide new pathname
    Hook->>Overlay: Invoke close callback
    Overlay->>Overlay: Run transition and effect cleanup
    Overlay->>Body: Remove scroll and pointer locks
    Overlay-->>Layout: No stale overlay state
```

## Router Integration

The library hook accepts pathname data rather than importing a router. This keeps the shared library portable and allows each application shell to choose its own navigation source.

A Next.js-style adapter can bind the router pathname at the application boundary:

```typescript
import { usePathname } from 'next/navigation';
import { useCloseOnNavigation as useLibraryCloseOnNavigation } from '@flamingo-stack/openframe-frontend-core';

export function useCloseOnNavigation(close: () => void): void {
  const pathname = usePathname();
  useLibraryCloseOnNavigation(close, pathname);
}
```

The same pattern applies to other routers: derive the current pathname from the router's location state and pass it to the library hook. The adapter should remain responsible for router integration; the shared hook should remain responsible only for pathname comparison and callback timing.

## Recommended Usage Boundary

Use the hook for overlays mounted in a persistent layout shell, including:

- Root-layout chat panels.
- Navigation drawers that remain mounted across route changes.
- Modals or side panels rendered outside the routed page subtree.
- Dropdown or floating surfaces that apply document-level interaction locks.

Do not normally use it in a page-level component that unmounts during navigation. Page unmounting already triggers that component's effect cleanup, so an additional pathname-driven close is unnecessary and may complicate the component lifecycle.

## Close Lifecycle and Cleanup

The hook does not directly modify `document.body`, remove scroll locks, or control animations. That separation is deliberate. It asks the overlay to close through the same callback used by ordinary user-driven dismissal.

This allows the overlay to perform its established sequence, which may include:

1. Updating its open state.
2. Running a Radix transition or motion exit.
3. Executing effect cleanup.
4. Removing body-level scroll and pointer restrictions.
5. Removing the backdrop or floating surface.

Calling the normal close callback rather than forcing DOM cleanup avoids leaving the overlay's internal state inconsistent with the document.

## Dependency and Data-Flow Boundaries

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["Close On Navigation Hook"]
    App --> RouterState["Router pathname state"]
    RouterState --> Hook
    Hook --> CloseContract["Overlay close callback"]
    CloseContract --> OverlayState["Overlay state and effects"]
    OverlayState --> Document["Document-level cleanup"]
```

The frontend application consumes the hook from the OpenFrame Frontend Core artifact. The hook itself has no network, storage, NATS, or API behavior. Its only input is local pathname state, and its only output is a callback side effect.

## Behavioral Guarantees

The implementation provides these guarantees:

- **No close on mount:** the initial pathname establishes the comparison baseline.
- **Close on real pathname changes:** a different pathname invokes the callback.
- **No close for unrelated renders:** the pathname effect depends only on `pathname`.
- **Latest callback is used:** callback refresh is separated from pathname-change detection.
- **`null` is supported:** `null` can represent a real pathname state without retriggering initialization logic.
- **Router agnostic:** pathname acquisition remains outside the shared hook.
- **Overlay-owned cleanup:** the hook delegates lifecycle and DOM cleanup to the overlay.

## Edge Cases and Maintenance Notes

### Callback Identity Changes

A component can recreate `close` on each render. The hook updates `closeRef.current` so a later pathname change calls the newest callback, while avoiding callback identity as a trigger for closing.

### Navigation Before Pathname Resolution

A router may temporarily provide `null`. The hook records and compares that value normally after initialization. This prevents an unresolved pathname from accidentally behaving like a repeated first render.

### Same-Path Navigation

If navigation does not change the pathname, the hook does not close the overlay. Query-string or hash behavior is outside this hook because it compares only the supplied pathname. Callers that need different semantics must normalize or extend the navigation signal before invoking the hook.

### React Strict Mode

The hook is designed around effect execution and an explicit initialization ref. Consumers should still ensure that their close callback is safe to invoke according to the application's React lifecycle and overlay implementation.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

1. Mount with a pathname and assert that `close` is not called.
2. Re-render with the same pathname and assert that `close` remains unused.
3. Re-render with a different pathname and assert that `close` is called once.
4. Change the callback without changing the pathname, then change the pathname and assert that the newest callback is called.
5. Exercise `null` as the initial pathname and then change to a concrete pathname.
6. Exercise a concrete pathname followed by `null` and verify that the transition invokes the callback.
7. Confirm that the consuming overlay's ordinary close path releases scroll, pointer, and backdrop state.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library repository:

- [`use-close-on-navigation.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-close-on-navigation.ts)

For application-specific router adapters, inspect the consuming application's integration rather than duplicating pathname comparison logic in individual overlays.
