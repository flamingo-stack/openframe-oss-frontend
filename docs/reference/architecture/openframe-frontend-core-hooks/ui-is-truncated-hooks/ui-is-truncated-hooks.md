# Ui Is Truncated Hooks

The Ui Is Truncated Hooks module provides a React hook for detecting whether an element's text is actually clipped by its rendered box. It is implemented in the OpenFrame Frontend Core library and consumed by this application through the `@flamingo-stack/openframe-frontend-core` artifact.

The hook is intended for conditional full-value affordances such as tooltips. It avoids showing a tooltip when the complete value is already visible and supports both single-line ellipsis and multiline line-clamp layouts.

## Module Scope

The module contains two public TypeScript components from the OpenFrame Frontend Core library:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `UseIsTruncatedOptions` | Interface | Selects single-line or multiline clipping measurement. |
| `useIsTruncated` | Generic React hook | Tracks the measured element and reports whether its text overflows. |

The source implementation is in the upstream library:

[OpenFrame Frontend Core `use-is-truncated.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-is-truncated.ts)

## Architecture Overview

Ui Is Truncated Hooks is a small, browser-oriented measurement layer. A consumer supplies the rendered value and attaches the returned callback ref to the element whose content may be clipped. The hook then combines element identity, value changes, layout changes, and the selected measurement mode to produce `isTruncated`.

```mermaid
flowchart LR
    Consumer["React consumer"] --> Hook["useIsTruncated"]
    Hook --> Ref["Callback ref"]
    Ref --> Element["Measured HTMLElement"]
    Element --> Observer["ResizeObserver"]
    Observer --> Measurement["Overflow measurement"]
    Value["Rendered value"] --> Hook
    Mode["multiline option"] --> Hook
    Measurement --> State["isTruncated state"]
    State --> Affordance["Conditional tooltip or full-value UI"]
```

### Runtime Ownership

The hook belongs to the `openframe-frontend-core` package rather than to an application-specific page. The current repository consumes that package from the OpenFrame OSS Library using the pinned package reference recorded for this application:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The hook itself does not make network requests, access application state, or depend on NATS. Its runtime inputs are the rendered DOM element, the supplied value, and the optional measurement mode.

## Public API

### UseIsTruncatedOptions

`UseIsTruncatedOptions` currently exposes one optional property:

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `multiline` | `boolean` | `false` | Use vertical clipping detection for a multiline, line-clamped element instead of horizontal single-line detection. |

The option is read on each render and participates in the measurement effect's dependencies. Changing it causes the hook to install a measurement effect for the new mode.

### useIsTruncated

```typescript
useIsTruncated<T extends HTMLElement>(
  value: unknown,
  options?: UseIsTruncatedOptions,
): {
  ref: (node: T | null) => void;
  isTruncated: boolean;
}
```

The generic `T` narrows the callback ref to the element type used by the caller, such as `HTMLHeadingElement` or `HTMLDivElement`.

#### Arguments

- `value`: The rendered value associated with the measured text. It is intentionally typed as `unknown`, allowing strings, numbers, or other render-driving values. It is used as a dependency so text changes trigger a fresh measurement even when the containing box does not resize.
- `options`: Optional behavior configuration. Set `multiline: true` for vertical clipping caused by a line clamp.

#### Return Value

- `ref`: A stable callback ref. Attach it directly to the element being measured. It accepts the element when mounted or replaced and `null` when the element is detached.
- `isTruncated`: `true` only when the currently attached element exceeds its available dimension by more than the one-pixel tolerance. It is `false` when no element is attached.

## Measurement Model

The hook chooses the dimension based on `multiline`:

| Mode | Overflow property | Available property | Detection rule |
| --- | --- | --- | --- |
| Single-line, default | `scrollWidth` | `clientWidth` | `scrollWidth > clientWidth + 1` |
| Multiline | `scrollHeight` | `clientHeight` | `scrollHeight > clientHeight + 1` |

The one-pixel tolerance absorbs sub-pixel rounding differences introduced by browser zoom and device-pixel-ratio calculations. Without the tolerance, text that is visually fully visible could be reported as fractionally overflowing and incorrectly enable a tooltip.

```mermaid
flowchart TD
    Start["Measurement requested"] --> ModeCheck{{"Multiline mode?"}}
    ModeCheck -->|"No"| Horizontal["Compare scrollWidth with clientWidth plus tolerance"]
    ModeCheck -->|"Yes"| Vertical["Compare scrollHeight with clientHeight plus tolerance"]
    Horizontal --> Result["Set isTruncated"]
    Vertical --> Result
    Result --> Consumer["Render or suppress full-value affordance"]
```

## Lifecycle And Reactivity

The effect is keyed by three conditions:

1. `element`: The measured node changed, including a swap between render branches that produce different DOM nodes.
2. `value`: The content-driving value changed while the box dimensions stayed the same.
3. `multiline`: The measurement axis changed.

These conditions are independent. A value update may leave the box unchanged, so a `ResizeObserver` event is not guaranteed. Conversely, a component may replace the node without changing the value, so measuring only through a persistent object ref could leave the hook attached to a detached element.

```mermaid
sequenceDiagram
    participant Consumer as React consumer
    participant Hook as useIsTruncated
    participant Element as Measured element
    participant Browser as Browser layout
    Consumer->>Hook: Render with value and options
    Hook->>Element: Receive element through callback ref
    Hook->>Browser: Register ResizeObserver
    Browser-->>Hook: Report element resize
    Hook->>Element: Read scroll and client dimensions
    Hook-->>Consumer: Expose isTruncated
    Consumer->>Hook: Change value or measurement mode
    Hook->>Browser: Re-run measurement effect
```

### Element Replacement

The callback ref is intentionally part of the public API instead of exposing a `RefObject`. When React attaches a different node, the callback updates the internal element state. The effect then disconnects from the old node and observes the new one.

This covers cases such as a component switching between an adorned label and a plain label, where the rendered branch changes the actual element even though the displayed value may remain the same.

### Initial Measurement

When `ResizeObserver` is available, the hook relies on the observer's initial notification after observation. It does not synchronously read layout values inside the effect. This avoids forcing layout for every measured cell, including off-screen rows that the browser may otherwise skip.

When `ResizeObserver` is unavailable, the hook performs one immediate measurement. This fallback supports environments such as consumer tests running in jsdom.

### Cleanup

Each observer is disconnected when the element, value, or mode changes and when the component unmounts. This prevents the old element from continuing to update state after it is no longer the active measurement target.

## Component Interaction

The common integration pattern is to use the result to disable a tooltip or similar full-value presentation when no clipping exists.

```tsx
import { useIsTruncated } from '@flamingo-stack/openframe-frontend-core';

function TruncatedHeading({ title }: { title: string }) {
  const { ref, isTruncated } = useIsTruncated<HTMLHeadingElement>(title);

  return (
    <FloatingTooltip content={title} disabled={!isTruncated}>
      <h1 ref={ref} className="truncate">
        {title}
      </h1>
    </FloatingTooltip>
  );
}
```

The example assumes that `FloatingTooltip` and the `truncate` styling are supplied by the consuming application or its UI system. Ui Is Truncated Hooks only determines whether the rendered heading is clipped; it does not create or control the tooltip.

For multiline content, select vertical measurement:

```tsx
function TruncatedSummary({ summary }: { summary: string }) {
  const { ref, isTruncated } = useIsTruncated<HTMLDivElement>(summary, {
    multiline: true,
  });

  return (
    <FloatingTooltip content={summary} disabled={!isTruncated}>
      <div ref={ref} className="line-clamp-3">
        {summary}
      </div>
    </FloatingTooltip>
  );
}
```

## Process Flow

```mermaid
flowchart TD
    Render["Render text in constrained element"] --> Attach["Attach returned callback ref"]
    Attach --> HasElement{{"Element attached?"}}
    HasElement -->|"No"| False["Return isTruncated false"]
    HasElement -->|"Yes"| Configure["Choose single-line or multiline axis"]
    Configure --> ObserverCheck{{"ResizeObserver available?"}}
    ObserverCheck -->|"Yes"| Observe["Observe element and await layout notification"]
    ObserverCheck -->|"No"| Immediate["Measure once immediately"]
    Observe --> Compare["Compare overflow dimension with client dimension plus one pixel"]
    Immediate --> Compare
    Compare --> Update["Update isTruncated state"]
    Update --> Affordance["Enable full-value affordance only when true"]
    ValueChange["Value, element, or mode changes"] --> Configure
```

## Usage Guidance

### Choose The Correct Mode

Use the default mode for a single-line element styled with an ellipsis or equivalent horizontal constraint. Use `multiline: true` when the element is constrained vertically, such as a line-clamped summary.

The hook checks one axis at a time. A multiline element should not rely on the default horizontal check to detect vertical clipping.

### Pass The Rendered Value

Pass the value that drives the displayed text, not a value that changes independently of the rendered content. This gives the effect a reliable dependency when text changes without a resize event.

If rendering transforms the value, pass the transformed value or another stable dependency that changes whenever the visible text changes.

### Attach The Ref To The Measured Element

Attach the callback ref to the element whose `scrollWidth` and `clientWidth`, or `scrollHeight` and `clientHeight`, represent the clipping behavior. Attaching it to a wrapper with different dimensions can produce a result that does not describe the visible text.

### Treat The Result As A Presentation Signal

`isTruncated` is a layout-dependent presentation signal. It should control visual affordances such as tooltips, title text, or expansion controls. It is not a validation result and should not be used as a substitute for the original value.

## Testing And Environment Behavior

Tests should account for the following behavior:

- In an environment with no `ResizeObserver`, the hook measures once after the element is attached.
- In a browser, the result may update after the observer reports layout, rather than synchronously during render.
- A one-pixel difference is treated as non-truncated because of the tolerance.
- Unmounting or replacing the element returns `isTruncated` as `false` while no element is attached.
- Changing `value` or `multiline` causes the measurement effect to be re-established.

A test environment that does not perform layout should provide suitable element dimension properties or mock `ResizeObserver` behavior. The hook cannot infer clipping from the text value alone because clipping depends on rendered dimensions.

## Performance Characteristics

The implementation avoids a synchronous layout read when `ResizeObserver` is available. This is particularly relevant for tables or lists containing many constrained text cells. Measurements occur in response to observer delivery, and the observer is scoped to the currently attached element.

The callback ref is memoized with `useCallback`, so its identity remains stable across renders. The hook stores the current element in state to make node identity an explicit effect dependency and to ensure replacement nodes are measured correctly.

## Boundaries And Non-Responsibilities

Ui Is Truncated Hooks does not:

- Apply CSS such as `text-overflow`, `overflow`, or `line-clamp`.
- Decide which tooltip, popover, or expansion component should present the full value.
- Mutate the element's content or dimensions.
- Fetch data or communicate with application services.
- Detect clipping in an element other than the one receiving the returned ref.

The consuming component remains responsible for styling, accessibility behavior, tooltip content, and deciding whether a clipped value should be expandable or merely described.

## Dependency And Delivery Context

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["Ui Is Truncated Hooks"]
    Hook --> Browser["React client runtime"]
    Hook --> Dom["HTMLElement layout APIs"]
    Hook --> Resize["ResizeObserver when available"]
```

The module is delivered as part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. Its browser-facing behavior depends on React hooks and standard DOM measurement APIs; no additional application service is required.

## Source Reference

- [OpenFrame OSS Library implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-is-truncated.ts)
