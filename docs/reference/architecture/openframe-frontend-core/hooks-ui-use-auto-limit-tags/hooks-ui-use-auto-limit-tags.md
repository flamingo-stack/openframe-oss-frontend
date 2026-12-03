# Hooks Ui Use Auto Limit Tags

The Hooks Ui Use Auto Limit Tags module provides a React hook for displaying as many tags as can fit on one line. It supports either a caller-specified maximum or DOM-based measurement that accounts for the container’s width, spacing, padding, tag widths, overflow-badge width, and optional autocomplete input space.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in this repository. Its implementation is available in the [shared library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-auto-limit-tags.ts).

## Module Role

Hooks Ui Use Auto Limit Tags is a presentation-layer layout utility. It does not fetch data, mutate tag records, or render tags itself. Instead, it coordinates measurements between a consumer-rendered tag row and hidden measurement elements, then returns the number of tags that the consumer should render visibly.

The hook is appropriate for compact tag editors, autocomplete fields, and chip rows where overflowing tags should be replaced by a `+N` badge. A consumer remains responsible for rendering the visible tags, the overflow badge, the input, and the measurement copies.

## Public Components

The module exposes two TypeScript interfaces and one hook implementation.

| Component | Kind | Responsibility |
| --- | --- | --- |
| `UseAutoLimitTagsOptions` | Interface | Describes tag count, limiting mode, placeholder text, and input-space behavior. |
| `UseAutoLimitTagsReturn` | Interface | Describes the visible count and the DOM refs required for measurement. |
| `useAutoLimitTags` | Hook | Computes the number of tags that fit and returns the refs used by the consumer. |

The source file also exports `MEASURE_LAYER_CLASS`, a CSS class string intended for the hidden measurement layer. The class keeps measurement content invisible, non-interactive, absolutely positioned, zero-sized, and clipped so oversized tag copies cannot widen a parent or introduce horizontal scrolling.

## Input Contract

`useAutoLimitTags` accepts `UseAutoLimitTagsOptions`:

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `count` | `number` | Required | Total number of tags available to render. |
| `limitTags` | `number \| 'auto'` | `'auto'` | Uses a fixed maximum when numeric, or enables DOM-based measurement when set to `'auto'`. |
| `placeholder` | `string` | `''` | Placeholder text measured to reserve input width in automatic mode. |
| `reserveInputWidth` | `boolean` | `true` | Reserves space for an autocomplete input and its preceding gap. Set to `false` for a chip-only row. |

The `placeholder` value is included in the hook’s recalculation dependencies. The consumer must render that text in the element referenced by `textMeasureRef` so its actual width can be measured.

## Output Contract

The hook returns `UseAutoLimitTagsReturn`:

| Output | Type | Purpose |
| --- | --- | --- |
| `visibleCount` | `number` | Number of tags the consumer should display in the visible row. |
| `middleRef` | `RefObject<HTMLDivElement \| null>` | References the constrained zone containing tags and, when applicable, the input. |
| `measureRef` | `RefObject<HTMLDivElement \| null>` | References the off-screen container containing one measurement copy for every tag. |
| `textMeasureRef` | `RefObject<HTMLSpanElement \| null>` | References the hidden placeholder measurement span. |
| `badgeRef` | `RefObject<HTMLButtonElement \| null>` | References the `+N` overflow badge used to measure its width. |
| `inputRef` | `RefObject<HTMLInputElement \| null>` | References the input whose CSS `min-width` is reserved. |

The `middleRef` container should provide the layout metrics the hook reads, including `overflow-hidden`, padding, and gap. The measurement elements must be present when automatic measurement is enabled.

## Architecture Overview

The hook separates layout measurement from visible rendering. The consumer owns the rendered UI, while the hook observes the middle zone and derives a count from the measured DOM elements.

