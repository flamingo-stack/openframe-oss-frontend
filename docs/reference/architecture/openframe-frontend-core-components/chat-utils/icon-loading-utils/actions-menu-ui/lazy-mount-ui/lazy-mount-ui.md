# Lazy Mount Ui

The Lazy Mount Ui module provides a small React container for deferring the mounting of expensive content until its reserved box is close to the viewport. It keeps the outer box mounted from the first render, displays an optional placeholder while the content is deferred, and keeps the content mounted after the viewport threshold has been reached.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's `apps/web` application. The source file is [`lazy-mount.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/lazy-mount.tsx).

## Purpose And Scope

Lazy Mount Ui addresses a specific performance and layout problem: a page may need to reserve space for media, players, previews, or other large interactive elements before those elements are actually needed. `LazyMount` separates the layout box from the content inside it:

- The outer `div` renders immediately and owns the supplied `className` and `style`.
- The `placeholder` renders while the box is not near the viewport.
- The `children` render once the shared near-viewport hook reports that the box is near the viewport.
- The content is not intentionally removed after it has mounted.
- The caller is responsible for giving the outer box a stable final size, such as an aspect ratio or minimum height.

This makes the component suitable for grids of previews, image-heavy views, and embedded players where eager mounting would consume unnecessary resources.

## Architecture Overview

Lazy Mount Ui is a thin presentation layer over the shared `useNearViewport` hook. It does not implement an observer itself and does not fetch, transform, or otherwise manage the deferred content.

```mermaid
flowchart TD
    Caller["Parent Component"] --> LazyMount["LazyMount"]
    LazyMount --> Box["Sized Outer Box"]
    LazyMount --> NearViewport["useNearViewport"]
    NearViewport --> Observer["Shared IntersectionObserver"]
    Box --> Placeholder["Placeholder Before Threshold"]
    Box --> Content["Children After Threshold"]
```

The hook receives the configured root margin and uses a threshold of zero by default. Its shared observer infrastructure allows multiple near-viewport consumers to be coordinated by observer configuration rather than requiring `LazyMount` to create an observer for every instance.

## Component API

### `LazyMountProps`

`LazyMountProps` defines the component's public contract.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | Content mounted when the box is near the viewport. |
| `placeholder` | `ReactNode` | `null` | Content shown until the near-viewport condition is met. |
| `className` | `string` | `undefined` | CSS class applied to the outer `div`. |
| `style` | `CSSProperties` | `undefined` | Inline styles applied to the outer `div`; use these to reserve the final layout size. |
| `rootMargin` | `string` | `NEAR_VIEWPORT_ROOT_MARGIN` | Lookahead margin passed to `useNearViewport`. |

`children` is required because the component's purpose is to gate the mounting of that content. `placeholder` is optional because callers may choose to render an empty reserved box until the content is activated.

## Rendering And Data Flow

The render path is intentionally direct. `LazyMount` obtains a callback ref and the `isNear` state from `useNearViewport`, attaches the ref to its outer `div`, and selects either `children` or `placeholder`.

```mermaid
flowchart TD
    Render["Render LazyMount"] --> Register["Attach Ref To Outer Box"]
    Register --> Check["Near-Viewport Check"]
    Check -->|"Not Near"| ShowPlaceholder["Render Placeholder"]
    Check -->|"Near"| ShowChildren["Render Children"]
    ShowPlaceholder --> Reserve["Keep Reserved Layout Box"]
    ShowChildren --> Mounted["Keep Content Mounted"]
```

The important boundary is the outer box. It exists regardless of `isNear`, so the component can preserve layout while the deferred subtree is absent.

## Lifecycle And State Transitions

`useNearViewport` starts with `isNear` set to `false`. When the observed element reaches the configured near-viewport range, the hook sets `isNear` to `true`. `LazyMount` then renders `children`. Because the component only branches on the boolean and does not include a reverse transition, content remains rendered after activation.

```mermaid
stateDiagram-v2
    [*] --> Deferred
    Deferred --> Activated: Box enters root margin
    Activated --> Activated: Remains mounted
```

The callback ref also handles element changes. When React supplies a new element, the hook removes the previous element from its subscription before observing the new one. On component cleanup, the hook removes its active subscription.

## Near-Viewport Dependency

The component delegates viewport detection to `useNearViewport` from the frontend core hook library. Based on the supplied implementation, that hook provides the following behavior:

1. It stores the activation state in React state.
2. It groups observer instances by root margin and threshold.
3. It subscribes the current element to the observer associated with those options.
4. It sets the subscriber's activation state when the observer reports the element as intersecting.
5. It unsubscribes the previous element when the callback ref receives a replacement.
6. It cleans up the subscription when the component unmounts.
7. It activates immediately when `IntersectionObserver` is unavailable, preventing content from remaining hidden in older browsers or test DOM environments.

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Lazy as LazyMount
    participant Hook as useNearViewport
    participant IO as IntersectionObserver

    Parent->>Lazy: Render children and options
    Lazy->>Hook: Request ref and isNear
    Lazy->>IO: Observe outer box through callback ref
    IO-->>Hook: Report near-viewport intersection
    Hook-->>Lazy: Set isNear to true
    Lazy-->>Parent: Render deferred children
