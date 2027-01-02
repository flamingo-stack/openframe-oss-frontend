# Ui Auto Limit Tags Hooks

The Ui Auto Limit Tags Hooks module documents the `useAutoLimitTags` React hook from the OpenFrame OSS Library. The hook determines how many tag chips can remain visible on one line while preserving room for an autocomplete input and, when necessary, an overflow badge. It supports both a deterministic numeric limit and a DOM-measured automatic limit.

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source of truth is [`use-auto-limit-tags.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-auto-limit-tags.ts) in the OpenFrame OSS Library.

## Purpose and Scope

The hook solves a layout problem common to tag selectors and chip inputs:

- Keep a tag row on one line.
- Show as many complete tags as the available width permits.
- Reserve room for the input when the row includes an autocomplete combobox.
- Reserve room for a `+N` overflow badge when not every tag fits.
- Recalculate when the containing zone changes size.
- Avoid allowing hidden measurement copies to expand a modal or other scrolling ancestor.

The module contains two exported TypeScript interfaces and one exported implementation:

| Export | Role |
| --- | --- |
| `UseAutoLimitTagsOptions` | Input contract for tag count, limiting mode, placeholder text, and input-space behavior. |
| `UseAutoLimitTagsReturn` | Output contract containing the visible tag count and DOM refs required by the measurement algorithm. |
| `useAutoLimitTags` | React hook that returns the calculated count and measurement refs. |
| `MEASURE_LAYER_CLASS` | Utility class string for an off-screen, clipped measurement layer. |

## Position in the Frontend Architecture

Ui Auto Limit Tags Hooks is a UI behavior module in the library-backed hook layer. It does not fetch data, call an API, subscribe to NATS, or own tag state. A consuming component supplies the tag count and renders the measurement elements required by the hook.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend app"] --> Hook["useAutoLimitTags hook"]
    Hook --> Props["Tag count and layout options"]
    Hook --> Refs["Layout measurement refs"]
    Refs --> Container["Visible tag and input zone"]
    Refs --> Copies["Off-screen tag copies"]
    Refs --> Placeholder["Placeholder measurement"]
    Refs --> Badge["Overflow badge measurement"]
    Hook --> Result["visibleCount"]
    Result --> Chips["Visible chips and overflow UI"]
```

### Runtime Ownership

The hook is implemented by the OpenFrame OSS Library and consumed by applications in this repository through the pinned frontend-core package. The hook is therefore a library-provided UI primitive rather than an application-specific data or navigation hook.

Its behavior is self-contained:

1. Props configure the calculation.
2. Refs connect the hook to real rendered DOM elements.
3. `ResizeObserver` triggers automatic recalculation in `auto` mode.
4. The returned `visibleCount` controls how many tags the consumer renders visibly.

## Public API

### `UseAutoLimitTagsOptions`

```typescript
interface UseAutoLimitTagsOptions {
  count: number;
  limitTags?: number | 'auto';
  placeholder?: string;
  reserveInputWidth?: boolean;
}
```

| Property | Default | Description |
| --- | --- | --- |
| `count` | Required | Total number of tags available to render. |
| `limitTags` | `'auto'` | A fixed maximum number of tags, or `'auto'` to measure the DOM. |
| `placeholder` | `''` | Placeholder text whose rendered width is reserved in automatic mode. |
| `reserveInputWidth` | `true` | Reserves trailing input width and the gap before it. Set to `false` for a chip-only row. |

`count` is expected to describe the same collection represented by the measurement copies. The hook uses `count` for clamping and for the all-tags-fit result, while the measured container supplies individual chip widths.

### `UseAutoLimitTagsReturn`

```typescript
interface UseAutoLimitTagsReturn {
  visibleCount: number;
  middleRef: RefObject<HTMLDivElement | null>;
  measureRef: RefObject<HTMLDivElement | null>;
  textMeasureRef: RefObject<HTMLSpanElement | null>;
  badgeRef: RefObject<HTMLButtonElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
}
```

| Return value | Consumer responsibility |
| --- | --- |
| `visibleCount` | Render this many tags in the visible row. The remainder can be represented by an overflow badge. |
| `middleRef` | Attach to the single-line zone containing tags and, when applicable, the input. The element must expose the intended width and use the expected padding, gap, and overflow styling. |
| `measureRef` | Attach to an off-screen container containing one measurement copy for every tag. |
| `textMeasureRef` | Attach to a hidden span containing the placeholder text. |
| `badgeRef` | Attach to the `+N` badge button so its actual width can be measured. |
| `inputRef` | Attach to the input so its CSS `min-width` can be read. |

## Measurement Model

Automatic mode uses the rendered DOM rather than hard-coded chip widths. The hook reads the middle zone's computed padding and gap, its client width, the measured width of every tag copy, the placeholder width, the input minimum width, and the overflow badge width.

```mermaid
flowchart TD
    Start["Recalculation starts"] --> Elements{"Container and measurement layer available?"}
    Elements -->|"No"| Unmeasured["Set measured count to null"]
    Elements -->|"Yes"| Empty{"Tag count is zero?"}
    Empty -->|"Yes"| Zero["Set measured count to zero"]
    Empty -->|"No"| Metrics["Read padding, gap, and container width"]
    Metrics --> Input{"Reserve input width?"}
    Input -->|"Yes"| InputSpace["Reserve placeholder or input minimum width plus trailing gap"]
    Input -->|"No"| NoInput["Reserve no input width or input gap"]
    InputSpace --> Available["Compute available tag width"]
    NoInput --> Available
    Available --> Widths["Read offsetWidth for every tag copy"]
    Widths --> AllFit{"Do all tags fit?"}
    AllFit -->|"Yes"| ShowAll["Set measured count to total count"]
    AllFit -->|"No"| BadgeSpace["Subtract overflow badge width and one gap"]
    BadgeSpace --> Prefix["Accumulate tag widths until space is exhausted"]
    Prefix --> SetFit["Set measured count to fitted prefix"]
```

### Available Width

The calculation first reads the real CSS metrics from `middleRef`:

```text
available = middle width - left padding - right padding - reserved input width - trailing gap
```

When `reserveInputWidth` is enabled, reserved input width is calculated as the larger of:

```text
max(placeholder width + 8, input min-width)
```

If the input or placeholder measurement is unavailable, the implementation uses a fallback width of `60` pixels. The gap before the input is subtracted only when input width is being reserved.

### Tag Widths and Overflow

The off-screen measurement container must contain a copy of every tag. The hook reads each child element's `offsetWidth` and adds the computed gap between adjacent tags.

The algorithm has two paths:

1. **All tags fit.** If the combined tag width is no greater than the available width, `measuredCount` becomes `count`.
2. **Overflow exists.** The hook subtracts the measured overflow badge width and one gap, then keeps the largest prefix of tags that fits. The result is never negative.

The algorithm preserves tag order. It does not select the narrowest tags or reorder the collection to maximize the number shown.

## Fixed and Automatic Modes

### Fixed Numeric Limit

When `limitTags` is a number, the hook performs no DOM measurement and does not create a `ResizeObserver`. The returned value is:

```typescript
visibleCount = Math.min(limitTags, count);
```

This mode is appropriate when the product design specifies a stable maximum independent of viewport or container size.

### Automatic Limit

When `limitTags` is `'auto'`, the hook observes `middleRef` with `ResizeObserver`. The observer invokes the recalculation callback for the initial observation and for later size changes. Recalculation is also refreshed when the callback's dependencies change, including `count`, `placeholder`, and `reserveInputWidth`.

Before the first usable measurement, the hook returns `count`. After measurement, the result remains clamped to the current count:

```typescript
visibleCount = measuredCount === null
  ? count
  : Math.min(measuredCount, count);
```

The clamp prevents a transient negative overflow quantity if the tag collection shrinks before the next measurement commit completes.

```mermaid
stateDiagram-v2
    [*] --> Unmeasured
    Unmeasured --> MeasuredAll: "All tags fit"
    Unmeasured --> MeasuredPrefix: "Only a prefix fits"
    MeasuredAll --> MeasuredAll: "Container resizes"
    MeasuredPrefix --> MeasuredAll: "Container grows"
    MeasuredPrefix --> MeasuredPrefix: "Container shrinks"
    MeasuredAll --> Unmeasured: "Measurement elements unavailable"
    MeasuredPrefix --> Unmeasured: "Measurement elements unavailable"
```

## Consumer Rendering Contract

The hook returns refs, but it does not render any elements itself. A consumer must render the visible row and the measurement layer. The measurement layer should use `MEASURE_LAYER_CLASS`, or equivalent CSS that keeps its contents out of sight and clips their width.

A conceptual integration looks like this:

```tsx
const {
  visibleCount,
  middleRef,
  measureRef,
  textMeasureRef,
  badgeRef,
  inputRef,
} = useAutoLimitTags({
  count: tags.length,
  limitTags: 'auto',
  placeholder: 'Add a tag',
  reserveInputWidth: true,
});

const visibleTags = tags.slice(0, visibleCount);
const hiddenCount = tags.length - visibleCount;
```

The exact chip, input, and badge components remain the responsibility of the consuming UI. The consumer should ensure that:

- `middleRef` is attached to the element whose width determines the row's capacity.
- `measureRef` has one child per tag and uses the same relevant styling as visible tags.
- `textMeasureRef` contains the same placeholder text used by the input.
- `badgeRef` is attached to the actual overflow badge, not a differently styled approximation.
- `inputRef` points to the autocomplete input whose minimum width should be preserved.
- The visible row is single-line and uses the same gap and padding that the hook reads.

## Lifecycle and React Behavior

The hook uses `useRef` for all DOM handles, `useState` for the latest measured count, `useCallback` for the recalculation function, and one `useEffect` for observer setup and cleanup.

```mermaid
sequenceDiagram
    participant Consumer as "Consumer component"
    participant Hook as "useAutoLimitTags"
    participant DOM as "Rendered measurement DOM"
    participant Observer as "ResizeObserver"
    Consumer->>Hook: "Provide count and layout options"
    Hook-->>Consumer: "Return visibleCount and refs"
    Consumer->>DOM: "Render row, tag copies, placeholder, badge, and input"
    Hook->>Observer: "Observe middleRef in auto mode"
    Observer->>Hook: "Deliver initial or resize notification"
    Hook->>DOM: "Read CSS metrics and offsetWidth values"
    Hook-->>Consumer: "Update measured count"
    Consumer->>DOM: "Render the visible tag prefix and overflow badge"
    Consumer->>Observer: "Unmount or change mode"
    Observer-->>Hook: "Disconnect observer"
```

Important lifecycle details:

- In fixed mode, the effect returns without observing the DOM.
- In automatic mode, the observer is disconnected during cleanup.
- A missing container or measurement layer sets the internal measured value to `null`.
- A zero tag count sets the measured value to `0` once the required measurement elements exist.
- The hook does not synchronously set state from the effect body; it relies on the observer notification for mount-time measurement.

## Styling and Layout Requirements

The calculation is only as accurate as the relationship between visible elements and measurement elements. The middle zone should have the final layout styles applied before measurement. In particular, its computed `paddingLeft`, `paddingRight`, and `gap` are part of the calculation.

The measurement layer class exported by the module is:

```text
pointer-events-none invisible absolute left-0 top-0 -z-10 h-0 w-0 overflow-hidden
```

This layer has two goals:

1. Keep measurement copies available for layout APIs such as `offsetWidth`.
2. Clip them so long chip rows cannot stretch a modal, page, or other scrolling ancestor.

The consumer should keep the measurement copies visually and spatially isolated while preserving their natural widths. If the measurement copies are styled differently from visible chips, the calculated prefix may not match the rendered row.

## Edge Cases and Fallbacks

| Situation | Behavior |
| --- | --- |
| `limitTags` is numeric | Returns `Math.min(limitTags, count)` without DOM measurement. |
| `count` is zero and measurement elements exist | Sets the measured count to `0`. |
| Measurement elements are not mounted | Uses the automatic-mode fallback of `count` for `visibleCount`. |
| Placeholder span is unavailable | Uses a `60` pixel fallback for input width. |
| Input is unavailable | Uses a `60` pixel fallback for input minimum width. |
| Overflow badge is unavailable | Uses a `40` pixel fallback for badge width. |
| Tag widths exceed available space | Returns zero or more tags according to the fitted prefix, never a negative count. |
| Tag collection shrinks before remeasurement | Clamps `visibleCount` to the current `count`. |
| Pure chip row without an input | Set `reserveInputWidth` to `false` to avoid reserving input width and its preceding gap. |
| Container changes size | `ResizeObserver` recalculates the automatic limit. |

## Performance Characteristics

The hook performs a linear scan over the measurement children during each recalculation:

- One pass computes the total width for the all-tags-fit check.
- If overflow exists, a second pass finds the fitting prefix.

The DOM work is proportional to the number of tags, and recalculation is driven by container resize notifications rather than a continuous animation loop. Fixed numeric limits avoid all measurement work.

The implementation intentionally uses one observer effect. The observer's initial notification supplies the mount-time calculation, while changes to `count`, `placeholder`, or `reserveInputWidth` change the callback identity and cause the observation effect to be refreshed.

## Integration Guidance

Use automatic mode when chip widths, responsive layout, or available container width vary. Use a fixed limit when a product requirement calls for a predictable number of visible tags regardless of available space.

For reliable integration:

1. Render the measurement layer whenever automatic measurement is enabled.
2. Keep all measurement copies in the same order as the visible tag collection.
3. Apply matching chip styles to visible and measured tags.
4. Use the actual overflow badge for `badgeRef` so its width includes the real typography and padding.
5. Set `reserveInputWidth` to `false` for a row that has no input.
6. Treat `visibleCount` as a rendering result, not as a mutation of the underlying tags.
7. Derive the overflow quantity from the current collection and returned count, for example `tags.length - visibleCount`.

## Limitations

Ui Auto Limit Tags Hooks measures horizontal geometry only. It does not:

- Render tags, inputs, or badges.
- Decide whether a tag is removable or selectable.
- Manage tag data or selection state.
- Persist the selected tags.
- Fetch tag options.
- Detect semantic truncation inside an individual tag.
- Choose tags based on priority or importance.
- Observe changes to tag content unless those changes affect the measured layout or the hook's inputs cause the observer effect to refresh.

The consumer remains responsible for rendering accessible controls, announcing overflow, and ensuring that the measurement copies accurately represent the visible tags.

## Source Reference

The implementation and inline behavioral comments are maintained in the OpenFrame OSS Library:

- [`use-auto-limit-tags.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-auto-limit-tags.ts)

The hook is consumed by OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` artifact. No additional local module documentation links are included here because no sibling documentation files were verified as part of this generation run.
