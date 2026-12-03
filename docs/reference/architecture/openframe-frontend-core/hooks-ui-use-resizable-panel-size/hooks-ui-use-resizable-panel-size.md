# Hooks Ui Use Resizable Panel Size

The Hooks Ui Use Resizable Panel Size module provides the state model and persistence logic for a user-resizable panel such as a drawer or application-layout side panel. It separates the size the user selected from the size currently rendered, allowing a panel to shrink temporarily when the available room changes without overwriting the user’s preference.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by the frontend application’s `apps/web` code. Its source is [use-resizable-panel-size.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-resizable-panel-size.ts).

## Purpose and Scope

The Hooks Ui Use Resizable Panel Size module solves four related problems:

- It calculates a panel size that remains within configured minimum and maximum bounds.
- It reserves part of the available room so the resize handle remains visible.
- It distinguishes an explicit user choice from a default size.
- It optionally persists only explicit choices in browser local storage.

The hook does not render a panel, resize handle, drawer, or layout container. A consuming component supplies the measured available room and uses the returned size and callbacks to connect panel presentation and pointer or keyboard interactions.

## Architecture Overview

The module is a small client-side state adapter with three layers: inputs from the layout, the hook’s selected-size state, and optional local-storage persistence.

```mermaid
flowchart TD
    Layout["Panel or Layout"] -->|"available room and configuration"| Hook["useResizablePanelSize"]
    Hook -->|"rendered size"| Layout
    Handle["Resize Handle"] -->|"setSize(next)"| Hook
    Hook -->|"clamp and round"| Choice["Chosen Size"]
    Choice -->|"optional save"| Storage["Local Storage Adapter"]
    Reset["Reset Control"] -->|"resetSize()"| Hook
    Hook -->|"default when reset"| Default["Default Size"]
```

### Runtime Ownership

The source file belongs to the OpenFrame frontend core library rather than the application repository. The application consumes the published frontend-core artifact, while the hook itself remains reusable across drawers and other resizable panels.

The library import relationship is:

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] -->|"uses"| Library["OpenFrame Frontend Core"]
    Library --> Hook["Hooks Ui Use Resizable Panel Size"]
    Hook --> Common["Common Utilities: clamp"]
    Hook --> Adapter["Local Storage Adapter"]
```

The ecosystem records the frontend-core dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The hook also uses React client-side hooks and the library’s common and local-storage utilities.

## Core Components

### `UseResizablePanelSizeArgs`

`UseResizablePanelSizeArgs` defines the configuration and runtime measurements required by the hook.

| Property | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Enables chosen-size behavior and persistence. When false, the hook uses the default size and performs no storage operations. |
| `minSize` | `number` | Lower bound for a rendered or chosen panel size. |
| `maxSize` | `number` | Absolute upper bound before available-room constraints are applied. |
| `defaultSize` | `number \| ((available: number) => number)` | Size used before the user makes a choice. A function can derive the default from available room. |
| `available` | `number` | Current room along the panel’s resize axis. It is zero until measurement is available and during server rendering. |
| `reserve` | `number` | Room that the panel must leave unused, typically to keep a resize handle or neighboring content visible. |
| `storageKey` | `string \| undefined` | Base key for persistent chosen-size state. Omitting it limits the choice to the current mount. |

The `defaultSize` function receives the current `available` value. This makes it possible for an unconfigured panel to track changes in the viewport or parent layout.

### `useResizablePanelSize`

`useResizablePanelSize` returns the current rendered size and three operations:

| Return value | Role |
| --- | --- |
| `size` | The size a panel should render at right now. |
| `setSize(next)` | Records a user-selected size after clamping and rounding it to a whole pixel. |
| `resetSize()` | Forgets the user choice and removes the persisted entry, returning the panel to its default behavior. |
| `clampSize(value)` | Applies the current minimum, maximum, available-room, and reserve constraints. |

The hook uses `useMemo` to create a storage adapter, `useState` to hold the selected choice associated with that adapter, and `useCallback` for stable sizing and mutation functions.

## Size Resolution Model

The central design principle is that the selected size and rendered size are different values.

- **Chosen size:** The last size explicitly selected by the user. It begins as `null`, is optionally loaded from storage, and is the only value written to storage.
- **Rendered size:** The result of applying the current room constraints to the chosen size or fallback default. It can change whenever `available`, `reserve`, or the size bounds change.
- **Fallback size:** The numeric `defaultSize`, or the result of calling `defaultSize(available)` when the default is a function.

The effective value is conceptually calculated as follows:

```text
fallback = typeof defaultSize === "function"
  ? defaultSize(available)
  : defaultSize

