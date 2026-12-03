# Collapsible Hook

The Collapsible Hook module provides a client-side React hook for animating a content container between an expanded height and a configurable collapsed height. It measures the rendered content, keeps that measurement current as the content changes, and returns the ref and inline styles needed to implement a collapsible region.

The hook is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web applications. Its source is [`use-collapsible.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-collapsible.ts).

## Module Scope

The module contains one public component:

- `useCollapsible` — measures a `HTMLDivElement`, derives its expanded and collapsed maximum heights, and returns a ref callback, an overflow state, and container styles.

The hook is located in the chat hook area of the `@flamingo-stack/openframe-frontend-core` package. It has no network, storage, router, or application-state dependency. Its only runtime inputs are the element's rendered dimensions and the options supplied by the caller.

## Architecture Overview

The hook separates measurement from presentation:

1. A caller supplies the expansion state and optional animation settings.
2. The returned `innerRef` callback connects the hook to a `HTMLDivElement`.
3. A layout effect measures the element immediately and installs a `ResizeObserver`.
4. The hook returns `containerStyle`, which clips the element and animates `max-height`.
5. The caller can use `isOverflowing` to decide whether a collapse affordance or indicator should be shown.

```mermaid
flowchart LR
    Caller["React component"] -->|"options"| Hook["useCollapsible"]
    Hook -->|"innerRef"| Element["Measured div"]
    Element -->|"scrollHeight and line-height"| Measure["Layout measurement"]
    Measure -->|"ResizeObserver updates"| Hook
    Hook -->|"containerStyle"| Element
    Hook -->|"isOverflowing"| Caller
```

## Public API

### Input Options

`useCollapsible` accepts an options object with the following properties:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `expanded` | `boolean` | Required | Selects whether the returned maximum height is the measured content height or the collapsed height. |
| `collapsedHeight` | `number \| '1lh'` | `0` | Maximum height used while collapsed. A number is interpreted as pixels. The special value `'1lh'` preserves one line of the measured element's line height. |
| `disableTransition` | `boolean` | `false` | When `true`, disables the max-height transition. |
| `durationMs` | `number` | `200` | Duration of the max-height transition in milliseconds when transitions are enabled. |

The options interface is defined in the source file but is not exported as a separate public type. TypeScript infers the accepted shape from the `useCollapsible` function signature.

### Return Value

The hook returns an object with three properties:

| Property | Shape | Description |
| --- | --- | --- |
| `innerRef` | `(element: HTMLDivElement \| null) => void` | Callback ref used to provide the element that should be measured. |
| `isOverflowing` | `boolean` | `true` when the measured content height is greater than the collapsed pixel height. |
| `containerStyle` | `CSSProperties` | Inline styles that hide overflow, constrain max height, and optionally animate changes. |

The generated `containerStyle` contains these fields:

- `overflow: 'hidden'`, so content beyond the current maximum height is clipped.
- `maxHeight`, set to the measured `scrollHeight` while expanded or the configured collapsed value otherwise.
- `transition`, set to `none` when disabled or to an ease-in-out max-height transition using `durationMs`.

## Measurement Lifecycle

The hook stores three pieces of internal state:

- `element` — the current `HTMLDivElement` supplied through `innerRef`.
- `contentHeight` — the element's current `scrollHeight`.
- `collapsedPx` — the collapsed height converted to pixels. For numeric values, it is the supplied number. For `'1lh'`, it is derived from the element's computed line height.

Once an element is available, `useLayoutEffect` performs an immediate measurement before installing a `ResizeObserver`. The observer re-runs the same measurement whenever the element's size changes. This supports dynamic content such as streamed chat text, font changes, responsive width changes, and content that expands after the initial render.

The observer is disconnected when the element changes or the component unmounts. If no element has been attached, the effect does nothing.

```mermaid
sequenceDiagram
    participant Component as React component
    participant Hook as Collapsible Hook
    participant Element as Measured element
    participant Observer as ResizeObserver

    Component->>Hook: Attach innerRef
    Hook->>Element: Read scrollHeight and computed line-height
    Element-->>Hook: Measurement values
    Hook->>Observer: Observe element
    Hook-->>Component: Return style and overflow state
    Element->>Observer: Report size change
    Observer->>Hook: Run measurement
    Hook-->>Component: Re-render with updated max-height
    Component->>Hook: Detach or unmount
    Hook->>Observer: Disconnect observer
```

## Expanded And Collapsed States

When `expanded` is `true`, `maxHeight` is set to `contentHeight`, which is the element's `scrollHeight`. This allows the complete content to become visible while retaining a finite value that can be animated.

When `expanded` is `false`, `maxHeight` is set to the collapsed value:

- Numeric `collapsedHeight` values are used directly.
- `'1lh'` is initially retained as a CSS value until a measurement is available.
- After measurement, `'1lh'` is replaced with the measured pixel line height.

The pixel fallback is intentional. CSS `max-height: 1lh` resolves against the outer element's line height, which may differ from the inner content's line height. Measuring the element's computed line height prevents the first line of a following block from leaking beyond the intended clip boundary.

```mermaid
flowchart TD
    Start["Receive options"] --> HasElement{"Element attached?"}
    HasElement -->|"No"| Initial["Keep initial measurements"]
    HasElement -->|"Yes"| Measure["Read scrollHeight and line-height"]
    Measure --> HeightMode{"collapsedHeight is 1lh?"}
    HeightMode -->|"Yes"| PixelHeight["Use measured line-height pixels"]
    HeightMode -->|"No"| NumericHeight["Use numeric collapsed height"]
    PixelHeight --> Expanded{"expanded?"}
    NumericHeight --> Expanded
    Expanded -->|"Yes"| FullHeight["maxHeight = contentHeight"]
    Expanded -->|"No"| Collapsed["maxHeight = collapsed value"]
    FullHeight --> Styles["Return containerStyle"]
    Collapsed --> Styles
```

## Rendering Pattern

A consuming component should attach `innerRef` to the element whose content determines the collapsible height and apply `containerStyle` to that same element. The hook does not render markup, manage a button, or change the `expanded` value; those responsibilities remain with the caller.

```tsx
import { useCollapsible } from '@flamingo-stack/openframe-frontend-core'

function CollapsibleSection({ expanded }: { expanded: boolean }) {
  const { innerRef, isOverflowing, containerStyle } = useCollapsible({
    expanded,
    collapsedHeight: '1lh',
  })

  return (
    <section>
      <div ref={innerRef} style={containerStyle}>
        Content that can be collapsed
      </div>
      {isOverflowing && <span>Additional content is hidden while collapsed</span>}
    </section>
  )
}
```

The example uses a TSX code block because the hook is intended for React components. The caller is responsible for supplying the control that changes `expanded` and for providing accessible labeling and state semantics for that control.

## Transition Behavior

The transition is applied to `max-height`, not to visibility or display. This means the element remains mounted while collapsed, and its content can continue to be measured. The default transition is:

```text
max-height 200ms ease-in-out
```

Passing `disableTransition: true` changes the transition to `none`. This is useful for reduced-motion behavior, immediate state changes, or environments where animated layout changes are undesirable. The hook itself does not inspect the user's motion preference, so callers that need preference-aware behavior must supply that option based on their own policy.

## Overflow Detection

`isOverflowing` is calculated as:

```typescript
contentHeight > collapsedPx
```

It describes whether the full measured content is taller than the collapsed pixel boundary. It does not directly report the browser's current visual state, and it remains based on the configured collapsed boundary even when `expanded` is `true`. Consumers should therefore use it as a capability or affordance signal, such as determining whether a collapse or expand control is relevant, rather than as a replacement for the `expanded` state.

With a zero collapsed height, any positive content height is overflowing. With a collapsed height equal to or greater than the content height, `isOverflowing` is `false`.

## Edge Cases And Constraints

- The hook requires a browser environment because it uses `useLayoutEffect`, `ResizeObserver`, `scrollHeight`, and `getComputedStyle`.
- Before the first measurement, `contentHeight` and `collapsedPx` are zero. The special `'1lh'` value remains available as a temporary CSS fallback until the measured line height is set.
- The measured element must be a `HTMLDivElement`, matching the callback ref's type.
- The observer watches size changes of the attached element. Changes that do not affect its rendered size do not trigger a new measurement.
- `max-height` transitions can be affected by large content changes because the browser interpolates between the previous and next numeric values.
- The hook does not persist expansion state. State ownership belongs to the component that passes `expanded`.
- The hook does not provide accessibility attributes. The caller should expose the expanded state through the surrounding interactive control and appropriate ARIA relationships.

## Data And Dependency Flow

The module is a presentation utility rather than a data-access module. Its dependency boundary is intentionally small:

```mermaid
flowchart TD
    Options["Caller options"] --> Hook["useCollapsible"]
    React["React state and layout effect"] --> Hook
    Browser["Browser layout APIs"] --> Hook
    Hook --> Styles["CSSProperties"]
    Hook --> Status["isOverflowing"]
    Hook --> Ref["innerRef callback"]
    Ref --> Element["HTMLDivElement"]
    Styles --> Element
```

At the package level, the hook is supplied by `@flamingo-stack/openframe-frontend-core`, which this repository consumes from the OpenFrame OSS Library at the pinned package reference recorded for the frontend. No additional service or repository is required to execute the hook once the package is installed.

## Testing Considerations

Tests for consumers or for the library implementation should cover:

1. The default collapsed state, where `maxHeight` is zero.
2. Expanded output after an element reports a nonzero `scrollHeight`.
3. Numeric collapsed heights.
4. `'1lh'` conversion from computed line height to pixels.
5. Observer-driven updates after content or layout size changes.
6. Transition disabling and custom durations.
7. Cleanup of the `ResizeObserver` when the element is detached or the component unmounts.
8. `isOverflowing` when content is both shorter than and taller than the collapsed boundary.

Browser-oriented tests need mocks for `ResizeObserver`, `scrollHeight`, `getComputedStyle`, and layout effects because these APIs are not fully available in a plain server-side test environment.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library:

- [`use-collapsible.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-collapsible.ts)

This module documentation describes the `useCollapsible` implementation at the source revision linked above.