# Ui Panel Resize Handle

The Ui Panel Resize Handle module provides the shared, accessible interaction surface for resizing side and edge panels in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this frontend through the pinned package snapshot `0.0.977`.

The module separates the visual grip from resize behavior. `PanelResizeGrip` renders the standard visual affordance, while `PanelResizeHandle` manages pointer dragging, keyboard resizing, reset gestures, accessibility state, and cleanup.

## Module Purpose

The Ui Panel Resize Handle module standardizes how users change panel dimensions without coupling the interaction to one particular panel implementation. It supports:

- Horizontal resizing for left and right panels.
- Vertical resizing for top and bottom panels.
- Pointer and touch dragging through pointer capture.
- Keyboard resizing with arrow keys, `Home`, and `End`.
- Double-click reset through an optional callback.
- Direct DOM updates during a drag to avoid a React render for every pointer event.
- Either direct inline sizing through `panelRef` or application-controlled sizing through `onDrag`.
- WAI-ARIA separator semantics with live minimum, maximum, and current values.
- Cleanup when a drag ends normally or when the handle unmounts during a drag.

## Library Source And Runtime Boundary

The implementation belongs to the OpenFrame OSS Library rather than this application repository. The source file is [panel-resize-handle.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/panel-resize-handle.tsx).

At runtime, applications in this repository receive the module from `@flamingo-stack/openframe-frontend-core`. The handle itself does not perform network requests, persist preferences, or communicate with NATS. It reports size changes to its parent through callbacks or a panel DOM reference.

## Architecture Overview

The module has two public components and one public props contract. The handle owns interaction state in refs so pointer movement does not require a React state update. A parent owns the durable panel size and supplies the clamping policy.

```mermaid
flowchart LR
    Parent["Panel owner"] -->|"size and constraints"| Handle["PanelResizeHandle"]
    Parent -->|"optional custom visual"| Handle
    Handle -->|"renders"| Grip["PanelResizeGrip or custom grip"]
    Handle -->|"pointer movement"| DOM["Panel DOM width or height"]
    Handle -->|"pointer movement"| Drag["onDrag callback"]
    Handle -->|"commit on release or key action"| Parent
    Handle -->|"double click"| Reset["onReset callback"]
```

### Public Components

| Component | Responsibility |
| --- | --- |
| `PanelResizeGrip` | Renders the default 16 by 32 grip pill with the three-line menu mark. It is presentational and accepts only an optional `className`. |
| `PanelResizeHandle` | Renders the separator hit area and coordinates pointer, keyboard, reset, accessibility, and cleanup behavior. |

### Internal Interaction State

`PanelResizeHandle` keeps two mutable refs:

- `startRef` stores the pointer origin and the panel size at the beginning of the drag.
- `dragSizeRef` stores the most recent clamped size reached during the active drag.

The component also keeps the latest `onSize` callback in a ref. This allows the unmount cleanup effect to commit the final size using the current callback without re-registering the cleanup effect on every render.

## Component Relationships

The handle is designed to be a sibling of the resizable panel inside a dialog or layout content wrapper. This placement allows the panel to clip its own children without clipping the resize hit area. The surrounding wrapper supplies spacing so the track aligns with the panel edge.

```mermaid
flowchart TD
    Container["Dialog or layout content"] --> Panel["Resizable panel"]
    Container --> Handle["PanelResizeHandle sibling"]
    Handle --> Track["Absolute resize track"]
    Track --> Grip["Default or supplied grip"]
    Panel --> Content["Panel content"]
```

The module is intended to be shared by the following kinds of consumers, as described by its source comments:

- Body-level overlay drawers.
- Drawers embedded in the application layout.
- Composer sheets.
- Navigation sidebars.
- Other side or edge panels that provide compatible sizing callbacks.

The component does not identify or control those consumers directly. Each parent decides how to apply a size, what bounds are valid, and whether a reset action is available.

## Props Contract

`PanelResizeHandleProps` defines the complete integration surface.

| Prop | Type | Purpose |
| --- | --- | --- |
| `side` | `'right' \| 'left' \| 'top' \| 'bottom'` | Selects the panel edge, drag axis, direction, track placement, and arrow-key behavior. |
| `size` | `number` | Current committed panel size used as the starting point for a drag and as the value exposed to assistive technology. |
| `minSize` | `number` | Lower bound reported through `aria-valuemin` and used by `Home`. |
| `maxSize` | `number` | Upper bound reported through `aria-valuemax` and used by `End`. |
| `onSize` | `(next: number) => void` | Receives the committed size. Pointer drags call it once on release; keyboard changes call it immediately. |
| `clampSize` | `(next: number) => number` | Clamps a candidate size to application-specific bounds, including container limits. |
| `panelRef` | `RefObject<HTMLDivElement \| null>` | Optional panel element whose inline `width` or `height` is written during a drag. |
| `onDrag` | `(next: number) => void` | Optional alternative to `panelRef` for applying every drag size through application logic. |
| `onReset` | `() => void` | Optional double-click callback for returning to the consumer's default size. |
| `variant` | `'overlay' \| 'inLayout'` | Selects the track width or height and default grip color. |
| `ariaLabel` | `string` | Optional accessible label. Defaults to a width or height resize label based on orientation. |
| `className` | `string` | Additional classes merged after the default track classes, allowing the hit area or position to be customized. |
| `grip` | `ReactNode` | Optional replacement for the default grip bar. |

