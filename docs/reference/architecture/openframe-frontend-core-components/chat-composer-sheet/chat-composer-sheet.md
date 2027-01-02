# Chat Composer Sheet

The Chat Composer Sheet is a client-side React presentation component from the OpenFrame Frontend Core library. It displays a conversation surface above the docked composer, dims the page beneath it, and optionally lets the user resize the conversation with a drag handle, keyboard controls, or a reset gesture.

The component is intentionally host-controlled. The host decides when the sheet opens, how dismissal affects the chat experience, and where the current height is stored. The sheet owns layout measurement, height clamping, scrim rendering, accessibility semantics, and the visual relationship between the conversation card and its resize tab.

Source: [composer-sheet.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/composer-sheet.tsx)

## Purpose and Scope

Chat Composer Sheet provides an overlay layer for a chat thread that rises from the composer dock. It is designed for the `AppLayout` composer-sheet layer, whose lower edge is aligned with the top of the composer dock.

Its responsibilities are:

- Render nothing while `open` is false.
- Render a page scrim that dismisses the sheet when clicked.
- Cover the mobile action bar while the sheet is open.
- Measure the available layer height with `ResizeObserver`.
- Resolve an initial height from a percentage share when no persisted height exists.
- Clamp requested, dragged, and keyboard-produced heights to the available ceiling and configured floor.
- Expose a dialog with an accessible name and modal semantics.
- Render a resize tab when `resizable` is enabled.
- Keep the sheet free of transforms so portalled menus and popovers remain correctly positioned.

It does not own chat state, draft state, navigation behavior, Escape-key handling, or persistence. Those concerns remain with the host.

## Package and Component Boundary

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The module exports one public type, `ComposerSheetProps`, and one public component, `ComposerSheet`. The small tab helpers are private implementation details.

```mermaid
flowchart LR
    Host["Chat host"] -->|"open, height, callbacks"| Sheet["Composer Sheet"]
    Sheet -->|"renders"| Scrim["Dismissible scrim"]
    Sheet -->|"renders"| Dialog["Modal conversation dialog"]
    Sheet -->|"uses"| Dock["Composer dock context"]
    Sheet -->|"uses"| Mobile["Mobile action bar hook"]
    Sheet -->|"uses"| Resize["Panel resize handle"]
    Dialog -->|"contains"| Content["Portalled header and thread"]
```

## Public API

### ComposerSheetProps

`ComposerSheetProps` describes the controlled boundary between the host and the sheet.

| Property | Type | Default | Description |
|---|---|---:|---|
| `open` | `boolean` | Required | Controls whether the sheet is rendered. Closed sheets return `null`. |
| `onDismiss` | `() => void` | Required | Called when the user clicks the scrim. The host may close or minimize the sheet. |
| `height` | `number \| null` | Required | Controlled height in pixels. `null` requests the default share of the measured layer. |
| `onHeightChange` | `(height: number) => void` | Required | Receives a completed drag or keyboard step after clamping. |
| `onResetHeight` | `() => void` | Optional | Called on a double-click of the resize tab so the host can restore its default height. |
| `defaultShare` | `number` | `0.64` | Fraction of the available layer used when `height` is `null`. |
| `minHeight` | `number` | `320` | Preferred minimum sheet height in pixels. It is lowered when the layer cannot accommodate it. |
| `resizable` | `boolean` | `true` | Enables the resize tab and resize interaction. When false, the sheet can use the full layer and has no tab. |
| `flushTop` | `boolean` | `false` | Removes the card's top corners and top border when another bar supplies the upper edge. |
| `className` | `string` | Optional | Additional classes, commonly used to constrain and center the composer's width. |
| `aria-label` | `string` | Required | Accessible name for the dialog. |
| `children` | `ReactNode` | Required | The conversation content rendered inside the sheet card. |

The `height` and `onHeightChange` pair form a controlled state loop. The component calculates the usable range, while the host stores the resulting height and supplies it again on the next render.

## Layout Architecture

The sheet is composed of four nested layout concerns:

1. **Layer** — an absolutely positioned container covering the chat area.
2. **Scrim** — a full-width overlay that extends below the layer by the composer dock height.
3. **Panel** — a bottom-aligned dialog whose width and visual styling can be customized.
4. **Card** — the clipped content surface containing the host's children.

The resize tab is positioned above the panel's top border. Its curved SVG feet visually join the tab to the card border, while `PanelResizeHandle` supplies pointer and keyboard resizing.

