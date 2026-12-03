# Hooks Ui Use Viewport Collision Padding

The Hooks Ui Use Viewport Collision Padding module provides viewport-aware collision padding for Radix poppers and other floating overlays. It combines native-shell safe-area and keyboard insets with the Mingo composer dock height, so dropdowns, popovers, and menus remain reachable instead of being covered by system UI or an application overlay.

The module is implemented by the upstream `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the OpenFrame frontend application.

## Module Scope

The module contains one public interface, one React hook, and one composition helper:

| Component | Responsibility |
| --- | --- |
| `ViewportCollisionPadding` | Describes the reserved top and bottom viewport space in pixels. |
| `useViewportCollisionPadding` | Exposes a reactive padding snapshot and incorporates the composer dock height. |
| `withViewportPadding` | Merges caller-provided Radix collision padding with viewport padding side by side. |

The source implementation is in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-viewport-collision-padding.ts).

## Architectural Role

The hook sits between browser and native-shell layout signals and the Radix floating-positioning layer. The frontend supplies the returned object to a popper's `collisionPadding` property; Radix then uses the extra space when calculating flip, shift, and available-size behavior.

```mermaid
flowchart LR
    Shell["Native Shell"] --> TopInset["--native-safe-top"]
    Shell --> KeyboardInset["--of-keyboard-inset"]
    TopInset --> Store["Viewport Padding Store"]
    KeyboardInset --> Store
    VisualViewport["Visual Viewport"] --> Store
    Composer["Composer Dock Height"] --> Hook["useViewportCollisionPadding"]
    Store --> Hook
    Hook --> Radix["Radix Popper"]
    Radix --> Overlay["Reachable Overlay"]
```

### Runtime Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The module itself does not make a network request and does not depend on NATS or backend data. Its inputs are local layout signals:

- `--native-safe-top` on the document root for the top system inset.
- `--of-keyboard-inset` on the document root for the keyboard inset.
- `window.visualViewport` dimensions and offsets when available.
- The composer dock height returned by `useComposerDockHeight`.

On web and desktop, the shell variables are absent and the composer dock is normally zero, producing zero top and bottom viewport padding.

## Public Data Model

### `ViewportCollisionPadding`

`ViewportCollisionPadding` is a readonly object with two fields:

| Field | Meaning |
| --- | --- |
| `top` | Pixels reserved above the usable collision area, normally for the native status bar. |
| `bottom` | Pixels reserved below the usable collision area, for the keyboard, composer dock, or both. |

The internal store keeps the same object identity while its numeric values remain unchanged. This is important because `useSyncExternalStore` compares snapshots by reference and Radix can receive a stable object between actual layout changes.

### `CollisionPadding`

`withViewportPadding` accepts either:

- A number applied as the caller's default padding on every side.
- A partial record containing `top`, `right`, `bottom`, or `left` values.
- `undefined`, meaning the caller has no additional padding.

The helper returns all four sides. The top and bottom sides use the larger of the caller's value and the viewport-derived value; right and left preserve only the caller's value.

## Measurement Model

### Top Inset

The top value is read from the computed style of the document root using `--native-safe-top`. The value is parsed as pixels, rounded, and clamped to zero when it is missing, invalid, or non-positive.

This protects overlays that flip upward or otherwise extend to the top edge when the mobile shell uses edge-to-edge rendering. Without the padding, the first interactive row can sit beneath the clock, battery, or other status-bar content.

### Bottom Inset

The bottom measurement starts with `--of-keyboard-inset`. If that variable is zero or unavailable, the keyboard contributes no bottom padding.

When the keyboard is present, the implementation compares two coordinate systems rather than branching on the operating system:

1. The document layout height from `document.documentElement.clientHeight`.
2. The bottom of the visual viewport, calculated from its offset and height when `window.visualViewport` exists.

The measured value is the non-negative distance between the visual viewport's effective bottom and the top of the keyboard. This avoids reserving the same keyboard space twice when iOS reports the keyboard through the visual viewport while Android exposes it through window insets.

```mermaid
flowchart TD
    Start["Measure Document"] --> RootStyle["Read Root CSS Variables"]
    RootStyle --> Top["Read Safe Top"]
    RootStyle --> Keyboard["Read Keyboard Inset"]
    Keyboard --> HasKeyboard{{"Keyboard Inset Positive?"}}
    HasKeyboard -->|"No"| ZeroBottom["Bottom Is Zero"]
    HasKeyboard -->|"Yes"| Viewport["Read Visual Viewport"]
    Viewport --> Difference["Compare Viewport Bottom With Layout Bottom"]
    Difference --> Clamp["Clamp To Non-Negative Pixels"]
    Top --> Snapshot["Viewport Collision Snapshot"]
    ZeroBottom --> Snapshot
    Clamp --> Snapshot
