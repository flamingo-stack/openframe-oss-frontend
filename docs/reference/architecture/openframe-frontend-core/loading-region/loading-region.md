# Loading Region

The Loading Region module provides an accessible container for asynchronous loading states. It keeps the loading content in its normal layout position, marks the container as busy when appropriate, and emits one polite screen-reader announcement instead of requiring every skeleton surface to announce itself.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application. Its source is [`loading-region.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/loading/loading-region.tsx).

## Purpose And Responsibilities

Loading Region coordinates the two accessibility signals needed for a loading surface:

- `aria-busy="true"` on the rendered container while the region is being populated.
- A single polite live-region status containing a configurable label, defaulting to `Loading`.

It also provides composition controls for nested loading experiences:

- It suppresses duplicate announcements when rendered inside an active loading scope.
- It can draw only a structural container with `announce={false}`.
- It can retain `aria-busy` while omitting its own live status with `status={false}`.
- It can preserve the semantic or layout element of the caller with `as`.

Loading Region does not fetch data, manage a request lifecycle, render a skeleton, or decide when content is loaded. The caller controls its children and the surrounding loading state.

## Architecture Overview

Loading Region is a small presentation component with one context dependency and one announcement primitive.

```mermaid
flowchart TD
    Caller["Screen or composite component"] --> Region["LoadingRegion"]
    Region --> Scope["useLoadingScope"]
    Region --> Container["Configured container element"]
    Region --> Decision{{"Announcement allowed?"}}
    Decision -->|"Outside scope and announce=true"| Busy["aria-busy=true"]
    Decision -->|"Outside scope and status=true"| Status["LoadingStatus"]
    Status --> Live["Polite, visually hidden status"]
    Caller --> Children["Skeleton or fallback children"]
    Children --> Container
```

The component always renders one container tree for both announcement states. Only the optional status node is added or removed. This keeps the caller's children mounted when announcement behavior changes at runtime, avoiding unnecessary loss of component state or focus.

## Core Component

### Loading Region

`LoadingRegion` accepts `LoadingRegionProps` and returns the element selected by `as`. The default element is a `div`.

```typescript
interface LoadingRegionProps extends HTMLAttributes<HTMLElement> {
  label?: string;
  as?: ElementType;
  announce?: boolean;
  status?: boolean;
  children?: ReactNode;
}
```

The component's behavior is determined in this order:

1. `useLoadingScope()` reports whether the component is inside a loading scope.
2. `announce` is enabled only when the caller has not disabled it and the component is outside that scope.
3. The configured element is rendered around `children`.
4. `aria-busy="true"` is added when announcement is enabled.
5. `LoadingStatus` is appended after the children when both announcement and status are enabled.

The public component identity is `LoadingRegionProps`; the implementation is the `LoadingRegion` function exported by the same source module.

## Prop Reference

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `label` | `string` | `Loading` | Text exposed through the polite status when the region announces. Use a concise description such as `Loading devices`. |
| `as` | `ElementType` | `div` | Selects the container element. Use this when the loading content must occupy a `section`, `li`, `span`, or another layout-preserving element. |
| `announce` | `boolean` | `true` | Enables the region's announcement behavior when the component is outside a loading scope. When `false`, the component renders its container and children without adding its own busy or status signal. |
| `status` | `boolean` | `true` | Controls the live status independently of `aria-busy`. When `false`, an announcing region keeps `aria-busy` but does not render its own status. |
| `children` | `ReactNode` | — | Loading fallback, skeleton surface, or content occupying the region. |
| Other HTML attributes | `HTMLAttributes<HTMLElement>` | — | Forwarded to the rendered container, including attributes such as `id`, `role`, `style`, and data attributes. |

`className` is extracted and applied to the selected container. The component does not generate a loading-specific class name itself.

## Accessibility Model

### One Announcement Per Loading Region

Skeletons are visual decoration and should not individually announce their presence. Loading Region places the announcement on the surrounding container and emits the label through a single `role="status"` element with `aria-live="polite"`. That status is visually hidden with the `sr-only` class.

```mermaid
flowchart LR
    Surface["Loading surface with many skeletons"] --> Region["One LoadingRegion"]
    Region --> Busy["Container marked busy"]
    Region --> Status["One polite status"]
    Status --> Reader["Assistive technology hears one label"]
```

The live status is rendered after `children`. It is visually hidden and therefore does not take layout space, while its placement avoids changing the content's position in a vertical spacing stack when announcement behavior changes.

### Loading Scope Deduplication

When `useLoadingScope()` returns `true`, Loading Region assumes that an ancestor or page-level region has already announced the loading state. In that case, the component suppresses both its own `aria-busy` value and its own status, unless caller-supplied attributes alter the final rendered element.

This is useful for loading states nested inside a streamed page fallback or another announced loading surface. The nested component can still provide a stable container for its children without producing a second announcement.

### Separate Busy And Status Controls

`announce` and `status` serve different composition needs:

- Use `announce={false}` when the component is entirely inside another region that owns both the busy state and announcement.
- Use `status={false}` when another control already communicates the loading message, but this container should still expose `aria-busy`.
- Leave both at their defaults for the outermost loading region.

```mermaid
stateDiagram-v2
    [*] --> OuterRegion
    OuterRegion --> NestedRegion: Nested loading surface
    NestedRegion --> SharedAnnouncement: announce=false
    OuterRegion --> BusyOnly: status=false
    OuterRegion --> Complete: Children replace loading state
    Complete --> [*]
```

## Rendering And Data Flow

The component does not transform or own the child content. It passes the children through unchanged and adds a status sibling only when needed.

```mermaid
sequenceDiagram
    participant Caller
    participant Region as LoadingRegion
    participant Scope as Loading scope context
    participant Assistive as Assistive technology
    Caller->>Region: Render children and props
    Region->>Scope: Read useLoadingScope()
    Scope-->>Region: In-scope or outside-scope boolean
    Region->>Region: Compute announcement eligibility
    Region-->>Caller: Render selected container around children
    Region-->>Assistive: Expose aria-busy when eligible
    Region-->>Assistive: Announce label through polite status when enabled
    Caller->>Region: Replace loading children with loaded content
    Region-->>Assistive: Remove loading status with the loading state
```

## Usage Patterns

### Outermost Loading Surface

Use the default behavior for the top-level loading surface. It renders a `div`, marks it busy, and announces `Loading devices` once.

```tsx
<LoadingRegion label="Loading devices">
  <DeviceGridSkeleton />
</LoadingRegion>
```

### Preserving A Semantic Element

Use `as` when the loading placeholder must retain the element expected by surrounding layout or semantics.

```tsx
<LoadingRegion as="section" label="Loading customer details">
  <CustomerDetailsSkeleton />
</LoadingRegion>
```

For list content, the same technique can preserve list-item structure. The choice of element remains the caller's responsibility; Loading Region does not add a role or change the semantics of the selected element.

### Nested Loading Surface

An inner surface can retain its container without repeating the outer announcement.

```tsx
<LoadingRegion label="Loading dashboard">
  <LoadingRegion announce={false} as="section">
    <DashboardCardSkeleton />
  </LoadingRegion>
</LoadingRegion>
```

### Busy Container With An External Status

Use `status={false}` when a separate status, such as a table footer that says `Loading more results`, already communicates the operation.

```tsx
<LoadingRegion status={false} as="section">
  <ResultsTable rows={rows} />
</LoadingRegion>
```

The external status must be implemented by the surrounding feature. Loading Region only suppresses its own status; it does not create or connect to another status element.

## Integration With Related Loading Components

The module is designed to wrap visual loading primitives rather than replace them. The module tree identifies these related library modules:

- `loading-unified-skeleton` provides `InteractiveSkeleton`, `TextLineSkeleton`, and `TextSkeleton` for visual placeholder content.
- `features-loading-provider` provides `LoadingProvider` and `useLoading` for broader loading coordination.
- `ui-loading-scope` provides `LoadingStatus`, `useLoadingScope`, and related loading-scope primitives used by Loading Region.
- `ui-content-loader` provides `ContentLoader` and `DetailLoader` for other loading presentations.
- `ui-page-loader` provides `PageLoader` and `CompactPageLoader` for page-level loader presentations.

These modules are related by purpose, but Loading Region owns only the container-level accessibility contract described here. It should not be assumed to control provider state, fetch state, skeleton geometry, or page navigation.

## State And Lifecycle Considerations

### During Loading

The caller renders fallback or skeleton children. If the region is eligible to announce, the container exposes `aria-busy="true"` and the polite status exposes the configured label.

### When Announcement Configuration Changes

Changing `announce` or entering a loading scope changes whether the status is present, but the component keeps the child slot in the same render tree. This is intentional: toggling accessibility behavior should not remount the loading or loaded content and should not discard focus or local state.

### After Loading

When the caller replaces the loading content or removes the Loading Region, the status node is removed with the loading state. Consumers should still ensure that the loaded content communicates errors, empty states, or successful results as appropriate; Loading Region does not provide those states.

## Implementation Notes For Maintainers

- The module is a client component because it reads React context through `useLoadingScope()`.
- The default label is `Loading` and is not translated or inferred by the component.
- The status node is rendered after the children and uses `role="status"`, `aria-live="polite"`, and `sr-only`.
- The component uses `ElementType`, so `as` can select intrinsic elements or compatible component types.
- Standard HTML attributes are accepted through `HTMLAttributes<HTMLElement>` and forwarded to the container.
- The source-level comments explicitly warn against putting an announcing region around every card in a collection; prefer one region around the collection or disable announcements on inner regions.

## Testing And Review Checklist

When changing Loading Region or integrating it into a feature, verify the following:

1. The outermost loading surface produces one understandable announcement.
2. Skeleton descendants do not produce duplicate announcements.
3. Nested regions use `announce={false}` when an ancestor already announces the same loading state.
4. A separately owned loading message uses `status={false}` rather than producing competing live-region text.
5. `aria-busy` is present only for the intended announcing region.
6. The selected `as` element preserves the surrounding layout and semantics.
7. Toggling scope or announcement state does not remount children or lose focus.
8. The loading status disappears when the loading state is replaced.
9. Labels describe the operation clearly, for example `Loading tickets` rather than an ambiguous generic label when multiple regions are visible.

## Source And Ownership

Loading Region is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file for the implementation and its `LoadingRegionProps` contract is [available in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/loading/loading-region.tsx).