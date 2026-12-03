# Filter Chip

The Filter Chip module provides the shared `FilterChip` React component used to display an active, inactive, categorical, informational, or removable filter in a compact pill-shaped control. It is implemented in the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The component centralizes filter-chip presentation, interaction behavior, accessibility metadata, responsive sizing, and removal controls so filter surfaces can use a consistent visual language without duplicating these details.

## Module Source And Ownership

- **Component:** `FilterChip`
- **Upstream package:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/filter-chip.tsx)
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Local responsibility:** Application surfaces provide filter data and callbacks; the library component owns rendering and interaction semantics.

## Purpose And Responsibilities

`FilterChip` is a presentational and interaction component for a single filter value. Its responsibilities are to:

1. Render a compact, rounded filter control with a label.
2. Apply a semantic visual variant such as selected, category, subcategory, tag, or informational.
3. Support small and medium sizes while preserving usable touch targets on mobile layouts.
4. Invoke a consumer callback when the chip is clicked.
5. Optionally render an `X` removal control and invoke a separate removal callback.
6. Prevent chip-level activation when the removal control is used.
7. Communicate button-like state through `role`, `tabIndex`, `aria-pressed`, and `aria-disabled` attributes.
8. Truncate long labels while retaining the complete value in a native title tooltip.

The component does not fetch data, mutate URL state, own a filter collection, or apply filtering logic. Those concerns belong to the surrounding filter surface or to higher-level filtering utilities.

## Architecture Overview

The module is a small leaf component with two internal styling layers and two independent interaction paths. It depends on the shared class-name utility, the shared button primitive, and the Lucide `X` icon.

```mermaid
flowchart TD
    Consumer["Filter Surface"] --> FilterChip["FilterChip Component"]
    FilterChip --> ClassNames["cn Class Name Utility"]
    FilterChip --> Button["Button Primitive"]
    FilterChip --> Icon["Lucide X Icon"]
    FilterChip --> Callbacks["Consumer Callbacks"]
    FilterChip --> FilterState["External Filter State"]
```

### Dependency Roles

| Dependency | Role | How It Is Used |
|---|---|---|
| `cn` | Styling composition | Combines base, variant, state, and caller-provided classes. |
| `Button` | Removal affordance | Renders the inline transparent button used for removal. |
| Lucide `X` | Removal icon | Visually identifies the remove action. |
| Consumer callbacks | State integration | Receive click and remove events without being owned by the chip. |

The component is intentionally independent of data-loading, query-string synchronization, pagination, and filter aggregation. This makes it reusable in list headers, sidebars, search controls, and other filter presentations.

## Component Structure

The rendered tree has a root `div`, a label span, and an optional nested removal button.

```mermaid
flowchart LR
    Root["Root Chip Container"] --> Label["Truncated Label"]
    Root --> Removal["Optional Transparent Remove Button"]
    Removal --> XIcon["X Icon"]
```

### Root Chip Container

The root container receives:

- Composed classes from the base style, selected variant style, and optional `className`.
- Click handling when the chip is enabled.
- `role="button"` when `onClick` is supplied.
- A keyboard-focus target through `tabIndex` when clickable and enabled.
- `aria-pressed="true"` only when the chip is clickable and uses the `selected` variant.
- `aria-disabled` reflecting the `disabled` prop.

The root is a `div`, not a native button. Consequently, consumers should treat `onClick` as the primary interaction contract and should evaluate keyboard behavior when using the component in contexts that require full keyboard activation semantics. The implementation provides focusability and button semantics, but it does not define an explicit `onKeyDown` handler.

### Label

The label is rendered as a span with:

- Text truncation.
- Centered text.
- A responsive maximum width based on the selected size.
- A `title` attribute containing the complete label.

For `sm`, the maximum width is `100px` by default and `120px` at the medium breakpoint. For `md`, it is `120px` by default and `140px` at the medium breakpoint.

### Removal Button

The removal button is rendered only when both `removable` and `onRemove` are truthy. It uses the shared transparent button primitive with an inline icon size and contains the Lucide `X` icon.

Its accessible name is generated as `Remove {label} filter`, allowing assistive technology users to distinguish removal controls when several chips are visible. The nested handler stops propagation so removing a chip does not also invoke the root chip's `onClick` callback.

## Public Input Contract

