# Ui Viewport Collision Padding Hooks

The Ui Viewport Collision Padding Hooks module provides viewport-aware collision padding for Radix poppers and other floating UI that must remain visible inside OpenFrame's mobile shell. It combines the native status-bar inset, the software-keyboard inset, and the optional Mingo composer dock height into a small external store that can be shared by every popper on the page.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this repository's web application. Source: [use-viewport-collision-padding.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-viewport-collision-padding.ts).

## Purpose

A floating menu normally treats the browser's visual viewport as the available collision area. In the mobile shell, that assumption is incomplete:

- The shell can draw edge-to-edge beneath the native status bar.
- The software keyboard can cover the lower part of the shell without reducing the WebView layout frame.
- The Mingo composer dock can cover and fade the end of the page.

`useViewportCollisionPadding` translates those overlays into the `collisionPadding` shape expected by Radix. A popper can therefore flip, shift, or constrain itself before it is hidden behind a shell-owned surface.

The module has three public core components:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ViewportCollisionPadding` | Interface | Represents the calculated top and bottom viewport reservations. |
| `withViewportPadding` | Function | Merges caller-owned collision padding with viewport padding side by side. |
| `useViewportCollisionPadding` | Hook | Reads the shared viewport store and combines it with the composer dock height. |

## Architecture Overview

The module separates global browser measurements from React-specific composition. The global store measures the document and visual viewport once, while the hook adds the layout-specific composer dock height for the current application tree.

```mermaid
flowchart TD
    NativeShell["Native Shell"] --> HtmlStyle["HTML Style Variables"]
    HtmlStyle --> Store["Viewport Padding Store"]
    VisualViewport["Visual Viewport Events"] --> Store
    Store --> SyncExternalStore["useSyncExternalStore"]
    ComposerDock["Composer Dock Height"] --> Hook["useViewportCollisionPadding"]
    SyncExternalStore --> Hook
    Hook --> Radix["Radix Popper Content"]
    Radix --> Positioned["Visible Floating UI"]
```

The implementation is deliberately document-wide. All consumers observe the same two global insets, so opening additional dropdowns does not create a new `MutationObserver` or independently resolve computed styles.

## Runtime Inputs

### Native Safe Top Inset

The module reads `--native-safe-top` from the computed style of the document root. The native shell publishes this value when the application is displayed edge-to-edge. It reserves the status-bar area at the top of the screen.

Unset, invalid, zero, and negative values become zero. The value is rounded to the nearest pixel before it is exposed to consumers.

### Keyboard Inset

The module reads `--of-keyboard-inset` from the document root. This value represents the space occupied by the software keyboard. The actual reservation is not always equal to the raw inset because iOS and Android report keyboard geometry differently.

When the keyboard inset is positive, the module compares two coordinates:

1. The bottom of the floating-ui viewport, calculated from `window.visualViewport` when available.
2. The top of the keyboard in layout coordinates, calculated as `document.documentElement.clientHeight - inset`.

The reserved keyboard amount is the non-negative difference between those coordinates. This allows the same algorithm to handle both platforms without reserving the keyboard twice.

### Composer Dock Height

`useViewportCollisionPadding` reads the Mingo composer dock height through `useComposerDockHeight`. The returned bottom padding is the larger of the measured keyboard reservation and the dock height. This prevents a downward-opening list from being covered by the dock when no keyboard is present, while still allowing a keyboard that rises above the dock to take precedence.

## Data Flow

```mermaid
flowchart LR
    SafeTop["--native-safe-top"] --> ReadStyle["Read Computed Root Style"]
    Keyboard["--of-keyboard-inset"] --> ReadStyle
    ViewportEvents["Visual Viewport Resize or Scroll"] --> MeasureBottom["Measure Keyboard Bottom"]
    ReadStyle --> Measure["Measure Padding"]
    MeasureBottom --> Measure
    Measure --> Compare["Compare With Previous Snapshot"]
    Compare -->|"Changed"| Notify["Notify Subscribers"]
    Compare -->|"Unchanged"| Stable["Keep Snapshot Identity"]
    Notify --> React["React External Store"]
    React --> MergeDock["Merge Composer Dock"]
    MergeDock --> Padding["Top and Bottom Padding"]
