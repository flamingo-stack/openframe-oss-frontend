# Features View Toggle

The Features View Toggle module provides a controlled, two-option interface for switching a feature list between grid and table presentations. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is available to this repository's web application through the library artifact.

The module contains one public component, `ViewToggle`. It owns the visual toggle-group behavior and validates emitted values, while the consuming page owns the selected view state and decides which presentation to render.

## Purpose And Scope

Features View Toggle standardizes view selection for feature-oriented screens that offer both a card-like grid and a tabular layout. Its responsibilities are deliberately narrow:

- Render exactly two view choices: `grid` and `table`.
- Display the active choice using ODS design tokens.
- Notify the parent when the user selects a different choice.
- Ignore invalid values and repeated clicks that would clear a single-selection toggle.
- Provide disabled, sizing, styling, and accessibility-label options.

It does not render either the grid or table content, persist the preference, update the URL, or fetch data. Those concerns remain with the consuming feature page.

## Module Architecture

`ViewToggle` is a presentation and interaction boundary around the shared UI toggle-group primitives. The component imports its class-name combiner, the generated grid and table icons, and the shared `ToggleGroup` and `ToggleGroupItem` controls from the frontend core library.

```mermaid
flowchart TD
    Consumer["Feature Page"] -->|"value and onValueChange"| ViewToggle["ViewToggle"]
    ViewToggle -->|"single-selection interaction"| ToggleGroup["ToggleGroup"]
    ToggleGroup --> GridItem["Grid Toggle Item"]
    ToggleGroup --> TableItem["Table Toggle Item"]
    GridItem --> GridIcon["Grid View Icon"]
    TableItem --> TableIcon["Table View Icon"]
    ViewToggle --> ClassNames["cn Class Combiner"]
    ViewToggle --> OdsTokens["ODS Design Tokens"]
    Consumer -->|"renders selected presentation"| Content["Grid Or Table Content"]
```

### Component Source

The implementation is supplied by the OpenFrame OSS Library rather than defined in this application repository:

- [View Toggle source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/view-toggle.tsx)
- Package: `@flamingo-stack/openframe-frontend-core`
- Source module: `src/components/features/view-toggle.tsx`
- Runtime consumer noted by the source metadata: this repository's `apps/web`

## Public API

### `ViewToggle`

`ViewToggle` is a controlled component. The parent must provide the current `value` and an `onValueChange` callback.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `ViewMode` | Required | The selected presentation, either `grid` or `table`. |
| `onValueChange` | `(value: ViewMode) => void` | Required | Called after a valid, different view is selected. |
| `disabled` | `boolean` | `false` | Disables the group and both options. |
| `className` | `string` | Not set | Adds classes to the outer toggle group. |
| `size` | `'default' \| 'sm' \| 'lg'` | `'default'` | Controls the shared toggle-item size. |
| `aria-label` | `string` | `Switch between grid and table view` | Supplies the accessible name for the group. |

The component also exports the `ViewMode` and `ViewToggleProps` types.

### `ViewMode`

`ViewMode` is the union of the two supported values:

```typescript
type ViewMode = 'grid' | 'table'
```

No other mode is accepted by the public callback or the component's internal validation.

## State Ownership And Data Flow

The selected mode is held by the consumer. `ViewToggle` receives that mode as `value`, uses it to determine active styling and icon color, and emits a new mode only when the selection changes.

```mermaid
sequenceDiagram
    participant Page as Feature Page
    participant Toggle as ViewToggle
    participant Group as ToggleGroup
    participant Content as Feature Content
    Page->>Toggle: Render with current value
    Toggle->>Group: Configure single selection
    Page->>Content: Render current presentation
    Page->>Group: User activates another option
    Group-->>Toggle: Emit grid or table string
    Toggle->>Toggle: Validate mode and compare with value
    Toggle-->>Page: Call onValueChange(new mode)
    Page->>Page: Update controlled state
    Page->>Toggle: Re-render with new value
    Page->>Content: Render selected presentation
```

### Selection Rules

The underlying single-selection group can emit an empty string when the currently active option is clicked again. `ViewToggle` intentionally does not pass that empty value to the consumer:

1. The emitted value must be one of the `ViewMode` values.
2. The emitted value must differ from the current `value`.
3. Only when both conditions are true does the component call `onValueChange`.

This preserves the component's two-state contract and prevents the parent from receiving an unsupported empty mode.

## Rendering And Interaction

The component renders an outer `ToggleGroup` with `type="single"` and two `ToggleGroupItem` children:

- The `grid` item contains `GridViewIcon` and is labeled `Grid view`.
- The `table` item contains `TableViewIcon` and is labeled `Table view`.

The group has a rounded card surface, border, and padding. Each item has rounded spacing and a short transition. The selected item uses the ODS accent background and on-accent text. An unselected item uses secondary text and hover colors.

