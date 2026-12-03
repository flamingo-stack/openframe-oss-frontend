# Hooks Ui Use Clipped Label Tooltip

The Hooks Ui Use Clipped Label Tooltip module provides a small, reusable policy hook for labels whose rendered text may not fit within their available width. It combines truncation measurement with input-device capability detection and enables a full-text tooltip only when both conditions are true.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by this repository's web application. Its source is [`use-clipped-label-tooltip.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-clipped-label-tooltip.ts).

## Purpose And Scope

The Hooks Ui Use Clipped Label Tooltip module addresses three UI concerns:

- Detecting whether a mounted label is visually clipped.
- Detecting whether the current device exposes a fine, hover-capable pointer.
- Returning a single `enabled` decision that a tooltip component can consume.

The hook does not render a tooltip, choose tooltip content, or provide tooltip styling. The caller remains responsible for passing the returned reference to the label element, using the original rendered value as tooltip content, and connecting `enabled` to the tooltip implementation.

## Module Architecture

The module is a composition layer over two lower-level UI hooks:

- `useIsTruncated` measures the referenced element and reports whether its text overflows.
- `useMediaQuery` observes the browser's media-query result and reports whether the pointer can hover precisely.
- `useClippedLabelTooltip` combines those signals into the public `{ ref, enabled }` result.

```mermaid
flowchart TD
    Caller["Label Component"] --> Hook["useClippedLabelTooltip"]
    Hook --> Truncated["useIsTruncated"]
    Hook --> Media["useMediaQuery"]
    Truncated --> Ref["Element Ref"]
    Truncated --> Clipped["isTruncated"]
    Media --> Hover["canHover"]
    Clipped --> Decision["enabled = isTruncated AND canHover"]
    Hover --> Decision
    Ref --> Label["Clipped Label Element"]
    Decision --> Tooltip["Tooltip Enablement"]
```

## Core Component

### useClippedLabelTooltip

`useClippedLabelTooltip<T extends HTMLElement>(value: unknown)` accepts the rendered label value and returns:

```typescript
{
  ref: RefCallback<T>
  enabled: boolean
}
```

The generic element type allows the caller to attach the callback reference to a concrete HTML element such as a span, div, or table-cell label container.

#### Input

| Input | Type | Description |
| --- | --- | --- |
| `value` | `unknown` | The rendered label value. Changes to this value cause truncation measurement to be reevaluated by `useIsTruncated`. |

The value is intentionally typed as `unknown`, allowing callers to pass the same value that is rendered without imposing a narrower data model on the hook.

#### Returned Properties

| Property | Type | Description |
| --- | --- | --- |
| `ref` | `RefCallback<T>` | Attach this callback to the element whose text is subject to clipping. |
| `enabled` | `boolean` | `true` only when the element is truncated and the current device supports a fine, hover-capable pointer. |

## Hover Capability Policy

The module exports the following media-query policy:

```typescript
const HOVER_MEDIA_QUERY = '(hover: hover) and (pointer: fine)'
```

This deliberately limits the tooltip to devices where a user can reliably reach a hover target with a precise pointer. Phones and tablets generally do not satisfy the query, so the hook leaves the tooltip disabled on touch-first interfaces. The underlying label should still retain its accessible name and visible semantics.

The policy also avoids treating a coarse pointer as equivalent to a mouse. A device may support hover in some form while still lacking the precision expected for a clipped-label tooltip; both `hover: hover` and `pointer: fine` must match.

## Decision Flow

```mermaid
flowchart TD
    Start["Hook Called With Label Value"] --> Measure["Measure Referenced Element"]
    Measure --> HasElement{{"Element Mounted?"}}
    HasElement -->|"No"| Disabled["enabled = false"]
    HasElement -->|"Yes"| Overflow["Check Text Overflow"]
    Overflow --> Clipped{{"Text Is Clipped?"}}
    Clipped -->|"No"| Disabled
    Clipped -->|"Yes"| Query["Evaluate Hover Media Query"]
    Query --> Pointer{{"Hover And Fine Pointer?"}}
    Pointer -->|"No"| Disabled
    Pointer -->|"Yes"| Enabled["enabled = true"]
```

The hook uses strict conjunction semantics. A fully visible label never enables the tooltip, and a clipped label on a touch-oriented device also remains disabled.

## Runtime Behavior

### Element Measurement

`useIsTruncated` stores the mounted element and checks horizontal overflow by comparing `scrollWidth` with `clientWidth`. It applies a small one-pixel tolerance to absorb sub-pixel rounding at different zoom levels and device-pixel ratios. When available, a `ResizeObserver` repeats the check as the element's layout changes.

The value passed to `useClippedLabelTooltip` participates in the measurement effect dependencies. Replacing or changing the label therefore prompts a fresh overflow check. When no element is mounted, the composed hook exposes `enabled: false` rather than retaining a previous measurement.

