# Ui Clipped Label Tooltip Hooks

The Ui Clipped Label Tooltip Hooks module provides the policy for showing a full-text tooltip only when a label is visually clipped and the current device has a precise, hover-capable pointer. It is implemented by the `useClippedLabelTooltip` hook from the OpenFrame frontend core library and is consumed at runtime by OpenFrame web applications.

## Module Purpose

Long labels are commonly constrained by a table cell, card, navigation row, or other fixed-width layout. Showing a tooltip for every label creates unnecessary interaction noise, while showing one on touch devices gives users no reliable way to reach it. The Ui Clipped Label Tooltip Hooks module combines two independent checks:

1. **Layout state**: the rendered label must exceed its available space.
2. **Interaction capability**: the device must expose a fine pointer that supports hover.

The hook returns a ref callback for the rendered label and an `enabled` flag for the tooltip component. The tooltip consumer can therefore keep its rendering logic simple: attach the ref to the clipped element and use `enabled` to decide whether the tooltip is active.

## Ownership and Runtime Boundary

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend application imports the library implementation rather than defining the measurement behavior locally.

- **Library**: OpenFrame OSS Library
- **Artifact**: `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference**: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Source file**: [`use-clipped-label-tooltip.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-clipped-label-tooltip.ts)
- **Runtime consumer**: OpenFrame web applications in this repository

## Architecture Overview

The hook is a small composition layer. It delegates clipping measurement to `useIsTruncated` and pointer capability detection to `useMediaQuery`, then combines their results into the public tooltip policy.

```mermaid
flowchart LR
    Consumer["Tooltip Consumer"] --> Hook["useClippedLabelTooltip"]
    Hook --> Truncation["useIsTruncated"]
    Hook --> Media["useMediaQuery"]
    Truncation --> Element["Rendered Label Element"]
    Truncation --> Enabled["isTruncated"]
    Media --> Hover["Hover Media Query"]
    Enabled --> Decision["enabled = isTruncated and canHover"]
    Hover --> Decision
    Decision --> Consumer
```

## Public API

### `useClippedLabelTooltip`

```typescript
function useClippedLabelTooltip<T extends HTMLElement>(value: unknown): {
  ref: (node: T | null) => void;
  enabled: boolean;
}
```

#### Input

- `value`: The label value being rendered. It is typed as `unknown` so callers can pass the same source value used by their presentation layer. The value is forwarded to `useIsTruncated` and acts as a dependency for rechecking the rendered label after its content changes.

#### Return Value

- `ref`: A callback ref that must be attached to the label element whose clipping should be measured.
- `enabled`: `true` only when the label is currently truncated and the environment matches the hover-capable pointer query. It is `false` while either condition is not satisfied.

### Hover Capability Constant

The implementation defines the following media query:

```typescript
const HOVER_MEDIA_QUERY = '(hover: hover) and (pointer: fine)';
```

This targets a device with both hover support and a fine pointer, such as a mouse or trackpad. A touch-only phone or tablet does not satisfy the query, so the hook does not arm a hover tooltip there.

## How the Hook Works

```mermaid
flowchart TD
    Start["Render Hook"] --> Measure["Create Truncation Ref"]
    Measure --> Query["Evaluate Hover Media Query"]
    Query --> Ready{{"Media Query Answered?"}}
    Ready -->|"No"| Disabled["enabled is false"]
    Ready -->|"Yes"| Clip{{"Label Is Truncated?"}}
    Clip -->|"No"| Disabled
    Clip -->|"Yes"| Hover{{"Pointer Can Hover?"}}
    Hover -->|"No"| Disabled
    Hover -->|"Yes"| Armed["enabled is true"]
```

The returned `enabled` value is deliberately conservative. During the initial media-query state, `useMediaQuery` can return `undefined`; comparing that result with `true` makes `canHover` false until the environment has answered. This prevents a tooltip from being armed speculatively during hydration or before browser media-query state is available.

## Dependency Behavior

### Truncation Measurement

`useClippedLabelTooltip` calls `useIsTruncated<T>(value)`. That dependency:

- Stores the attached element through a stable callback ref.
- Measures horizontal overflow by comparing `scrollWidth` with `clientWidth` for single-line content.
- Supports a multiline mode internally, although the clipped-label tooltip hook uses the default single-line behavior.
- Rechecks when the element or `value` changes.
- Uses `ResizeObserver` when available so changes in layout can update the result.
- Falls back to one measurement when `ResizeObserver` is unavailable, which supports test environments such as jsdom.
- Returns `false` when no element is currently attached.

The tooltip hook does not duplicate any DOM measurement or observer lifecycle. It consumes only the `ref` and `isTruncated` result.

### Pointer Capability Detection

