# Ui Hidden Tags Popup

The Ui Hidden Tags Popup module provides a compact, reusable overlay for displaying tags or other selected values that do not fit in a collapsed control. It renders a positioned list of labels, optionally exposes a remove action for each item, and forwards a reference to its root element so a consuming control can coordinate focus, measurement, or positioning.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the OpenFrame OSS Frontend application. The dependency is pinned to the package preview version `0.0.977` in the repository ecosystem metadata.

## Module Scope

The module contains one source file and three exported symbols:

| Symbol | Kind | Purpose |
| --- | --- | --- |
| `HiddenTagItem` | Interface | Describes one displayed item with a renderable `label` and opaque `value`. |
| `HiddenTagsPopupProps` | Interface | Defines the popup input, optional removal behavior, and root-element presentation props. |
| `HiddenTagsPopup` | Component | Renders the positioned popup and its item rows. |

The implementation source is in the shared library: [hidden-tags-popup.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/hidden-tags-popup.tsx).

## Responsibilities

The Ui Hidden Tags Popup module is responsible for:

- Rendering every supplied `HiddenTagItem` as one row.
- Showing the item label in a truncated, uppercase presentation.
- Providing an optional icon button that calls `onRemove` with the original item value.
- Suppressing removal controls when the component is disabled or no removal callback is supplied.
- Applying a neutral left-anchored overlay position that consumers can override.
- Forwarding an `HTMLDivElement` reference to the popup root.
- Providing stable visual treatment through shared utility classes and the library `cn` helper.

It does not own tag state, calculate which tags are hidden, persist selections, or perform network operations. The parent control supplies the already-filtered `items` array and decides what to do after `onRemove` is called.

## Architecture Overview

The popup is a presentational leaf in the shared UI library. Its parent supplies data and optional behavior; the popup composes library primitives for class merging, the remove icon, and the button surface.

```mermaid
flowchart TD
    Parent["Parent Tag Control"] -->|"items and callbacks"| Popup["HiddenTagsPopup"]
    Popup -->|"class merging"| Cn["cn Utility"]
    Popup -->|"remove control"| Button["Button Primitive"]
    Popup -->|"remove glyph"| Icon["XmarkCircleIcon"]
    Popup -->|"ref and rows"| Dom["Popup Root and Item Rows"]
```

### Runtime Dependencies

The source file declares the following dependencies:

| Dependency | Role in the Module |
| --- | --- |
| React `forwardRef` | Exposes the popup root as a ref-forwarding component. |
| React types | Supplies `CSSProperties`, `ForwardedRef`, and `ReactNode` types. |
| `cn` from the shared library | Combines base and consumer-provided class names. |
| `XmarkCircleIcon` from the shared icon set | Displays the remove affordance. |
| `Button` from the shared UI library | Provides the bare, small icon-button interaction. |

All of these are implementation dependencies of the shared `openframe-frontend-core` artifact rather than application-owned state or services.

## Data Model

### Hidden Tag Item

`HiddenTagItem` has two fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `label` | `ReactNode` | Content rendered in the row. It may be text or another renderable React node. |
| `value` | `unknown` | Opaque identity passed to `onRemove` when the item is removed. |

The component does not transform or validate either field. The value is also converted to a string for the React row key and to text for the accessible remove label.

### Popup Properties

`HiddenTagsPopupProps` contains:

| Property | Type | Default Behavior |
| --- | --- | --- |
| `items` | `HiddenTagItem[]` | Required. Every item is rendered in input order. |
| `onRemove` | `(value: unknown) => void` | Optional. When present, enables row removal buttons unless disabled. |
| `disabled` | `boolean` | Optional. When truthy, hides all removal buttons. |
| `className` | `string` | Optional. Appended through `cn` to customize the root. |
| `style` | `CSSProperties` | Optional. Applied directly to the root and useful for dynamic positioning. |

The component also accepts a forwarded ref to its root `HTMLDivElement` through React's `forwardRef` API.

## Rendering Structure

The rendered hierarchy is conceptually:

```text
Popup root div
  Item row div
    Label span
    Optional remove Button
      XmarkCircleIcon
  Item row div
    Label span
    Optional remove Button
      XmarkCircleIcon
```

The root is absolutely positioned beneath its containing control. Each item row uses a fixed minimum height, horizontal padding, flex alignment, and a bottom border except for the last row. Labels occupy the flexible portion of the row and truncate when space is limited.

## Positioning And Styling

The component supplies these base layout characteristics:

- `absolute` positioning.
- `left-0` and `top-full`, placing the popup immediately below and left-aligned to its containing block.
- `z-50`, allowing the overlay to appear above ordinary page content.
- `mt-1` and `min-w-[200px]` for separation and a minimum usable width.
- A rounded card surface with an ODS border, card background, and large shadow.
- A short fade-and-zoom entrance animation.

The implementation intentionally documents the position as neutral: search controls can override the horizontal position with `style.left`, while autocomplete consumers can override it through `className`. The component does not calculate collision boundaries, viewport overflow, or anchoring coordinates.

