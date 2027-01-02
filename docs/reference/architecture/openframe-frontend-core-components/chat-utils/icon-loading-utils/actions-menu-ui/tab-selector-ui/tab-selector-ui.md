# Tab Selector Ui

The Tab Selector Ui module provides a reusable, accessible segmented tab control for React interfaces. It renders a labeled or unlabeled row of selectable segments, supports primary and secondary visual treatments, and can switch between equal-width and horizontally scrollable layouts.

The implementation is supplied by the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [tab-selector.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tab-selector.tsx).

## Module Scope

Tab Selector Ui is a presentational and interaction component. It does not own the selected-tab state, persist a selection, update a URL, or fetch tab content. The parent supplies the current tab identifier and receives changes through a callback.

Its responsibilities are to:

- Render the optional field label and tab strip.
- Mark the supplied tab as active.
- Forward enabled tab clicks through `onValueChange`.
- Apply item-level and selector-level disabled behavior.
- Provide icon, text, and badge slots for each tab.
- Adapt sizing and width behavior for compact, default, and scrollable layouts.
- Adjust its frame when rendered inside an Actions Menu header context.

## Architecture Overview

The component sits at the boundary between application state and the shared OpenFrame UI primitives. The parent owns the selection, while Tab Selector Ui maps that state to segment buttons.

```mermaid
flowchart LR
    ParentState["Parent Selection State"] -->|"value"| TabSelector["Tab Selector Ui"]
    ParentState -->|"items and options"| TabSelector
    TabSelector -->|"onValueChange"| ParentState
    TabSelector --> Button["Button Primitive"]
    TabSelector --> Label["Label Primitive"]
    TabSelector --> ClassNames["Class Name Utility"]
    TabSelector --> HeaderContext["Actions Menu Header Context"]
```

The implementation belongs to `openframe-oss-lib`, while this frontend repository runs it through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The component therefore inherits the shared library's Button, Label, styling-token, and context behavior rather than defining a local button system.

## Component API

### Tab Selector Props

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | Required | Identifier of the currently selected item. |
| `onValueChange` | `(value: string) => void` | Required | Called with the clicked item's identifier. |
| `items` | `TabSelectorItem[]` | Required | Ordered collection of segments to render. |
| `variant` | `'primary' \| 'secondary'` | `'primary'` | Controls the active segment tone. Primary uses the accent tone; secondary uses the raised surface treatment. |
| `size` | `'default' \| 'compact'` | `'default'` | Selects the regular full-width strip or compact icon-oriented sizing. |
| `label` | `string` | Not set | Optional label rendered above the tab strip. |
| `disabled` | `boolean` | Not set | Disables every segment and applies reduced opacity to the complete control. |
| `scrollable` | `boolean` | `false` | Uses intrinsic segment widths and horizontal scrolling instead of equal-width segments. |
| `className` | `string` | Not set | Additional classes applied to the root container. |

### Tab Selector Item

Each item has the following shape:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique identifier used for comparison with `value` and returned from the change callback. |
| `label` | `string` | No | Visible text. Omit it for an icon-only segment. |
| `ariaLabel` | `string` | No | Accessible name for an icon-only segment. It is applied only when `label` is omitted. |
| `icon` | `React.ReactNode` | No | Content rendered before the label. |
| `disabled` | `boolean` | No | Disables this item unless the parent selector is already disabled. |
| `badge` | `React.ReactNode` | No | Content rendered after the label, such as a count or status marker. |

For icon-only items, callers should provide `ariaLabel`. Text-bearing items use their visible label as their accessible name through the underlying button semantics.

## Rendering Structure

The rendered hierarchy has three practical layers:

1. The root flex column, which optionally applies reduced opacity and exposes `aria-disabled` when the whole selector is disabled.
2. The optional Label primitive, rendered above the strip with the large label variant.
3. The strip container, which holds one Button primitive per item.

```mermaid
flowchart TD
    Root["Root Flex Column"] -->|"optional"| FieldLabel["Large Label"]
    Root --> Strip["Segment Strip"]
    Strip --> SegmentOne["Segment Button"]
    Strip --> SegmentTwo["Segment Button"]
    Strip --> SegmentMore["Additional Segment Buttons"]
    SegmentOne -->|"optional"| Icon["Icon Slot"]
    SegmentOne -->|"optional"| Text["Label Text"]
    SegmentOne -->|"optional"| Badge["Badge Slot"]
```

