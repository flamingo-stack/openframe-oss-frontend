# Auto Hide Toolbar Types

The Auto Hide Toolbar Types module defines the contract and timing behavior for the remote-session overlay toolbar. It is implemented in `apps/web/src/app/(app)/devices/details/remote-desktop/use-auto-hide-toolbar.ts` and is used by the remote-desktop surface to coordinate toolbar visibility with pointer movement, keyboard focus, menus, settings, and unread chat state.

The module is intentionally small: it contains one public interface, one React hook, three timing constants, and one browser-storage key. It does not render UI, persist the preference itself, or communicate with a remote service.

## Responsibilities

The module provides:

- A typed `AutoHideToolbar` controller returned by `useAutoHideToolbar`.
- An opt-in auto-hide mode controlled by the `enabled` argument.
- A declarative pin represented by the `pinned` argument.
- Independent named holds for transient UI state such as pointer hover, open menus, focus, settings, or unread chat.
- A top-edge hot zone that reveals the toolbar only after the pointer dwells there.
- Timer cleanup when the hook is unmounted or its controlling inputs change.
- Stable timing and storage constants for the remote-desktop toolbar integration.

It does not decide how a toolbar is styled or animated. Consumers map `visible` and the event handlers onto the toolbar and its stream container.

## Location And Ownership

| Item | Value |
| --- | --- |
| Source file | `apps/web/src/app/(app)/devices/details/remote-desktop/use-auto-hide-toolbar.ts` |
| Primary contract | `AutoHideToolbar` |
| Factory hook | `useAutoHideToolbar(enabled, pinned)` |
| Runtime context | Remote-session overlay toolbar |
| External dependency | React `useEffect`, `useRef`, and `useState` |
| Persistence | A named local-storage key is exported; this hook does not read or write it |

The source is available at [use-auto-hide-toolbar.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/details/remote-desktop/use-auto-hide-toolbar.ts).

## Public API

### Auto Hide Toolbar

The `AutoHideToolbar` interface has five members:

| Member | Type | Purpose |
| --- | --- | --- |
| `visible` | `boolean` | Whether the toolbar should be rendered or displayed. It is always `true` when auto-hide is disabled. |
| `reveal` | `() => void` | Shows the toolbar immediately and starts an idle hide countdown. |
| `hold` | `(key: string, held: boolean) => void` | Adds or removes an independent named hold. Any active hold prevents hiding. |
| `onPointerMove` | `React.PointerEvent<HTMLElement> => void` | Handler for the stream-filling element; detects the top-edge hot zone. |
| `onPointerLeave` | `() => void` | Cancels a pending hot-zone dwell reveal. |

The interface is private to this repository according to the code graph. It is a consumer-facing contract within the remote-desktop implementation rather than a published library API.

### Hook Inputs

```typescript
useAutoHideToolbar(enabled: boolean, pinned = false): AutoHideToolbar
```

- `enabled`: Enables the auto-hide behavior. When `false`, the hook returns `visible: true` and does not start the mount idle timer.
- `pinned`: Represents page state that must keep the toolbar visible. Internally it is stored as the reserved hold key `pinned`.

The hook initially shows the toolbar in both modes. When `enabled` or `pinned` changes, it also sets the internal shown state to visible during render so that a preference change or pin release does not first paint stale visibility.

## Configuration Constants

| Constant | Value | Meaning |
| --- | ---: | --- |
| `REMOTE_TOOLBAR_AUTO_HIDE_STORAGE_KEY` | `remote-desktop:toolbar-auto-hide` | Suggested local-storage key for the per-browser Auto-hide toolbar preference. The hook exports it but does not access storage. |
| `TOOLBAR_HOT_ZONE_PX` | `12` | Height of the stream's top-edge reveal strip. |
| `TOOLBAR_REVEAL_DWELL_MS` | `250` | Required pointer dwell inside the hot zone before revealing the toolbar. |
| `TOOLBAR_HIDE_DELAY_MS` | `1500` | Idle delay after reveal or release of the last hold before hiding. |

The dwell requirement prevents ordinary pointer movement across a remote window's title bar from repeatedly opening the overlay. The longer hide delay gives a technician time to move between the toolbar and the remote session.

## Architecture Overview

The module is a stateful coordination layer between remote-session input, page-level state, and toolbar presentation.

