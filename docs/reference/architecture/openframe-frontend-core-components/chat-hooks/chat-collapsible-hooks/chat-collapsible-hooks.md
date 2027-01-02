# Chat Collapsible Hooks

The Chat Collapsible Hooks module provides the `useCollapsible` React hook used by chat interfaces to animate a content region between its expanded and collapsed states. It measures the rendered content, tracks size changes, and returns the ref callback and inline styles needed to produce a height-based transition.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's `apps/web` application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Scope

The module contains one core component:

- `useCollapsible` — measures a content element and returns `innerRef` and `containerStyle` for an animated collapsible container.

Source: [use-collapsible.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-collapsible.ts)

## Architecture Overview

`useCollapsible` is a small presentation hook. It does not own chat state, persistence, network requests, or a disclosure button. The caller owns the `expanded` state and applies the returned style to the element whose height should animate.

```mermaid
flowchart LR
    Caller["Chat component"] --> Hook["useCollapsible"]
    Hook --> Ref["innerRef callback"]
    Hook --> Style["containerStyle"]
    Ref --> Element["Measured content element"]
    Element --> Browser["scrollHeight and ResizeObserver"]
    Style --> Container["Animated collapsible container"]
```

### Runtime Dependency

The hook runs in the `@flamingo-stack/openframe-frontend-core` library. The frontend application consumes that library at the pinned package preview version recorded for this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Version source: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Upstream implementation: OpenFrame OSS Library

Because the file begins with `'use client'`, the hook is intended for a client-rendered React boundary. Its measurement logic depends on browser layout APIs and does not perform useful work during server rendering.

## Public Hook Contract

### `useCollapsible`

```typescript
useCollapsible(options: UseCollapsibleOptions): {
  innerRef: (element: HTMLDivElement | null) => void
  containerStyle: CSSProperties
}
```

The options are:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `expanded` | `boolean` | Required | Determines whether the container uses the measured content height or zero height. |
| `durationMs` | `number` | `200` | Duration of the `max-height` transition in milliseconds. |

The returned values are:

| Value | Type | Description |
| --- | --- | --- |
| `innerRef` | `(element: HTMLDivElement \| null) => void` | Ref callback that registers the element to measure. |
| `containerStyle` | `CSSProperties` | Inline styles for clipping and animating the collapsible region. |

The options interface is local to the implementation and is not exported as a separate public type. Consumers should pass an object containing `expanded` and, optionally, `durationMs`.

## Component Interaction

A typical caller keeps the disclosure state outside the hook. The ref is attached to the content element, while the returned style is applied to that same element or to the intended animated wrapper.

```mermaid
sequenceDiagram
    participant Chat as Chat component
    participant Hook as useCollapsible
    participant DOM as Content element
    participant Browser as Browser layout engine
    Chat->>Hook: Call with expanded and durationMs
    Hook-->>Chat: Return innerRef and containerStyle
    Chat->>DOM: Attach innerRef
    Hook->>DOM: Read scrollHeight in layout effect
    DOM->>Browser: Report rendered content height
    Browser-->>Hook: Return measured height
    Hook-->>Chat: Update maxHeight in returned style
    Chat->>DOM: Apply overflow and transition styles
```

## Measurement And State Flow

The hook maintains two pieces of internal state:

1. `element` stores the registered `HTMLDivElement`, initially `null`.
2. `contentHeight` stores the latest `scrollHeight`, initially `0`.

When the ref callback receives an element, a `useLayoutEffect` runs after the DOM has been committed but before the browser paints the result. The effect immediately measures the element and then creates a `ResizeObserver` to repeat the measurement whenever the content size changes.

```mermaid
flowchart TD
    Start["Hook renders"] --> RefState["element is null or registered"]
    RefState --> HasElement{{"Element registered?"}}
    HasElement -->|"No"| NoObserver["No measurement effect"]
    HasElement -->|"Yes"| InitialMeasure["Read scrollHeight"]
    InitialMeasure --> HeightState["Store contentHeight"]
    HeightState --> Observe["Observe element size"]
    Observe --> Resize{{"Content resizes?"}}
    Resize -->|"Yes"| RepeatMeasure["Read scrollHeight again"]
    RepeatMeasure --> HeightState
    Resize -->|"No"| RenderStyle["Build containerStyle"]
    NoObserver --> RenderStyle
    RenderStyle --> Expanded{{"expanded is true?"}}
    Expanded -->|"Yes"| OpenStyle["maxHeight equals contentHeight"]
    Expanded -->|"No"| ClosedStyle["maxHeight equals zero"]
```

### Why `scrollHeight` Is Used

`scrollHeight` represents the full content height, including content that is not currently visible because of clipping. That makes it suitable for a transition target when the expanded size is not known in advance.

The measurement is refreshed through `ResizeObserver`, so the transition target follows content changes such as:

- streamed or progressively rendered chat content
- a changed message or child component
- font loading or responsive layout changes
- attachment, citation, or tool-result content becoming visible

## Generated Container Style

For each render, the hook creates a style object with these properties:

```typescript
{
  overflow: 'hidden',
  maxHeight: expanded ? contentHeight : 0,
  transition: `max-height ${durationMs}ms ease-in-out`,
}
```

The behavior is:

- `overflow: hidden` prevents content outside the animated boundary from showing.
- An expanded region uses the most recently measured `contentHeight`.
- A collapsed region uses `maxHeight: 0`.
- The `max-height` property transitions over `durationMs` with an ease-in-out timing function.