```mermaid
flowchart LR
    Start["User focuses toggle"] --> Choice{"Different option?"}
    Choice -->|"Yes"| Valid{"Value is grid or table?"}
    Choice -->|"No, active option"| Ignore["Ignore empty deselection"]
    Valid -->|"Yes"| Notify["Call onValueChange"]
    Valid -->|"No"| IgnoreInvalid["Ignore invalid value"]
    Notify --> Parent["Parent updates state"]
    Parent --> Render["Toggle re-renders active styling"]
```

## Styling And Visual States

The outer group combines a default class list with the optional `className` prop through `cn`. The default surface uses:

- `border-ods-border` for the boundary.
- `bg-ods-card` for the control surface.
- Rounded corners and compact padding.

Each option uses the following state model:

| State | Item styling | Icon color |
| --- | --- | --- |
| Active grid or table | ODS accent background and on-accent text | ODS black system grey token in the active branch |
| Inactive and enabled | Secondary text with hover background and primary text | ODS grey system token |
| Disabled | Not-allowed cursor and reduced opacity | ODS grey system token |

Both icons are rendered at `h-5 w-5`. The `size` prop is forwarded to each shared toggle item, while the component's own padding and icon dimensions remain consistent.

## Accessibility Behavior

Accessibility is provided at both the group and option levels:

- The outer group receives an accessible name through `aria-label`.
- The default group label explains the overall action: `Switch between grid and table view`.
- Each option has a specific label: `Grid view` or `Table view`.
- The shared toggle-group primitive supplies the single-selection interaction and keyboard behavior.
- The `disabled` prop is applied to the group and each item, preventing interaction and communicating the disabled state to the underlying controls.

Consumers should keep the default label when the surrounding context is clear, or provide a more specific `aria-label` when multiple view controls appear on the same page.

## Integration Example

A consumer typically stores the mode locally and renders the corresponding content outside the toggle component:

```tsx
import { useState } from 'react'
import { ViewToggle, type ViewMode } from '@flamingo-stack/openframe-frontend-core'

export function FeatureResults() {
  const [viewMode, setViewMode] = useState<ViewMode>('table')

  return (
    <section>
      <ViewToggle
        value={viewMode}
        onValueChange={setViewMode}
        aria-label="Choose feature results view"
      />

      {viewMode === 'grid' ? <FeatureGrid /> : <FeatureTable />}
    </section>
  )
}
```

The example assumes that `FeatureGrid` and `FeatureTable` are supplied by the consuming page. They are not part of the Features View Toggle module.

## Disabled And Sizing Variants

Use `disabled` when changing the presentation is temporarily unavailable, such as while the parent is loading or while a transition must be completed. Use `size` when the control needs to fit a compact or prominent toolbar.

```tsx
<ViewToggle
  value="grid"
  onValueChange={setViewMode}
  disabled={isLoading}
  size="sm"
  className="w-fit"
/>
```

The callback remains controlled by the parent. Disabling the component does not change the selected mode; it only prevents new user selections.

## Dependencies And Boundaries

The module depends on the following shared-library pieces:

| Dependency | Role |
| --- | --- |
| `cn` from `utils/cn` | Merges the default and caller-provided CSS classes. |
| `GridViewIcon` | Visual representation of the grid option. |
| `TableViewIcon` | Visual representation of the table option. |
| `ToggleGroup` | Provides the single-selection group behavior. |
| `ToggleGroupItem` | Provides each selectable view button. |
| ODS design tokens | Supplies consistent surface, border, text, hover, accent, and icon colors. |

The module has no direct data, network, persistence, routing, feature-flag, or analytics dependency in the supplied implementation. Any such behavior must be added by the consuming page or a separate integration layer.

## Process Invariants

Maintainers should preserve these invariants when modifying the component:

- Keep `VIEW_MODES` and `ViewMode` aligned.
- Do not forward an empty string from the toggle group to `onValueChange`.
- Keep the component controlled; do not introduce an internal source of truth that can diverge from `value`.
- Apply disabled behavior to the group and its items.
- Preserve accessible labels for the group and both options.
- Keep icon state synchronized with the selected `value`.
- Use shared ODS tokens rather than page-specific colors for the default visual states.

## Testing Considerations

Tests or manual verification for consumers should cover:

1. `table` is rendered as active when supplied as the initial value.
2. Selecting `grid` calls `onValueChange('grid')` exactly once.
3. Selecting the already active option does not emit an empty value or invoke the callback.
4. An externally changed `value` updates active styling and icon colors.
5. The disabled state prevents both options from being selected.
6. Custom `className`, `size`, and `aria-label` values reach the expected rendered control.
7. Keyboard navigation remains available through the shared toggle-group primitive.

## Summary

Features View Toggle is a small, reusable control that separates presentation selection from presentation rendering. Its public contract is a controlled `grid` or `table` value, and its implementation adds validation around the shared single-selection toggle behavior. The result is a consistent, accessible view switcher that can be embedded in feature pages without coupling the control to data loading, layout rendering, or persistence.