The hook calls `useMediaQuery(HOVER_MEDIA_QUERY)`. That dependency:

- Starts with an unresolved state represented by `undefined`.
- Uses the browser `matchMedia` API when it is available.
- Initializes from the current media-query match.
- Subscribes to media-query changes and removes the listener during cleanup.
- Remains unresolved in environments without `matchMedia`, such as some test environments.

The strict comparison to `true` converts both `false` and `undefined` into a disabled tooltip state.

## Data and State Flow

```mermaid
sequenceDiagram
    participant Consumer as Tooltip Consumer
    participant Hook as useClippedLabelTooltip
    participant Truncation as useIsTruncated
    participant Browser as Browser Layout
    participant Media as matchMedia
    Consumer->>Hook: Pass label value
    Hook->>Truncation: Request ref and truncation state
    Hook->>Media: Query hover and fine pointer support
    Consumer->>Truncation: Attach returned ref to label
    Browser-->>Truncation: Report scroll and client dimensions
    Truncation-->>Hook: Return isTruncated
    Media-->>Hook: Return match state
    Hook-->>Consumer: Return ref and enabled
```

## Integration Pattern

A consumer should attach the returned ref to the exact element whose CSS constraints perform the clipping. The tooltip should use the original rendered value as its content and should be disabled when `enabled` is false.

```typescript
function LabelWithTooltip({ label }: { label: string }) {
  const { ref, enabled } = useClippedLabelTooltip<HTMLSpanElement>(label);

  return (
    <Tooltip content={label} disabled={!enabled}>
      <span ref={ref} className="truncate">
        {label}
      </span>
    </Tooltip>
  );
}
```

The example assumes that the surrounding tooltip and truncation styles are provided by the consuming UI layer. The hook does not render a tooltip, add CSS, or alter the label text.

## State Matrix

| Label state | Pointer environment | Media-query state | `enabled` | Expected behavior |
| --- | --- | --- | --- | --- |
| Fully visible | Fine pointer with hover | `true` | `false` | No redundant tooltip |
| Truncated | Fine pointer with hover | `true` | `true` | Full label can be exposed through a tooltip |
| Truncated | Touch-only or coarse pointer | `false` | `false` | No hover-only affordance; accessible naming remains available |
| Truncated | Browser state unresolved | `undefined` | `false` | Stay disabled until capability is known |
| No element attached | Any environment | Any | `false` | No clipping can be confirmed |

## Lifecycle and Recalculation

1. The consumer renders the label and calls the hook with its value.
2. The hook obtains a callback ref and attaches it to the label element.
3. `useIsTruncated` observes the element and determines whether its content overflows the available width.
4. `useMediaQuery` evaluates the hover-capable pointer query and subscribes to changes.
5. The hook recomputes `enabled` from the latest truncation and pointer states.
6. A resize, content change, or media-query change can cause a later render with a different `enabled` value.
7. When the element is removed or the hook is unmounted, the underlying measurement observer and media-query listener are cleaned up by their respective hooks.

## Accessibility and Interaction Considerations

The module intentionally treats a tooltip as an enhancement rather than the only source of the label. The rendered label remains present, and the hook only controls whether the full-text tooltip is armed. On touch devices, users still receive the label's normal accessible name even though there is no hover tooltip.

Consumers should ensure that:

- The label element has an accessible name even when the tooltip is disabled.
- The tooltip trigger remains keyboard-appropriate if the chosen tooltip library supports keyboard focus.
- The tooltip content is the complete, meaningful label rather than a shortened visual fragment.
- The ref is attached to the element whose actual dimensions are constrained, not to an unconstrained wrapper.
- The label's truncation CSS is applied independently of this hook.

## Testing and Non-Browser Environments

The hook is client-only and depends on browser layout and media-query APIs through its dependencies. Tests should account for the following behavior:

- Without `matchMedia`, hover capability is unresolved and `enabled` remains `false`.
- Without `ResizeObserver`, truncation is measured once after the element is attached.
- A test that needs `enabled: true` must mock both a truncated element measurement and a matching hover media query.
- A test that needs dynamic behavior should trigger the mocked resize observer or media-query change listener and then allow the hook to rerender.
- The hook should be tested with both a stable short label and a label whose measured width exceeds its container.

## Design Rationale

The composition separates concerns that change for different reasons:

- **Text overflow** depends on the rendered DOM, layout dimensions, and content changes.
- **Tooltip reachability** depends on the input device and can change when a browser's media-query state changes.
- **Tooltip presentation** belongs to the consumer, which may use different tooltip primitives across tables, cards, and navigation surfaces.

By returning a boolean instead of rendering a tooltip directly, the module remains independent of presentation details while enforcing a consistent interaction policy across OpenFrame applications.
