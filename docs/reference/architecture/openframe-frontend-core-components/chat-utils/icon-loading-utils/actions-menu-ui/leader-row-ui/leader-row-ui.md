# Leader Row Ui

The Leader Row Ui module provides a single-line React presentation component for displaying a label, a leader line, a value, and an optional status marker. It is implemented in the OpenFrame Frontend Core library and consumed by applications built from this repository. The component is designed for compact information-card rows and supports both loaded and loading states without changing the row geometry.

## Module Scope

Leader Row Ui is a focused UI primitive rather than a data-fetching or state-management module. Its responsibilities are to:

- Render a label and value in a consistent horizontal layout.
- Use the available space between the label and value for a leader line.
- Apply semantic visual tones to labels and values.
- Preserve the layout while content is loading.
- Render an optional status mark after the value.
- Support both `div` and `li` row elements.
- Forward `data-*` loading markers used by page-level loading behavior.

The module contains one public component contract, `LeaderRowProps`, and the related label and value tone unions. The implementation is supplied by `@flamingo-stack/openframe-frontend-core`.

## Source and Ownership

The source implementation is maintained in the OpenFrame OSS Library:

- [Leader Row source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/leader-row.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version in this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

This repository documents and runs the component through its frontend application integration; the implementation itself belongs to the upstream library.

## Architecture Overview

Leader Row Ui is a presentation boundary. Inputs arrive through `LeaderRowProps`, are normalized into layout and tone classes, and are rendered with shared loading primitives. Loading behavior combines the explicit `loading` prop with the ambient loading scope.

```mermaid
flowchart TD
    Consumer["Feature or page component"] --> Props["LeaderRowProps"]
    Props --> Normalize["Normalize row options"]
    Normalize --> Scope["Read loading scope"]
    Scope --> Decision{{"Loading required?"}}
    Decision -->|"No"| Loaded["Render label, leader line, value, and status"]
    Decision -->|"Yes"| Skeleton["Render same row with skeleton bars"]
    Loaded --> Row["div or li row"]
    Skeleton --> Row
    Row --> Browser["Rendered information row"]
```

## Component Contract

### `LeaderRowProps`

`LeaderRowProps` defines the data, semantics, and layout controls for a row.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `label` | `ReactNode` | Required | Text or content shown at the start of the row. |
| `value` | `ReactNode` | Required | Text or content shown after the leader line. |
| `status` | `ReactNode` | Not rendered | Optional status mark shown after the value. |
| `as` | `'div' \| 'li'` | `'div'` | Selects the row element. Use `li` when the row is part of a list. |
| `labelTone` | `LeaderRowLabelTone` | `'secondary'` | Controls whether the label uses quiet or primary text styling. |
| `labelShrink` | `boolean` | `false` | Allows the label to shrink to half the row and truncate with an ellipsis. |
| `valueTone` | `LeaderRowValueTone` | `'primary'` | Controls the value's semantic text color. |
| `loading` | `boolean` | `false` | Forces loading placeholders for the row's readable content. |
| `className` | `string` | Not set | Adds classes to the row element. |
| `data-*` markers | `unknown` | Not set | Forwards loading and page-height-gate markers to the row. |

The component accepts `ReactNode` for label, value, and status so callers can supply plain text, icons, links, badges, or other already-composed content.

### Tone Types

`LeaderRowLabelTone` accepts:

- `secondary`: the default quiet label treatment.
- `primary`: body-copy-like label treatment, useful for summary rows.

`LeaderRowValueTone` accepts:

- `primary`: the default value treatment.
- `secondary`: a value that is not currently in effect.
- `warning`: a value requiring attention.
- `success`: a passing or enabled value.
- `error`: a failed or disabled value.

## Layout Model

The row uses a flex layout with a minimum width of zero, centered items, a design-system gap, and `text-h4` typography. The label, leader line, value, and status occupy four logical regions.

```mermaid
flowchart LR
    Label["Label"] --> Line["Flexible leader line"]
    Line --> Value["Value"]
    Value --> Status["Optional status"]
    Label -.->|"Secondary or primary tone"| LabelStyle["Label styling"]
    Value -.->|"Primary, secondary, warning, success, or error"| ValueStyle["Value styling"]
```

The layout classes establish the following behavior:

- The row itself is `flex` and `min-w-0`, allowing descendants to participate in truncation.
- The default label does not shrink and preserves its whitespace.
- The leader line grows into free space and has a minimum width.
- The value is `min-w-0` and truncates when it cannot fit.
- The status container does not shrink and centers its content.
- The status region is intended for a compact marker, such as a check or warning icon.

### Label Sizing

With `labelShrink` disabled, the label keeps its full width and the value is the primary truncation target. With `labelShrink` enabled, the label can occupy at most half of the row and truncates with an ellipsis. This is useful for long identifiers such as script parameter names.

## Loading Behavior

Leader Row Ui has two loading inputs:

1. The caller can set `loading` to `true` when the row's value is still being read.
2. The component can inherit a loading state from `useLoadingScope()` when the surrounding loading scope is active and the value is not given.

The helper `isGiven` treats `null`, `undefined`, `false`, and an empty string as absent. Other values, including numeric zero, are considered given. The effective state is therefore equivalent to:

```typescript
const isLoading = loading || (inScope && !isGiven(value));
```

When loading is active:

- The row keeps its normal layout classes.
- An empty label becomes a text-line skeleton with a fixed label-sized bar.
- The value becomes a text-line skeleton with a fixed value-sized bar.
- A supplied status becomes a square unified skeleton.
- The row receives `aria-hidden` so placeholder content is not announced as completed data.
- A supplied label remains visible, which preserves useful context while its value loads.

When loading is inactive, the component renders the supplied label, value, and status directly.

```mermaid
flowchart TD
    Start["Receive props"] --> Explicit{{"Explicit loading true?"}}
    Explicit -->|"Yes"| Loading["Use loading presentation"]
    Explicit -->|"No"| Scope["Read ambient loading scope"]
    Scope --> Missing{{"Scope active and value absent?"}}
    Missing -->|"Yes"| Loading
    Missing -->|"No"| Ready["Use loaded presentation"]
    Loading --> LabelCheck{{"Label absent?"}}
    LabelCheck -->|"Yes"| LabelBar["Render label skeleton"]
    LabelCheck -->|"No"| RealLabel["Render supplied label"]
    LabelBar --> ValueBar["Render value skeleton"]
    RealLabel --> ValueBar
    ValueBar --> StatusCheck{{"Status supplied?"}}
    StatusCheck -->|"Yes"| StatusBar["Render status skeleton"]
    StatusCheck -->|"No"| Complete["Finish row"]
    StatusBar --> Complete
    Ready --> Complete
```

## Rendering Flow

The component destructures defaults, selects the row element, computes the label class, reads the loading scope, and then chooses between loaded and skeleton content. The row element receives both the composed class name and forwarded loading-item properties.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant LeaderRow as Leader Row Ui
    participant Scope as Loading Scope
    participant Skeleton as Loading Primitives
    participant DOM as Row Element
    Consumer->>LeaderRow: Provide label, value, and options
    LeaderRow->>Scope: Read ambient loading state
    Scope-->>LeaderRow: Scope state
    LeaderRow->>LeaderRow: Compute effective loading state
    alt Loaded presentation
        LeaderRow->>DOM: Render label, leader line, value, and status
    else Loading presentation
        LeaderRow->>Skeleton: Request label, value, and status placeholders
        Skeleton-->>LeaderRow: Skeleton elements
        LeaderRow->>DOM: Render placeholders in the same row boxes
    end
    DOM-->>Consumer: Display compact information row
```

## Dependencies and Integration Boundaries

Leader Row Ui relies on three implementation-level boundaries from OpenFrame Frontend Core:

| Dependency | Role in the module |
| --- | --- |
| `cn` utility | Merges the base row classes, tone classes, truncation classes, and caller-supplied classes. |
| `TextLineSkeleton` | Provides label and value bars while preserving inline row geometry. |
| `UnifiedSkeleton` | Provides the compact status placeholder. |
| `loadingItemProps` | Converts row props into page-level loading markers and forwards supported `data-*` attributes. |
| `useLoadingScope` | Supplies ambient loading state for rows rendered inside a loading boundary. |

The component does not fetch data, subscribe to NATS, mutate records, or decide what a value means. It receives already-prepared content and renders it according to the caller's semantic tone and loading intent.

## Data and State Flow

The data flow is intentionally shallow:

```mermaid
flowchart LR
    Data["Prepared application data"] --> Content["ReactNode label, value, status"]
    Content --> Props["LeaderRowProps"]
    LoadingState["Explicit prop or loading scope"] --> State["Effective loading state"]
    Props --> Render["Leader Row render"]
    State --> Render
    Render --> Output["Accessible visual row"]
```

The module does not transform domain records. Any formatting, localization, permission filtering, navigation behavior, or status selection should happen before the values are passed to the component.

## Accessibility and Semantics

The `as` prop lets callers select a list item when the row belongs inside a list, avoiding a forced `div` wrapper. The row uses `aria-hidden` only while it displays loading placeholders. This prevents skeleton content from being announced as actual data while keeping the loaded presentation available to assistive technology.

The leader line is decorative and is marked `aria-hidden`. The status content is otherwise rendered as supplied by the caller, so callers remain responsible for the accessible name and meaning of custom icons or controls.

## Usage Pattern

A loaded row can be composed from plain text and an optional status marker:

```tsx
<LeaderRow
  label="Status"
  value="Enabled"
  valueTone="success"
  status={<CheckIcon aria-label="Enabled" />}
/>
```

A row inside a list should select `li`:

```tsx
<LeaderRow as="li" label="Plan" value="Professional" />
```

For a long label that may need to yield space to its value, enable `labelShrink`:

```tsx
<LeaderRow
  label="scriptParameterWithALongName"
  value="Configured"
  labelShrink
/>
```

A caller can preserve the row structure while reading a value:

```tsx
<LeaderRow label="Last check" value="" loading />
```

These examples illustrate the public contract; domain-specific icons and content should be selected by the consuming feature.

## Operational Considerations

- Prefer `valueTone` for semantic state instead of embedding ad hoc color classes in the value.
- Use `labelShrink` only when long labels are expected; the default prioritizes keeping the label readable.
- Use `li` only when the surrounding markup establishes a list context.
- Pass stable, meaningful labels during loading so users can identify what is being resolved.
- Treat `status` as a compact visual or semantic supplement, not as a replacement for the value.
- Keep values concise when possible. The component intentionally clips long values rather than wrapping to a second line.
- Preserve `data-*` markers when integrating with page-level loading and height-gating behavior.

## Testing and Maintenance Notes

Changes to Leader Row Ui should verify both explicit and scope-derived loading paths. At minimum, tests or manual checks should cover:

1. Default loaded rendering with secondary label and primary value tones.
2. Each supported label and value tone.
3. `labelShrink` truncation behavior.
4. `div` and `li` element selection.
5. Loaded and loading rows with and without a status.
6. Empty, `null`, `undefined`, and `false` values inside an active loading scope.
7. Preservation of caller-supplied `className` and `data-*` markers.
8. `aria-hidden` behavior during loading and its absence after loading.
9. Long labels and values in narrow containers.

The most important compatibility constraint is layout stability: skeletons should occupy the same logical regions as the loaded label, value, and status so a completed row does not unexpectedly reflow the surrounding page.

## Summary

Leader Row Ui is a small, reusable display primitive from OpenFrame Frontend Core. It standardizes leader-line information rows, centralizes tone and truncation behavior, and integrates with shared loading infrastructure. Its narrow responsibility makes it suitable for settings summaries, information cards, read-only detail panels, and list rows where a stable one-line label-to-value relationship is required.