```

The snapshot remains referentially stable while its numeric values remain unchanged. This is important because Radix receives the returned object directly, and stable identity avoids unnecessary popper updates.

## Measurement Algorithm

The measurement path is intentionally small and defensive:

1. If `document` is unavailable, return the shared zero-padding object. This is the server snapshot used by `useSyncExternalStore`.
2. Resolve the document root's computed style.
3. Parse `--native-safe-top` and round it into `top` padding.
4. Parse `--of-keyboard-inset`.
5. If the keyboard inset is zero, return zero keyboard padding.
6. Otherwise, determine the visual viewport bottom using `offsetTop + height`, or use the document client height when no visual viewport exists.
7. Calculate the keyboard's layout-coordinate top and reserve the non-negative difference.
8. Round the result and compare it with the previous store snapshot.
9. Notify subscribers only when `top` or `bottom` changes.

```mermaid
flowchart TD
    Start["Measure Requested"] --> HasDocument{{"Document Available?"}}
    HasDocument -->|"No"| Zero["Return Zero Padding"]
    HasDocument -->|"Yes"| RootStyle["Resolve Root Computed Style"]
    RootStyle --> Top["Read and Round Safe Top"]
    RootStyle --> Inset["Read Keyboard Inset"]
    Inset --> HasInset{{"Inset Greater Than Zero?"}}
    HasInset -->|"No"| NoKeyboard["Keyboard Bottom Is Zero"]
    HasInset -->|"Yes"| ViewportBottom["Find Visual Viewport Bottom"]
    ViewportBottom --> KeyboardTop["Find Keyboard Top"]
    KeyboardTop --> Difference["Clamp Bottom Difference at Zero"]
    NoKeyboard --> Snapshot["Build Snapshot"]
    Difference --> Snapshot
    Top --> Snapshot
    Snapshot --> Changed{{"Values Changed?"}}
    Changed -->|"No"| Keep["Keep Existing Snapshot"]
    Changed -->|"Yes"| Publish["Publish and Notify"]
```

## Subscription Lifecycle

The external store maintains a `Set` of listener callbacks and a single teardown function.

### First Subscriber

When the first component subscribes, the store:

- Performs an immediate synchronization.
- Creates one `MutationObserver` for the document root's `style` attribute.
- Subscribes to `resize` on `window.visualViewport`.
- Subscribes to `scroll` on `window.visualViewport`.
- Stores a teardown callback for all three subscriptions.

The style observer detects native-shell updates to either CSS custom property. Visual viewport events detect keyboard and pinch-zoom geometry changes that may alter how much space remains available.

### Additional Subscribers

Additional consumers only join the existing listener set. They do not create independent observers or event handlers.

### Last Subscriber

When the final consumer unsubscribes, the store disconnects the mutation observer, removes the visual viewport listeners, clears the teardown callback, and leaves the last calculated snapshot in memory. A later subscriber synchronizes again before receiving updates.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Active: First subscriber
    Active --> Active: Add subscriber
    Active --> Active: Root style or viewport changes
    Active --> Idle: Last subscriber removed
    Idle --> Active: New subscriber
```

## Public API

### `ViewportCollisionPadding`

```typescript
export interface ViewportCollisionPadding {
  readonly top: number;
  readonly bottom: number;
}
```

This interface describes only the viewport-owned vertical reservations. It intentionally excludes left and right values because the module currently accounts for the native status bar, keyboard, and composer dock rather than horizontal safe areas.

### `withViewportPadding`

```typescript
export type CollisionPadding = number | Partial<Record<Side, number>>;

export function withViewportPadding(
  own: CollisionPadding | undefined,
  viewport: ViewportCollisionPadding,
): Partial<Record<Side, number>>;
```

The function returns all four sides:

- `top`: the larger of the caller's top padding and the viewport top padding.
- `right`: the caller's right padding, or zero.
- `bottom`: the larger of the caller's bottom padding and the viewport bottom padding.
- `left`: the caller's left padding, or zero.

A numeric `own` value is treated as the caller's value for every side. An absent or partial object defaults each missing side to zero. The merge is a maximum, not an addition, because both values describe clearance requirements for the same edge.

