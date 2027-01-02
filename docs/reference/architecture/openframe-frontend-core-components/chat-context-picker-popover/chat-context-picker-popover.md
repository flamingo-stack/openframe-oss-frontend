# Chat Context Picker Popover

The Chat Context Picker Popover is a reusable client-side React shell for context-selection interfaces above the chat composer’s plus trigger. It provides the shared dialog surface used by record-oriented pickers, while leaving the search, grouping, row rendering, and selection behavior to its children.

The component is published by the OpenFrame OSS Library as part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the OpenFrame OSS Frontend web application. Its implementation is maintained in the library source at [context-picker-popover.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/context-picker-popover.tsx).

## Purpose and Responsibilities

The Chat Context Picker Popover centralizes the interaction mechanics that should be consistent across context pickers:

- Renders a dialog anchored above the composer’s plus control.
- Closes when the user presses the mouse outside the popover and outside the context trigger.
- Preserves the existing composer or row focus during mouse presses so a picker is not unmounted before its click handler runs.
- Allows text-field controls inside the picker to retain normal focus behavior.
- Measures the available vertical space above the anchor and caps the popover height accordingly.
- Re-measures after mounting, on resize, when `measureKey` changes, and after a short animation-settling delay.
- Provides an escape-aware boundary through the shared `EscapeLayer` component.
- Supplies an accessible dialog role and caller-provided label.

It does not own picker data, filtering, keyboard navigation, selected records, or the open state of the plus-trigger toggle. Those responsibilities remain with the picker or composer that mounts it.

## Module Context

The module belongs to the chat component family in the OpenFrame OSS Library. The module tree places it beside the context item list, context item search, active-row, heading, row-content, picker, and picker-keyboard components. Together, those pieces form a layered picker experience:

```mermaid
flowchart TD
    ComposerTrigger["Composer Plus Trigger"] --> Popover["Chat Context Picker Popover"]
    Popover --> Heading["Context Menu Heading"]
    Popover --> Search["Context Items Search"]
    Search --> Rows["Context Items List"]
    Rows --> RowContent["Context Row Content"]
    Picker["Chat Context Picker"] --> Popover
    RecordPicker["Record Picker"] --> Popover
    Keyboard["Picker Keyboard Hook"] --> Picker
    Keyboard --> RecordPicker
```

The Chat Context Picker Popover is therefore a presentation and interaction boundary. It supplies the common outer surface, while the child picker determines the contents and selection semantics.

## Architecture Overview

The implementation has four cooperating concerns:

```mermaid
flowchart LR
    Parent["Picker Parent"] --> Props["Popover Props"]
    Props --> Surface["Dialog Surface"]
    Surface --> Children["Picker Children"]
    Surface --> Outside["Document Mouse Listener"]
    Surface --> Measure["Layout Measurement"]
    Surface --> Escape["Escape Layer"]
    Outside --> Close["onClose Callback"]
    Measure --> Height["maxHeight Style"]
    Escape --> Close
```

### Parent Contract

A parent mounts the component only while the picker is open. It provides the dialog label, an anchor reference, a close callback, optional keyboard handling, and the picker content.

The `rootRef` is intentionally shared with the parent. The component uses it both to identify the anchor and to determine whether a document-level mouse press occurred inside the picker boundary. The same reference must point to the element whose bottom edge is the composer trigger’s top edge.

### Dialog Surface

The rendered surface is a `div` with:

- `role="dialog"` for assistive technology.
- `aria-label` from the `label` prop.
- A flex-column layout for vertically stacked picker content.
- Horizontal overflow hidden.
- Vertical scrolling with overscroll containment.
- A fixed width of 320 pixels, constrained to 90 percent of the viewport width.
- Absolute positioning above its relatively positioned trigger parent.
- A fallback maximum height of 70 percent of the viewport before measurement completes.
- A caller-supplied `className` merged with the component’s defaults.

The children are rendered without transformation. This allows a context picker, record picker, search view, or another compatible picker surface to control its own rows and internal state.

## Public API

The module exports `ContextPickerPopover` and `ContextPickerPopoverProps`.

### `ContextPickerPopoverProps`

| Property | Type | Required | Description |
|---|---|---:|---|
| `label` | `string` | Yes | Accessible name assigned to the dialog through `aria-label`. |
| `rootRef` | `RefObject<HTMLDivElement \| null>` | Yes | Reference to the popover anchor and rendered root element. It is used for outside-click detection and layout measurement. |
| `onClose` | `() => void` | Yes | Called for a qualifying outside mouse press and by escape-aware behavior supplied through `EscapeLayer`. |
| `onKeyDown` | `(event: KeyboardEvent<HTMLDivElement>) => void` | No | Optional keyboard handler for picker-specific navigation or commands. |
| `measureKey` | `string` | No | A measurement dependency. Changing it causes the available height to be measured again. |
| `className` | `string` | No | Additional classes merged with the default surface classes. |
| `children` | `ReactNode` | Yes | The picker-specific content rendered inside the popover. |

### Example Integration

The following example shows the contract without prescribing a particular picker implementation:

```tsx
<ContextPickerPopover
  label="Choose chat context"
  rootRef={popoverRef}
  onClose={closePicker}
  onKeyDown={handlePickerKeyDown}
  measureKey={activePickerLevel}
  className="context-picker-surface"
>
  {pickerContent}
</ContextPickerPopover>
```

The parent should ensure that `popoverRef` is stable and points to the element used as the popover’s positioning anchor. If picker content changes its vertical level, `measureKey` can be changed to request a fresh measurement.

## Open and Close Behavior

The component assumes that mounting represents an open state. It does not expose an `open` prop and does not render a trigger itself.

### Outside Mouse Presses

On mount, the component registers a `mousedown` listener on `document`. The listener ignores a press when either condition is true:

1. The target is contained by `rootRef.current`.
2. The target is inside an element matching `[data-context-trigger]`.

All other document mouse presses call the latest `onClose` callback.

The callback is stored in a ref and updated by an effect. This avoids rebuilding the document listener whenever the parent supplies a new callback identity, while still ensuring that the listener invokes current parent behavior.

The context-trigger exception is important because the plus trigger owns toggling. A press on that trigger should be handled by the trigger’s own event logic rather than being treated as an outside press that independently closes the popover.

### Escape Handling

The popover is wrapped in the shared `EscapeLayer`. The component delegates escape-layer behavior to that boundary and supplies `onClose` as the close action. The local `onKeyDown` handler remains available for picker-specific key handling on the dialog surface.

## Focus Preservation

The surface handles `mousedown` with `keepFocusOnPress`:

- If the press target is inside an `input` or `textarea`, the event is left unchanged so a search field can receive focus.
- For other targets, `preventDefault()` is called.

This preserves the current focus while still allowing the subsequent click behavior to run. It matters because the composer can interpret focus leaving its input as a reason to unmount the picker. Without this prevention, pressing a row can move focus away before the row’s click handler executes, causing the selection interaction to be interrupted.

The behavior also covers WebKit-based environments, including the macOS application, where a button may not receive focus on press. The popover deliberately keeps focus stable for row interactions rather than relying on browser-specific button-focus behavior.

## Dynamic Height Measurement

The popover is anchored with `bottom-full`, so its bottom edge aligns with the top of the composer trigger. Its maximum usable height is calculated from the visible space between the anchor’s bottom edge and the nearest clipping ancestor’s top edge.

The measurement algorithm is:

1. Read the anchor rectangle from `rootRef.current`.
2. Walk up through the anchor’s parent elements.
3. Find the first ancestor whose computed `overflow-y` is `auto`, `scroll`, or `hidden`.
4. Use that ancestor’s top edge as the clipping boundary.
5. If no clipping ancestor is found, use the top of the viewport, represented by zero.
6. Calculate `bottom - clipTop - 12` to preserve a 12-pixel inset.
7. Round down to a whole pixel.
8. Enforce a minimum maximum height of 180 pixels.
9. Apply the result through the root element’s inline `maxHeight` style.

In formula form:

```text
maxHeight = max(180, floor(anchorBottom - clippingTop - 12))
```

The implementation measures at several points to avoid retaining a value captured during a drawer or panel animation:

- Immediately in the layout effect.
- On the next animation frame.
- Once more after a 320-millisecond settling timeout.
- Whenever the window is resized.
- Whenever `rootRef` or `measureKey` changes.

The effect cancels the pending animation frame and timeout and removes the resize listener during cleanup.

```mermaid
flowchart TD
    Mounted["Popover Mounted"] --> ReadAnchor["Read Anchor Rectangle"]
    ReadAnchor --> FindClip["Find Nearest Vertical Clipping Ancestor"]
    FindClip --> Compute["Compute Available Height"]
    Compute --> Clamp["Clamp to Minimum of 180 Pixels"]
    Clamp --> Apply["Apply maxHeight"]
    Mounted --> Frame["Measure on Next Animation Frame"]
    Mounted --> Settle["Measure After 320 Milliseconds"]
    Resize["Window Resize"] --> ReadAnchor
    Level["measureKey Changes"] --> ReadAnchor
    Frame --> ReadAnchor
    Settle --> ReadAnchor
```

## Interaction Flow

The typical interaction sequence is:

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Plus Trigger
    participant Parent as Picker Parent
    participant Popover as Chat Context Picker Popover
    participant Document
    participant Picker as Picker Content

    User->>Trigger: Press plus control
    Trigger->>Parent: Toggle open state
    Parent->>Popover: Mount with anchor and children
    Popover->>Popover: Measure visible height
    Popover->>Document: Register mousedown listener
    User->>Picker: Press search field or row
    Popover->>Popover: Preserve focus unless target is text input
    Picker-->>Parent: Select item or update search
    User->>Document: Press outside popover
    Document->>Popover: Dispatch mousedown
    Popover->>Parent: Call onClose
    Parent->>Popover: Unmount