```mermaid
flowchart LR
    Preference["Auto-hide preference"] --> Hook["useAutoHideToolbar"]
    SessionState["Settings, chat, focus, menus"] --> Holds["Named holds"]
    Pointer["Pointer movement"] --> HotZone["Top-edge hot zone"]
    HotZone --> Hook
    Holds --> Hook
    Hook --> Visibility["visible"]
    Visibility --> Toolbar["Overlay toolbar"]
    Hook --> Events["reveal and pointer handlers"]
    Events --> Toolbar
```

### Internal State

The hook maintains four categories of state:

1. **Rendered visibility**: `shown` is the internal visibility flag. The public `visible` value is `!enabled || shown`.
2. **Input transition tracking**: `lastEnabled` and `lastPinned` detect changes to the two hook inputs during render and restore `shown` to `true` for the new state.
3. **Active holds**: `holdsRef` contains independent string keys. The toolbar may remain visible while one or many keys are held.
4. **Timers**: `hideTimerRef` controls delayed hiding, while `dwellTimerRef` controls delayed reveal from the hot zone.

Refs are used for holds and timers so event handlers can coordinate mutable interaction state without causing a render for every pointer or hold transition.

## Visibility State Model

```mermaid
stateDiagram-v2
    [*] --> Visible
    Visible --> Visible: reveal or hold acquired
    Visible --> WaitingToHide: last hold released
    WaitingToHide --> Hidden: hide delay expires
    WaitingToHide --> Visible: reveal or hold acquired
    Hidden --> WaitingToReveal: pointer enters hot zone
    WaitingToReveal --> Visible: dwell delay expires
    WaitingToReveal --> Hidden: pointer leaves hot zone
    Hidden --> Visible: explicit reveal
```

Auto-hide disabled is a presentation override rather than a separate internal state: `visible` remains true regardless of `shown`.

## Interaction Flows

### Initial Mount And Idle Hiding

When auto-hide is enabled and there are no holds, the effect schedules a hide timer for `TOOLBAR_HIDE_DELAY_MS`. The toolbar starts visible, then becomes hidden when that timer expires. When auto-hide is disabled, the effect does not schedule that timer.

```mermaid
sequenceDiagram
    participant Consumer
    participant Hook
    participant Timer
    participant Toolbar
    Consumer->>Hook: useAutoHideToolbar(true, false)
    Hook->>Toolbar: return visible = true
    Hook->>Timer: schedule hide after 1500 ms
    Timer-->>Hook: delay expires
    Hook->>Toolbar: visible = false
```

### Hot-Zone Reveal

The consumer attaches `onPointerMove` to the element filled by the remote stream. The handler computes the pointer's vertical distance from that element's top edge. A pointer at or below the 12-pixel hot zone starts a 250-millisecond dwell timer. Leaving the hot zone cancels that timer. A second pointer event while the timer is active does not create another timer.

```mermaid
flowchart TD
    Move["Pointer moves on stream"] --> Measure["Measure distance from stream top"]
    Measure --> InZone{"Within 12 px?"}
    InZone -->|"No"| Cancel["Clear dwell timer"]
    InZone -->|"Yes"| Dwell["Start 250 ms dwell timer"]
    Dwell --> Leave{"Pointer leaves?"}
    Leave -->|"Yes"| Cancel
    Leave -->|"No"| Reveal["reveal()"]
    Reveal --> Show["Show toolbar and schedule hide"]
```

### Hold And Release

`hold` supports independent reasons for keeping the toolbar visible. Calling `hold(key, true)` adds the key, clears a pending hide timer, and shows the toolbar. Calling `hold(key, false)` removes only that key and schedules hiding only if no other keys remain.

This makes holds composable: releasing a menu hold does not hide the toolbar while a settings or focus hold is still active.

```mermaid
flowchart TD
    Acquire["hold(key, true)"] --> Add["Add key to holds"]
    Add --> Clear["Clear hide timer"]
    Clear --> Show["Keep toolbar visible"]
    Release["hold(key, false)"] --> Remove["Remove key from holds"]
    Remove --> Any{"Any holds remain?"}
    Any -->|"Yes"| Keep["Remain visible"]
    Any -->|"No"| Delay["Start 1500 ms hide delay"]
    Delay --> Hide["Hide after delay"]
```

### Preference And Pin Transitions

When `enabled` or `pinned` changes, the hook resets the internal `shown` state to visible. This gives the user immediate feedback when enabling auto-hide and ensures that releasing a pin starts its countdown from a visible toolbar.

The effect then synchronizes the reserved `pinned` hold:

