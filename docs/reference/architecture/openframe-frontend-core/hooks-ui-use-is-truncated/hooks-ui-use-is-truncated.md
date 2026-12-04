# Hooks Ui Use Is Truncated

The Hooks Ui Use Is Truncated module provides a React hook for detecting whether an element's text is visibly clipped. It is consumed by OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` package, pinned in the frontend ecosystem to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The hook is designed for conditional full-value affordances, such as enabling a tooltip only when the displayed text does not fit. It supports both single-line horizontal ellipsis and multiline vertical clipping.

## Source And Ownership

The implementation is provided by the OpenFrame OSS Library rather than defined in this repository:

- **Source file:** [`use-is-truncated.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-is-truncated.ts)
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed by:** OpenFrame OSS Frontend applications
- **Module location in the library:** `src/hooks/ui/use-is-truncated.ts`

No application-specific wrapper, child module, endpoint, or persisted state is defined by this module.

## Purpose And Responsibilities

The Hooks Ui Use Is Truncated module has one focused responsibility: measure the rendered element and expose whether its content exceeds the available visual space.

It does this by:

1. Accepting the rendered value as a dependency so text changes trigger a new measurement.
2. Returning a stable callback ref that identifies the exact DOM element to measure.
3. Performing an immediate measurement after the element is attached.
4. Rechecking when the element's box changes size through `ResizeObserver`.
5. Using horizontal dimensions for normal single-line truncation.
6. Using vertical dimensions for multiline, line-clamped content.
7. Applying a one-pixel tolerance to avoid false positives caused by sub-pixel rounding.
8. Returning `false` while no element is attached.

The hook does not truncate content itself, add CSS classes, render a tooltip, or fetch data. The consuming component remains responsible for applying styles such as `truncate` or a multiline line clamp and for deciding how to present the complete value.

## Architecture Overview

The module is a small client-side measurement adapter between React rendering and browser layout APIs.

```mermaid
flowchart LR
    Caller["Consumer Component"] --> Hook["useIsTruncated Hook"]
    Hook --> Ref["Callback Ref"]
    Ref --> Element["Rendered HTMLElement"]
    Element --> Layout["Browser Layout Metrics"]
    Layout --> Measure["Overflow Measurement"]
    Measure --> State["isTruncated Result"]
    State --> Caller
    Element --> Observer["ResizeObserver"]
    Observer --> Measure
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `UseIsTruncatedOptions` | Selects single-line or multiline measurement. |
| `useIsTruncated` | Owns the measured element, measurement state, effect lifecycle, and returned API. |
| Callback ref | Tracks the current DOM node, including replacement nodes. |
| `ResizeObserver` | Requests another measurement when the observed element changes size. |
| Consumer component | Supplies the rendered value, attaches the ref, applies clipping CSS, and controls tooltip or disclosure behavior. |

## Public API

### `UseIsTruncatedOptions`

```typescript
export interface UseIsTruncatedOptions {
  /** Measure vertical clipping instead of single-line ellipsis. */
  multiline?: boolean;
}
```

The `multiline` option defaults to `false`.

- `false`: compares horizontal scroll width with client width.
- `true`: compares vertical scroll height with client height, which is appropriate for line-clamped or otherwise height-constrained text.

### `useIsTruncated`

```typescript
export function useIsTruncated<T extends HTMLElement>(
  value: unknown,
  options?: UseIsTruncatedOptions,
): {
  ref: (node: T | null) => void;
  isTruncated: boolean;
}
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `value` | `unknown` | The rendered value, or another change token, that should trigger remeasurement when its content changes. |
| `options` | `UseIsTruncatedOptions \| undefined` | Optional measurement configuration. |
| `options.multiline` | `boolean \| undefined` | Switches from horizontal to vertical clipping detection. |

#### Return Value

| Property | Type | Description |
| --- | --- | --- |
| `ref` | Callback ref | Attach directly to the element whose text is being measured. It does not expose a `.current` property. |
| `isTruncated` | `boolean` | `true` when the selected scroll dimension exceeds the selected client dimension by more than one pixel. `false` when no element is attached. |

## Measurement Behavior

The hook selects one of two overflow predicates:

```typescript
const isClipped = multiline
  ? element.scrollHeight > element.clientHeight + 1
  : element.scrollWidth > element.clientWidth + 1;
```

The extra pixel is intentional. Browser layout can produce fractional dimensions at some zoom levels or device-pixel ratios. Without the tolerance, text that is visually fully visible could be reported as overflowing and unnecessarily enable a tooltip.

### Single-Line Mode

Single-line mode is the default. It uses:

- `scrollWidth`: the full width required by the element's content.
- `clientWidth`: the width available inside the element.

This mode is intended for layouts using horizontal overflow and an ellipsis, commonly through CSS such as a single-line truncation utility.

### Multiline Mode

When `multiline: true`, the hook uses:

- `scrollHeight`: the full height required by the content.
- `clientHeight`: the height available to the element.

This mode supports line-clamped or fixed-height text where clipping occurs vertically rather than through a single-line ellipsis.

## Lifecycle And Reactivity

Three independent changes can alter the answer, and the hook watches all three:

1. **Measured element changes:** the callback ref updates state when React attaches or detaches a node.
2. **Rendered value changes:** `value` appears in the effect dependency list, so replacement text is measured even when the box dimensions do not change.
3. **Element size changes:** `ResizeObserver` reruns the measurement when layout changes.

This is why the API accepts `value` and returns a callback ref instead of relying only on a conventional object ref. A component may render a different DOM branch, such as a decorated label instead of a plain label. The new node must replace the old measured node even if both branches display the same value.

```mermaid
flowchart TD
    Start["Render Hook"] --> Attach["Callback Ref Receives Element"]
    Attach --> Initial["Run Initial Measurement"]
    Initial --> Result["Publish isTruncated"]
    Result --> Size["Element Resizes"]
    Result --> Text["Value Changes"]
    Result --> Swap["Measured Element Changes"]
    Size --> Recheck["Run Measurement"]
    Text --> Recheck
    Swap --> Cleanup["Disconnect Old Observer"]
    Cleanup --> Recheck
    Recheck --> Result
    Result --> Detach["Element Detaches"]
    Detach --> False["Return false While Unattached"]
```

### Effect Cleanup

When the measured element or measurement mode changes, the previous effect is cleaned up. If an observer exists, its `disconnect` method is called so the old element is no longer observed. This prevents stale observers from continuing to update state after a node has been replaced.

### Environments Without `ResizeObserver`

If `ResizeObserver` is unavailable, the hook still performs its immediate measurement. It then stops observing and does not install a fallback listener. This behavior is useful in test environments such as jsdom, where one-time measurement is preferable to requiring a browser-only API.

## Data Flow

The hook does not transform or persist business data. Its data flow is limited to the rendered value, element identity, browser measurements, and a boolean result.

```mermaid
sequenceDiagram
    participant Consumer as Consumer Component
    participant Hook as useIsTruncated
    participant Browser as Browser Layout
    participant Observer as ResizeObserver
    Consumer->>Hook: Provide value and options
    Hook-->>Consumer: Return callback ref and false initially
    Consumer->>Hook: Attach callback ref to element
    Hook->>Browser: Read scroll and client dimensions
    Browser-->>Hook: Return layout metrics
    Hook-->>Consumer: Publish isTruncated
    Browser->>Observer: Report element resize
    Observer->>Hook: Invoke measurement callback
    Hook->>Browser: Read current dimensions
    Browser-->>Hook: Return updated metrics
    Hook-->>Consumer: Publish updated isTruncated
```

## Usage Pattern

A consumer attaches the returned callback ref to the same element whose content it wants to measure and uses the boolean to control a full-value affordance.

```tsx
const { ref, isTruncated } = useIsTruncated<HTMLHeadingElement>(title);

<FloatingTooltip content={title} disabled={!isTruncated}>
  <h1 ref={ref} className="truncate">
    {title}
  </h1>
</FloatingTooltip>;
```

For multiline content:

```tsx
const { ref, isTruncated } = useIsTruncated<HTMLParagraphElement>(summary, {
  multiline: true,
});

<FloatingTooltip content={summary} disabled={!isTruncated}>
  <p ref={ref} className="line-clamp-3">
    {summary}
  </p>
</FloatingTooltip>;
```

The examples show the integration contract: CSS establishes the clipping constraint, while the hook only determines whether clipping is actually occurring.

## Design Decisions

### Callback Ref Instead Of Object Ref

The returned ref is a callback ref because the measured element itself is part of the hook's reactive input. When React swaps one node for another, the callback receives the new node and the effect can observe it. Consumers should attach `ref` directly and should not attempt to read `ref.current`.

### Value Dependency Instead Of Text Inspection

The hook does not inspect or normalize the value. It uses `value` as a dependency token. This keeps the hook compatible with strings, numbers, formatted values, and other render inputs while allowing the caller to signal that displayed content has changed.

### Immediate Measurement Before Observation

The first measurement runs as soon as the element is available. This avoids waiting for a resize event before the initial tooltip or disclosure decision becomes accurate.

### Derived False State When Unattached

The stored measurement state is not explicitly reset when the element detaches. Instead, the return value masks it with the element presence check. This avoids an additional render solely to reset state during unmounting and correctly reports that an absent element is not truncated.

## Integration Guidance

### Applying Clipping Styles

The hook detects clipping but does not cause it. Consumers must provide a constrained layout, for example:

- A width constraint and single-line overflow behavior for default mode.
- A height constraint or line clamp for multiline mode.
- Appropriate `overflow` behavior so the browser exposes the intended scroll dimensions.

### Choosing The `value` Dependency

Pass the value that actually appears in the measured element. If the rendered output depends on other inputs, pass a stable change token that changes whenever the visible text changes.

### Handling Conditional Markup

Keep the callback ref on the actual rendered text element. This is especially important when conditional branches can replace the DOM node while retaining the same surrounding component.

### Tooltip Accessibility

The hook only supplies a visual-state boolean. The consuming tooltip or disclosure component remains responsible for keyboard access, accessible naming, hover and focus behavior, and mobile interaction.

## Testing Considerations

Tests should cover the measurement mode and lifecycle behavior rather than treating the hook as a pure string utility.

Recommended cases include:

1. No element is attached: `isTruncated` is `false`.
2. Single-line content fits: `scrollWidth` is at most `clientWidth + 1`.
3. Single-line content overflows: `scrollWidth` is greater than `clientWidth + 1`.
4. Multiline content fits: `scrollHeight` is at most `clientHeight + 1`.
5. Multiline content overflows: `scrollHeight` is greater than `clientHeight + 1`.
6. The value changes without a resize: the effect measures again.
7. The element changes: the old observer is disconnected and the new element is measured.
8. The element resizes: `ResizeObserver` causes a new measurement.
9. `ResizeObserver` is unavailable: the initial measurement still runs without throwing.
10. Fractional or one-pixel differences: the tolerance prevents a false positive.

When testing with jsdom, dimensions generally need to be mocked because jsdom does not perform normal browser layout. The implementation explicitly supports environments without `ResizeObserver`, but tests still need to provide meaningful `scrollWidth`, `clientWidth`, `scrollHeight`, and `clientHeight` values.

## Performance And Resource Management

The hook performs a small synchronous dimension comparison during the initial effect and on resize notifications. It does not create polling timers or attach global window listeners. Each mounted measured element receives at most one active `ResizeObserver`, and cleanup disconnects it when dependencies change or the component unmounts.

Consumers should avoid passing an unstable object as `value` unless a remeasurement on every render is intentional. Since the hook treats `value` as an effect dependency, changing its identity can cause repeated measurements even when the displayed text has not changed.

## Failure Modes And Boundaries

The hook has deliberately narrow boundaries:

- It cannot determine whether text is semantically important or should receive a tooltip.
- It cannot infer clipping when CSS or layout constraints are absent.
- It does not observe arbitrary style changes unless those changes resize the element or are accompanied by a changed dependency.
- It does not measure descendants independently; it measures the element attached to `ref`.
- It does not provide a fallback resize mechanism when `ResizeObserver` is unavailable.
- It reports clipping using the browser's current layout metrics, so measurements can change with fonts, zoom, device-pixel ratio, and responsive layout.

## Module Relationships

The Hooks Ui Use Is Truncated module belongs to the UI hooks area of the OpenFrame frontend core library. The provided module tree identifies neighboring UI hooks for related concerns, including clipped-label tooltip behavior, content breakpoints, in-view detection, and window sizing. Those modules are separate components and are not required by the implementation shown here; no unverified internal documentation links are included.

At runtime, the dependency relationship is:

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core Package"]
    Package --> HookModule["Hooks Ui Use Is Truncated"]
    HookModule --> React["React Hooks"]
    HookModule --> BrowserApi["HTMLElement Layout Metrics"]
    HookModule --> ResizeApi["ResizeObserver When Available"]
```

## Summary

Hooks Ui Use Is Truncated is a focused client-side hook for answering whether rendered text is genuinely clipped. Its stable callback ref tracks the measured node, its `value` dependency catches text replacement, and its `ResizeObserver` integration catches layout changes. The result is a reliable boolean that consumers can use to avoid redundant tooltips while still exposing the full value when the UI cannot display it completely.
