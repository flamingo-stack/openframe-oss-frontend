# Features Status Filter Component

The Features Status Filter Component is a reusable, client-side filter row supplied by the OpenFrame Frontend Core library. It presents a single-select facet as a labelled group of buttons, optionally shows an item count, supports disabled values, and provides loading states that preserve the row's layout while option data is being read.

The component is consumed by this application through the published `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/status-filter-component.tsx).

## Purpose And Scope

The component standardizes status-like filters across dashboards and other list views. It owns the presentation and interaction contract for the filter row, while the parent owns the selected value and the action taken after a selection changes.

Its responsibilities are to:

- Render a filter icon, configurable row label, and a set of single-select buttons.
- Render the built-in `All` option when the facet supports clearing its selection.
- Highlight the selected value through the button variant.
- Notify the parent when a value is selected.
- Keep gated values visible while making them non-interactive.
- Display an optional aggregate count.
- Render either a complete skeleton row or real option labels with pending-count placeholders.

It does not fetch status options, calculate counts, synchronize state with a URL, or filter records itself. Those concerns remain with the consuming page or feature module.

## Module Position In The System

The module is part of the `features` component family in the external OpenFrame Frontend Core library. The application uses the component as a UI boundary between page-level filter state and the shared design-system primitives used to render controls and loading feedback.

```mermaid
flowchart LR
    Page["Dashboard Or List Page"] --> State["Selected Facet State"]
    State --> Filter["StatusFilterComponent"]
    Filter --> Button["Shared Button"]
    Filter --> Loading["Loading Skeletons"]
    Filter --> Callback["onStatusChange Callback"]
    Callback --> State
    Core["OpenFrame Frontend Core"] --> Filter
```

The implementation is assembled from the following library capabilities:

| Dependency | Role In This Module |
| --- | --- |
| `lucide-react` | Supplies the `Filter` icon used in the row label. |
| Component size tokens | Supplies the small icon size through `ICON_SIZE.sm`. |
| Shared class utility | Supplies `cn` for composing skeleton-row classes. |
| Unified skeleton components | Supplies `InteractiveSkeleton.Button` and `TextLineSkeleton`. |
| Shared `Button` | Provides button variants, sizing, disabled behavior, and focusable control semantics. |
| Loading scope | Allows an enclosing page-level loading context to force the skeleton state. |

## Component Architecture

The public component is deliberately controlled. The parent passes the current selection and receives changes through a callback. The private skeleton component mirrors the same row frame and control sizing so that loading does not replace the layout with an unrelated shape.

```mermaid
flowchart TD
    Props["StatusFilterComponentProps"] --> Gate["Loading Gate"]
    Scope["useLoadingScope()"] --> Gate
    LoadingFlag["loading"] --> Gate
    Gate -->|"Loading"| Skeleton["StatusFilterComponentSkeleton"]
    Gate -->|"Ready"| Row["Filter Row"]
    Row --> Label["Icon And Label"]
    Row --> All["Optional All Button"]
    Row --> Options["Status Option Buttons"]
    Row --> Count["Optional Count"]
    Skeleton --> SkeletonLabel["Matching Label Frame"]
    Skeleton --> SkeletonButtons["Pill Or Label Skeletons"]
    Skeleton --> SkeletonCount["Optional Count Bar"]
```

### Public Components And Types

#### `StatusOption`

`StatusOption` describes one selectable option:

| Property | Type | Meaning |
| --- | --- | --- |
| `value` | `string` | Stable value returned to the parent. |
| `label` | `string` | Text displayed in the option button. |

The component removes any option whose value is `all` from the mapped option list because the `All` control is rendered separately.

#### `StatusFilterComponentProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `selectedStatus` | `string` | Required | Current selected value. The conventional clear-selection value is `all`. |
| `onStatusChange` | `(status: string) => void` | Required | Callback invoked when a selectable button is clicked. |
| `statusOptions` | `StatusOption[]` | Required | Options rendered after the separate `All` option is removed. |
| `showCount` | `boolean` | `false` | Adds the aggregate count suffix. |
| `count` | `number` | `0` | Value rendered before `items` when counts are shown. |
| `className` | `string` | `''` | Additional classes appended to the row frame. |
| `disabledValues` | `string[]` | `[]` | Values that remain visible but cannot be selected. |
| `label` | `string` | `Status` | Text shown beside the filter icon. |
| `showAll` | `boolean` | `true` | Controls whether the built-in `All` button is rendered. |
| `loading` | `boolean` | `false` | Forces the component into its skeleton state. |
| `countsPending` | `boolean` | `false` | Adds count-width placeholders after known option labels in the skeleton. |

