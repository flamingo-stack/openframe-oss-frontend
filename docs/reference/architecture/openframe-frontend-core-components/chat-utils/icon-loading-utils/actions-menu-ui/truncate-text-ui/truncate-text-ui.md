# Truncate Text Ui

The Truncate Text Ui module provides a reusable React text presentation component for displaying ODS-styled text within constrained layouts. It applies single-line ellipsis or multi-line clamping, detects whether the rendered value is actually clipped, and exposes the complete value through a floating tooltip only when necessary.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in this repository. The source implementation is [`truncate-text.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/truncate-text.tsx).

## Module Position

Truncate Text Ui is a leaf UI module under the shared OpenFrame frontend component library. It does not own application data, navigation, persistence, or network communication. Its responsibilities are limited to presentation, layout-aware overflow detection, tooltip behavior, and loading placeholders.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Truncate["Truncate Text Ui"]
    Truncate --> Typography["ODS Typography Classes"]
    Truncate --> Overflow["useIsTruncated"]
    Truncate --> Tooltip["FloatingTooltip"]
    Truncate --> Loading["Loading Scope and TextLineSkeleton"]
```

## Responsibilities

- Render a string using an ODS typography variant and text tone.
- Limit the visible content to one or more lines.
- Detect overflow using the rendered element's dimensions rather than assuming that truncation occurred.
- Show the full value in a tooltip only when the text is truncated.
- Preserve shrinkability in flex and grid layouts through `min-w-0` and `max-w-full` on the tooltip trigger.
- Support block and inline-compatible trigger elements.
- Render a type-aware skeleton while the value is being read or while an explicit loading state is active.

The component deliberately accepts `children: string`, rather than arbitrary renderable content, because overflow measurement and the default tooltip value both depend on a text value.

## Architecture Overview

The component has two rendering paths: a loading path and a content path. The loading path returns before creating the truncation ref or tooltip. The content path measures the inner text span, then passes the result to `FloatingTooltip` to control whether the complete text is discoverable.

```mermaid
flowchart TD
    Props["TruncateText Props"] --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| Skeleton["TextLineSkeleton"]
    LoadingCheck -->|"No"| Mode["Choose Single-Line or Multi-Line Mode"]
    Mode --> Measure["useIsTruncated Measures Inner Span"]
    Measure --> Trigger["FloatingTooltip Trigger Wrapper"]
    Trigger --> Text["ODS-Styled Text Span"]
    Measure --> TooltipState["disabled = Not Truncated"]
    TooltipState --> Tooltip["Full Text Tooltip When Needed"]
```

## Public Contract

### Truncate Text Props

The exported `TruncateTextProps` interface defines the component's public inputs.

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `children` | `string` | Required | Text to render and, when `tooltip` is omitted, text to show in the tooltip. |
| `tooltip` | `ReactNode` | `children` | Alternate tooltip content. It can be richer than the displayed string. |
| `className` | `string` | None | Classes applied to the inner text span after variant, tone, font, and truncation classes. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'top'` | Preferred tooltip placement. The tooltip implementation may reposition it to remain visible. |
| `lines` | `1 \| 2 \| 3 \| 4 \| 5 \| 6` | `1` | One line uses ellipsis truncation; values from two through six use the corresponding line clamp. |
| `variant` | `'h1' \| 'h2' \| 'h3' \| 'h4' \| 'h5' \| 'h6'` | `'h4'` | Selects the ODS typography size class. |
| `tone` | `'primary' \| 'secondary'` | `'primary'` | Selects the ODS text color class. |
| `mono` | `boolean` | `false` | Adds the monospace font family while retaining the selected variant size. |
| `triggerClassName` | `string` | None | Classes applied to the tooltip trigger wrapper after built-in sizing classes. |
| `as` | `'div' \| 'span'` | `'div'` | Selects the trigger wrapper element. Use `span` where a block element would be invalid. |
| `loading` | `boolean` | `false` | Forces the skeleton path regardless of loading-scope state or text content. |

The module also exports the `TruncateTextVariant` and `TruncateTextTone` string unions for consumers that need to type configuration objects.

## Rendering Behavior

### Single-Line Text

When `lines` is `1`, the inner span receives `truncate block`. The browser determines whether the content overflows horizontally. The tooltip remains disabled when the complete value fits within the available width.

### Multi-Line Text

When `lines` is greater than `1`, the component maps the value to `line-clamp-2` through `line-clamp-6`. The overflow hook switches from horizontal measurement to vertical measurement so that the tooltip is enabled when the rendered height exceeds the available clamped height.

```mermaid
flowchart TD
    Lines["lines Property"] --> Single{{"Exactly 1?"}}
    Single -->|"Yes"| Horizontal["truncate block"]
    Single -->|"No"| Clamp["line-clamp-N"]
    Horizontal --> Width["Compare scrollWidth and clientWidth"]
    Clamp --> Height["Compare scrollHeight and clientHeight"]
    Width --> OverflowResult["isTruncated"]
    Height --> OverflowResult
    OverflowResult -->|"true"| Enabled["Tooltip Enabled"]
    OverflowResult -->|"false"| Disabled["Tooltip Disabled"]
```

### Trigger Layout

The outer tooltip trigger always receives `min-w-0 max-w-full`. These classes are important in flex and grid layouts: they allow the item to shrink below its content's intrinsic width, which permits ellipsis to occur instead of leaving the text unmeasurably wide or visibly clipped.

When `as="span"`, the trigger additionally receives `inline-block align-bottom`. This keeps the trigger inline-compatible while ensuring that the inner span has a measurable layout box.

`triggerClassName` is merged after the built-in trigger classes, allowing a caller to add layout behavior such as `flex-1` or to override a utility when the surrounding layout requires it.

### Tooltip Behavior

`FloatingTooltip` receives the selected tooltip content and the selected side. Its `disabled` property is the inverse of `isTruncated`; therefore, a tooltip is not shown for text that is already fully visible. The tooltip receives:

- `max-w-xs` to limit its width.
- `whitespace-pre-line` to preserve intentional line breaks.
- `[overflow-wrap:anywhere]` to prevent long unbroken values from escaping the tooltip.

The tooltip is attached to the wrapper rather than the inner text span. This makes the element participating in the caller's flex or grid layout also serve as the interactive reference element.

## Loading Semantics

The component combines two loading signals:

1. `loading`, the explicit prop.
2. `useLoadingScope() && !children`, which treats an empty value inside a loading scope as a value still being read.

If either condition is true, the component returns `TextLineSkeleton` with the selected `variant`, `lines`, and `as` values. The skeleton also receives `w-3/4` and the caller's `triggerClassName`. It does not render a tooltip or an overflow measurement node in this state.

This behavior makes the placeholder preserve the expected typography and approximate vertical footprint. `TextLineSkeleton` marks its output as hidden from assistive technology, because the placeholder is decorative while the actual value is unavailable.

```mermaid
sequenceDiagram
    participant Caller
    participant Truncate as Truncate Text Ui
    participant Scope as Loading Scope
    participant Skeleton as TextLineSkeleton
    participant Measure as useIsTruncated
    participant Tip as FloatingTooltip

    Caller->>Truncate: Render with text and options
    Truncate->>Scope: Read loading scope
    alt Explicit loading or empty scoped text
        Scope-->>Truncate: Loading is active
        Truncate->>Skeleton: Render type, lines, and trigger element
        Skeleton-->>Caller: Accessible-hidden placeholder
    else Content is available
        Scope-->>Truncate: Loading is inactive
        Truncate->>Measure: Register inner span and overflow mode
        Measure-->>Truncate: isTruncated
        Truncate->>Tip: Render content and inverse disabled state
        Tip-->>Caller: Text with conditional tooltip
    end
```

## Dependency Roles

### `useIsTruncated`

The hook supplies a callback ref and an `isTruncated` value. It observes the rendered element with `ResizeObserver` when available and rechecks when the text value or multiline mode changes. Single-line mode compares width; multiline mode compares height. The hook uses a small tolerance for sub-pixel layout rounding and falls back to one measurement when `ResizeObserver` is unavailable.

The module passes `children` as the measured value dependency and passes `{ multiline: lines > 1 }`, ensuring that changing either the text or the truncation mode causes a fresh measurement.

### `cn`

The class helper combines conditional classes and merges Tailwind-style conflicts. It is used for both the inner text span and the tooltip trigger so caller-provided classes can be composed with the module defaults.

### `FloatingTooltip`

The tooltip component supplies the reference wrapper, hover and keyboard-focus behavior, viewport-aware positioning, dismissal, and tooltip semantics. Truncate Text Ui only decides the content, preferred side, styling constraints, and whether the tooltip is enabled.

### `TextLineSkeleton`

The skeleton component renders one to six line-height rows using the selected typography type. Truncate Text Ui delegates placeholder geometry to it instead of duplicating loading markup.

### `useLoadingScope`

The loading-scope hook provides inherited loading state through React context. This lets parent loading boundaries mark empty derived text as still loading without requiring every call site to pass `loading` explicitly.

## Styling Resolution

The component constructs the inner span's classes in this order:

1. ODS variant class from `VARIANT_CLASS`.
2. ODS tone class from `TONE_CLASS`.
3. `font-mono` when `mono` is enabled.
4. `truncate block` for one line, or the selected `line-clamp-N` class for multiple lines.
5. Caller-provided `className`.

Because the final class list is passed through `cn`, utility conflicts are normalized. The caller's inner `className` is therefore the intended extension point for text styling, while `triggerClassName` is the extension point for the surrounding layout item.

## Usage Examples

### Default Single-Line Text

```tsx
<TruncateText>{name}</TruncateText>
```

This uses the `h4` variant, primary tone, one-line ellipsis, and the displayed name as tooltip content when the name overflows.

### Secondary Multi-Line Text

```tsx
<TruncateText variant="h6" tone="secondary" lines={3}>
  {description}
</TruncateText>
```

This renders up to three lines and enables the tooltip when the description exceeds the clamped height.

### Flex-Row Integration

```tsx
<div className="flex items-center">
  <TruncateText triggerClassName="flex-1" as="span">
    {longLabel}
  </TruncateText>
</div>
```

The trigger remains shrinkable because the module supplies `min-w-0 max-w-full`, while `flex-1` makes it consume the available row space.

### Explicit Tooltip Content

```tsx
<TruncateText tooltip={<span>Full record description</span>} side="right">
  {shortLabel}
</TruncateText>
```

The displayed string is still used for overflow measurement, but the tooltip can present alternate React content.

### Loading State

```tsx
<TruncateText variant="h5" lines={2} loading>
  {pendingLabel}
</TruncateText>
```

The component renders a two-line `TextLineSkeleton` instead of the text and tooltip.

## Integration Guidance

- Use `className` for the inner text's visual overrides and `triggerClassName` for layout participation.
- Use `as="span"` inside paragraphs, headings, or other inline contexts where a `div` would produce invalid or undesirable markup.
- Choose `lines` based on the available layout. The measurement mode changes automatically, but the surrounding element still needs a constrained width or height for truncation to occur.
- Prefer the default tooltip behavior when the complete value is useful but should not occupy the layout. It avoids presenting redundant tooltip content for visible text.
- Pass `loading` when the caller knows that a non-empty value is provisional. Use a loading scope when the loading state is shared across a larger region.
- Keep `children` as a string. If a richer visible representation is required, compose a different presentation component rather than bypassing the measurement contract.

## Accessibility And Interaction

The component delegates tooltip interaction to `FloatingTooltip`, which supports hover and visible keyboard focus when the tooltip is enabled. Since the tooltip is disabled for non-truncated text, keyboard and pointer users are not presented with redundant content in the normal case.

The loading branch delegates to a skeleton that is hidden from assistive technology. Applications should ensure that the surrounding loading state communicates progress when the text is critical to understanding the page.

Using `as="span"` is a markup-validity feature, not merely a styling option. It allows the trigger to be placed in inline contexts without inserting a block-level wrapper.

## Performance Characteristics

- Overflow state is measured by the shared hook and updated through `ResizeObserver` where supported.
- The tooltip portal is owned by `FloatingTooltip` and is only opened when interaction occurs; Truncate Text Ui does not create tooltip content for visible text by itself.
- The loading branch avoids creating measurement and tooltip work while data is unavailable.
- Class construction is deterministic and does not require application state beyond loading context and measured layout.

## Maintenance Notes

The source module belongs to `openframe-oss-lib`, not to the application repository. Changes to the component contract, ODS class mappings, tooltip behavior, skeleton geometry, or truncation measurement should therefore be coordinated with the pinned `@flamingo-stack/openframe-frontend-core` dependency used by this repository.

The current dependency is recorded in the repository ecosystem metadata as `@flamingo-stack/openframe-frontend-core@0.0.1124` from the OpenFrame OSS Library. The component's published implementation and its neighboring dependencies should be treated as the source of truth when updating this documentation.
