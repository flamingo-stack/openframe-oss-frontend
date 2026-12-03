# Ui Leader Row

The Ui Leader Row module documents the `LeaderRow` presentation component from the shared OpenFrame frontend core library. It renders a compact, single-line label-and-value row connected by a flexible leader line, with optional status content and loading-state treatment.

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` dependency consumed by this application. The source file is [`leader-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/leader-row.tsx).

## Module Scope

Ui Leader Row is a focused UI primitive rather than a data-fetching or state-management module. Its responsibilities are to:

- Arrange a label, leader line, value, and optional status marker in one row.
- Apply semantic visual tones to labels and values.
- Preserve the row geometry while content is loading.
- Integrate with the shared loading scope and page height-gate markers.
- Support both `div` and `li` row elements.

It does not retrieve data, format domain values, decide whether a value is valid, or provide a status icon. Callers supply those values and presentation decisions as React nodes or props.

## Architecture Overview

Ui Leader Row sits at the boundary between application-level content and shared presentation infrastructure. The consuming application supplies content and options; the shared library supplies the row implementation, class-name utility, skeleton components, and loading-scope behavior.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Props["LeaderRowProps"]
    Props --> Row["LeaderRow"]
    Row --> Classes["Shared class-name utility"]
    Row --> Loading["Loading scope"]
    Loading --> Skeletons["Text and unified skeletons"]
    Row --> Output["Single-line leader row"]
```

### Dependency Boundaries

| Dependency | Role in Ui Leader Row | Ownership |
|---|---|---|
| `LeaderRowProps` | Defines row content, tones, element type, loading behavior, and markers. | Shared frontend core library |
| `cn` | Combines fixed layout classes with an optional caller class. | Shared frontend core library |
| `useLoadingScope` | Detects whether an ancestor loading scope requires an empty value to render as loading. | Shared frontend core library |
| `TextLineSkeleton` | Renders label and value placeholder bars while preserving their layout boxes. | Shared frontend core library |
| `UnifiedSkeleton` | Renders the optional status placeholder. | Shared frontend core library |
| `loadingItemProps` | Forwards loading-item metadata, including page height-gate markers. | Shared frontend core library |

The application consumes the shared package through the pinned preview package identified in the repository ecosystem metadata: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Component Model

The component has four visual slots:

1. **Label** — the descriptive text or node at the start of the row.
2. **Leader line** — a one-pixel flexible line that consumes available space.
3. **Value** — the primary result, clipped when it exceeds the available width.
4. **Status** — optional trailing content, such as a check or warning, held in a non-shrinking 16-pixel slot during loading.

```mermaid
flowchart LR
    Label["Label"] --> Line["Flexible leader line"]
    Line --> Value["Value"]
    Value --> Status["Optional status"]
```

The fixed row class establishes a minimum-width-safe flex layout, vertical centering, a spacing token, and the shared `text-h4` text style. The leader line has a minimum width so it remains visible even when the row is constrained.

## Public API

The core component exposed for this module is `LeaderRowProps`. The implementation also exports the `LeaderRow` component from the shared library source.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `label` | `ReactNode` | Required | Leading label content. |
| `value` | `ReactNode` | Required | Trailing value content. |
| `status` | `ReactNode` | Not set | Optional content after the value, commonly an icon or short state marker. |
| `as` | `'div' \| 'li'` | `'div'` | Selects the row element. Use `li` when the row is a member of a list. |
| `labelTone` | `'secondary' \| 'primary'` | `'secondary'` | Controls the label color. |
| `labelShrink` | `boolean` | `false` | Allows the label to shrink to at most half of the row and truncate with an ellipsis. |
| `valueTone` | `'primary' \| 'secondary' \| 'warning' \| 'success' \| 'error'` | `'primary'` | Controls the value color and communicates its state. |
| `loading` | `boolean` | `false` | Forces the row into loading presentation. |
| `className` | `string` | Not set | Adds caller-provided classes to the row element. |
| `data-*` markers | `unknown` | Not set | Forwards data markers used by page loading and height-gate behavior. |

### Label Tones

- `secondary` is the quiet, default label treatment.
- `primary` presents the label as body-level copy, useful for summaries where the label has equal visual importance.

### Value Tones

- `primary` is the default active value treatment.
- `secondary` indicates a value that is not currently in effect.
- `warning` indicates attention is required.
- `success` communicates a passed or enabled state.
- `error` communicates a failed or disabled state.

## Rendering And Loading Behavior

Ui Leader Row has two independent ways to enter loading presentation:

- The caller sets `loading` to `true`.
- An ancestor loading scope is active and the supplied `value` is empty.

The component considers `null`, `undefined`, `false`, and the empty string to be empty. Other React nodes, including numeric zero, are treated as supplied values.

```mermaid
flowchart TD
    Start["Receive props"] --> Explicit{"Explicit loading?"}
    Explicit -->|"Yes"| Loading["Render loading row"]
    Explicit -->|"No"| Scope["Read loading scope"]
    Scope --> Scoped{"Scope active and value empty?"}
    Scoped -->|"Yes"| Loading
    Scoped -->|"No"| Ready["Render supplied content"]
    Loading --> SkeletonLabel["Skeleton label when label is empty"]
    Loading --> SkeletonValue["Skeleton value bar"]
    Loading --> SkeletonStatus["Skeleton status when status exists"]
    Ready --> Content["Render label, value, and status"]