`panelRef` and `onDrag` are alternative application paths. If both are supplied, `onDrag` takes precedence during pointer movement. If neither is available, pointer movement has no target to update, although the drag can still be started and later finalized without a new size.

## Resize Axes And Direction

The component treats `left` and `right` as horizontal sides and `top` and `bottom` as vertical sides. The `direction` value converts pointer movement into panel-size movement:

- Right and bottom panels use a negative direction because moving the edge toward the origin increases the panel size in the component's layout model.
- Left and top panels use a positive direction.

The candidate size is calculated from the size captured at pointer-down, not from the previous pointer-move result. This prevents accumulated rounding or event-order effects:

```text
candidate = clampSize(startSize + pointerDelta * direction)
```

```mermaid
flowchart TD
    Down["Pointer down"] --> Origin["Capture pointer origin and start size"]
    Origin --> Move["Pointer move"]
    Move --> Axis["Choose horizontal or vertical delta"]
    Axis --> Direction["Apply side direction"]
    Direction --> Clamp["Apply clampSize"]
    Clamp --> Apply["Apply size to DOM or onDrag"]
    Apply --> Commit["Commit once on pointer release"]
```

## Pointer Drag Lifecycle

### Start

On primary mouse input, or on non-mouse pointer input such as touch, the handle:

1. Prevents the browser's default behavior.
2. Stores the initial pointer coordinates and committed size.
3. Captures the pointer on the handle element.
4. Sets the document body cursor to `col-resize` or `row-resize`.
5. Disables text selection on the document body.

Secondary mouse buttons are ignored. This prevents a context-menu gesture from starting a resize.

### Update

For each pointer move during an active drag, the component:

1. Computes the axis-specific delta from the original pointer position.
2. Applies the side direction.
3. Passes the result through `clampSize`.
4. Stores the clamped value in `dragSizeRef`.
5. Calls `onDrag`, when present; otherwise writes `width` or `height` directly to `panelRef.current.style`.
6. Updates `aria-valuenow` on the separator to the rounded live size.

The direct DOM path deliberately avoids React state updates on every pointer event. Consumers inside the panel can still observe the changing dimensions through normal browser layout observation, such as a `ResizeObserver`.

### End

Pointer up, pointer cancel, and lost pointer capture all use the same end path. `finishDrag`:

1. Returns immediately if no drag is active.
2. Clears the active drag origin.
3. Commits the last drag size through `onSize`, when one was reached.
4. Clears the temporary drag size.
5. Restores the document body's cursor and text-selection styles.

The end handler then attempts to release pointer capture. Releasing is guarded because the browser may already have released the pointer.

### Unmount Safety

A handle can disappear while dragging, for example when a persistent drawer closes. In that case, no later pointer event may arrive at the component. An effect cleanup calls the same `finishDrag` routine so the latest size is committed and global body styles are restored.

## Keyboard Interaction

The separator is focusable with `tabIndex={0}` and exposes its size as an adjustable ARIA value. Keyboard actions call `onSize` immediately rather than waiting for a pointer release.

| Input | Horizontal panel | Vertical panel |
| --- | --- | --- |
| Arrow in the negative direction | Left panel: `ArrowLeft` decreases size; right panel: `ArrowLeft` increases size | Top panel: `ArrowUp` decreases size; bottom panel: `ArrowUp` increases size |
| Arrow in the positive direction | Left panel: `ArrowRight` increases size; right panel: `ArrowRight` decreases size | Top panel: `ArrowDown` increases size; bottom panel: `ArrowDown` decreases size |
| Shift plus arrow | Uses a 40-pixel step | Uses a 40-pixel step |
| Arrow without Shift | Uses a 16-pixel step | Uses a 16-pixel step |
| `Home` | Sets the size to `minSize` | Sets the size to `minSize` |
| `End` | Sets the size to `maxSize` | Sets the size to `maxSize` |

Arrow keys and boundary keys call `preventDefault` so the page does not scroll while the handle is being adjusted. The component does not call `clampSize` for keyboard changes; the parent is expected to enforce bounds in its `onSize` path or to provide a bounded state transition.

## Accessibility Model

The rendered handle is a `separator` with an adjustable value:

- `aria-orientation="vertical"` represents a left or right panel whose width changes.
- `aria-orientation="horizontal"` represents a top or bottom panel whose height changes.
- `aria-valuenow` reflects the rounded committed size at render time and the live pointer size during a drag.
- `aria-valuemin` and `aria-valuemax` expose the supplied limits.
- `aria-label` describes whether the user is resizing panel width or height unless a custom label is provided.
- The visual grip is marked `aria-hidden` because the separator itself is the interactive control.

