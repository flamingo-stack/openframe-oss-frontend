# Ui Filter Pill Row

The Ui Filter Pill Row module provides a reusable, responsive filter control for list and catalog views. It presents a labeled row of mutually selectable pill buttons, optionally displays result counts, supports custom filter content, and preserves the layout while filter options or counts are loading.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is in [`filter-pill-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-pill-row.tsx).

## Module Responsibilities

Ui Filter Pill Row has four primary responsibilities:

- Render a consistent filter-row shell with an icon, label, spacing, border, and card surface.
- Render selectable filter options as accent or outline buttons.
- Keep count-bearing pills dimensionally stable while counts are being read.
- Replace the interactive row with an inert skeleton during page or option loading.

The component is presentation-focused. It does not fetch options, own the selected value, update URLs, or apply a filter to data. The consuming view owns that state and supplies the current value and change callback.

## Architecture Overview

The module is a small composition layer over shared UI primitives. `FilterPillRow` chooses between the live and loading paths, `FilterPillRowFrame` owns the shared shell, and `FilterPill` owns each selectable control.

```mermaid
flowchart TD
    Consumer["List Or Catalog View"] --> Row["FilterPillRow"]
    Row --> Scope["Loading Scope"]
    Row --> Frame["FilterPillRowFrame"]
    Frame --> Icon["Filter Icon"]
    Frame --> Pill["FilterPill"]
    Pill --> Button["Shared Button"]
    Row --> Skeleton["FilterPillRowSkeleton"]
    Skeleton --> Interactive["Interactive Skeleton Button"]
    Skeleton --> Text["Text Line Skeleton"]
```

## Core Components

### FilterPillRow

`FilterPillRow` is the public component. It receives filter metadata and either renders the configured options or delegates the visible content to `children`.

Its rendering decision is:

1. Read the ambient loading state from `useLoadingScope()`.
2. Combine that state with the explicit `loading` prop.
3. If loading and no custom children are supplied, render `FilterPillRowSkeleton`.
4. Otherwise, render the live row.
5. Prefer `children` over `options` when custom content is supplied.
6. Append the optional count label after the filter content.

### FilterPill

`FilterPill` is the internal option renderer. Each option is rendered as a `Button` with:

- `accent` styling when its value equals `selectedValue`.
- `outline` styling otherwise.
- A shared `small-legacy` size.
- A button type of `button`, preventing accidental form submission.
- A click callback that reports the option value to the parent.
- A count rendered as `Label (n)` when a numeric count is available.
- A reserved skeleton slot when `count` is `null`.

An option without a click handler is treated as non-interactive by setting `tabIndex` to `-1`. This is used by the loading skeleton so its real-looking labels cannot receive focus or interaction.

### FilterPillRowFrame

`FilterPillRowFrame` is the shared structural shell used by both live and loading states. It provides:

- A flex container that wraps on narrow widths.
- Consistent item spacing through `gap-3`.
- Center alignment for the label and controls.
- Rounded card styling with an ODS border and card background.
- Padding around the complete row.
- An accent filter icon next to the supplied label.

When the `inert` argument is set, the frame is marked as hidden from assistive technology and inert for interaction. This prevents loading placeholders from being announced or activated as if they were live filters.

### FilterPillRowSkeleton

`FilterPillRowSkeleton` mirrors the live row's shell and dimensions. It uses one of two option strategies:

- If options are supplied, it keeps their labels and renders them as disabled-looking pill shapes. Counts become bars when the source option declares a count.
- If no options are supplied, it draws five standard pill-sized interactive skeleton buttons.

The optional count line is represented by a fixed-width text skeleton. This prevents the row from shifting when the result count arrives.

## Public Types

### FilterPillRowOption

`FilterPillRowOption` describes one filter choice.

| Property | Type | Required | Description |
|---|---|---:|---|
| `value` | `string` | Yes | Stable value used for selection and as the React key. |
| `label` | `string` | Yes | Human-readable text shown in the pill. |
| `count` | `number \| null` | No | Number of records for the option. `null` reserves the count space while the count is loading; omission means the option has no count. |

### FilterPillRowProps

`FilterPillRowProps` controls the row and its state.

| Property | Type | Required | Description |
|---|---|---:|---|
| `label` | `string` | Yes | Text displayed beside the filter icon, such as `Section` or `Platform`. |
| `selectedValue` | `string` | Yes | Current selected option value. |
| `onValueChange` | `(value: string) => void` | Yes | Callback invoked when a live option is selected. |
| `options` | `FilterPillRowOption[]` | Yes | Options rendered when `children` is not supplied. |
| `countLabel` | `string` | No | Optional result summary, such as `Showing 1-10 of 42 items`. |
| `children` | `ReactNode` | No | Custom filter content. When present, it replaces the generated option pills. |
| `loading` | `boolean` | No | Explicit loading state. Defaults to `false`. |

## Live Rendering Flow

The selected value is controlled by the consumer. The row compares each option's `value` with `selectedValue`, then sends the clicked value back through `onValueChange`.

```mermaid
sequenceDiagram
    participant View as Consumer View
    participant Row as FilterPillRow
    participant Pill as Filter Pill
    participant State as Consumer State

    View->>Row: Pass selectedValue and options
    Row->>Pill: Render each option
    View->>Pill: User selects a pill
    Pill->>Row: Invoke onValueChange(value)
    Row->>State: Forward selected value
    State-->>View: Update controlled filter state
    View->>Row: Render with new selectedValue
```

The component does not enforce a default option or validate that `selectedValue` exists in `options`. If no option matches, all generated pills render with the unselected outline variant.

## Loading Behavior

Loading can come from either of two sources:

- The explicit `loading` prop.
- The ambient value returned by `useLoadingScope()`.

The skeleton is rendered only when loading is active and `children` is absent. Custom children therefore remain authoritative: the component does not replace custom filter content with generated skeleton content.

```mermaid
flowchart TD
    Start["Render FilterPillRow"] --> Custom["Custom Children Present?"]
    Custom -->|"Yes"| LiveCustom["Render Custom Content"]
    Custom -->|"No"| Loading["Explicit Or Scoped Loading?"]
    Loading -->|"Yes"| Skeleton["Render Inert Skeleton Row"]
    Loading -->|"No"| Options["Render Generated Option Pills"]
    LiveCustom --> Count["Render Optional Count Label"]
    Skeleton --> Count
    Options --> Count
```

### Stable Geometry

The loading implementation intentionally preserves the live row's geometry:

- A numeric count of `null` displays a `TextLineSkeleton` inside a fixed-width count slot.
- A count-bearing option in the skeleton retains its label and reserves approximately three digits plus parentheses.
- An option list with no available options draws five pill-sized placeholders.
- The result count uses the same `FILTER_COUNT_CLASS` in both states and a fixed-width skeleton.

This design reduces layout movement and avoids pills rewrapping when asynchronous counts arrive.

### Inertness And Accessibility

The skeleton frame receives `aria-hidden` and `inert`. Its placeholder pills also omit click handlers and receive `tabIndex={-1}` through the internal `FilterPill` behavior. As a result, loading controls are visual placeholders rather than available filter actions.

The live pills use real buttons, which gives them keyboard activation behavior through the shared `Button` primitive. The component does not add an `aria-label` to the row or buttons; consumers should provide clear visible labels and ensure custom children have their own accessible names.

## Custom Content Mode

`children` is intended for filter controls that cannot be represented by a list of string options, such as a date range, multi-select control, or compound filter. In this mode:

- The supplied children are rendered inside the same frame.
- `options` are ignored for live rendering.
- Loading does not automatically replace the children with the standard skeleton.
- `countLabel` is still rendered after the custom content when supplied.

This makes the frame reusable without forcing every filter to use the single-value pill interaction model.

## Layout And Styling Contract

The component centralizes three layout constants:

- `FILTER_ROW_CLASS` defines the responsive row shell.
- `FILTER_COUNT_CLASS` keeps the count at the trailing edge with `ml-auto`, prevents shrinking, and applies the secondary text style.
- `FILTER_PILL_SIZE` ensures live pills and skeleton pills use the same control size.

The row uses `flex-wrap`, so controls continue on additional lines when the available width is insufficient. The count remains non-shrinking and is pushed toward the trailing edge when space permits. On smaller surfaces, the row naturally grows vertically rather than requiring a separate mobile implementation.

## Integration Pattern

A consuming view should keep the filter state outside the component and derive the options from its own data or query state.

```tsx
<FilterPillRow
  label="Platform"
  selectedValue={selectedPlatform}
  onValueChange={setSelectedPlatform}
  options={platformOptions}
  countLabel={resultSummary}
  loading={isLoading}
/>
```

A custom filter can use the same shell while supplying its own control:

```tsx
<FilterPillRow
  label="Date"
  selectedValue="custom"
  onValueChange={setDatePreset}
  options={[]}
  countLabel={resultSummary}
>
  <DatePicker value={dateRange} onChange={setDateRange} />
</FilterPillRow>
```

The examples show the component contract; the consumer remains responsible for defining `selectedPlatform`, `platformOptions`, `resultSummary`, loading state, and custom control behavior.

## Dependency Relationships

The implementation depends on the following primitives and libraries:

| Dependency | Role |
|---|---|
| `lucide-react` `Filter` icon | Visual marker for the filter-row label. |
| Shared `Button` | Provides button variants, sizing, focus behavior, and interaction styling. |
| `InteractiveSkeleton` | Supplies pill-shaped placeholders when no option labels are available. |
| `TextLineSkeleton` | Reserves space for counts and result summaries while they are read. |
| `useLoadingScope` | Allows a parent loading scope to put the row into its loading state without passing the state through every layer. |
| React `ReactNode` | Types custom filter content supplied through `children`. |

These dependencies are assembled by the frontend-core library. Ui Filter Pill Row itself does not call an API, subscribe to NATS, access a store, or perform persistence.

## State And Data Boundaries

The module has a deliberately narrow data boundary:

- **Input from the consumer:** label, options, selected value, count text, children, and loading state.
- **Output to the consumer:** the selected option value through `onValueChange`.
- **Owned by the module:** rendering mode, option presentation, skeleton geometry, and row layout.
- **Not owned by the module:** query execution, result filtering, pagination, URL synchronization, option loading, and count calculation.

This separation allows the same row to support device, ticket, catalog, platform, or section filters without coupling the component to a domain model.

## Operational Considerations

### Option Identity

Use stable, unique option values. The value is used both for equality with `selectedValue` and as the React key. Duplicate values can cause ambiguous selection and unstable list rendering.

### Count Semantics

Use the count states consistently:

- Omit `count` when the pill should not show a count.
- Use `count: number` when the count is ready.
- Use `count: null` when a count is expected but still loading.

A zero count is valid and renders as `(0)`; it is not treated as a loading state.

### Loading Coordination

Use the explicit `loading` prop when the view owns a local loading state. Use a loading scope when a parent operation should coordinate several controls. Avoid passing loading as true while supplying custom children unless the custom control intentionally implements its own loading presentation.

### Custom Children

When custom children are used, preserve the same interaction and accessibility quality as the generated buttons. In particular, custom controls should have an accessible name, a clear selected or applied state where appropriate, and a loading treatment if their data is asynchronous.

## Source Reference

The authoritative implementation and exported component definitions are available in [`filter-pill-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-pill-row.tsx).