```mermaid
flowchart LR
    Options["Hook options"] --> Hook["useAutoLimitTags"]
    Middle["Constrained tag zone"] --> Hook
    Copies["Hidden copies of all tags"] --> Hook
    Placeholder["Hidden placeholder span"] --> Hook
    Badge["Overflow badge"] --> Hook
    Input["Autocomplete input"] --> Hook
    Hook --> Count["visibleCount"]
    Hook --> Refs["Measurement refs"]
    Count --> Visible["Consumer renders visible tags"]
    Refs --> DOM["Consumer attaches refs to DOM"]
```

## Measurement Lifecycle

Automatic mode uses one `useEffect` and a `ResizeObserver`. The observer’s initial notification provides the first measurement after the observed element is attached. Recalculation also occurs when the callback identity changes because `count`, `placeholder`, or `reserveInputWidth` changes.

```mermaid
sequenceDiagram
    participant Consumer
    participant Hook
    participant Observer
    participant Browser
    Consumer->>Hook: Render with options and returned refs
    Consumer->>Browser: Attach middle, tag-copy, placeholder, badge, and input elements
    Hook->>Observer: Observe middle zone
    Observer->>Hook: Report initial or resized layout
    Hook->>Browser: Read CSS metrics and element widths
    Browser-->>Hook: Return width, padding, gap, and min-width values
    Hook->>Hook: Derive the fitting tag count
    Hook-->>Consumer: Expose updated visibleCount
```

When `limitTags` is numeric, the hook does not create an observer or read the DOM. It computes `Math.min(limitTags, count)` directly from props.

## Automatic Measurement Algorithm

The automatic path follows these stages:

1. **Resolve required elements.** If either `middleRef.current` or `measureRef.current` is unavailable, the hook clears its measured value. Until a usable measurement exists, `visibleCount` falls back to the full `count`.
2. **Handle an empty collection.** When `count` is zero, the measured count becomes zero.
3. **Read container metrics.** The hook reads left padding, right padding, gap, and `clientWidth` from the middle zone using `getComputedStyle` and the DOM.
4. **Reserve input space when enabled.** With `reserveInputWidth: true`, it measures the placeholder text and reads the input’s CSS `min-width`. The reserved width is the larger of `text width + 8` pixels and the input minimum width. One gap is also reserved before the input.
5. **Calculate available tag space.** Available space is the middle-zone width minus horizontal padding, optional input width, and optional trailing gap.
6. **Measure all tags.** Every child of `measureRef` contributes its `offsetWidth`. The consumer should render the copies in the same visual order as the tags.
7. **Keep all tags when possible.** The hook sums tag widths and inter-tag gaps. If the total fits, it returns the full count.
8. **Reserve overflow-badge space when needed.** If not all tags fit, it subtracts the measured badge width and one gap from the available width.
9. **Fit tags in order.** It walks the measured widths from the first tag onward and stops before the next tag would exceed the space remaining beside the badge.
10. **Clamp the result.** The result is never negative, and the returned count is clamped to `count` to avoid transient negative overflow values while a shrinking collection is being remeasured.

The calculation treats tag order as significant: it preserves the leading tags and summarizes the remainder with the overflow badge.

```mermaid
flowchart TD
    Start["Start recalculation"] --> Ready{"Required refs available?"}
    Ready -->|"No"| Reset["Clear measured count"]
    Ready -->|"Yes"| Empty{"Count is zero?"}
    Empty -->|"Yes"| Zero["Set measured count to zero"]
    Empty -->|"No"| Metrics["Read width, padding, and gap"]
    Metrics --> InputCheck{"Reserve input width?"}
    InputCheck -->|"Yes"| Reserve["Reserve placeholder or input minimum and one gap"]
    InputCheck -->|"No"| Available["Calculate available tag width"]
    Reserve --> Available
    Available --> TagWidths["Read every tag copy width"]
    TagWidths --> AllFit{"Do all tags fit?"}
    AllFit -->|"Yes"| ShowAll["Show all tags"]
    AllFit -->|"No"| BadgeSpace["Subtract overflow-badge width and gap"]
    BadgeSpace --> Prefix["Fit the leading tag prefix"]
    Prefix --> Result["Return visibleCount"]
```