The helper is intended for poppers that collide directly with the viewport. It should not be applied to a popper whose collision boundary is already an application panel that ends above the status bar and keyboard.

### `useViewportCollisionPadding`

```typescript
export function useViewportCollisionPadding(): ViewportCollisionPadding;
```

The hook returns the store's top padding and a bottom padding that includes the composer dock when the dock is taller than the shell-reported bottom reservation. It uses `useSyncExternalStore` so that server rendering receives a stable zero-padding snapshot and client hydration can safely subscribe to browser measurements.

## Integration Pattern

Pass the hook result to a Radix popper that collides against the viewport:

```tsx
const collisionPadding = useViewportCollisionPadding()

return (
  <PopoverPrimitive.Content
    collisionPadding={collisionPadding}
    className="max-h-[var(--radix-popper-available-height)]"
  >
    {children}
  </PopoverPrimitive.Content>
)
```

When the popper already has its own padding, use `withViewportPadding` before passing the result to Radix:

```tsx
const viewport = useViewportCollisionPadding()
const collisionPadding = withViewportPadding(
  { top: 8, right: 12, bottom: 8, left: 12 },
  viewport,
)

return <PopoverPrimitive.Content collisionPadding={collisionPadding} />
```

The `max-h-[var(--radix-popper-available-height)]` constraint is complementary. Collision padding tells the popper where it may position itself; the available-height constraint prevents a list that is taller than the remaining space from spilling through a reserved edge after it flips.

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Popper Consumer
    participant Hook as Viewport Hook
    participant Store as Shared Store
    participant Root as Document Root
    participant Viewport as Visual Viewport
    participant Dock as Composer Dock Context

    Consumer->>Hook: Request collision padding
    Hook->>Store: Subscribe through external store
    Store->>Root: Read computed CSS variables
    Store->>Viewport: Read viewport geometry
    Hook->>Dock: Read dock height
    Dock-->>Hook: Return dock height
    Store-->>Hook: Return stable shell snapshot
    Hook-->>Consumer: Return merged top and bottom padding
    Root-->>Store: Notify style mutation
    Viewport-->>Store: Notify resize or scroll
    Store-->>Hook: Publish changed snapshot
    Hook-->>Consumer: Re-render with updated padding
```

## Design Decisions

### One Store Per Document

The insets are document-global values. A single subscription layer avoids an observer and computed-style resolution for every open popper, which is especially valuable while the keyboard is driving frequent re-renders.

### Maximum, Not Sum

The keyboard and composer dock can occupy overlapping vertical space. Taking the larger reservation prevents double-counting while still protecting the edge from whichever overlay extends farther.

### Platform-Neutral Keyboard Handling

The algorithm does not branch on iOS or Android. It combines the CSS inset with visual viewport geometry, allowing the browser and native shell reporting behavior to determine the necessary correction.

### Zero Defaults

On ordinary web and desktop layouts, the shell variables are unset. The parser converts unset or invalid values to zero, making the hook a no-op for those environments.

### Stable Snapshot Identity

The store keeps the same snapshot object until a numeric value changes. The hook also memoizes the dock-merged result. Consumers therefore avoid receiving a new collision-padding object on every render when the effective values are unchanged.

## Operational Considerations

- Use this module only for viewport-colliding floating UI. A custom collision boundary that already excludes shell overlays should not receive the viewport padding a second time.
- Include a maximum-height constraint for long menus, listboxes, and searchable dropdowns.
- Keep the CSS custom properties on the document root so the mutation observer can detect changes.
- Treat a zero result as expected on desktop and standard browser surfaces, not as an error.
- The server snapshot is zero by design. Browser-specific values become available after subscription on the client.
- The visual viewport `scroll` listener is intentional because pinch-zoom and viewport offset changes can affect the available collision area even without a keyboard transition.

## Summary

Ui Viewport Collision Padding Hooks is a focused compatibility layer between OpenFrame's native-shell overlays and Radix floating UI. It measures shell-owned insets once per document, reacts to style and visual viewport changes, merges the result with the Mingo composer dock, and exposes a stable `top` and `bottom` padding contract. Consumers can use the hook directly for viewport collision or use `withViewportPadding` when preserving their own per-side padding is also required.
