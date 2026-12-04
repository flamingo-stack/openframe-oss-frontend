# Ui Truncate Text

The Ui Truncate Text module provides a reusable React text presentation component for displaying long labels, titles, and descriptions within constrained layouts. It combines ODS typography and tone classes with responsive truncation, overflow-aware tooltips, semantic trigger elements, and loading skeletons.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is in [`truncate-text.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/truncate-text.tsx).

## Purpose And Scope

Ui Truncate Text solves three related presentation problems:

- It keeps text inside a single-line or multi-line layout boundary.
- It reveals the complete value through a `FloatingTooltip` only when the rendered text actually overflows.
- It preserves the surrounding layout while data is loading by rendering an ODS-aligned `TextLineSkeleton`.

The module is presentation-only. It does not fetch data, modify text content, navigate, or manage application state beyond the overflow measurement delegated to `useIsTruncated` and tooltip state managed by `FloatingTooltip`.

## Architecture Overview

The component is a thin composition layer around shared frontend-core primitives. The caller supplies a string and presentation options; the component selects classes, measures the rendered span, and delegates interaction and loading behavior to shared dependencies.

```mermaid
flowchart TD
    Caller["OpenFrame caller"] --> TruncateText["TruncateText"]
    TruncateText --> Measure["useIsTruncated"]
    TruncateText --> Tooltip["FloatingTooltip"]
    TruncateText --> LoadingScope["useLoadingScope"]
    LoadingScope --> Skeleton["TextLineSkeleton"]
    TruncateText --> Classes["ODS classes via cn"]
    Measure --> Overflow["Overflow state"]
    Overflow --> Tooltip
    Tooltip --> Trigger["Configured trigger wrapper"]
    Tooltip --> FullValue["Full tooltip content"]
```

### Runtime Ownership

| Concern | Implementation | Responsibility |
| --- | --- | --- |
| Text component and prop contract | `TruncateText` and `TruncateTextProps` | Selects the rendered structure and presentation options. |
| Typography and tone | `VARIANT_CLASS` and `TONE_CLASS` | Maps public options to ODS utility classes. |
| Single-line truncation | `truncate block` | Produces a single-line ellipsis-compatible text surface. |
| Multi-line truncation | `LINE_CLAMP_CLASS` | Selects `line-clamp-2` through `line-clamp-6`. |
| Overflow detection | `useIsTruncated` | Compares rendered dimensions and observes resize changes. |
| Tooltip behavior | `FloatingTooltip` | Handles hover, visible keyboard focus, dismissal, placement, and viewport-aware positioning. |
| Loading presentation | `useLoadingScope` and `TextLineSkeleton` | Replaces the text with a type- and line-count-aware skeleton. |
| Class merging | `cn` | Combines conditional classes using `clsx` and Tailwind merge semantics. |

## Public API

### TruncateTextProps

`TruncateTextProps` is the primary public contract. The component requires `children` to be a string because the same value is used for measuring and, by default, tooltip content.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `string` | Required | Text rendered inside the truncation span. |
| `tooltip` | `ReactNode` | `children` | Replacement content shown in the tooltip when truncation is detected. |
| `className` | `string` | None | Additional classes applied to the inner text span after the built-in typography and truncation classes. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'top'` | Preferred tooltip placement. `FloatingTooltip` may flip or shift it to remain visible. |
| `lines` | `1 \| 2 \| 3 \| 4 \| 5 \| 6` | `1` | Maximum visible line count. `1` uses single-line truncation; higher values use the matching line-clamp utility. |
| `variant` | `'h1' \| 'h2' \| 'h3' \| 'h4' \| 'h5' \| 'h6'` | `'h4'` | ODS typography size and line-height token. |
| `tone` | `'primary' \| 'secondary'` | `'primary'` | ODS text color token. |
| `mono` | `boolean` | `false` | Adds the monospace font family without changing the selected typography size. |
| `triggerClassName` | `string` | None | Classes applied to the tooltip trigger wrapper. Use this for layout participation such as `flex-1`; the built-in `min-w-0 max-w-full` remains present. |
| `as` | `'div' \| 'span'` | `'div'` | Element used for the tooltip trigger and loading skeleton. Use `'span'` where a block element would be invalid. |
| `loading` | `boolean` | `false` | Forces the loading skeleton regardless of loading-scope state. |

The file also exports the `TruncateTextVariant` and `TruncateTextTone` type aliases for consumers that need to derive or annotate these options.

## Rendering Model

The component renders one of two branches.

### Loading Branch

Loading is true when either of the following is true:

- The explicit `loading` prop is true.
- A loading scope is active and `children` is empty.

The loading branch returns `TextLineSkeleton` with the selected typography type, line count, trigger element type, and a `w-3/4` width class. The skeleton is marked `aria-hidden` by `TextLineSkeleton`, so it does not expose placeholder content as meaningful text to assistive technology.

An empty string outside an active loading scope is not automatically treated as loading. This allows an intentionally empty value to render as ordinary text.

### Loaded Branch

The loaded branch wraps the inner text span in `FloatingTooltip`:

1. `useIsTruncated` receives the text value and a multiline flag derived from `lines > 1`.
2. The inner span receives the selected typography, tone, optional monospace, and truncation classes.
3. The wrapper receives `min-w-0 max-w-full`, allowing it to shrink inside flex and grid layouts.
4. The tooltip is disabled unless the measurement hook reports overflow.
5. Tooltip content defaults to the complete `children` value, or uses the supplied `tooltip` node.

```mermaid
flowchart TD
    Start["Render TruncateText"] --> Scope["Read loading scope"]
    Scope --> LoadingDecision{"Loading requested?"}
    LoadingDecision -->|"Yes"| RenderSkeleton["Render TextLineSkeleton"]
    LoadingDecision -->|"No"| MeasureText["Measure inner text span"]
    MeasureText --> LineMode{"One line or multiple lines?"}
    LineMode -->|"One line"| SingleLine["Apply truncate block"]
    LineMode -->|"Multiple lines"| MultiLine["Apply line-clamp-N"]
    SingleLine --> OverflowCheck["Check rendered overflow"]
    MultiLine --> OverflowCheck
    OverflowCheck --> TooltipDecision{"Text overflows?"}
    TooltipDecision -->|"Yes"| EnabledTooltip["Enable FloatingTooltip"]
    TooltipDecision -->|"No"| DisabledTooltip["Keep FloatingTooltip disabled"]
```

## Truncation Behavior

### Single-Line Mode

When `lines` is `1`, the component applies `truncate block` to the inner span. The trigger wrapper is independently constrained with `min-w-0 max-w-full`. This separation is important in flex and grid rows: the wrapper can shrink, while the inner span provides the ellipsis behavior.

### Multi-Line Mode

When `lines` is greater than `1`, the component maps the value directly to one of `line-clamp-2`, `line-clamp-3`, `line-clamp-4`, `line-clamp-5`, or `line-clamp-6`. The overflow hook switches from width measurement to height measurement in this mode.

### Overflow Measurement

`useIsTruncated` measures after the element is mounted:

- Single-line mode compares `scrollWidth` with `clientWidth`.
- Multi-line mode compares `scrollHeight` with `clientHeight`.
- A one-pixel tolerance prevents sub-pixel rounding from incorrectly enabling a tooltip.
- A `ResizeObserver` rechecks the value when the element changes size.
- Environments without `ResizeObserver`, such as some test environments, receive a one-time measurement.

The tooltip is therefore not shown merely because a value is long. It is shown only when the actual rendered dimensions indicate that content is hidden.

## Tooltip Interaction

`FloatingTooltip` receives the complete value and the requested side. It is disabled while the text fits. When enabled, the shared tooltip primitive:

- Opens on hover without reacting to pointer movement after entry.
- Opens for visible keyboard focus.
- Supports dismissal behavior supplied by the floating interaction layer.
- Uses a portal so the tooltip is not constrained by the caller's stacking or overflow context.
- Flips and shifts placement when viewport space is limited.
- Constrains tall content and allows it to scroll.
- Preserves line breaks and permits long unbroken values to wrap through `whitespace-pre-line` and `overflow-wrap:anywhere`.

The trigger is a `div` by default. Selecting `as="span"` makes the trigger inline-block and aligns it to the bottom so the component can be used inside paragraphs, headings, or other inline contexts without introducing an invalid block element.

## Styling And Class Precedence

The implementation builds the inner span classes in this order:

1. ODS typography class from `variant`.
2. ODS tone class from `tone`.
3. `font-mono` when `mono` is enabled.
4. The single-line or multi-line truncation class.
5. The caller's `className`.

Because `className` is passed last to `cn`, consumer classes can override compatible utility choices according to the project's Tailwind merge configuration. `triggerClassName` is separate and affects the wrapper rather than the text itself.

The wrapper always includes `min-w-0 max-w-full`. Additional trigger classes are merged after those defaults, so callers can add layout behavior while retaining the component's shrink-and-truncate foundation unless they deliberately override it.

## Usage Patterns

### Default Single-Line Label

```tsx
<TruncateText>{name}</TruncateText>
```

This uses the `h4` typography variant, primary tone, one line, and the text itself as tooltip content when it overflows.

### Secondary Caption With Monospace Text

```tsx
<TruncateText variant="h6" tone="secondary" mono>
  {identifier}
</TruncateText>
```

This is suitable for compact identifiers or technical values where the caller wants the smaller ODS type step and monospace family.

### Multi-Line Description

```tsx
<TruncateText lines={3} tooltip={descriptionHelp}>
  {description}
</TruncateText>
```

The visible content is limited to three lines. The custom tooltip is used only when the rendered description exceeds that limit.

### Flex Row Integration

```tsx
<div className="flex items-center">
  <TruncateText triggerClassName="flex-1" className="block">
    {longLabel}
  </TruncateText>
</div>
```

The `flex-1` class belongs on `triggerClassName` because the wrapper is the flex item. Applying it only to the inner text span does not give the layout engine the correct shrink boundary.

### Inline-Safe Rendering

```tsx
<p>
  Current device: <TruncateText as="span">{deviceName}</TruncateText>
</p>
```

Use `as="span"` when the surrounding markup is an inline context.

### Explicit Loading State

```tsx
<TruncateText variant="h5" lines={2} loading>
  {value}
</TruncateText>
```

The component renders a two-line skeleton until the caller removes `loading`.

## Dependency And Data Flow

The component has no network or persistence dependencies. Its runtime data flow is local to the rendered text and layout:

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Truncate as "TruncateText"
    participant Measure as "useIsTruncated"
    participant Tooltip as "FloatingTooltip"
    participant Layout as "Browser layout"
    Caller->>Truncate: "Render string and options"
    Truncate->>Measure: "Attach ref and pass value"
    Measure->>Layout: "Read client and scroll dimensions"
    Layout-->>Measure: "Return rendered dimensions"
    Measure-->>Truncate: "Return isTruncated"
    Truncate->>Tooltip: "Enable or disable tooltip"
    Tooltip-->>Caller: "Render text and optional tooltip"
```

The `loading` path bypasses tooltip measurement and returns the skeleton immediately. The loaded path does not transform the string, so the tooltip can faithfully expose the complete source value.

## Accessibility And Semantic Considerations

- Use `as="span"` in inline-only contexts to avoid inserting a block element where it is invalid.
- The tooltip trigger remains the element that participates in the caller's layout, making `triggerClassName` the correct place for flex and grid sizing.
- Keyboard focus is supported by the shared `FloatingTooltip` implementation when the trigger is focusable through the resulting DOM and interaction context.
- Loading placeholders are hidden from assistive technology by `TextLineSkeleton`.
- The component does not add an accessible name or alternate text for the value; callers should provide surrounding labels or semantic context where needed.
- A custom `tooltip` is presentation content. It should not be the only place where essential information is conveyed.

## Testing And Maintenance Guidance

When changing this module, verify the following scenarios:

1. A short one-line value does not open a tooltip.
2. A value that exceeds the wrapper width opens a tooltip with the full value.
3. Resizing the wrapper updates the tooltip enabled state.
4. Two- through six-line modes use height-based overflow detection and the matching clamp class.
5. `triggerClassName` controls the wrapper while `className` controls the inner text span.
6. `as="span"` works in inline contexts and keeps the inner span measurable.
7. Explicit loading renders a skeleton even when children are non-empty.
8. An empty value renders a skeleton only inside an active loading scope.
9. Custom tooltip content replaces the default string without changing truncation detection.
10. Layout behavior remains correct in flex and grid rows.

The module should continue to delegate tooltip positioning, interaction, and loading-skeleton geometry to the shared frontend-core primitives rather than duplicating those behaviors locally.

## Source And Artifact Context

Ui Truncate Text is not implemented as an application-local module in OpenFrame OSS Frontend. It is part of the consumed `@flamingo-stack/openframe-frontend-core` package from OpenFrame OSS Library. The frontend consumes that artifact at the pinned package URL recorded for the application, while the source implementation and its shared dependencies are maintained in the library repository.