### Media Query Observation

`useMediaQuery` evaluates the hover policy through `window.matchMedia` and listens for media-query changes. This allows the enablement decision to adapt if the browser or environment changes its reported pointer capabilities.

During the initial evaluation, or in an environment without `matchMedia`, the media-query result is `undefined`. Because the composed hook checks for the literal value `true`, `undefined` safely behaves as not hover-capable and leaves the tooltip disabled.

### Rendering And Accessibility

The hook only controls whether supplemental tooltip behavior is allowed. It does not replace the label, alter the label text, or remove the accessible name on touch devices. A caller should keep the complete value in the rendered element's accessible semantics even when no tooltip is available.

## Integration Pattern

A label component should:

1. Pass the value it renders to `useClippedLabelTooltip`.
2. Attach the returned `ref` to the element that has the clipping styles and constrained width.
3. Pass the same complete value to the tooltip as its content.
4. Use `enabled` to prevent a tooltip from opening when text is fully visible or the pointer is not suitable.

```tsx
function LabelWithTooltip({ label }: { label: string }) {
  const { ref, enabled } = useClippedLabelTooltip<HTMLSpanElement>(label)

  return (
    <Tooltip content={label} enabled={enabled}>
      <span ref={ref} className="truncate">
        {label}
      </span>
    </Tooltip>
  )
}
```

The example assumes that the application's tooltip component accepts an `enabled` property. The Hooks Ui Use Clipped Label Tooltip module does not require or prescribe a particular tooltip library.

## Component Interaction

```mermaid
sequenceDiagram
    participant Label as Label Component
    participant Hook as useClippedLabelTooltip
    participant Truncation as useIsTruncated
    participant Query as useMediaQuery
    participant Browser as Browser Layout And Media APIs
    Label->>Hook: Pass rendered label value
    Hook->>Truncation: Create measurement ref
    Hook->>Query: Observe hover media query
    Label->>Truncation: Attach ref to clipped element
    Truncation->>Browser: Read element dimensions
    Browser-->>Truncation: Return client and scroll dimensions
    Query->>Browser: Evaluate matchMedia
    Browser-->>Query: Return pointer capability
    Truncation-->>Hook: Return isTruncated
    Query-->>Hook: Return canHover
    Hook-->>Label: Return ref and enabled
    Label-->>Label: Configure full-text tooltip
```

## Lifecycle And State Transitions

The hook has no persistent application state and does not perform network or storage operations. Its result is derived from the current DOM measurement and media-query state.

| Situation | `isTruncated` | Media Query Result | `enabled` |
| --- | ---: | ---: | ---: |
| No element is mounted | `false` | Any | `false` |
| Label fits in its container | `false` | `true` | `false` |
| Label is clipped on a fine hover pointer | `true` | `true` | `true` |
| Label is clipped on a touch or coarse pointer | `true` | `false` | `false` |
| Media query is not available yet | `true` or `false` | `undefined` | `false` |

## Testing Considerations

Tests using a DOM simulator should account for the browser APIs used by the composed hook:

- If `ResizeObserver` is unavailable, `useIsTruncated` performs its measurement once after mounting.
- If `window.matchMedia` is unavailable, `useMediaQuery` remains `undefined`, so `enabled` remains `false`.
- Mock element dimensions so `scrollWidth` exceeds `clientWidth` by more than the one-pixel tolerance when testing the enabled path.
- Mock the hover media query to return `matches: true` for the fine-pointer path and `matches: false` for touch or coarse-pointer behavior.
- Verify that changing the label value or resizing the element can change enablement.
- Verify that the reference is attached to the actual constrained element, not merely to an unconstrained wrapper.

## Performance And Safety Characteristics

The module is intentionally lightweight:

- It performs no asynchronous data fetching.
- It observes only the referenced element and one media query.
- `ResizeObserver` is disconnected when the observed element changes or unmounts.
- The media-query listener is removed when the query changes or the component unmounts.
- Tooltip behavior is conservative during server rendering and browser-API initialization because unknown capability is treated as disabled.

## Design Constraints And Maintenance Notes

When changing this module, preserve the following behavioral contracts:

- Keep the reference attached to the element whose text is actually clipped.
- Do not enable the tooltip solely because a label is long; enablement must be based on measured clipping.
- Do not treat an unresolved media query as hover support.
- Keep the fine-pointer requirement unless the product explicitly defines a different interaction model.
- Preserve accessible label text independently of tooltip availability.
- Keep tooltip rendering and presentation outside this hook so callers can use the application's established tooltip implementation.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Refer to the verified library source for implementation changes and history: [`use-clipped-label-tooltip.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-clipped-label-tooltip.ts).