The default grip uses hover and focus-visible classes to make the control's boundary and accent state more apparent. A custom `grip` is responsible for its own visual treatment; the outer separator still supplies the interaction and semantics.

## Visual Variants And Placement

The `variant` prop changes only the default track dimensions and grip color:

- `overlay` uses a narrower `w-3` or `h-3` track and a surface-background grip.
- `inLayout` uses a wider `w-6` or `h-6` track and an ODS border-colored grip.

The side determines the track placement:

- `right`: the track is immediately outside the panel's left-facing edge, aligned from `top-4` to `bottom-4`.
- `left`: the track is immediately outside the panel's right-facing edge, aligned from `top-4` to `bottom-4`.
- `bottom`: the track is above the panel, aligned from `left-4` to `right-4`.
- `top`: the track is below the panel, aligned from `left-4` to `right-4`.

The default grip is a vertical rounded bar for horizontal resizing and a horizontal rounded bar for vertical resizing. A supplied `grip` replaces this bar without changing the track geometry.

## Data And Event Flow

Resize state remains local to the interaction until the parent receives the committed value. There is no server-side data flow in this module.

```mermaid
sequenceDiagram
    participant User
    participant Handle as PanelResizeHandle
    participant Surface as Panel DOM or onDrag
    participant Parent as Panel owner
    User->>Handle: Pointer down
    Handle->>Handle: Store origin and size
    User->>Handle: Pointer move
    Handle->>Handle: Compute delta and clamp size
    Handle->>Surface: Apply live size
    Handle->>Handle: Update aria-valuenow
    User->>Handle: Pointer up
    Handle->>Parent: Commit final size once
    Handle->>Handle: Restore cursor and selection
```

## Integration Guidance

A parent integrating the module should:

1. Keep the committed size in the parent so a render reflects the latest stable value.
2. Implement `clampSize` with both panel bounds and available container space.
3. Use `panelRef` when an inline width or height is the correct rendering mechanism.
4. Use `onDrag` when sizing is represented by a CSS custom property, class, layout store, or another non-inline mechanism.
5. Make `onSize` enforce or reapply bounds for keyboard input.
6. Provide `onReset` only when the parent has a defined default size.
7. Keep the handle positioned as a sibling of the panel when panel overflow clipping would otherwise hide the hit area.
8. Supply an `ariaLabel` when the surrounding context needs a more specific name.

A representative integration shape is shown below. The exact layout container and state-management implementation remain the responsibility of the consumer.

```tsx
const panelRef = useRef<HTMLDivElement>(null);

<PanelResizeHandle
  side="right"
  size={panelSize}
  minSize={240}
  maxSize={640}
  variant="inLayout"
  panelRef={panelRef}
  clampSize={(next) => Math.min(640, Math.max(240, next))}
  onSize={setPanelSize}
  onReset={() => setPanelSize(360)}
/>
```

## Performance Characteristics

The implementation intentionally separates visual responsiveness from state commitment:

- Pointer movement updates the panel surface directly or invokes `onDrag` without forcing the parent to render for every event.
- `onSize` is called once at the end of a pointer drag.
- Keyboard changes are discrete and commit immediately.
- The start position remains stable throughout a drag, so each candidate is derived from the original size.
- A parent re-render during a drag does not normally overwrite the direct inline size because the committed `size` prop has not changed.

This design reduces render work during high-frequency pointer movement while preserving a single source of truth after the interaction ends.

## Failure And Boundary Conditions

- A pointer move without an active drag is ignored.
- A pointer move with neither a usable `onDrag` callback nor a mounted `panelRef` has no surface to update.
- A canceled or lost pointer capture still restores global cursor and selection styles.
- Unmount during a drag commits the last reached size when available.
- A double click with no `onReset` callback has no reset effect.
- The component does not persist size across navigation or sessions.
- The component does not itself coordinate with other panels, collision systems, or responsive breakpoints.

## Core Component Reference

### `PanelResizeGrip`

`PanelResizeGrip` is the standard visual grip. It accepts an optional `className`, merges it with the module's ODS border, background, text, hover, and focus-visible classes, and renders a 16 by 32 pill containing `Menu01Icon` at size 12. It has no interaction state of its own.

### `PanelResizeHandle`

`PanelResizeHandle` is the interactive separator. It combines geometry, pointer capture, keyboard handling, ARIA updates, optional direct DOM sizing, optional custom drag application, reset handling, and lifecycle cleanup.

### `PanelResizeHandleProps`

`PanelResizeHandleProps` is the TypeScript contract that lets a parent choose the panel edge, constraints, application path, visual variant, accessible label, and grip content without duplicating resize logic.

## Dependency Summary

The module's implementation dependencies are intentionally small:

- React types and hooks: `KeyboardEvent`, `PointerEvent`, `ReactNode`, `RefObject`, `useEffect`, and `useRef`.
- The shared `cn` utility for class merging.
- The generated `Menu01Icon` used by `PanelResizeGrip`.
- Browser pointer, DOM style, document body, and ARIA APIs.

The module does not depend on application data models or backend services. Its primary architectural dependency is the shared frontend-core artifact that distributes the component to OpenFrame applications.