```

### Loading Row Details

When loading:

- The row receives `aria-hidden` so placeholder content is not announced as meaningful data.
- An empty label becomes a `TextLineSkeleton` with an approximate width of 24 units.
- A supplied label remains visible, preserving context while the value is read.
- The value becomes a non-shrinking `TextLineSkeleton` with an approximate width of 16 units.
- The leader line remains in place, preventing layout shift.
- A supplied status slot becomes a 16-by-16 `UnifiedSkeleton`.
- The status slot is not created solely because the row is loading; it appears only when the caller supplied `status`.

When not loading, the component renders caller content directly and applies the selected tone classes to the label and value.

## Layout And Truncation

The row is deliberately single-line. Its layout behavior is as follows:

- The label normally uses `shrink-0` and `whitespace-nowrap`, so the label keeps its width.
- With `labelShrink`, the label can use at most half of the row and truncates with an ellipsis.
- The leader line uses `flex-1`, allowing it to absorb free space.
- The value uses `min-w-0` and `truncate`, so long values clip rather than wrapping or expanding the row.
- The status container uses `shrink-0`, keeping trailing status content visible.

```mermaid
flowchart LR
    Row["Row width"] --> LabelArea["Label area"]
    LabelArea --> Leader["Flexible free-space line"]
    Leader --> ValueArea["Clipped value area"]
    ValueArea --> StatusArea["Fixed status area"]
    LabelArea -.-> Shrink["labelShrink: max half-width"]
```

`labelShrink` should be used when the label is a potentially long identifier, such as a script parameter name. It is not needed for short, stable labels because the default behavior keeps the label intact and lets the value clip.

## Element Semantics And Accessibility

Use `as="li"` when the row is rendered directly as an item in a list. This lets the parent provide the appropriate list semantics without changing the visual implementation.

The row marks loading content as hidden from assistive technology with `aria-hidden`. This prevents skeleton bars from being interpreted as data. The leader line is also marked `aria-hidden` because it is decorative and has no semantic content.

Status content is caller-owned. If a status node conveys meaning through an icon alone, the caller should provide an accessible label using the status component or surrounding accessible text. Ui Leader Row does not infer status meaning from `valueTone`.

## Integration Patterns

### Read-Only Summary

Use the default configuration for a known label and value. The value receives the primary tone, while the label remains visually quiet.

```tsx
<LeaderRow label="Status" value="Enabled" valueTone="success" status={<CheckIcon />} />
```

### Billing Or Summary Copy

Use a primary label tone when the label should read as body copy rather than metadata.

```tsx
<LeaderRow label="Monthly usage" value="$120" labelTone="primary" />
```

### Long Identifier

Use `labelShrink` when the label can be longer than the value and should yield space rather than force the value out of view.

```tsx
<LeaderRow label="script_parameter_with_a_long_name" value="Configured" labelShrink />
```

### List Content

Use `as="li"` for rows that are direct children of a list container.

```tsx
<ul>
  <LeaderRow as="li" label="Region" value="US East" />
</ul>
```

### Loading Scope Integration

A loading scope can preserve row geometry while data is being resolved. If the value is empty inside that scope, Ui Leader Row switches to loading presentation automatically. A caller can still set `loading` explicitly when the loading condition is known locally.

```tsx
<LeaderRow label="Last sync" value={lastSync ?? ''} status={<SyncIcon />} />
```

The exact loading-scope provider and marker behavior belong to the shared loading infrastructure. Ui Leader Row only consumes the scope and forwards the markers it receives.

## Data Flow

Ui Leader Row does not transform data. Its data flow is a direct projection from caller inputs to visual slots.

```mermaid
sequenceDiagram
    participant Caller
    participant LeaderRow
    participant Scope
    participant Skeleton
    Caller->>LeaderRow: Provide label, value, tones, and status
    LeaderRow->>Scope: Read loading scope
    Scope-->>LeaderRow: Active or inactive
    LeaderRow->>LeaderRow: Determine loading state
    alt Loading state
        LeaderRow->>Skeleton: Render placeholder bars
        Skeleton-->>Caller: Stable loading row
    else Ready state
        LeaderRow-->>Caller: Render supplied nodes with tone classes
    end
```

## Maintenance Guidance

When changing Ui Leader Row, preserve these invariants:

- Keep the row single-line so summary layouts do not gain unexpected height.
- Keep the leader line between the label and value.
- Keep the value truncatable through `min-w-0` and `truncate`.
- Keep loading and ready states in the same layout boxes to avoid layout shift.
- Do not treat numeric zero as an empty value.
- Forward `data-*` markers in both `div` and `li` forms.
- Keep `aria-hidden` limited to loading presentation and keep the decorative leader line hidden.
- Add new tone values consistently to both the public union and its class map.

## Testing Considerations

Tests or component checks for Ui Leader Row should cover the following observable behavior:

1. Default `div` rendering uses the standard label and value tones.
2. `as="li"` produces a list item while retaining the same layout classes.
3. Each label and value tone applies the expected semantic class.
4. `labelShrink` changes label sizing and truncation behavior.
5. Long values remain clipped rather than wrapping.
6. Explicit loading renders skeletons and sets `aria-hidden`.
7. An active loading scope renders loading only when the value is empty.
8. `null`, `undefined`, `false`, and `''` are treated as empty, while `0` is treated as present.
9. A supplied status renders normally when ready and as a skeleton when loading.
10. `data-*` loading markers are preserved on both supported row elements.

## Ownership And Source

Ui Leader Row is implemented by the OpenFrame frontend core library and consumed by this frontend application. The documented implementation source is:

- [`leader-row.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/leader-row.tsx)

The module tree identifies `LeaderRowProps` as the core component for this module. No additional child module is defined for Ui Leader Row.
