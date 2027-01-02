# Ui Resizable Panel Size Hooks

The Ui Resizable Panel Size Hooks module provides the state-management logic for a drag-to-resize panel such as a drawer or application-layout drawer. It separates the size the user explicitly chooses from the size currently rendered, so temporary layout constraints do not overwrite the user’s preference.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend. The verified source is [`use-resizable-panel-size.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-resizable-panel-size.ts).

## Purpose And Scope

The Ui Resizable Panel Size Hooks module solves four related problems:

- It exposes a single rendered `size` for a resizable panel.
- It constrains that size to the configured minimum, maximum, available room, and reserved handle gap.
- It persists only an intentional user choice when a storage key is supplied.
- It restores the default behavior when the user resets the panel.

The hook is deliberately independent of a particular drawer or resize-handle component. A consuming component supplies the available room and calls `setSize` in response to pointer or keyboard resizing.

## Package Context

The hook belongs to the `@flamingo-stack/openframe-frontend-core` artifact. In this repository, that artifact is consumed from the OpenFrame OSS Library. The hook itself does not communicate with a server and does not depend on NATS, GraphQL, or application routing.

Its direct implementation dependencies are utility functions from the same frontend-core library:

- `clamp` from the common utilities, which bounds a numeric value.
- `createLocalStorageAdapter` from the local-storage adapter, which validates, loads, saves, and clears the persisted selection.

## Architecture Overview

The hook has four logical layers: input configuration, optional persistence, size calculation, and user actions.

```mermaid
flowchart LR
    Consumer["Drawer Or Layout Consumer"] --> Hook["useResizablePanelSize"]
    Hook --> Config["UseResizablePanelSizeArgs"]
    Hook --> Selection["Chosen Size State"]
    Hook --> Calculation["Rendered Size Calculation"]
    Hook --> Actions["setSize And resetSize"]
    Actions --> Storage["Local Storage Adapter"]
    Calculation --> Clamp["clamp Utility"]
    Calculation --> Output["size And clampSize"]
```

The hook keeps the selected size and the rendered size conceptually separate:

- **Chosen size:** The explicit value selected by the user. It may be held in React state and, when enabled with a storage key, persisted as `{ size }`.
- **Rendered size:** The chosen size or fallback default, clamped to the current available room. It is recalculated on every render.

This distinction means a temporary reduction in available room changes the rendered size without changing the stored preference.

## Core API

### UseResizablePanelSizeArgs

`UseResizablePanelSizeArgs` configures the hook.

| Property | Type | Description |
| --- | --- | --- |
| `enabled` | `boolean` | Enables chosen-size persistence and application. When false, the rendered size always follows `defaultSize`, and storage is neither read nor written. |
| `minSize` | `number` | The lower bound for a rendered or explicitly set panel size, in pixels. |
| `maxSize` | `number` | The normal upper bound for the panel size, in pixels. |
| `defaultSize` | `number \| ((available: number) => number)` | The size used until the user chooses a size. A function can derive a responsive default from available room. |
| `available` | `number` | The room along the resize axis, in pixels. It is expected to be `0` until measurement is available and may also be `0` during server rendering. |
| `reserve` | `number` | The amount of available room reserved for the other layout content or resize handle. |
| `storageKey` | `string` optional | The base key used for persistence. If omitted, the choice lasts only for the current mount. |

The hook does not validate the relationship between `minSize` and `maxSize` at the argument boundary. Its clamping logic ensures that the effective upper bound never falls below `minSize`.

### Return Value

`useResizablePanelSize` returns the following values:

| Member | Type | Description |
| --- | --- | --- |
| `size` | `number` | The current rendered panel size. |
| `setSize` | `(next: number) => void` | Rounds, clamps, stores, and applies a user-selected size. |
| `resetSize` | `() => void` | Forgets the selected size and removes its persisted entry. |
| `clampSize` | `(value: number) => number` | Clamps a candidate value using the current room and sizing constraints. |

## Size Calculation

The effective ceiling is computed from the current room:

```text
ceiling = available > 0 ? min(maxSize, available - reserve) : maxSize
effectiveCeiling = max(minSize, ceiling)
renderedSize = clamp(candidate, minSize, effectiveCeiling)
```

When `available` is zero or not yet measured, the hook uses `maxSize` as the ceiling. This prevents an unmeasured layout from collapsing the panel to its minimum size. Once a positive room measurement arrives, the available-room ceiling is applied.

The candidate is selected as follows:

1. If `enabled` is false, use `fallbackSize` directly as the candidate path. The returned value is the fallback rather than the selected stored value.
2. If `enabled` is true and a chosen size exists, use the chosen size.
3. Otherwise, use `fallbackSize`.
4. If `defaultSize` is a function, invoke it with `available`; otherwise use its numeric value.
5. Clamp the enabled path against the current constraints.

A function-valued default can therefore track the window or container while the user has not resized the panel. A user selection remains the preferred candidate, even if the room temporarily becomes smaller.

## Persistence Model

Persistence is opt-in and is controlled by both `enabled` and `storageKey`.

When both are present, the hook creates a local-storage adapter using:

```text
<storageKey>:chosen
```

The stored shape is an object rather than a bare number:

```json
{
  "size": 360
}
```

A stored value is accepted only when it is an object containing a finite numeric `size` greater than zero. Invalid, missing, or legacy values are ignored.

The base `storageKey` is intentionally not used directly. The `:chosen` suffix distinguishes an explicit user selection from values written by older behavior that may have stored defaults or clamped values. This prevents an old tab or incompatible entry from being interpreted as a real user choice.

### Storage Lifecycle

```mermaid
flowchart TD
    Start["Render Hook"] --> EnabledCheck{{"Enabled And Storage Key?"}}
    EnabledCheck -->|"No"| NoStorage["Use No Storage Adapter"]
    EnabledCheck -->|"Yes"| CreateStorage["Create Adapter At Storage Key Chosen"]
    CreateStorage --> Load["Load And Validate Stored Choice"]
    NoStorage --> Calculate["Calculate Rendered Size"]
    Load --> Calculate
    Calculate --> UserAction{{"User Resizes Or Resets?"}}
    UserAction -->|"Resize"| Save["Round, Clamp, And Save Choice"]
    UserAction -->|"Reset"| Clear["Forget Choice And Clear Entry"]
    UserAction -->|"No"| Stable["Keep Current Selection"]
    Save --> Calculate
    Clear --> Calculate
```

The selected value is associated with the adapter from which it was read. If the `storageKey` changes, or if resizing is enabled after the component mounts, the hook reads the new storage during render and avoids showing the previous key’s value for a frame.

## User Actions

### Setting A Size

`setSize(next)` is the only path that stores a size. It performs these operations:

1. Clamp `next` using the current `available`, `reserve`, `minSize`, and `maxSize` values.
2. Round the clamped result to the nearest pixel.
3. Update the in-memory chosen-size state.
4. Save `{ size: nextSize }` when a storage adapter exists.

Because the value is clamped before persistence, an explicitly selected size is always a valid size for the room that existed at the time of selection. If the room later changes, the stored value remains intact while the rendered value is temporarily clamped.

### Resetting A Size

`resetSize()` clears the in-memory choice and removes the persisted `:chosen` entry. Subsequent renders use `defaultSize`, subject to the normal enabled-path clamping behavior.

Resetting does not permanently disable resizing. A later call to `setSize` creates a new choice and, when configured, stores it again.

## Render And Resize Flow

```mermaid
sequenceDiagram
    participant Consumer as "Panel Consumer"
    participant Hook as "Resizable Size Hook"
    participant Store as "Local Storage Adapter"
    participant Layout as "Layout Measurement"

    Consumer->>Hook: Render with available room and constraints
    Hook->>Store: Load validated chosen size when configured
    Hook->>Hook: Derive default and clamp rendered size
    Hook-->>Consumer: Return size, setSize, resetSize, clampSize
    Layout-->>Consumer: Report changed available room
    Consumer->>Hook: Render with new available room
    Hook->>Hook: Re-clamp without overwriting choice
    Hook-->>Consumer: Return temporarily constrained size
    Consumer->>Hook: setSize from drag or keyboard input
    Hook->>Hook: Round and clamp explicit choice
    Hook->>Store: Save chosen size when configured
    Hook-->>Consumer: Return updated size
```

The important behavior in the room-change path is that measurement updates do not invoke `save`. A narrow viewport, docked developer tools, or a phone-sized emulation can temporarily reduce the rendered panel without replacing the user’s preferred size.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Fallback
    Fallback --> Selected : setSize
    Selected --> Selected : available room changes
    Selected --> Fallback : resetSize
    Fallback --> Fallback : default or room changes
    Selected --> Selected : setSize again
```

The `Selected` state represents an explicit user choice, not merely a non-default rendered value. A default computed from available room remains part of the `Fallback` state until the user actively resizes the panel.

## Integration Guidance

A panel component integrating the hook should:

1. Measure the room along the resize axis and pass that measurement as `available`.
2. Reserve enough space for the opposite content or handle by passing `reserve`.
3. Pass stable `minSize` and `maxSize` values appropriate to the panel.
4. Use `size` for the panel’s rendered dimension.
5. Call `setSize` from pointer-drag and keyboard resize interactions.
6. Expose `resetSize` from a reset affordance when users need to restore the default.
7. Provide a stable `storageKey` when the preference should survive unmounts or navigation.
8. Omit `storageKey` when the choice must remain mount-local.
9. Keep the key scoped to the panel identity so unrelated drawers do not share a preference.

The hook does not render a handle, attach pointer listeners, manage ARIA attributes, or measure the DOM. Those responsibilities remain with the consuming UI component.

## Edge Cases And Invariants

### Unmeasured Room

With `available` equal to zero, the available-room restriction is not applied. The hook uses `maxSize` as the provisional ceiling and can render the default or chosen value within the configured minimum and maximum range.

### Reserved Space Larger Than Available Space

When `available - reserve` is below `minSize`, the effective ceiling becomes `minSize`. This guarantees a valid interval and prevents the clamp operation from receiving an upper bound below its lower bound.

### Disabled Mode

When `enabled` is false:

- No storage adapter is created.
- Existing stored choices are not read.
- `setSize` still updates the hook’s internal choice if called, but the returned `size` continues to use `defaultSize` until the hook is enabled again.
- `resetSize` still clears the in-memory choice and any adapter that may be present for the current configuration.

Consumers should normally avoid calling resize actions while disabled and should treat `enabled` as the feature gate for applying user-selected sizing.

### Changing Storage Keys

The hook tracks which storage adapter supplied the current choice. When the key changes, it loads the new key’s value rather than continuing to display the previous panel’s choice. This is important when one drawer component instance is reused for different panel identities.

### Legacy Storage Values

A bare number under the base key or an invalid object under the `:chosen` key fails validation. Such data is ignored rather than migrated, because it cannot reliably distinguish a user choice from a default or previously clamped value.

### Server Rendering And Hydration

The module is marked as a client module. A function-valued default receives `available`, including the initial value of zero when the room has not yet been measured. Consumers should expect the measured layout and therefore the rendered size to settle after client-side measurement.

## Performance Characteristics

- The local-storage adapter is memoized by `enabled` and `storageKey`.
- The clamp function is memoized by all sizing inputs that affect its result.
- The setter and resetter are memoized against their relevant dependencies.
- No storage write occurs solely because the room changes.
- The hook performs a storage load when its adapter identity changes, including when a new key is selected.

These choices keep layout-driven renders inexpensive while preserving correct behavior when configuration changes.

## Testing Considerations

Tests for consumers or for the hook should cover:

- Numeric and function-valued defaults.
- The minimum and maximum bounds.
- A positive available-room ceiling with a reserve.
- An unmeasured room where `available` is zero.
- A reserve that leaves less than the minimum size.
- Rounding behavior in `setSize`.
- Persistence under `<storageKey>:chosen`.
- Rejection of non-object, non-finite, zero, negative, and legacy stored values.
- Reset behavior and removal of persisted state.
- A temporary room reduction followed by restoration of the chosen size.
- Switching between storage keys without displaying the old key’s selection.
- Disabled mode, including the absence of storage reads and writes.

## Source And Ownership

The implementation is owned by the OpenFrame OSS Library rather than this application repository. Consult the verified source file for implementation-level changes, and keep consuming components focused on measurement, interaction events, accessibility, and presentation.