#### `StatusFilterComponent`

`StatusFilterComponent` renders the interactive row when ready. It uses an accent button for the selected value and an outline button for other enabled values. The `All` button is selected when `selectedStatus` equals `all`.

The component does not internally update `selectedStatus`. A click only invokes `onStatusChange`, so the parent must update its state for the selected styling to change.

#### `StatusFilterComponentSkeleton`

`StatusFilterComponentSkeleton` is an internal implementation detail. It is not part of the public module contract, but it is important to the module's layout behavior. It uses the same row, label, button, and count classes as the ready state and marks the entire region as hidden and inert while loading.

## Rendering And State Flow

The following flow describes the decision order used on every render.

```mermaid
flowchart TD
    Start["Receive Props"] --> FilterAll["Remove Option With Value all"]
    FilterAll --> ScopeCheck{{"Loading Scope Or loading?"}}
    ScopeCheck -->|"Yes"| KnownOptions{{"Known Option Labels?"}}
    KnownOptions -->|"Yes"| RealLabels["Render Label Buttons And Pending Bars"]
    KnownOptions -->|"No"| PlaceholderPills["Render Skeleton Pills"]
    RealLabels --> SkeletonCount{{"showCount?"}}
    PlaceholderPills --> SkeletonCount
    ScopeCheck -->|"No"| ReadyRow["Render Interactive Row"]
    ReadyRow --> AllCheck{{"showAll?"}}
    AllCheck -->|"Yes"| AllButton["Render All Button"]
    AllCheck -->|"No"| OptionButtons["Render Option Buttons"]
    AllButton --> OptionButtons
    OptionButtons --> CountCheck{{"showCount?"}}
    CountCheck -->|"Yes"| CountValue["Render Count And items"]
    CountCheck -->|"No"| Finish["Finish Row"]
    CountValue --> Finish
    SkeletonCount --> FinishSkeleton["Finish Skeleton Row"]
```

### Selection Behavior

- The `All` button calls `onStatusChange('all')`.
- Each mapped option calls `onStatusChange(option.value)`.
- A button is visually selected when its value matches `selectedStatus`.
- A value in `disabledValues` is still rendered, but its button is disabled.
- Disabled values are not filtered out, which preserves visibility of the complete status vocabulary.
- `showAll={false}` removes the built-in `All` control for facets where every value must remain selected, such as a view toggle.

### Loading Behavior

The component enters its skeleton state when either `useLoadingScope()` is true or the explicit `loading` prop is true. The loading scope therefore provides a page-wide mechanism, while `loading` provides a local override.

There are two skeleton presentations:

1. When option labels are unavailable, the component renders `STATUS_FILTER_SKELETON_PILLS`, which is three interactive-sized skeleton buttons by default.
2. When option labels are supplied, the component renders those labels as non-interactive outline buttons. If `countsPending` is true, each option receives a narrow placeholder after its label to reserve the future count width.

The optional aggregate count uses a separate placeholder when `showCount` is true. This prevents the row from changing width abruptly when the count arrives.

## Layout And Styling Contract

The implementation centralizes the principal classes in constants shared by the ready and skeleton rows:

| Constant | Function |
| --- | --- |
| `STATUS_FILTER_ROW_CLASS` | Defines the flex-wrapped bordered card row, spacing, background, and padding. |
| `STATUS_FILTER_LABEL_CLASS` | Aligns the icon and label text. |
| `STATUS_FILTER_ICON_CLASS` | Applies the shared small icon size and accent color. |
| `STATUS_FILTER_LABEL_TEXT_CLASS` | Applies secondary text coloring and the label text size. |
| `STATUS_FILTER_BUTTON_CLASS` | Applies the option text size. |
| `STATUS_FILTER_COUNT_CLASS` | Pushes the aggregate count to the end and prevents count shrinking. |
| `STATUS_FILTER_BUTTON_SIZE` | Keeps ready buttons and skeleton buttons at the same shared size. |
| `STATUS_FILTER_SKELETON_PILLS` | Sets the fallback number of skeleton option buttons to three. |

The row uses wrapping rather than assuming that all options fit on one line. This is important for narrow screens and for facets with longer labels.

## Integration Pattern

A consuming page should keep the filter state and filtering operation outside the component. The following example demonstrates the contract without assuming a particular page, data source, or route.