```

### Composer Dock

`useViewportCollisionPadding` reads `useComposerDockHeight` after obtaining the shell snapshot. The returned bottom value is the larger of the shell bottom padding and the composer dock height:

```text
bottom = max(keyboard-or-shell-bottom, composer-dock-height)
```

The larger value wins because the composer dock covers the end of the page, while a keyboard can rise over the dock. This keeps a downward-opening list above whichever obstruction reaches farther into the viewport.

## External Store Lifecycle

The module uses one document-wide external store rather than creating independent observers for each popper. The store contains a listener set, the current padding snapshot, and an optional teardown function.

When the first hook subscriber registers, the module:

1. Measures the current document and viewport state immediately.
2. Installs a `MutationObserver` on the document root, filtered to `style` attribute changes.
3. Subscribes to `resize` and `scroll` events on `window.visualViewport` when that object exists.
4. Recomputes the snapshot only when either numeric value changes.
5. Notifies every registered React subscriber after a changed measurement.

When the final subscriber unregisters, the observer and visual viewport listeners are removed. This prevents stale global listeners after the page no longer contains a consumer.

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Active: First subscriber registers
    Active --> Active: Root style or viewport changes
    Active --> Inactive: Last subscriber unregisters
    Active --> Active: Measurement unchanged
    Inactive --> [*]
```

### Change Signals

The two CSS variables are written to the document root, so style attribute mutation is the notification mechanism for shell inset changes. Visual viewport events are tracked separately because viewport movement can occur independently, including during keyboard animation or pinch zoom.

`sync` compares the newly measured `top` and `bottom` values with the current snapshot. Equal values do not trigger React updates, reducing work during noisy viewport event sequences.

## Server Rendering and Hydration

The hook supplies a server snapshot of `{ top: 0, bottom: 0 }` to `useSyncExternalStore`. Measurement is also guarded when `document` is unavailable. This makes the module safe for server rendering and gives the client a deterministic initial value before browser-only layout signals are observed.

After hydration, the first active subscriber synchronizes the store and updates consumers if the native shell or composer has non-zero insets. Callers should therefore treat the initial zero padding as a valid pre-measurement state rather than assuming that it represents the final mobile layout.

## Component Interaction

The normal integration path is:

```mermaid
sequenceDiagram
    participant Consumer as "Overlay Consumer"
    participant Hook as "useViewportCollisionPadding"
    participant Store as "External Store"
    participant Root as "Document Root"
    participant Viewport as "Visual Viewport"
    participant Radix as "Radix Popper"
    Consumer->>Hook: Subscribe during render
    Hook->>Store: Register listener
    Store->>Root: Read computed CSS variables
    Store->>Viewport: Read offset and dimensions
    Store-->>Hook: Return shell padding snapshot
    Hook-->>Consumer: Return padding with dock adjustment
    Consumer->>Radix: Set collisionPadding
    Root-->>Store: Style attribute changes
    Viewport-->>Store: Resize or scroll event
    Store-->>Hook: Notify only when values change
    Hook-->>Consumer: Re-render with new padding
```

## Padding Composition

`withViewportPadding` is intended for overlays that already have their own collision requirements. It does not replace caller values indiscriminately:

- `top` becomes the maximum of the caller's top padding and the measured safe top.
- `bottom` becomes the maximum of the caller's bottom padding and the measured bottom.
- `left` and `right` remain the caller's values, defaulting to zero.
- A numeric caller value is treated as the caller's value for every side.

This composition is deliberately limited to overlays that collide against the viewport. If an overlay uses a published collision boundary inside the application shell, that boundary should already terminate below the status bar and above the keyboard; applying viewport padding again could over-reserve space.