```

The fallback behavior is particularly important for server-rendered or test environments where the browser API may not exist: the gate opens rather than permanently hiding the content.

## Layout Stability Requirements

`LazyMount` cannot infer the final dimensions of its children. The caller must reserve the space on the outer box using `style`, `className`, or an equivalent layout rule. Typical strategies include an aspect ratio for media or a minimum height for a panel.

```tsx
<LazyMount
  className="preview-frame"
  style={{ aspectRatio: '16 / 9' }}
  placeholder={<PreviewPlaceholder />}
>
  <ExpensivePreview />
</LazyMount>
```

The placeholder can provide visual feedback, but it does not replace the need to size the outer box. If neither the placeholder nor the outer box establishes dimensions, deferred mounting can still produce a layout shift when the children appear.

## Configuration Guidance

### Root Margin

The default `rootMargin` is the shared `NEAR_VIEWPORT_ROOT_MARGIN` constant imported from the near-viewport hook. This default represents the library-wide lookahead policy. Override it only when a particular content type needs a different preparation window.

A larger margin mounts content earlier, which can improve perceived readiness for expensive media but increases work before the user reaches it. A smaller margin postpones work but leaves less time for content to initialize.

```tsx
<LazyMount
  rootMargin="300px 0px"
  style={{ minHeight: 240 }}
  placeholder={<CardPlaceholder />}
>
  <DeferredCard />
</LazyMount>
```

### Placeholder Selection

Use a placeholder that matches the reserved dimensions and communicates the eventual content. For a media grid, this may be a skeleton or poster frame. For content that should not display an interim visual, omit `placeholder` and retain the sized outer box.

### Content Boundaries

Place the expensive subtree inside `children`, not around `LazyMount`. The component gates React mounting of its children; it does not delay the creation of the `LazyMount` container itself.

## Component Interaction Summary

```mermaid
classDiagram
    class LazyMount {
        +children: ReactNode
        +placeholder?: ReactNode
        +className?: string
        +style?: CSSProperties
        +rootMargin?: string
        +render(): div
    }
    class UseNearViewport {
        +ref: callback
        +isNear: boolean
        +observe(element)
        +unsubscribe(element)
    }
    class IntersectionObserver {
        +rootMargin
        +threshold
        +observe(element)
        +unobserve(element)
    }
    LazyMount ..> UseNearViewport : delegates viewport state
    UseNearViewport ..> IntersectionObserver : shares observers
```

`LazyMount` owns the rendering decision, while `useNearViewport` owns observation and subscription lifecycle. Keeping those responsibilities separate allows the hook to be reused by other near-viewport features without coupling them to this component's placeholder behavior.

## Usage Patterns

### Deferred Media Grid

```tsx
<div className="preview-grid">
  {previews.map((preview) => (
    <LazyMount
      key={preview.id}
      className="preview-tile"
      style={{ aspectRatio: '16 / 9' }}
      placeholder={<PreviewSkeleton />}
    >
      <PreviewPlayer preview={preview} />
    </LazyMount>
  ))}
</div>
```

This pattern renders the grid's boxes immediately while deferring each player until its own tile approaches the viewport.

### Deferred Detail Panel

```tsx
<LazyMount
  className="detail-panel"
  style={{ minHeight: 320 }}
  placeholder={<DetailPanelSkeleton />}
>
  <InteractiveDetailPanel record={record} />
</LazyMount>
```

The minimum height prevents the panel from collapsing before activation and gives the page a stable layout while the interactive panel is not mounted.

## Operational Considerations

- **Mounting is one-way:** after activation, `children` remain rendered for the lifetime of that mounted `LazyMount` instance.
- **The container is immediate:** only the children are deferred; the outer `div` is always rendered.
- **Sizing is caller-owned:** the component does not calculate dimensions or reserve space automatically.
- **Observation is shared:** viewport detection is delegated to the shared hook and keyed by observer configuration.
- **Browser fallback is eager:** when `IntersectionObserver` is unavailable, the hook marks the element as near immediately.
- **React Strict Mode is considered:** the hook uses identity checks while subscribing and unsubscribing to avoid removing a newer subscription during a remount race.
- **No data loading is included:** network requests, media initialization, and error handling belong to the deferred child component.

## Testing And Maintenance Notes

Tests for consumers of Lazy Mount Ui should verify both the layout contract and the activation contract:

1. The outer container renders before activation.
2. The placeholder is rendered while `isNear` is false.
3. The deferred children render after the near-viewport signal.
4. The configured class and style are applied to the outer container.
5. The component remains activated after the first near-viewport signal.
6. A missing `IntersectionObserver` does not leave the content permanently hidden.

When changing this module, preserve the distinction between the stable box and its deferred content. Changes that move sizing responsibility into the child subtree can reintroduce layout shifts, while changes that recreate observers locally can defeat the shared hook's resource and lifecycle behavior.

## Source And Ownership

The component implementation belongs to the OpenFrame frontend core library consumed by this application. Refer to the verified upstream source for the authoritative implementation:

- [`lazy-mount.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/lazy-mount.tsx)
- [`use-near-viewport` dependency](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks)