```tsx
import { useState } from 'react';
import { StatusFilterComponent } from '@flamingo-stack/openframe-frontend-core';

const statusOptions = [
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
];

export function ExampleStatusFilter() {
  const [selectedStatus, setSelectedStatus] = useState('all');

  return (
    <StatusFilterComponent
      selectedStatus={selectedStatus}
      onStatusChange={setSelectedStatus}
      statusOptions={statusOptions}
      showCount
      count={42}
    />
  );
}
```

For a permission-gated status row, keep all values in `statusOptions` and pass restricted values through `disabledValues`:

```tsx
<StatusFilterComponent
  selectedStatus="published"
  onStatusChange={setSelectedStatus}
  statusOptions={statusOptions}
  disabledValues={['draft']}
/>
```

For a single-select facet that has no clear-all state, disable the built-in `All` control and provide a domain-specific label:

```tsx
<StatusFilterComponent
  selectedStatus="my-sessions"
  onStatusChange={setSelectedView}
  statusOptions={[
    { value: 'everyone', label: 'Everyone' },
    { value: 'my-sessions', label: 'My Sessions' },
  ]}
  label="View"
  showAll={false}
/>
```

## Interaction And Accessibility Considerations

The component uses button elements through the shared `Button` primitive and explicitly sets `type="button"`, so selecting a filter does not accidentally submit a surrounding form. Disabled values use the native disabled button behavior and cannot be activated through keyboard or pointer interaction.

The loading row is marked `aria-hidden` and `inert`. Its skeleton buttons also receive `tabIndex={-1}`. This prevents users from navigating to controls that are not yet actionable. Once loading finishes, the real buttons are rendered with their normal interaction behavior.

The component does not add a separate group role, live announcement, or selected ARIA state. If a consuming surface needs additional semantics, the parent should provide an appropriate labelled container or use the shared button contract expected by that surface.

## Data And Dependency Boundaries

The module has no direct network, storage, GraphQL, NATS, or routing behavior. Its data boundary is the `statusOptions` array and its event boundary is `onStatusChange`.

```mermaid
sequenceDiagram
    participant Page as "Parent Page"
    participant Filter as "StatusFilterComponent"
    participant Button as "Shared Button"
    Page->>Filter: Pass selected value and options
    Filter->>Button: Render selected and available states
    Button-->>Filter: User selects an enabled value
    Filter-->>Page: Call onStatusChange(value)
    Page->>Page: Update filter state and data view
    Page->>Filter: Re-render with the new selected value
```

This separation makes the component suitable for local filtering, server-side filtering, URL-backed filtering, or permission-aware pages without changing the component itself.

## Failure Modes And Edge Cases

- If `statusOptions` includes an `all` entry, it is ignored in the mapped options to avoid rendering two all-of-them controls.
- If `selectedStatus` does not match any enabled or disabled option, no option receives the selected accent variant. The component does not validate or repair the value.
- If `disabledValues` contains a value not present in the options, it has no visible effect.
- If `showCount` is enabled without a loaded count, the ready state displays the default `count` value of `0`; use `loading` or `countsPending` when the count is not yet ready.
- If `showAll` is false and `selectedStatus` is `all`, no visible button represents the current value. The parent should use a value represented by `statusOptions` for no-clear-all facets.
- If the loading scope is active, the component renders the skeleton even when `loading` is false.

## Testing Guidance

Tests for consumers should verify the public contract rather than the internal class constants:

- The selected value uses the accent button variant.
- Clicking `All` emits `all` when `showAll` is enabled.
- Clicking an enabled option emits its exact `value`.
- Values in `disabledValues` remain visible and do not emit changes.
- `showAll={false}` omits the built-in `All` button.
- `showCount` renders the supplied count and the `items` suffix.
- Explicit loading and loading-scope loading render a non-interactive skeleton.
- Known option labels remain visible during `countsPending`, with placeholders reserving count space.
- The fallback skeleton renders three option-sized pills when option labels are unavailable.

## Maintenance Notes

When extending this component, preserve the controlled-state contract and the shared layout constants. Changes to button size, row spacing, or label structure should be applied to both the ready row and its skeleton so hydration and layout stability remain consistent.

Keep status selection policy in the consuming page. The component should continue to expose disabled values rather than silently removing them, because visible but unavailable statuses communicate the full set of possible states to the viewer.

## Source And Ownership

- **Implementation:** [status-filter-component.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/status-filter-component.tsx)
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Runtime role:** Shared UI component imported by this repository's web application
- **Local module file:** `features-status-filter-component.md`