```mermaid
flowchart TD
    Layer["Absolute composer-sheet layer"] --> Scrim["Scrim extends to dock bottom"]
    Layer --> Panel["Bottom-aligned dialog panel"]
    Panel --> Tab["Optional resize tab"]
    Panel --> Card["Conversation card"]
    Card --> Children["Host-provided chat content"]
    Tab --> Grip["Two-line resize grip"]
    Tab --> Feet["Decorative curved SVG feet"]
```

The panel deliberately has no transition duration for height changes. This prevents a drag from visually lagging behind the pointer. Entrance animation is limited to fade and slide-in classes, while the card owns clipping, border, background, and shadow treatment.

## Height Resolution and Constraints

The component distinguishes between the layer's measured height and the first render before measurement is available.

### Measurement

When the layer element becomes available, `useIsomorphicLayoutEffect` measures `layer.clientHeight`. A `ResizeObserver` updates that value whenever the containing layer changes size. This supports window resizing, mobile viewport changes, and changes to the surrounding layout.

The resize tab consumes `TAB_HEIGHT`, which is `20` pixels. When the tab is active, the panel's maximum height is the layer height minus that tab space:

```text
maxHeight = max(0, layerHeight - tabHeight)
```

When the tab is disabled, `tabHeight` is zero and the panel may occupy the full measured layer.

### Floor and Clamp

The effective floor is the smaller of the requested minimum and the available maximum:

```text
floor = min(minHeight, maxHeight)
```

This prevents an unusually short layer from forcing the sheet outside its containing layer. All explicit and interactive heights are rounded and clamped into the inclusive range from `floor` to `maxHeight`.

```mermaid
flowchart TD
    Start["Height input"] --> Measured{{"Layer measured?"}}
    Measured -->|"No"| First["Use percentage for null height"]
    Measured -->|"Yes"| Ceiling["Compute layer ceiling"]
    Ceiling --> Floor["Lower configured floor if needed"]
    Floor --> Clamp["Round and clamp height"]
    First --> Render["Render initial panel"]
    Clamp --> Render
```

### Initial Height

When `height` is `null`:

- Before measurement, the panel uses `defaultShare` as a percentage. CSS `max-height` still constrains it to the layer.
- After measurement, the component resolves `layerHeight * defaultShare` and clamps the result.

When `height` is a number, it is clamped immediately. This means a persisted height remains controlled by the host but cannot violate the current viewport's limits.

## Interaction Model

### Scrim Dismissal

The scrim receives pointer events and calls `onDismiss` on click. The sheet does not decide whether dismissal closes, minimizes, or otherwise changes the chat. That policy belongs to the host.

The scrim extends below the layer by the current composer dock height. As a result, the page beside the composer is dimmed rather than leaving an undimmed strip between the sheet layer and the dock.

### Resizing

When `resizable` is true, the tab renders a `PanelResizeHandle` configured with:

- The current resolved size.
- The effective minimum and maximum sizes.
- A clamp function shared with the panel's own height calculation.
- The dialog panel ref.
- An overlay variant so the grip occupies the tab.
- The accessible label `Resize the chat`.

The resize handle supports pointer dragging and keyboard adjustments, including Home and End behavior as provided by the shared resize control. Finished changes are sent to `onHeightChange` only after passing through the sheet's clamp function.

A double-click on the tab calls `onResetHeight` when supplied. The host can respond by setting `height` back to `null` or to another preferred value.

```mermaid
sequenceDiagram
    participant User
    participant Tab as Resize tab
    participant Sheet as Composer Sheet
    participant Host

    User->>Tab: Drag or press resize key
    Tab->>Sheet: Report candidate size
    Sheet->>Sheet: Clamp to floor and ceiling
    Sheet->>Host: Call onHeightChange
    Host->>Sheet: Render controlled height
    User->>Tab: Double-click
    Tab->>Host: Call onResetHeight
    Host->>Sheet: Restore default height
```

### Mobile Action Bar

`useCoverMobileActionBar(open)` is called on every render. When the sheet is open, the action bar steps aside so the sheet and docked composer behave as one chat surface. The component does not implement the action bar itself; it requests the behavior from the shared navigation layer.

### Portalled Content

The conversation header and thread may be portalled into `children`. The sheet intentionally avoids applying a transform to the dialog panel. A transformed ancestor could change the containing block for menus and other portalled overlays, producing incorrect placement.

## Accessibility and Semantics

The panel is rendered as:

- `role="dialog"`
- `aria-modal="true"`
- `aria-label={ariaLabel}`

The resize tab is interactive through `PanelResizeHandle`, which receives the label `Resize the chat`. Decorative elements are hidden from assistive technology:

- The scrim is marked `aria-hidden` because it is a presentation surface, with click behavior supplied by its container.
- The resize grip is marked `aria-hidden`; the resize handle provides the interaction semantics.
- The curved tab feet use `aria-hidden` because they are visual decoration.

Hosts should provide a concise, context-appropriate `aria-label`, such as a label identifying the active conversation or chat panel.

## Rendering States

| State | Layer | Panel | Tab | Height behavior |
|---|---|---|---|---|
| Closed | Not rendered | Not rendered | Not rendered | No measurement or scrim is active. |
| Open, not measured | Rendered | Rendered with percentage fallback or configured height | Rendered if resizable | CSS max-height provides the initial ceiling. |
| Open, measured | Rendered | Rendered within the measured ceiling | Rendered if resizable | Null heights resolve from the default share; numeric heights are clamped. |
| Open, non-resizable | Rendered | Rendered to the full layer ceiling | Not rendered | No tab space is reserved. |
| Open, flush top | Rendered | Rendered normally | Follows `resizable` | Card top corners and border are removed. |

## Data and Control Flow

The module is presentational and does not fetch messages or communicate directly with chat transports. Its data flow is therefore small and explicit:

```mermaid
flowchart LR
    State["Host state"] --> Props["Controlled props"]
    Props --> Measure["Layer measurement"]
    Measure --> Resolve["Height resolution"]
    Props --> Resolve
    Resolve --> Panel["Panel style"]
    Input["Scrim, drag, keyboard, reset"] --> Callbacks["Host callbacks"]
    Callbacks --> State
    Panel --> Content["Conversation children"]
```

The wider chat runtime, including thread state, streaming, attachments, context selection, and message rendering, remains outside this module. Chat content is supplied through `children`, allowing the same sheet shell to host different chat implementations.

## Integration Guidance

A host integrating Chat Composer Sheet should:

1. Keep `open` and `height` in host state.
2. Pass a stable `onDismiss` callback that implements the desired close or minimize behavior.
3. Persist `onHeightChange` results only if the product needs height restoration between openings.
4. Use `height={null}` to request the default-share opening behavior.
5. Supply `onResetHeight` if users need a visible reset gesture.
6. Set `resizable={false}` for full-height mobile presentations where a resize affordance is not appropriate.
7. Set `flushTop` when a separate bar directly above the card already provides the top edge.
8. Pass the host's header and thread as `children` without adding a transform to an ancestor of the sheet.
9. Provide an accessible `aria-label` for the dialog.
10. Ensure the containing composer-sheet layer has a meaningful height; the component measures that layer rather than the viewport directly.

## Failure Boundaries and Edge Cases

### Short Layers

If the containing layer is shorter than `minHeight`, the effective floor is lowered to the available maximum. This avoids overflowing the layer while preserving a valid clamp range.

### Layer Resizing

A `ResizeObserver` recalculates the ceiling when the layer changes. A previously stored height is constrained by the new ceiling on the next render, so a height that fit a large window cannot push the panel beyond a smaller one.

### Opening Before Measurement

The component intentionally renders before the first measurement. A null height uses a percentage fallback for that first frame, and CSS limits the panel while measurement catches up. This avoids a blank or incorrectly sized opening state.

### Missing Reset Handler

The tab still handles resizing when `onResetHeight` is omitted. Double-click simply has no host reset callback to invoke.

### Dock Height Changes

The scrim's lower boundary is derived from `useComposerDockHeight`. If the dock changes size, the scrim style follows the current context value, keeping the dimmed region aligned with the composer.

## Maintenance Notes

- Keep `TAB_HEIGHT`, the tab's literal height classes, and the panel's maximum-height calculation consistent. The tab must remain inside the layer at full panel height.
- Preserve the shared clamp function between direct height resolution and resize callbacks so controlled and interactive states obey identical limits.
- Avoid adding CSS transitions to panel height unless drag behavior is intentionally redesigned.
- Avoid transforms on the panel or its ancestors when portalled chat menus depend on viewport-aligned placement.
- Keep decorative SVG and grip elements hidden from assistive technology; interaction semantics belong to the dialog and resize handle.
- Treat `ComposerSheetProps` as the public integration contract and keep host policy out of the component.

## Summary

Chat Composer Sheet is a controlled, measured overlay shell for chat conversations. It coordinates the composer dock, mobile action bar, scrim, dialog semantics, and optional resizing without owning chat state. Its central design rule is to let the host control state and policy while the sheet guarantees that the conversation card remains visually contained, accessible, and correctly sized within its layout layer.