size = enabled
  ? clampSize(chosenSize ?? fallback)
  : fallback
```

When the room becomes narrow, the rendered size can temporarily become smaller than the chosen size. The chosen size is not replaced. When room becomes available again, the chosen size is rendered again, subject to the current bounds.

```mermaid
flowchart TD
    Inputs["Current Inputs"] --> Fallback["Resolve Fallback Size"]
    Inputs --> Ceiling["Compute Effective Ceiling"]
    Choice["Chosen Size or Null"] --> Candidate["Select Chosen Size or Fallback"]
    Fallback --> Candidate
    Ceiling --> Clamp["Clamp Candidate"]
    Candidate --> Clamp
    Enabled{{"Enabled?"}} -->|"Yes"| Clamp
    Enabled -->|"No"| Direct["Use Fallback"]
    Clamp --> Rendered["Rendered Panel Size"]
    Direct --> Rendered
```

## Clamping and Available Room

`clampSize` computes an effective ceiling before calling the shared `clamp` utility:

- If `available` is greater than zero, the ceiling is the smaller of `maxSize` and `available - reserve`.
- If `available` is zero or less, the ceiling remains `maxSize`, because the room has not been measured yet.
- The upper bound passed to `clamp` is never allowed to fall below `minSize`. Therefore, an extremely small room does not produce an invalid interval; the result is at least `minSize`.

This behavior gives the panel a predictable value during initial measurement and under severe space pressure. It does not guarantee that the resulting panel will physically fit when the available room is smaller than `minSize`; instead, it preserves the configured minimum as the API’s lower-bound contract.

The calculation is recomputed when any of these values changes:

- `available`
- `reserve`
- `minSize`
- `maxSize`

## Persistence Behavior

Persistence is opt-in and scoped to the explicit user choice.

When both `enabled` and `storageKey` are truthy, the hook creates a local-storage adapter using:

```text
<storageKey>:chosen
```

The stored value must have this shape:

```json
{
  "size": 420
}
```

The validator accepts only finite numbers greater than zero. Invalid, missing, or legacy values are ignored. In particular, the hook does not read a bare number stored under the base key. This prevents an old implementation’s defaults or clamped render values from being mistaken for an intentional user choice.

Only `setSize` writes a value. Room changes, default changes, and ordinary renders never write to storage. `resetSize` clears the chosen entry instead of persisting the fallback.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Hook as "Resizable Hook"
    participant Store as "Local Storage"
    participant Layout as "Panel Layout"
    User->>Layout: Drag or press resize handle
    Layout->>Hook: setSize(next)
    Hook->>Hook: Clamp and round next
    Hook->>Store: Save { size }
    Hook-->>Layout: Return selected rendered size
    Layout->>Hook: Report changed available room
    Hook->>Hook: Recompute rendered size only
    Hook-->>Layout: Temporarily fit current room
```

## Storage Identity and Key Changes

The hook associates the in-memory choice with the storage adapter from which it was read. If `storageKey` changes, or if resizing is enabled after the component mounts, the hook reads the new adapter during render rather than displaying the previous key’s size for one frame.

This matters when a reusable drawer is switched between contexts. A choice belonging to one key must not appear in another context, even briefly.

When `enabled` is false:

- No storage adapter is created.
- No value is read.
- No value is written or cleared.
- The returned `size` is the fallback size without clamping through the enabled path.

If `enabled` is later turned on, the new storage identity is read and the panel begins using the selected value for that identity, if one exists.

## Typical Integration Flow

A consuming panel generally follows this sequence:

1. Measure the room along the resize axis.
2. Pass the measurement and panel constraints to `useResizablePanelSize`.
3. Apply the returned `size` to the panel layout.
4. Pass pointer or keyboard resize results to `setSize`.
5. Use `resetSize` for a “restore default” action.
6. Keep `available` updates separate from user-choice updates so responsive changes do not overwrite persistence.

```mermaid
flowchart TD
    Measure["Measure Container"] --> Configure["Build Hook Arguments"]
    Configure --> Use["Call useResizablePanelSize"]
    Use --> Apply["Apply size to Panel"]
    Apply --> Resize["User Resizes Panel"]
    Resize --> Set["Call setSize"]
    Set --> Apply
    Apply --> Room["Room Changes"]
    Room --> Measure
    Reset["User Resets Panel"] --> Clear["Call resetSize"]
    Clear --> Use
```

## Interaction and Accessibility Considerations

The hook is input-method agnostic. A resize handle can use `setSize` for both pointer movement and keyboard increments. The hook normalizes both paths by clamping and rounding the resulting value before updating state and persistence.

Consumers should provide the interaction semantics, including:

- An accessible name and role for the resize handle.
- Keyboard controls that produce numeric candidate sizes.
- A visual indication of the current panel size when appropriate.
- A reset action if the interface exposes preference restoration.
- Layout measurement that updates when the viewport, neighboring panel, or device orientation changes.

These responsibilities are outside the hook because the hook returns sizing state rather than UI elements.

## Edge Cases and Invariants

### Unmeasured Room

An `available` value of zero is treated as “not measured yet” for clamping. The effective ceiling remains `maxSize`, while a functional default receives zero. This avoids prematurely reducing the panel before its container has been measured.

### Available Room Smaller Than the Reserve

If `available - reserve` is below `minSize`, the effective upper bound is raised to `minSize`. The result remains internally valid and honors the minimum size configuration.

### Fractional Input

`setSize` rounds the clamped value with `Math.round`. The returned chosen size and persisted size are therefore whole pixels, even if pointer calculations produce fractional values.

### Invalid Persisted Data

Only an object containing a finite, positive `size` is accepted. Invalid JSON, null values, non-numeric values, infinity, negative values, and zero are rejected by the adapter validator.

### Default Changes

A panel with no chosen size continues to use the current `defaultSize`. If the default is a function, it is reevaluated from the current available room. A panel with a chosen size continues to use that choice, subject to current clamping.

### Reset

Resetting removes the explicit choice from memory and storage. The next rendered value is derived from `defaultSize`, then constrained by the current room when the hook is enabled.

## Testing Guidance

Tests for consumers or the library should verify behavior rather than implementation details. Important scenarios include:

- The default numeric size is returned when no choice exists.
- A functional default receives the current available room.
- A selected size is clamped to `minSize` and `maxSize`.
- A selected size is reduced when `available - reserve` is smaller than the maximum.
- The reduced rendered value does not overwrite the larger selected value.
- The selected value returns when the available room grows again.
- `setSize` rounds fractional values and persists the rounded result.
- `resetSize` restores default behavior and clears persistence.
- Invalid stored values are ignored.
- Changing `storageKey` reads the new key without briefly showing the old key’s value.
- Disabling the feature performs no storage access and returns the fallback size.

## Operational Summary

The Hooks Ui Use Resizable Panel Size module is intentionally narrow: it owns panel-size policy, selected-size persistence, and responsive clamping, but not layout measurement or user-interface rendering. Its key guarantee is that environmental constraints affect the rendered size temporarily, while only deliberate user actions alter the remembered choice.