The implementation accepts the following inputs. The props interface is defined alongside the component in the upstream source.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `id` | `string` | Required | Identifies the filter at the input boundary. The current rendering implementation does not attach it to a DOM attribute. |
| `label` | `string` | Required | Text displayed by the chip and used in the removal control's accessible name. |
| `variant` | `'selected' \| 'unselected' \| 'category' \| 'subcategory' \| 'tag' \| 'info'` | `'unselected'` | Selects the semantic visual treatment. |
| `size` | `'sm' \| 'md'` | `'md'` | Selects compact or standard vertical padding and label width. |
| `removable` | `boolean` | `false` | Requests a removal affordance. The affordance appears only when `onRemove` is also supplied. |
| `onRemove` | `() => void` | Not set | Called after a removal attempt when the chip is enabled. |
| `onClick` | `() => void` | Not set | Called when an enabled chip is clicked. |
| `disabled` | `boolean` | `false` | Suppresses click and removal callbacks and applies disabled styling. |
| `className` | `string` | Not set | Adds caller-provided classes to the root container. |

### About The `id` Prop

The `id` prop is part of the component input contract, but the current implementation destructures only the presentation and interaction props. It is not forwarded to the root element. Consumers that require a DOM identifier should verify the upstream implementation before relying on `id` for labels, testing selectors, or fragment navigation.

## Visual Variants

The component supports six variants grouped into legacy compatibility variants and more specific subtle selected variants.

| Variant | Visual Intent | Interaction Notes |
|---|---|---|
| `selected` | A selected filter with the strongest accent border. | Clickable when `onClick` is supplied; exposes `aria-pressed="true"` in that case. |
| `unselected` | A neutral or inactive filter. | Clickable when `onClick` is supplied. |
| `category` | A selected category with a light accent border. | Uses the same surface and primary text treatment as the other subtle selected variants. |
| `subcategory` | A selected subcategory with a medium accent border. | Provides more visual emphasis than `category`. |
| `tag` | A selected tag with the lightest accent border. | Provides the least prominent accent treatment among the subtle selected variants. |
| `info` | Non-actionable contextual information. | Uses a neutral border and disables hover scale and shadow effects through its variant classes. |

The variants use OpenFrame design tokens for surfaces, text, borders, accents, and focus rings. The component does not calculate colors at runtime; the design system supplies the token values.

## Size And Responsive Behavior

The `sm` and `md` sizes both use small text and responsive utility classes. Their main differences are vertical padding and label width:

- `sm` uses `py-1` and a narrower label limit.
- `md` uses `py-2` and a wider label limit.
- Both sizes retain equivalent horizontal padding across breakpoints.
- A removable chip adds a small gap between the label and the removal button.

The base styles include `shrink-0`, which prevents a chip from collapsing below its intrinsic layout width when it is placed in a flex row. Long labels are truncated rather than allowed to force uncontrolled expansion.

## Interaction And Event Flow

There are two independent event paths: activating the chip and removing the filter.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Chip as "FilterChip"
    participant Remove as "Remove Button"
    participant Consumer as "Consumer State"
    User->>Chip: "Click chip body"
    Chip->>Chip: "Prevent default and stop propagation"
    Chip->>Consumer: "Invoke onClick"
    User->>Remove: "Click X"
    Remove->>Remove: "Prevent default and stop propagation"
    Remove->>Chip: "Check disabled state"
    Remove->>Consumer: "Invoke onRemove when enabled"
```

### Chip Activation

When `disabled` is false and the root is clicked, the component:

1. Calls `preventDefault()`.
2. Calls `stopPropagation()`.
3. Invokes `onClick` if it exists.

When `disabled` is true, no root click handler is attached. The visual state also removes the pointer cursor and hover transform and shadow effects.

### Filter Removal

When the removal button is present and clicked, the component:

1. Prevents the browser default action.
2. Stops the event from reaching the root container.
3. Checks `disabled` again.
4. Invokes `onRemove` only when the chip remains enabled.

The double protection—omitting the root handler for disabled chips and checking `disabled` inside the removal handler—helps avoid callbacks during disabled transitions.

## Accessibility Behavior

The component includes several accessibility-oriented behaviors:

- Clickable chips receive `role="button"`.
- Enabled clickable chips receive `tabIndex={0}`.
- Disabled chips expose `aria-disabled` and are removed from the removal button's tab order with `tabIndex={-1}`.
- Selected clickable chips expose `aria-pressed="true"`.
- Removal controls receive a label that includes the filter label.
- Full labels remain available through the label's `title` attribute.
- The nested remove control uses `type="button"`, preventing accidental form submission.

Consumers should provide a meaningful `label`, avoid relying on color alone to communicate filter state, and test keyboard activation in the surrounding UI. The component does not itself implement keyboard event translation from Enter or Space to `onClick`.

## State And Data Flow Boundaries

`FilterChip` is controlled by its caller. It does not store selected state internally and does not modify the source filter collection.

```mermaid
flowchart TD
    Source["Filter Data Source"] --> Parent["Parent Filter Controller"]
    Parent --> Props["Chip Props"]
    Props --> Chip["FilterChip"]
    Chip --> Event["Click or Remove Event"]
    Event --> Parent
    Parent --> Source