```

## Styling and Layout Contract

The default classes establish the component’s visual and positioning contract:

- `absolute bottom-full left-0`: positions the popover above the trigger at its left edge.
- `mb-1`: leaves a small gap above the trigger.
- `z-50`: places the popover above nearby composer content.
- `w-[320px] max-w-[90vw]`: provides a stable desktop width with viewport protection.
- `max-h-[70vh]`: gives a safe fallback before JavaScript measurement provides an exact value.
- `overflow-y-auto overscroll-contain`: keeps scrolling inside the picker.
- `rounded-md border border-ods-border bg-ods-card text-ods-text-primary`: applies the OpenFrame design-system surface treatment.
- `shadow-md`: visually separates the surface from the composer.

The supplied `className` is merged with these defaults by the shared `cn` utility. Consumers can add presentation classes, but should avoid overriding the anchor relationship or overflow behavior unless they also preserve the measurement assumptions.

## State and Lifecycle

The component maintains only one local state value: `maxHeight`.

External state remains with the parent, including:

- Whether the picker is mounted.
- Which picker level or mode is active.
- Search text and results.
- Included context records.
- Keyboard selection state.
- The action taken when an item is selected.

Lifecycle resources are scoped to the mounted popover:

| Resource | Created | Cleanup |
|---|---|---|
| Document `mousedown` listener | On mount or when `rootRef` changes | Removed on unmount or dependency change |
| Resize listener | During the layout effect | Removed when the effect reruns or unmounts |
| Animation-frame measurement | During the layout effect | Canceled during cleanup |
| Settling measurement timeout | During the layout effect | Cleared during cleanup |
| Latest close callback reference | Updated after render | No external cleanup required |

## Accessibility Considerations

The component establishes a dialog landmark and requires the caller to provide its accessible name through `label`. The content rendered by `children` is responsible for the semantics of search fields, options, rows, selection state, and any picker-specific announcements.

The focus-preservation behavior is an interaction aid, not a replacement for keyboard accessibility. A picker using this shell should still provide keyboard navigation through its own handler or the surrounding picker keyboard logic, and should ensure that escape closes the active layer.

## Error and Edge-Case Behavior

The implementation intentionally handles several incomplete or transitional layout states:

- If `rootRef.current` is unavailable during measurement, no height is written and the CSS fallback remains active.
- If there is no clipping ancestor, the viewport top is used as the upper boundary.
- If the available space is very small, the computed value still resolves to at least 180 pixels.
- If a target is not an `Element`, the outside-click check safely treats it as not contained by the trigger selector.
- If the callback identity changes, the document listener still uses the latest callback through `closeRef`.
- If the popover unmounts during an animation, pending measurement work is canceled.

The minimum height can exceed the physically visible space in unusually constrained layouts. This is an intentional lower bound in the implementation; the enclosing clipping and scrolling context remains responsible for handling that situation.

## Testing and Verification Guidance

Tests or manual verification for this module should cover:

1. The dialog has the supplied `aria-label`.
2. Children render unchanged inside the dialog surface.
3. A mouse press inside the popover does not call `onClose`.
4. A mouse press on an element matching `[data-context-trigger]` does not call `onClose`.
5. A mouse press elsewhere calls the current `onClose` callback.
6. Pressing a row prevents the default mouse-down focus change while still allowing the row click to run.
7. Pressing an input or textarea does not prevent its normal focus behavior.
8. The initial fallback height is available before measurement completes.
9. The measured height respects the nearest clipping ancestor and 12-pixel inset.
10. The measured height is never below 180 pixels.
11. Resize events trigger re-measurement.
12. Changing `measureKey` triggers re-measurement.
13. Pending animation-frame and timeout work is canceled on cleanup.
14. The latest `onClose` callback is used without requiring a new document listener for every callback identity change.
15. Escape-layer behavior closes the mounted picker as expected.

## Design Rationale

The component is deliberately narrow. A shared shell prevents each picker from independently reimplementing outside-click behavior, focus preservation, layout measurement, and escape handling. At the same time, it avoids coupling the shell to a particular record type or search implementation.

This separation supports multiple picker experiences with the same physical constraints:

- A context picker can render context entities and included-context chips.
- A record picker can render searchable records.
- A multi-level picker can use `measureKey` to resize when its visible level changes.
- A composer integration can keep the plus-trigger toggle and open state in one parent.

The result is a consistent, bounded, accessible interaction surface that can host different context-selection workflows without duplicating the most failure-prone browser behavior.

## Runtime Dependencies

The Chat Context Picker Popover directly depends on two shared library utilities:

- `cn` merges the built-in class list with an optional consumer override.
- `EscapeLayer` provides the escape-aware interaction boundary around the dialog.

The component also relies on browser APIs available in the client runtime:

- `document.addEventListener` for outside mouse detection.
- `getComputedStyle` for clipping-ancestor discovery.
- `getBoundingClientRect` for anchor and clipping-boundary geometry.
- `requestAnimationFrame` and `setTimeout` for deferred layout measurement.
- `window` resize events for responsive recalculation.

Because it uses client-only hooks and browser APIs, the component is marked `'use client'` and must run in a client-rendered environment.