## Fixed-Limit Mode

A numeric `limitTags` value is a maximum, not a requested visible count that can exceed the available data. The hook returns the smaller of the configured limit and `count`:

```text
visibleCount = min(limitTags, count)
```

This mode is useful when the layout is already controlled by another component or when a deterministic count is preferred over responsive measurement. The DOM refs are still returned so the same consumer wiring can be used, but no measurement is required for the fixed result.

## Automatic Mode Fallbacks

Automatic measurement is intentionally tolerant of incomplete render phases:

- Before the required elements are mounted, `measuredCount` is `null` and `visibleCount` temporarily equals `count`.
- If the tag count is zero, `visibleCount` becomes zero after recalculation.
- If the placeholder span is absent, a fallback text width of 60 pixels is used.
- If the input is absent or its `min-width` cannot be parsed, a fallback input minimum width of 60 pixels is used.
- If the overflow badge is absent, a fallback badge width of 40 pixels is used.
- Invalid or unavailable CSS numeric values for padding, gap, or input minimum width resolve to zero where appropriate, or to the documented input fallback.

These fallbacks allow the hook to remain usable during initial mounting, while correct consumer ref attachment provides the most accurate result.

## Consumer Integration

A consumer should attach every returned ref to the corresponding element and render all tag copies in the hidden measurement layer. The visible row can then render the first `visibleCount` tags and use the remaining count for the overflow badge.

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

const hiddenMeasureClass = MEASURE_LAYER_CLASS;