```mermaid
flowchart LR
    ExpandedState["expanded = true"] --> ExpandedHeight["maxHeight = contentHeight"]
    CollapsedState["expanded = false"] --> CollapsedHeight["maxHeight = 0"]
    ExpandedHeight --> Transition["max-height transition"]
    CollapsedHeight --> Transition
    Transition --> VisibleResult["Clipped or revealed chat content"]
```

## Process Flows

### Expanding Content

1. The caller changes `expanded` from `false` to `true`.
2. The hook returns a style whose `maxHeight` is the latest measured content height.
3. The browser interpolates `max-height` from zero to that height.
4. The content becomes visible within the `overflow: hidden` boundary.

### Collapsing Content

1. The caller changes `expanded` from `true` to `false`.
2. The hook returns a style with `maxHeight: 0`.
3. The browser interpolates from the measured height to zero.
4. The content remains mounted but is clipped by `overflow: hidden`.

### Content Resizing While Mounted

1. The `ResizeObserver` receives a size notification.
2. The measurement callback reads the element's current `scrollHeight`.
3. `contentHeight` is updated.
4. The next render uses the new height as the expanded transition target.

```mermaid
flowchart TD
    ContentChange["Mounted content changes"] --> ResizeObserver["ResizeObserver callback"]
    ResizeObserver --> ReadHeight["Read current scrollHeight"]
    ReadHeight --> UpdateState["Update contentHeight"]
    UpdateState --> ReRender["React re-renders hook output"]
    ReRender --> NewTarget["Use new maxHeight target"]
```

## Lifecycle And Cleanup

The measurement effect has `element` as its dependency. Its lifecycle is:

- If no element is registered, it returns without creating an observer.
- Once an element is registered, it measures immediately.
- It creates one `ResizeObserver` and observes the registered element.
- When the element changes or the component unmounts, the cleanup function disconnects the observer.

This prevents an observer from remaining attached to a detached element and avoids accumulating observers when the ref is reassigned.

The hook does not explicitly observe `expanded` or `durationMs` in the effect. Those values affect the returned style directly during render, while the effect is concerned only with discovering the element's dimensions.

## Usage Pattern

The following example shows the intended integration pattern. The disclosure state belongs to the consuming component, and the hook supplies measurement and animation behavior.

```tsx
'use client';

import { useState } from 'react';
import { useCollapsible } from '@flamingo-stack/openframe-frontend-core';

export function ChatSection() {
  const [expanded, setExpanded] = useState(false);
  const { innerRef, containerStyle } = useCollapsible({
    expanded,
    durationMs: 240,
  });

  return (
    <section>
      <button type="button" onClick={() => setExpanded((value) => !value)}>
        Toggle details
      </button>
      <div ref={innerRef} style={containerStyle}>
        Chat details and progressively rendered content
      </div>
    </section>
  );
}
```

The example demonstrates the contract rather than prescribing a specific chat component structure. In particular, the caller remains responsible for accessibility concerns such as the button label and expanded-state semantics.

## Integration Considerations

### Ref Target

The ref callback is typed for `HTMLDivElement`. Attach it to the element whose complete rendered height should define the expanded state. If a wrapper is used for styling, ensure that the measured element and the animated element have the intended relationship.

### Dynamic Content

The observer is important for chat content that changes after the first render. Without a refreshed height, an expanded region could stop at an earlier height and clip later content.

### Initial Render

The initial height is `0`. The layout effect measures the registered element after commit. This means the first measured expanded height is established before the browser paints the layout effect's update in normal client rendering.

### Duration Values

`durationMs` is interpolated directly into the CSS transition string. Callers should provide a finite, non-negative duration appropriate for their interaction design. The hook does not validate or clamp this value.

### Browser APIs

The implementation relies on `scrollHeight`, `useLayoutEffect`, and `ResizeObserver`. It is therefore a browser-oriented client hook. A consuming environment must provide `ResizeObserver` or supply an application-level compatibility strategy if that API is unavailable.

### Collapsed Content Remains Mounted

Collapsing changes `max-height`; it does not conditionally render or unmount the content. Child effects, subscriptions, and event handlers therefore remain active unless the caller separately controls rendering.

## Testing Guidance

Tests for consumers or the hook should cover:

- an unregistered element, where no observer is created
- immediate measurement from the element's initial `scrollHeight`
- expanded output using the measured height
- collapsed output using zero max height
- the default transition duration of 200 milliseconds
- a custom transition duration
- updates after a `ResizeObserver` notification
- observer disconnection when the element changes or the component unmounts
- content that grows after initial rendering

A browser-like test environment is needed to exercise layout measurement. Tests should mock `ResizeObserver` and expose controllable `scrollHeight` values rather than relying on a real layout engine.

## Operational Boundaries

`useCollapsible` is intentionally limited to layout behavior. It does not:

- fetch or persist chat messages
- manage conversation, dialog, or navigation state
- decide whether a section should be expanded
- provide an ARIA disclosure model
- animate opacity, transform, or child-level transitions
- remove collapsed content from the React tree

Those responsibilities belong to the consuming chat component and its surrounding chat modules.

## Summary

Chat Collapsible Hooks turns a caller-controlled boolean into a measured, animated content boundary. It registers a `div`, measures its full height with `scrollHeight`, keeps that measurement current with `ResizeObserver`, and returns a `max-height` transition style. The result is a reusable client-side primitive for expandable chat sections whose content can change after the initial render.