The implementation maps `items` directly, preserving caller order. React uses each item's `id` as the segment key, so item identifiers should remain unique and stable across renders.

## Selection And Interaction Flow

Selection is controlled rather than internal. A click does not mutate local state. It invokes the callback, and the parent is expected to provide the new `value` on a subsequent render.

```mermaid
sequenceDiagram
    participant Parent as Parent State
    participant Selector as Tab Selector Ui
    participant Segment as Segment Button
    Parent->>Selector: Render value and items
    Selector->>Segment: Set active state from value equals item id
    Segment->>Selector: User clicks enabled segment
    Selector->>Parent: Call onValueChange with item id
    Parent->>Selector: Re-render with updated value
    Selector->>Segment: Mark the new segment active
```

The active state is represented in two ways on the underlying Button primitive:

- `aria-pressed` is `true` for the selected segment and `false` for other segments.
- `data-state="active"` is present only on the selected segment.

For the primary variant, the active segment also receives `data-tone="accent"`. The Button primitive interprets these attributes with its segment styling.

## Layout Modes

### Default Layout

The default layout creates a full-width strip with equal-width segments. Each enabled segment receives `flex-1`, making the available row width the primary sizing constraint. The regular strip is 44 pixels tall and increases to 48 pixels at the `content-md` breakpoint.

### Compact Layout

Compact mode is intended for dense controls and icon-oriented tab sets. The strip is content-width rather than full-width, and each segment is fixed at 32 pixels wide, increasing to 36 pixels at `content-md`. Icon containers are 16 pixels, increasing to 20 pixels at `content-md`.

Compact mode does not force an icon-only API: labels and badges can still be supplied, but the fixed segment width makes short or icon-first content the most suitable use case.

### Scrollable Layout

Scrollable mode is intended for dynamic or unbounded tab collections whose labels may not fit in one row. The strip uses horizontal overflow, and segments use intrinsic widths with `flex-none`, `shrink-0`, and `basis-auto`. This is important because `flex-1` with a zero basis would distribute space rather than allow the row to exceed the container.

Scrollable mode changes the width behavior of the default layout. Compact mode remains content-width and fixed-segment even when `scrollable` is supplied.

```mermaid
flowchart TD
    Options["Selector Options"] --> CompactCheck{{"Compact size?"}}
    CompactCheck -->|"Yes"| CompactLayout["Fixed compact segments"]
    CompactCheck -->|"No"| ScrollCheck{{"Scrollable?"}}
    ScrollCheck -->|"Yes"| ScrollLayout["Intrinsic segments with horizontal overflow"]
    ScrollCheck -->|"No"| EqualLayout["Equal-width segments"]
```

## Variant And Disabled Behavior

### Visual Variants

The `variant` prop is forwarded through segment data attributes rather than by replacing the Button primitive. Primary mode adds the accent tone marker to the selected segment. Secondary mode omits that marker, allowing the shared segment Button styles to use the secondary raised-surface treatment.

### Disabled State

There are two levels of disabled behavior:

- Selector-level `disabled` disables every item, adds `opacity-50` to the root, and exposes `aria-disabled` on the root.
- Item-level `disabled` disables only that item's Button.

The selector-level flag takes precedence when computing each item's disabled state. Disabled items do not invoke `onValueChange` because the underlying Button receives the native `disabled` property.

The component does not automatically change `value` when the selected item becomes disabled or disappears. The parent remains responsible for keeping the controlled value valid.

## Actions Menu Header Adaptation

Tab Selector Ui reads `useIsInActionsMenuHeader()` to detect whether it is being rendered inside an Actions Menu header. When the context is active, the strip enters a flush mode:

- The strip has a fixed 40-pixel height.
- The outer border and row rounding are removed.
- The surrounding menu row supplies the frame.
- Internal padding, segment gaps, and segment radii remain available through the normal styles.
- The strip spans the available row width.

This context-sensitive behavior lets a caller reuse the same component in a page title bar and an Actions Menu header without adding call-site-specific styling.

