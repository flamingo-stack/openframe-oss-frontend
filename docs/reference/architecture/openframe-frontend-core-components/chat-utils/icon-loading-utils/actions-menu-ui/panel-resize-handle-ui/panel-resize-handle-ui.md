# Panel Resize Handle Ui

The Panel Resize Handle Ui module provides the shared, accessible interaction surface for resizing side and edge panels in OpenFrame frontends. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in [`panel-resize-handle.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/panel-resize-handle.tsx).

The module contains a visual grip and a state-agnostic resize handle. The handle supports pointer dragging, keyboard resizing, reset-on-double-click, ARIA separator semantics, direct DOM updates during a drag, and one committed size update when the drag ends.

## Module Scope

Panel Resize Handle Ui is a low-level UI module. It does not own panel state, persistence, layout constraints, or a resize observer. The consuming panel supplies the current size, bounds, clamping policy, and state callback.

The module is designed to be shared by panel implementations such as drawers, layout drawers, composer sheets, and navigation sidebars. Those consumers remain responsible for choosing the panel side, storing the committed size, and applying any product-specific sizing policy.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Panel Consumer"] -->|"props and callbacks"| Handle["PanelResizeHandle"]
    Handle -->|"renders default or custom grip"| Grip["PanelResizeGrip or custom grip"]
    Handle -->|"pointer movement"| Clamp["Consumer clampSize"]
    Clamp -->|"live size"| Target["Panel DOM or onDrag target"]
    Handle -->|"release or keyboard"| State["Consumer size state"]
    Handle -->|"utility styling"| Cn["cn utility"]
    Grip -->|"default icon"| Icon["Menu01Icon"]
```

The component sits between user input and the panel that owns sizing. During pointer movement it uses the consumer's `clampSize` function and either writes directly to the referenced panel element or calls `onDrag`. At the end of the interaction it calls `onSize` once with the last reached value.

## Core Components

### Panel Resize Handle

`PanelResizeHandle` is the interactive separator and the primary export of the module. It renders an absolutely positioned `div` with the following behavior:

- Uses `role="separator"` so assistive technologies can identify the control as a resizable boundary.
- Sets `aria-orientation` to `vertical` for left and right panel edges and `horizontal` for top and bottom edges.
- Reports the current, minimum, and maximum size through `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`.
- Provides a default label of `Resize panel width` for horizontal side resizing or `Resize panel height` for top and bottom resizing.
- Accepts an `ariaLabel` override for consumers with more specific context.
- Supports pointer, keyboard, double-click, cancellation, and lost-pointer-capture events.
- Renders either the default grip bar or the supplied `grip` node.

### Panel Resize Grip

`PanelResizeGrip` is the default visual grip. It renders a small, accessible-hidden pill containing `Menu01Icon`. Its styling communicates the draggable boundary through border, background, hover, and focus-visible color changes. Consumers can pass `className` to extend or override the grip styling.

The grip itself is not interactive. The parent `PanelResizeHandle` owns focus, pointer capture, keyboard handling, and ARIA metadata.

### Panel Resize Handle Props

`PanelResizeHandleProps` defines the contract between the handle and a panel owner.

| Prop | Type | Purpose |
| --- | --- | --- |
| `side` | `right \| left \| top \| bottom` | Identifies the panel edge and determines axis, direction, and track placement. |
| `size` | `number` | Current committed panel size used as the drag origin and keyboard baseline. |
| `minSize` | `number` | Minimum advertised size and the value used by the `Home` key. |
| `maxSize` | `number` | Maximum advertised size and the value used by the `End` key. |
| `onSize` | `(next: number) => void` | Receives a committed size after drag release or an immediate keyboard change. |
| `clampSize` | `(next: number) => number` | Constrains pointer-derived sizes to the consumer's bounds and container rules. |
| `panelRef` | `RefObject<HTMLDivElement \| null>` | Optional panel element whose inline width or height is updated during dragging. |
| `onDrag` | `(next: number) => void` | Optional live-update callback for panels sized by a custom property, class, or other mechanism. |
| `onReset` | `() => void` | Optional callback invoked by double-clicking the handle. |
| `variant` | `overlay \| inLayout` | Selects the narrow overlay track or wider in-layout track and their grip colors. |
| `ariaLabel` | `string` | Optional accessible name override. |
| `className` | `string` | Additional classes merged onto the hit area. |
| `grip` | `ReactNode` | Replaces the default grip bar with a consumer-provided node. |

`panelRef` and `onDrag` are alternative live-update mechanisms. If `onDrag` is present, it takes precedence over `panelRef` during pointer movement. If neither is available, the drag records no live size because there is no target to update.

## Resize Axes and Direction

The `side` prop determines both the physical axis and the sign applied to pointer movement.

```mermaid
flowchart TD
    Side["Panel side"] --> Right["right"]
    Side --> Left["left"]
    Side --> Top["top"]
    Side --> Bottom["bottom"]
    Right --> Horizontal["Horizontal resize"]
    Left --> Horizontal
    Top --> Vertical["Vertical resize"]
    Bottom --> Vertical
    Horizontal --> Width["Update width"]
    Vertical --> Height["Update height"]
```

For left and top panels, movement toward increasing client coordinates increases the panel size. For right and bottom panels, the component reverses the delta because the panel grows toward decreasing coordinates. Specifically:

- `right`: `size - (clientX - startX)`
- `left`: `size + (clientX - startX)`
- `bottom`: `size - (clientY - startY)`
- `top`: `size + (clientY - startY)`

The resulting candidate is passed to `clampSize` before it is sent to the live target.

## Pointer Drag Lifecycle

A pointer drag is intentionally split into a high-frequency live phase and a single commit phase. This avoids a React state update and drawer re-render for every pointer event while still allowing the panel itself to resize continuously.

```mermaid
sequenceDiagram
    participant User as User
    participant Handle as PanelResizeHandle
    participant Clamp as clampSize
    participant Target as Panel target
    participant State as Consumer state
    User->>Handle: Pointer down
    Handle->>Handle: Store coordinates and starting size
    Handle->>Handle: Capture pointer and lock cursor and selection
    User->>Handle: Pointer move
    Handle->>Clamp: Clamp candidate size
    Clamp-->>Handle: Constrained size
    Handle->>Target: Write inline dimension or call onDrag
    Handle-->>User: Update aria-valuenow
    User->>Handle: Pointer up, cancel, or lost capture
    Handle->>State: Commit final size once through onSize
    Handle->>Handle: Release capture and restore body styles
```

### Pointer Down

On primary mouse input, the component stores the pointer's starting coordinates and the current `size`. It then captures the pointer on the handle, sets the body cursor to `col-resize` or `row-resize`, and disables text selection.

Non-primary mouse buttons are ignored. Non-mouse pointer input is accepted without the mouse-button restriction.

### Pointer Move

For each move while a drag is active, the component:

1. Calculates a horizontal or vertical delta.
2. Applies the side-specific direction.
3. Calls `clampSize`.
4. Stores the constrained value in an internal ref.
5. Calls `onDrag`, when supplied; otherwise writes `width` or `height` directly to `panelRef.current.style`.
6. Updates `aria-valuenow` on the handle.

The internal ref preserves the most recent value without causing a React render.

### Pointer End

Pointer up, pointer cancel, and lost pointer capture all end the drag. The component clears the drag state, calls `onSize` with the last reached size when one exists, and restores the body's cursor and text-selection styles. Releasing pointer capture is attempted defensively because the pointer may already have been released.

If the handle unmounts during a drag, its cleanup effect performs the same finalization. This prevents stale body styles and prevents a live size from being lost when no subsequent pointer event can arrive.

## Keyboard Interaction

The handle is focusable with `tabIndex={0}`. Keyboard changes call `onSize` immediately rather than using the pointer drag path.

| Key | Horizontal side panels | Vertical edge panels |
| --- | --- | --- |
| Arrow key | Left and right arrows resize according to the panel side. | Up and down arrows resize according to the panel side. |
| `Shift` plus arrow | Uses a 40-pixel step. | Uses a 40-pixel step. |
| Arrow without `Shift` | Uses a 16-pixel step. | Uses a 16-pixel step. |
| `Home` | Requests `minSize`. | Requests `minSize`. |
| `End` | Requests `maxSize`. | Requests `maxSize`. |

Arrow keys and boundary keys call `preventDefault` when handled. Keyboard values are passed directly to `onSize`; the consumer should ensure its state update path applies any additional clamping or container-specific rules required for keyboard interaction.

## Reset Interaction

When `onReset` is supplied, a double-click invokes it. The handle does not know the default size and does not modify state itself for this interaction. The consuming panel decides what the default means and how it should be persisted.

## Rendering and Layout

The handle is rendered as a sibling of the panel rather than as a child of the panel. This allows the handle to remain visible when the panel clips its own children. The absolute track is positioned against the panel edge with an inset that aligns the grip with the panel's padded content area.

The track differs by side:

| Side | Track placement | Default grip orientation |
| --- | --- | --- |
| `right` | Immediately to the left of the panel, spanning the vertical content area. | Vertical bar. |
| `left` | Immediately to the right of the panel, spanning the vertical content area. | Vertical bar. |
| `bottom` | Immediately above the panel, spanning the horizontal content area. | Horizontal bar. |
| `top` | Immediately below the panel, spanning the horizontal content area. | Horizontal bar. |

`overlay` uses a narrower track and a surface-colored grip. `inLayout` uses a wider track and a border-colored grip. The `className` prop is merged after the default classes, allowing a consumer to adjust the hit area or positioning.

## Live Update Strategies

Panel Resize Handle supports two ways to show the size while dragging:

### Direct Panel Style Updates

Provide `panelRef` when the panel's dimension can be represented by an inline style. Pointer movement writes a pixel value directly to `style.width` for horizontal sides or `style.height` for vertical sides. React state is not updated until release.

This strategy is useful when the panel is already represented by a DOM element and the consumer wants the lowest overhead during rapid pointer movement.

### Consumer-Controlled Live Updates

Provide `onDrag` when a panel derives its dimension from a CSS custom property, class, layout engine, or another non-inline mechanism. The callback receives every constrained value during the drag. `onSize` still receives only the final value at release.

When both `onDrag` and `panelRef` are supplied, `onDrag` is selected as the live update path.

## State and Performance Model

```mermaid
flowchart TD
    Start["Committed size"] --> Down["Pointer down stores start"]
    Down --> Move["Pointer move computes candidate"]
    Move --> Clamp["Consumer clampSize"]
    Clamp --> Live["Live DOM write or onDrag"]
    Live --> Move
    Move --> Release{{"Pointer released?"}}
    Release -->|"No"| Move
    Release -->|"Yes"| Commit["onSize final value"]
    Commit --> Start
```

The component intentionally keeps transient drag data in refs:

- `startRef` stores the pointer origin and starting size.
- `dragSizeRef` stores the latest constrained size awaiting commit.
- `onSizeRef` keeps cleanup able to call the latest callback without re-registering the unmount effect.

This model separates visual responsiveness from application state. A `ResizeObserver` inside the resized panel can still observe each direct DOM change, while the owning React state is updated once after the drag.

## Accessibility Contract

Consumers should treat the handle as a complete keyboard and assistive-technology control rather than relying only on the visual grip.

The implementation provides:

- A focusable separator role.
- Orientation metadata derived from the resize axis.
- Current, minimum, and maximum values.
- A default accessible name and an override hook.
- Keyboard resizing and direct boundary navigation through `Home` and `End`.
- Focus-visible styling on the handle and grip.
- An `aria-valuenow` update during pointer dragging so the live value tracks the visual resize.

The grip is marked `aria-hidden` because the parent separator is the interactive and named element.

## Integration Example

The following example shows the division of responsibilities between a panel owner and the handle. The panel owner supplies state, clamps pointer values, and exposes a DOM ref for live updates.

```tsx
import { useRef, useState } from 'react';
import { PanelResizeHandle } from '@flamingo-stack/openframe-frontend-core';

export function ResizablePanel() {
  const panelRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(320);

  const clampSize = (next: number) => Math.min(640, Math.max(240, next));

  return (
    <section>
      <aside ref={panelRef} style={{ width: `${size}px` }}>
        Panel content
      </aside>
      <PanelResizeHandle
        side="right"
        size={size}
        minSize={240}
        maxSize={640}
        clampSize={clampSize}
        panelRef={panelRef}
        onSize={(next) => setSize(clampSize(next))}
        onReset={() => setSize(320)}
        variant="overlay"
        ariaLabel="Resize navigation panel"
      />
    </section>
  );
}
```

In a production integration, the panel owner should ensure that the rendered panel dimension, committed state, and any persisted preference use the same sizing policy. If the panel's layout is not controlled by an inline dimension, replace `panelRef` with `onDrag`.

## Dependency Boundaries

The module has a small implementation dependency surface:

- `cn` merges conditional class names for the grip and track.
- `Menu01Icon` supplies the default grip mark.
- React client-side APIs provide refs, effects, event types, and lifecycle cleanup.

It does not depend on a panel store, router, persistence service, network request, or backend protocol. The artifact is consumed at runtime by applications in this repository, while the source implementation is maintained in OpenFrame OSS Library.

## Operational Considerations

- Always provide a meaningful `ariaLabel` when the panel's purpose is clearer than the generic width or height label.
- Keep `minSize` and `maxSize` consistent with the values accepted by the consumer's `onSize` path.
- Use `clampSize` for pointer resizing when container limits or dynamic layout constraints matter.
- Use `onDrag` for custom sizing mechanisms and avoid supplying a conflicting `panelRef` unless the precedence is intentional.
- Keep the handle as a sibling of the resizable panel when clipping could hide the hit area.
- Test pointer cancellation and unmount behavior for drawers that can close while being resized.
- Verify keyboard changes separately from pointer dragging because keyboard updates commit immediately through `onSize`.

## Summary

Panel Resize Handle Ui centralizes the interaction details of resizable panel boundaries. `PanelResizeHandle` owns input handling, accessibility metadata, pointer capture, live resizing, and cleanup. `PanelResizeGrip` supplies the default visual affordance. The consuming panel owns state, clamping policy, persistence, and any custom live layout mechanism, allowing the same handle to serve overlay and in-layout panel implementations without coupling the component to a particular layout system.