## Rendering And Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Parent Control
    participant Popup as HiddenTagsPopup
    participant User as User
    participant Callback as Removal Handler

    Host->>Popup: Render items and optional onRemove
    Popup->>Popup: Map each item into a row
    User->>Popup: Activate a remove button
    Popup->>Popup: Stop event propagation
    Popup->>Callback: Call onRemove(item.value)
    Callback->>Host: Update selection state
    Host->>Popup: Re-render updated items
```

### Empty Items

The implementation maps over `items` without adding an empty-state row. When the array is empty, the popup root is still rendered but contains no item rows. Parents that do not want an empty overlay should conditionally mount the component or avoid opening it when there are no hidden items.

### Removal Behavior

A remove button is rendered only when both conditions are met:

1. `disabled` is falsy.
2. `onRemove` is provided.

Clicking the button stops propagation before invoking `onRemove(item.value)`. This prevents the click from also activating an ancestor interaction, such as opening or selecting the parent control. The callback is synchronous from the component's perspective; state updates and any asynchronous work belong to the parent.

The button's accessible label follows the form `Remove <label>`. If the label is not a string, the visible React node is still rendered, while its accessible label is derived from `String(item.label)`.

## Accessibility Characteristics

The component provides several accessibility-oriented details:

- Removal uses a real button with `type="button"`, avoiding accidental form submission.
- Each remove button has an explicit `aria-label`.
- String labels receive a matching `title` attribute, which helps reveal truncated text on hover.
- The popup itself is a generic `div`; it does not assign dialog, listbox, menu, or combobox semantics. The parent control is responsible for choosing any required ARIA relationship and keyboard interaction model.
- The component does not implement focus management, escape-key handling, outside-click dismissal, or keyboard navigation between rows.

## Integration Contract

A consuming component should:

1. Determine which values are hidden and construct `HiddenTagItem` objects.
2. Render `HiddenTagsPopup` inside a positioned container when the popup should be visible.
3. Supply `onRemove` if users should be able to remove individual values.
4. Update the source selection state in response to the callback.
5. Use `className` or `style` when the default left anchor does not match the control's geometry.
6. Use the forwarded ref only when the parent needs to inspect or coordinate the root element.

A minimal TypeScript usage pattern is:

```typescript
import { HiddenTagsPopup, type HiddenTagItem } from '@flamingo-stack/openframe-frontend-core'

const hiddenItems: HiddenTagItem[] = selectedValues.map(value => ({
  label: value.name,
  value: value.id,
}))

<HiddenTagsPopup
  items={hiddenItems}
  onRemove={value => removeSelectedValue(value)}
/>
```

The example illustrates the public contract only. The visibility condition, containing-block positioning, and selection state remain the responsibility of the consuming control.

## State And Data Flow Boundaries

```mermaid
flowchart LR
    Selection["Parent Selection State"] -->|"derive hidden values"| Items["HiddenTagItem Array"]
    Items --> Popup["HiddenTagsPopup"]
    Popup -->|"item.value"| Remove["onRemove Callback"]
    Remove -->|"state update"| Selection
    Popup -.->|"forwarded ref"| Layout["Parent Layout Logic"]
```

The popup is intentionally stateless. This keeps it reusable across tag selectors, search inputs, and autocomplete surfaces that may use different selection models or positioning rules.

## Edge Cases And Maintenance Notes

- **Duplicate stringified values:** React keys are generated with `String(item.value)`. Values that stringify to the same text can produce duplicate keys; callers should provide items whose values have distinct string representations.
- **Complex labels:** Non-string labels render normally, but they do not receive a `title` attribute and their generated remove label may be less descriptive than the visible content.
- **Disabled mode:** `disabled` only suppresses remove-button rendering. It does not add a disabled attribute to the root, change label styling, or prevent the parent from changing `items`.
- **Missing callback:** Supplying no `onRemove` makes the popup display-only, regardless of the value of `disabled`.
- **Positioning context:** Because the root uses absolute positioning, the parent should establish the intended containing block and account for stacking and overflow behavior.
- **Animation and reduced motion:** The component applies the shared entrance animation classes directly. Any reduced-motion policy must be handled by the shared styling system or the surrounding application.

## Testing Considerations

Tests for a consumer or shared-library change should cover the observable contract:

- All item labels render in the supplied order.
- The popup root receives `className`, `style`, and the forwarded ref.
- Remove buttons appear only when `onRemove` exists and `disabled` is false.
- Activating a remove button passes the corresponding original `value`.
- The remove event does not bubble to an ancestor handler because propagation is stopped.
- String labels expose their title text and produce the expected accessible remove label.
- Empty input produces an empty popup body without an invented placeholder.

## Ownership And Delivery

The OpenFrame OSS Frontend application consumes this module from the separately published `@flamingo-stack/openframe-frontend-core` package. Changes to the component implementation therefore belong in the shared library source referenced above; application changes should focus on item derivation, visibility, positioning overrides, and state updates.

The frontend repository publishes the `openframe_console` Cargo artifact and consumes the shared frontend core package as an npm dependency. The popup itself is a browser UI component and does not introduce a separate API, persistence layer, delivery job, or backend endpoint.