```mermaid
stateDiagram-v2
    [*] --> PageContext
    PageContext --> StandardFrame: "not in Actions Menu header"
    PageContext --> FlushFrame: "Actions Menu header context detected"
    StandardFrame --> PageContext: "context changes"
    FlushFrame --> PageContext: "context changes"
```

## Accessibility Considerations

Tab Selector Ui delegates interaction to Button primitives and adds state metadata suitable for a pressed-segment control.

- Use a visible `label` when the selector needs a field-level caption.
- Supply `ariaLabel` for every icon-only item.
- Keep `id` values unique so active-state comparison is deterministic.
- Use `disabled` on an item when only one choice is unavailable.
- Use selector-level `disabled` when the entire control is unavailable.
- Treat `aria-pressed` as the selected-state signal exposed by each segment.
- Keep the parent-controlled `value` synchronized with the visible content so the active styling and application state do not diverge.

The implementation does not add tablist or tabpanel roles, keyboard roving focus, URL synchronization, or panel mounting. If an application needs those behaviors, it should compose this selector with its navigation and content-management layer.

## Styling And Dependencies

The component uses the following shared library facilities:

| Dependency | Role |
| --- | --- |
| `cn` | Combines base, state-dependent, layout, and caller-provided classes. |
| `useIsInActionsMenuHeader` | Supplies the surrounding Actions Menu header context. |
| `Button` | Provides segment interaction, disabled behavior, focus treatment, and data-attribute styling. |
| `Label` | Renders the optional large label above the strip. |
| OpenFrame spacing and breakpoint tokens | Control gaps, padding, heights, and responsive sizing. |

The module uses CSS utility classes and OpenFrame design tokens instead of inline styles. The caller can add classes to the root through `className`, but should avoid overriding segment sizing unless it also preserves the intended compact, equal-width, or scrollable behavior.

## Data And Control Flow Summary

```mermaid
flowchart LR
    Items["Tab Item Definitions"] --> Map["Map Items"]
    Value["Controlled Value"] --> Compare["Compare Item Id"]
    Map --> Compare
    Compare --> State["Active and Disabled Attributes"]
    Options["Variant Size and Scroll Options"] --> Classes["Derived Layout Classes"]
    State --> Render["Button Segments"]
    Classes --> Render
    Render --> Click["Enabled Click"]
    Click --> Callback["onValueChange(item id)"]
    Callback --> Owner["Parent Updates Value"]
    Owner --> Value
```

## Usage Pattern

The following example demonstrates controlled usage with text, an icon-only option, a badge, and an item-level disabled state. The example is intentionally framework-local: the parent decides what content to render after selection changes.

```tsx
import { useState } from 'react';
import { TabSelector } from '@flamingo-stack/openframe-frontend-core';

export function ExampleView() {
  const [selected, setSelected] = useState('overview');

  return (
    <TabSelector
      label="View"
      value={selected}
      onValueChange={setSelected}
      items={[
        { id: 'overview', label: 'Overview' },
        { id: 'alerts', label: 'Alerts', badge: 3 },
        { id: 'settings', ariaLabel: 'Settings', disabled: true },
      ]}
      variant="primary"
    />
  );
}
```

For long, data-derived labels, add `scrollable`. For a compact icon strip, use `size="compact"` and provide an accessible name for every item that omits `label`.

## Operational Guidance

- Prefer stable item identifiers rather than display labels as `id` values.
- Keep the selected identifier in the parent so tab content, navigation, and the selector stay synchronized.
- Use `scrollable` when the number or width of tabs is not bounded by the design.
- Do not rely on the component to validate duplicate identifiers or recover an invalid controlled value.
- Treat badges as presentation content; if a badge conveys important meaning, include that meaning in an accessible label or surrounding context.
- Use the shared Button and Label primitives through the component rather than recreating segment styling at call sites.

## Boundary Of Responsibility

Tab Selector Ui is a reusable selection surface, not a complete tab system. It intentionally leaves the following concerns to the consuming application:

- Which panel or route corresponds to an item.
- Whether selection is persisted in a URL or browser storage.
- Whether hidden panel content remains mounted.
- How keyboard navigation across the broader page is implemented.
- Whether a disabled or removed selected item should be replaced.
- Loading, error, and empty states for the content associated with a tab.

This separation keeps the component suitable for page-level selectors, dense toolbar controls, and Actions Menu headers while allowing each application to choose its own state and navigation model.