return (
  <div ref={middleRef} className="overflow-hidden">
    <div ref={measureRef} className={hiddenMeasureClass} aria-hidden="true">
      {tags.map((tag) => (
        <Tag key={tag.id} {...tag} />
      ))}
    </div>

    <span ref={textMeasureRef} className={hiddenMeasureClass} aria-hidden="true">
      Add a tag
    </span>

    {tags.slice(0, visibleCount).map((tag) => (
      <Tag key={tag.id} {...tag} />
    ))}

    {tags.length > visibleCount && (
      <button ref={badgeRef} type="button">
        +{tags.length - visibleCount}
      </button>
    )}

    <input ref={inputRef} placeholder="Add a tag" />
  </div>
);
```

The example illustrates the wiring contract; the actual tag component and row styling remain the responsibility of the consumer. In particular, the measurement copies should have the same effective styling as the visible tags so their `offsetWidth` values represent the displayed chips.

## Pure Chip Rows

For a row without an autocomplete input, pass `reserveInputWidth: false`. In that mode the hook does not reserve placeholder width, input minimum width, or the gap before an input. The available width is shared only by tag chips and, when necessary, the overflow badge.

```tsx
const tagLayout = useAutoLimitTags({
  count: tags.length,
  limitTags: 'auto',
  reserveInputWidth: false,
});
```

The consumer should omit the input-specific measurement element when no input exists. The hook still returns `textMeasureRef` and `inputRef` for a consistent return shape, but they do not affect calculations when input reservation is disabled.

## Responsiveness And Recalculation

The `ResizeObserver` watches only the element attached to `middleRef`. A change to that element’s content width, such as a responsive breakpoint or a resized panel, triggers recalculation. The hook also re-establishes the observer when the recalculation callback changes due to `count`, `placeholder`, or `reserveInputWidth` changes.

Because the hook reads computed styles at measurement time, it adapts to the active padding and gap values rather than relying on hard-coded layout constants. The fixed-limit path does not respond to layout changes because its result is determined entirely by props.

## State And Rendering Behavior

The hook stores only `measuredCount`:

- `null` means that automatic measurement has not completed or the required measurement container is unavailable.
- A non-negative number represents the latest automatic measurement.

`visibleCount` is derived during render rather than written into state. This keeps the full-count initial fallback and the count clamp synchronous with current props. In particular, when `count` shrinks before a new observer notification arrives, `Math.min(measuredCount, count)` prevents a temporarily stale measurement from producing a negative `count - visibleCount` overflow value.

## Performance Characteristics

The hook performs a linear pass over the measurement copies when automatic mode recalculates:

- One pass sums all tag widths to check whether every tag fits.
- If overflow exists, a second pass finds the largest fitting leading prefix.

The measurement layer is clipped and zero-sized from the layout perspective, so it does not participate in normal page geometry. The observer is disconnected during effect cleanup, preventing retained observers after unmount or option changes.

## Accessibility And Interaction Considerations

The hook itself has no interactive behavior and does not assign accessibility semantics. Consumers should:

- Mark off-screen measurement copies and placeholder text as hidden from assistive technology.
- Ensure that the visible overflow badge has an accessible label that explains the hidden tag count or provides a way to inspect the hidden tags.
- Keep the measurement copies visually equivalent in width to the visible tags without exposing duplicate content to keyboard navigation.
- Attach `badgeRef` to the actual badge element whose width is used in the layout, rather than to a different control with unrelated styling.

## Failure Modes And Diagnostics

Unexpected results usually indicate a mismatch between the consumer’s DOM and the hook’s measurement contract.

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| All tags appear briefly before settling | Measurement refs are not mounted on the first render | Confirm that `middleRef` and `measureRef` are attached during the automatic-mode render. |
| Too few tags fit | Measurement copies are wider than visible tags | Compare styling, padding, font, and content between the copies and visible tags. |
| Input overlaps the last tag | Input reservation is disabled or the input’s `min-width` is not represented | Use `reserveInputWidth: true` and attach `inputRef` to the real input. |
| Overflow badge overlaps a tag | `badgeRef` is missing or attached to an element with different dimensions | Attach it to the rendered `+N` badge and ensure it has its final styles. |
| A parent gains horizontal scrolling | Measurement copies are not clipped | Apply `MEASURE_LAYER_CLASS` or equivalent zero-sized, clipped styles to the measurement layer. |
| A shrinking list shows an invalid overflow amount | Consumer calculates the badge count from an un-clamped external value | Use the returned `visibleCount` and calculate `count - visibleCount`. |

## Testing Guidance

Tests for consumers of Hooks Ui Use Auto Limit Tags should cover both arithmetic and layout-driven paths:

1. A fixed numeric limit smaller than `count`.
2. A fixed numeric limit greater than `count`.
3. An empty tag collection.
4. Automatic mode where all tags fit.
5. Automatic mode where the overflow badge reduces the fitting prefix.
6. Automatic mode with and without reserved input width.
7. Responsive resizing of the `middleRef` container.
8. A shrinking `count` while the previous measurement is still current.
9. Missing measurement elements during the initial render.
10. Cleanup of the `ResizeObserver` when the component unmounts.

A DOM test should provide deterministic `clientWidth`, `offsetWidth`, computed padding, computed gap, and input `min-width` values. A browser-like environment is preferable for validating observer notifications and the relationship between the visible row and its hidden measurement copies.

## Dependency And Ownership Context

The module is not implemented in the application repository itself. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library, pinned for this repository through the package preview version `0.0.977`. The shared library owns the hook’s implementation and public types; application code owns ref attachment, tag rendering, styling, and accessibility semantics.

The hook has no runtime dependency on backend services, GraphQL operations, NATS, or persistent storage. Its runtime inputs are React props and browser layout APIs: refs, computed CSS, element dimensions, and `ResizeObserver`.

## Summary

Hooks Ui Use Auto Limit Tags provides a reusable boundary between tag-row layout and tag rendering. Numeric limits offer predictable arithmetic, while automatic mode measures the actual responsive layout. Correctly attaching the returned refs and rendering faithful hidden copies allows the hook to preserve as many leading tags as possible while reserving space for an input and an overflow badge when needed.
