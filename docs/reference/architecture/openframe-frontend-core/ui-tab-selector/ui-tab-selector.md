# Ui Tab Selector

The Ui Tab Selector module provides a reusable, accessible segmented control for switching between related views or modes. It is implemented by the shared OpenFrame frontend core library and consumed by web applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The component supports labeled and icon-only tabs, badges, disabled states, primary and secondary visual treatments, compact sizing, and horizontally scrollable tab sets. Its layout also adapts automatically when rendered inside an Actions Menu header.

## Module Location

The implementation is maintained in the OpenFrame frontend core library:

[View `tab-selector.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tab-selector.tsx)

The module's principal exported type is `TabSelectorProps`. The same source file also defines the `TabSelectorItem` item contract and exports the `TabSelector` component.

## Purpose and Responsibilities

Ui Tab Selector centralizes the behavior and presentation of a tab-like selection control. It is responsible for:

- Rendering a collection of selectable segments from data supplied through `items`.
- Representing the selected segment with `aria-pressed`, `data-state="active"`, and variant-specific data attributes.
- Calling `onValueChange` when an enabled segment is clicked.
- Applying selector-wide and item-level disabled behavior.
- Supporting text tabs, icon-only tabs, optional badges, and optional labels above the control.
- Providing fixed-width equal segments for ordinary tab sets.
- Providing intrinsic-width, horizontally scrollable segments for dynamic or unbounded tab sets.
- Adapting its outer frame when it is placed in an Actions Menu header.

It does not own the selected value. The parent owns selection state and passes the current value back through `value`, making the control suitable for controlled React state, URL-backed state, or state managed by a larger page flow.

## Architecture Overview

The module is a presentation and event-forwarding layer. It composes shared UI primitives and utilities rather than implementing a separate state store or navigation system.

```mermaid
flowchart TD
    Parent["Parent view"] -->|"value and items"| Selector["TabSelector"]
    Parent -->|"onValueChange callback"| Selector
    Selector --> Utility["cn class merger"]
    Selector --> Context["Actions Menu header context"]
    Selector --> Button["Segment Button"]
    Selector --> Label["Large Label"]
    Button --> User["User interaction"]
    User -->|"selected tab id"| Parent
```

### Component Relationships

- `TabSelector` is the public component and coordinates the control's layout.
- `TabSelectorItem` describes each segment's identity, content, accessibility name, disabled state, icon, and badge.
- `Button` supplies the segment interaction surface and receives the active-state and tone data attributes.
- `Label` renders the optional heading above the selector using the component's established large label scale.
- `cn` combines the base classes, responsive classes, state-dependent classes, and caller-provided `className`.
- `useIsInActionsMenuHeader` supplies contextual information that changes the outer frame without requiring call-site-specific styling.

## Public API

### `TabSelectorProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | Required | Identifier of the currently selected item. |
| `onValueChange` | `(value: string) => void` | Required | Callback invoked with the clicked item's `id`. |
| `items` | `TabSelectorItem[]` | Required | Ordered tab definitions to render. |
| `variant` | `'primary' \| 'secondary'` | `'primary'` | Chooses the active segment treatment. Primary uses the accent treatment; secondary uses a softer raised-surface treatment. |
| `size` | `'default' \| 'compact'` | `'default'` | Selects the normal or compact segment dimensions. |
| `label` | `string` | None | Optional text rendered above the selector. |
| `disabled` | `boolean` | `false` | Disables the entire selector and overrides item-level enabled state. |
| `scrollable` | `boolean` | `false` | Uses intrinsic tab widths and horizontal scrolling for long or dynamic tab sets. |
| `className` | `string` | None | Additional classes applied to the root container. |

### `TabSelectorItem`

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Unique identifier used to compare the item with `value` and emitted by `onValueChange`. |
| `label` | `string` | Visible text for the segment. Omit it for an icon-only segment. |
| `ariaLabel` | `string` | Accessible name for an icon-only segment. It is applied when `label` is absent. |
| `icon` | `React.ReactNode` | Optional content rendered before the label. |
| `disabled` | `boolean` | Disables this item while leaving other items available. |
| `badge` | `React.ReactNode` | Optional content rendered after the label. |

## Selection and Event Flow

Selection is controlled by the consumer. The component derives `isActive` by comparing `value` with each item's `id`; it does not update `value` internally after a click.

```mermaid
sequenceDiagram
    participant Consumer as Parent view
    participant Selector as TabSelector
    participant Segment as Segment Button
    Consumer->>Selector: Render value and items
    Selector->>Segment: Set active attributes for matching item
    Consumer->>Segment: Click enabled segment
    Segment->>Selector: Invoke click handler
    Selector->>Consumer: onValueChange(item.id)
    Consumer->>Selector: Re-render with new value
    Selector->>Segment: Move active state to new item
```

The expected controlled flow is:

1. The parent supplies an item list and an initial `value`.
2. `TabSelector` marks the item whose `id` equals `value` as active.
3. A click on an enabled segment invokes `onValueChange` with that segment's identifier.
4. The parent updates its state or route state.
5. The parent renders again with the new `value`.

If the parent does not update `value`, the callback still fires, but the visible active segment remains unchanged because the component is controlled.

## Rendering Process

Each item is mapped to one shared `Button` configured as a segment. The rendering process preserves item order and applies the same interaction contract to every segment.

```mermaid
flowchart TD
    Start["Receive props"] --> Frame["Build root frame"]
    Frame --> Heading{"Label provided?"}
    Heading -->|"Yes"| RenderLabel["Render large label"]
    Heading -->|"No"| SelectorFrame["Build selector frame"]
    RenderLabel --> SelectorFrame
    SelectorFrame --> Items["Iterate over items"]
    Items --> Active["Compare value with item id"]
    Active --> Disabled["Combine selector and item disabled state"]
    Disabled --> Segment["Render segment button"]
    Segment --> Content["Render icon, label, and badge"]
    Content --> Complete["Return control"]
```

For each item:

- `aria-pressed` is `true` when the item is selected and `false` otherwise.
- `data-state="active"` is added only to the selected segment.
- `data-tone="accent"` is added when `variant` is `primary`; secondary segments omit that tone.
- The button's native `disabled` state is set when either the selector or the item is disabled.
- An `aria-label` is supplied only for icon-only items, using `ariaLabel`.
- The icon is wrapped in a non-shrinking flex box so icon dimensions remain consistent across layouts.
- The badge is rendered after the label and is left to the caller to provide and style.

## Layout Modes

### Default Layout

The default selector is a full-width bordered row with rounded corners. Each non-compact segment receives `flex-1`, so the available row width is divided evenly among the items.

The normal height is 44 pixels at the base content breakpoint and 48 pixels at the `content-md` breakpoint. The selector uses a small internal gap and padding based on the design-system spacing variables.

### Compact Layout

Compact mode is intended for dense controls such as icon-oriented mode pickers. The selector is not forced to fill the available width, and each segment uses a fixed width.

- Base selector height: 40 pixels.
- `content-md` selector height: 44 pixels.
- Base segment width: 32 pixels.
- `content-md` segment width: 36 pixels.
- Base icon box: 16 pixels.
- `content-md` icon box: 20 pixels.

The component still permits labels and badges in the item model, although compact sizing is primarily suited to icon-focused controls.

### Scrollable Layout

Scrollable mode is intended for dynamic or unbounded tab sets whose labels may not fit in a single row. It changes the segment sizing from equal-width distribution to intrinsic sizing:

- The selector enables horizontal overflow.
- Segments use `flex-none`, `shrink-0`, and `basis-auto`.
- Labels determine the segment width.
- The row can be scrolled horizontally instead of compressing every tab.

Scrollable behavior is ignored for the width decision in compact mode because compact segments already use fixed widths, but the selector frame still follows the compact dimensions.

### Actions Menu Header Mode

When `useIsInActionsMenuHeader` reports that the component is inside an Actions Menu header, the selector enters flush mode. In this mode:

- The outer border is removed.
- Outer row rounding is removed.
- The selector fills the available width.
- The selector height is fixed at 40 pixels.
- Internal padding, segment gap, and segment rounding remain part of the control.

This allows the surrounding menu row to provide the frame while the selector supplies only its own segments.

## Visual Variants

`variant` changes the data contract used by the shared segment button:

- `primary` adds `data-tone="accent"`, allowing the active segment to use the accent background treatment.
- `secondary` omits the accent tone, allowing the shared button styles to render the active segment with the softer raised-surface treatment.

The component itself does not hard-code the selected colors. The shared `Button` segment styling interprets `data-state` and `data-tone`.

## Accessibility Behavior

Ui Tab Selector provides several accessibility-oriented behaviors:

- Each segment is a real button with `type="button"`, preventing accidental form submission when used inside a form.
- Selected state is exposed with `aria-pressed`.
- Icon-only items can provide an accessible name through `ariaLabel`.
- Disabled items use the native button `disabled` attribute, preventing activation.
- Selector-wide disabled state is additionally exposed as `aria-disabled` on the root container.
- The visual disabled state is communicated through reduced opacity on the root container.

Consumers should provide a meaningful `ariaLabel` whenever `label` is omitted. Item identifiers should be stable and unique so selection state and callback values remain unambiguous.

## State and Data Contracts

The component has no internal selection state, asynchronous behavior, data fetching, persistence, or side effects. Its state boundary is intentionally small:

```mermaid
flowchart LR
    State["Parent selection state"] --> Value["value"]
    Items["Parent tab definitions"] --> ItemList["items"]
    Value --> Selector["TabSelector"]
    ItemList --> Selector
    Selector --> Callback["onValueChange"]
    Callback --> State
```

This design lets callers connect the selector to different state sources without changing the component:

- Local React state for an in-page mode switch.
- Search parameters for shareable or browser-history-aware selection.
- A page-level store for coordinated panels.
- A route or navigation adapter when tabs correspond to distinct views.

The selector does not define URL synchronization itself. A parent that needs URL-backed tabs should own that synchronization and pass the resulting value and callback into `TabSelector`.

## Integration Guidance

A typical integration supplies stable item identifiers and updates the controlled value from the callback:

```tsx
const [selectedTab, setSelectedTab] = useState('overview');

const items = [
  { id: 'overview', label: 'Overview' },
  { id: 'activity', label: 'Activity', badge: <span>3</span> },
];

return (
  <TabSelector
    value={selectedTab}
    onValueChange={setSelectedTab}
    items={items}
    label="Customer view"
  />
);
```

Recommended integration practices:

- Keep every `id` unique within one selector.
- Keep the controlled `value` synchronized with the item list.
- Use `ariaLabel` for icon-only items.
- Use `scrollable` when labels or item counts are data-driven and may exceed the available width.
- Use `compact` for dense, icon-oriented controls rather than long textual navigation.
- Use selector-wide `disabled` when the entire interaction is unavailable; use item-level `disabled` for selective restrictions.
- Supply badges as already-accessible content when they convey information beyond decoration.
- Avoid placing interactive controls inside `icon` or `badge` unless the nested interaction is deliberately designed and tested.

## Edge Cases and Failure Modes

### Missing Active Item

If `value` does not match any item `id`, no segment receives active styling. The component still renders all items and continues to emit clicked identifiers. The parent should normally ensure that the selected value exists in the current item set.

### Duplicate Item Identifiers

Duplicate identifiers make active-state comparison ambiguous and cause multiple segments to appear active when their identifiers match `value`. They also make callback values indistinguishable. Item identifiers must therefore be unique.

### Disabled Selection

When `disabled` is true, every button is disabled regardless of its item-level setting. The root also receives reduced opacity and `aria-disabled`. When only an item is disabled, other items remain interactive.

### Icon-Only Items Without an Accessible Name

If an item has no `label`, the component passes `aria-label={item.ariaLabel}`. Callers should always provide `ariaLabel` for icon-only items; otherwise the button may not have a useful accessible name.

### Long Labels

The default layout gives each tab an equal share of the row and may constrain long labels. Use `scrollable` for labels that should retain intrinsic width. The component does not truncate or replace label content itself.

## Testing Considerations

Tests and reviews for integrations should verify:

- The item matching `value` has `aria-pressed={true}` and active data attributes.
- Clicking an enabled item calls `onValueChange` with the item's `id`.
- A selector-wide disabled state prevents all callbacks.
- An item-level disabled state prevents only that item's callback.
- Icon-only items expose `ariaLabel` as their accessible name.
- Badges and icons render in the expected order around the label.
- Compact and scrollable modes apply the intended sizing and overflow behavior.
- Rendering inside an Actions Menu header produces the flush frame.
- A parent re-render is required for the active segment to change after the callback.

## Dependencies and System Role

Ui Tab Selector is a leaf-level shared UI module. It depends on the OpenFrame frontend core design primitives for class composition, labels, buttons, and Actions Menu context. It does not directly depend on GraphQL, NATS, authentication, routing, or API clients.

At runtime, applications use the component through the repository's pinned frontend-core dependency. The component therefore provides a consistent interaction and styling contract across higher-level modules such as page navigation, settings views, data views, and other feature-specific selectors without duplicating segmented-control logic.

## Maintenance Notes

When changing this module, preserve the following contracts unless the change is intentional and coordinated with consumers:

- `value` remains controlled by the parent.
- `onValueChange` receives the selected item's string identifier.
- `aria-pressed` remains the selected-state signal.
- `TabSelectorItem.id` remains unique within a selector.
- Icon-only items continue to support an accessible name.
- Scrollable mode continues to use intrinsic widths rather than `flex-1`.
- Actions Menu header context continues to control flush framing.
- Responsive dimensions remain aligned with the shared design-system spacing and content breakpoints.