```

A typical parent owns the selected-filter state, maps each filter record to a chip, and updates that state in `onClick` or `onRemove`. This keeps the chip deterministic: a changed `variant`, `disabled` value, or label is reflected on the next render.

## Usage Pattern

The following example shows the intended controlled usage pattern. It uses the upstream package component and keeps collection state in the parent.

```tsx
import { FilterChip } from '@flamingo-stack/openframe-frontend-core';

function ActiveFilters() {
  const filters = [
    { id: 'status-open', label: 'Open', variant: 'selected' as const },
    { id: 'category-network', label: 'Network', variant: 'category' as const },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {filters.map(filter => (
        <FilterChip
          key={filter.id}
          id={filter.id}
          label={filter.label}
          variant={filter.variant}
          removable
          onRemove={() => removeFilter(filter.id)}
          onClick={() => toggleFilter(filter.id)}
        />
      ))}
    </div>
  );
}
```

The example demonstrates an important distinction: React's `key` controls list reconciliation, while the component's `id` is an input-level identity value. The current implementation does not render that `id` as a DOM attribute.

## Rendering And Styling Process

```mermaid
flowchart TD
    Inputs["Props"] --> Base["Compose Base Classes"]
    Inputs --> Variant["Select Variant Classes"]
    Inputs --> Size["Select Size Classes"]
    Inputs --> Disabled["Apply Disabled Classes"]
    Base --> Merge["Merge With cn"]
    Variant --> Merge
    Size --> Merge
    Disabled --> Merge
    Merge --> Root["Render Chip Root"]
    Root --> Label["Render Truncated Label"]
    Root --> Optional["Conditionally Render Remove Button"]
```

The styling process is declarative. There is no runtime measurement, data request, or effect. Every render derives the class list and child structure from the current props.

## Integration Guidance

Use `FilterChip` when a filter value should be visible as a compact, independently removable or selectable item. Keep the following responsibilities outside the component:

- Fetching filter options.
- Translating filters to API variables or URL parameters.
- Combining multiple filter categories.
- Resetting all filters.
- Coordinating pagination or data refreshes.
- Persisting filter state.
- Deciding whether a filter is semantically selected.

When a screen has several filter categories, use the variant to communicate hierarchy rather than adding bespoke per-screen colors. Use `category`, `subcategory`, and `tag` for progressively more specific selected values, and reserve `info` for values that are informative but not actionable.

## Edge Cases And Limitations

### Removable Without A Callback

Setting `removable` without `onRemove` does not render an `X` button. The component requires both values, preventing a visible control with no action.

### Clickable And Removable

A chip may have both `onClick` and `onRemove`. Clicking the label or surrounding chip invokes `onClick`; clicking the `X` invokes `onRemove` and does not invoke `onClick` because propagation is stopped.

### Disabled Chips

Disabled chips retain their label and optional removal markup but suppress callbacks. They also use reduced opacity, a non-interactive cursor, and disabled hover behavior.

### Informational Chips

The `info` variant visually suppresses hover scaling and shadow, but it does not by itself prevent a callback. Consumers should omit `onClick` when the chip is intended to be non-interactive.

### Long Labels

Long labels are visually truncated at the configured maximum width. The complete label remains available through the `title` attribute and is also used in the removal button's accessible name.

### Keyboard Activation

A clickable chip is focusable and has button semantics, but the implementation does not attach keyboard handlers. If a product surface requires guaranteed Enter and Space activation, the surrounding component or an upstream enhancement must supply that behavior.

## Testing Considerations

Tests for consumers or future changes should cover:

- Default `unselected` and `md` rendering.
- Each supported visual variant.
- Small and medium sizing classes.
- Click callback invocation for enabled chips.
- No click callback for disabled chips.
- Removal callback invocation when `removable` and `onRemove` are supplied.
- No root click when the removal button is activated.
- No removal callback while disabled.
- Accessible role, focusability, pressed state, disabled state, and removal label.
- Long-label truncation and complete `title` content.
- The absence of a removal control when `onRemove` is missing.

## Maintenance Notes

`FilterChip` is maintained in the upstream OpenFrame Frontend Core package rather than in this application repository. Changes to styling tokens, supported variants, accessibility behavior, or callback semantics should therefore be coordinated with the library package and its consumers. Because the application pins a package preview version, verify package publication and compatibility before changing integration code.

The module currently contains one core component and no child modules. Its nearest conceptual integrations are broader filter controls and shared filter-state logic, but those modules own collection-level behavior and should not be duplicated here.