## Integration Guidance

A typical Radix popper integration is conceptually:

```tsx
const collisionPadding = useViewportCollisionPadding()

return (
  <PopoverPrimitive.Content
    collisionPadding={collisionPadding}
    className="max-h-[var(--radix-popper-available-height)]"
  />
)
```

For a component with existing padding, compose the values first:

```tsx
const viewportPadding = useViewportCollisionPadding()
const collisionPadding = withViewportPadding(
  { top: 8, bottom: 12, left: 4, right: 4 },
  viewportPadding,
)
```

Pair collision padding with a maximum height based on Radix's available-height custom property. Padding causes the popper to flip or shift away from an obstruction, but it cannot by itself prevent a list taller than the remaining space from spilling into the status bar or keyboard region.

## Process Flow

```mermaid
flowchart TD
    Trigger["User Opens Overlay"] --> HookRead["Read Collision Padding"]
    HookRead --> Combine["Combine Shell And Dock Bounds"]
    Combine --> Position["Radix Computes Fixed Position"]
    Position --> Collision{{"Viewport Collision?"}}
    Collision -->|"No"| Render["Render Overlay"]
    Collision -->|"Yes"| FlipShift["Flip Or Shift Within Padded Area"]
    FlipShift --> Height["Constrain To Available Height"]
    Height --> Render
    Render --> LayoutChange["Keyboard, Shell, Or Viewport Changes"]
    LayoutChange --> Remeasure["External Store Re-measures"]
    ReMeasure["Changed Snapshot"] --> HookRead
```

## Performance Characteristics

The implementation is optimized for multiple simultaneous poppers:

- There is one observer and one pair of visual viewport listeners for the entire document while the module is in use.
- The store avoids notifying subscribers when measurements are numerically unchanged.
- The hook memoizes its result so Radix receives a stable object until either the shell snapshot or dock height changes.
- CSS style resolution and viewport measurement happen in the shared store rather than once per open overlay.
- Teardown occurs when there are no subscribers.

## Edge Cases and Failure Behavior

| Situation | Behavior |
| --- | --- |
| No document during server rendering | Returns zero top and bottom padding. |
| CSS variable is missing or not a positive number | Treats that inset as zero. |
| `visualViewport` is unavailable | Uses the document layout height as the viewport bottom. |
| Keyboard variable is zero | Skips keyboard-bottom calculation. |
| Viewport calculation produces a negative value | Clamps the bottom result to zero. |
| Composer dock is taller than the shell bottom inset | Uses the dock height. |
| Shell bottom inset is taller than the composer dock | Uses the shell bottom inset. |
| No active subscribers | Disconnects all document and viewport observers. |

## Testing Considerations

Tests for consumers of this module should cover both the returned values and overlay behavior:

- Missing CSS variables produce `{ top: 0, bottom: 0 }`.
- A positive safe-top variable becomes the top padding.
- A keyboard inset is combined with visual viewport geometry without double reservation.
- Visual viewport resize and scroll events update the snapshot.
- Root style mutations update the snapshot.
- Unchanged measurements do not cause an additional store update.
- A composer dock height larger than the shell bottom becomes the returned bottom value.
- Numeric and side-specific values passed to `withViewportPadding` are merged correctly.
- Server rendering uses the zero snapshot without accessing browser globals.
- A popper constrained by `--radix-popper-available-height` remains usable when the keyboard or status bar is present.

## Ownership and Dependencies

The module's implementation belongs to the OpenFrame OSS Library rather than a local application feature folder. Its direct local dependency is `useComposerDockHeight` from the library's application-layout context. Its positioning consumer is Radix, which uses Floating UI with a fixed strategy and derives its collision viewport from `window.visualViewport`.

The OpenFrame OSS Frontend consumes the library through the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`. Changes to the source file should therefore be coordinated with the library artifact version used by the frontend.

## Summary

Hooks Ui Use Viewport Collision Padding turns native-shell layout constraints into stable Radix collision padding. It measures safe-area and keyboard state from document and visual viewport signals, combines those measurements with the composer dock, shares one efficient external store across consumers, and preserves caller-specific horizontal and minimum padding. The result is a reusable boundary that keeps floating UI visible and interactive across desktop, web, iOS, and Android layouts.