- `pinned === true` adds the reserved hold and prevents the idle timer from hiding the toolbar.
- `pinned === false` removes the reserved hold. If no other hold exists, the effect schedules the idle hide timer.
- `enabled === false` leaves the toolbar visible and skips timer creation.

## Timer And Cleanup Rules

The hook has two independent timers:

- **Hide timer**: cleared before rescheduling, and never scheduled when any hold is active.
- **Dwell timer**: cleared when the pointer leaves the hot zone or the hook is cleaned up.

The effect cleanup clears both timer refs whenever `enabled` or `pinned` changes and when the component unmounts. Timer callbacks null their own refs before updating state, preventing stale timer handles from being treated as active.

The implementation deliberately writes the mount and input-transition timer logic directly in the effect instead of calling `scheduleHide`, keeping the effect dependent only on `enabled` and `pinned`.

## Integration Guidance

A remote-desktop consumer should:

1. Read or manage the preference represented by `REMOTE_TOOLBAR_AUTO_HIDE_STORAGE_KEY`.
2. Pass the resulting boolean as `enabled`.
3. Pass page-level blocking state as `pinned` when the toolbar must remain visible.
4. Apply `visible` to the toolbar's presentation or animation state.
5. Attach `onPointerMove` and `onPointerLeave` to the element that fills the remote stream.
6. Use stable, descriptive hold keys for transient reasons, such as `focus`, `menu`, or `settings`.
7. Release every acquired hold, including holds associated with dismissed overlays or completed focus transitions.

The hook does not own persistence. A settings surface must read and write the storage key, while the remote-desktop surface translates that preference into the `enabled` argument.

## Behavioral Guarantees And Edge Cases

- **Auto-hide disabled**: `visible` is always true, even if an earlier hide timer callback set `shown` to false.
- **Multiple holds**: holds are reference-like by key, not by count. Releasing one key cannot release another key's hold.
- **Repeated acquisition**: adding an already-present key is harmless because the collection is a `Set`.
- **Repeated release**: removing an absent key is harmless, but it may schedule a hide countdown when no holds remain.
- **Pointer outside the hot zone**: any pointer move outside the zone cancels a pending reveal dwell.
- **Pointer leave**: `onPointerLeave` cancels only the pending dwell timer; it does not hide an already visible toolbar.
- **Reveal during a hide countdown**: `reveal` shows the toolbar and replaces the existing hide timer.
- **Pin release**: releasing `pinned` makes the toolbar visible first, then begins the normal hide countdown if no other hold is active.
- **Unmount**: pending hide and dwell callbacks are canceled by effect cleanup.
- **Storage changes**: changing local storage has no direct effect until the consumer passes a new `enabled` value.

## Testing And Maintenance Notes

The repository graph records a test file at `apps/web/src/app/(app)/devices/details/remote-desktop/use-auto-hide-toolbar.test.tsx`. The available component snapshot does not expose individual test cases, so the following behaviors are the important maintenance targets:

- Initial visibility and delayed hiding.
- Always-visible behavior when `enabled` is false.
- Reveal after the hot-zone dwell and cancellation when leaving early.
- Hide-timer cancellation while a hold is active.
- Independent acquisition and release of multiple hold keys.
- Pinning and unpinning across renders.
- Cleanup of both timers on unmount and input changes.

When changing timing constants or pointer geometry, update tests for boundary conditions, especially exactly 12 pixels from the stream top and exactly at the dwell or hide delay. Keep the storage key stable unless intentionally migrating the user's preference.

## Dependency And Scope Summary

```mermaid
flowchart TD
    React["React hooks"] --> Hook["useAutoHideToolbar"]
    Hook --> Contract["AutoHideToolbar contract"]
    Hook --> Timers["Hide and dwell timers"]
    Hook --> Holds["Named hold set"]
    Hook --> RemoteDesktop["Remote desktop toolbar integration"]
    StorageKey["Exported storage key"] --> PreferenceLayer["Consumer preference layer"]
    PreferenceLayer --> Hook
```

The module has no network, NATS, API, or backend dependency. Its only runtime dependency is React, and its only external integration point is the remote-desktop consumer that supplies state and attaches the returned handlers.

## Source Reference

- [Auto Hide Toolbar source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/details/remote-desktop/use-auto-hide-toolbar.ts)
- [Auto Hide Toolbar tests](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/details/remote-desktop/use-auto-hide-toolbar.test.tsx)
