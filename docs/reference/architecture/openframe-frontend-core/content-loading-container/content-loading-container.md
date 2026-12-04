# Content Loading Container

The Content Loading Container module provides a reusable loading boundary for content-heavy React interfaces. It keeps the content region's dimensions stable while data is loading, displays a caller-supplied skeleton in an accessible loading region, and fades the loaded content in and out without removing the surrounding layout.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. This repository's web application consumes that artifact at the pinned preview version recorded in the repository ecosystem metadata.

## Module Scope

The module contains two public exports from `content-loading-container.tsx`:

| Export | Kind | Responsibility |
| --- | --- | --- |
| `ContentLoadingContainer` | React component | Coordinates the loading overlay, content visibility, minimum height, and transitions. |
| `useContentLoading` | React hook | Provides common container metadata and vendor/blog skeleton sizing conventions. |

The implementation imports `cn` for class-name composition and `LoadingRegion` for the accessible loading surface. The caller remains responsible for fetching data, constructing the skeleton, and rendering the loaded content.

Source file: [`content-loading-container.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/content-loading-container.tsx)

## Architectural Role

Content Loading Container is a presentation-layer boundary rather than a data-fetching abstraction. It accepts a boolean loading state and two renderable React nodes, then chooses how those nodes are presented during the transition.

```mermaid
flowchart TD
    Consumer["Page Or Feature Consumer"] --> State["Application Loading State"]
    Consumer --> Container["ContentLoadingContainer"]
    State --> Container
    Container --> Overlay["LoadingRegion Overlay"]
    Container --> Content["Actual Content"]
    Consumer --> Skeleton["Caller-Supplied Skeleton"]
    Skeleton --> Overlay
    Container --> Layout["Stable Container Layout"]
```

### Responsibilities

The component is responsible for:

- Reserving space with a configurable minimum-height class.
- Rendering the supplied skeleton only while `isLoading` is true.
- Wrapping the skeleton in `LoadingRegion` with the label `Loading content`.
- Hiding the loaded content visually while loading.
- Marking the loaded content as hidden from assistive technologies while loading.
- Applying configurable opacity and transition durations to the loading surface.
- Preserving caller-owned controls and surrounding layout because only the content area is overlaid.

The component does not:

- Fetch or cache data.
- Construct a skeleton automatically.
- Decide whether an error, empty state, or retry action should be rendered.
- Animate individual skeleton rows or cards.
- Infer a loading state from the children.

## Component API

### `ContentLoadingContainer`

The component accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `isLoading` | `boolean` | Required | Controls whether the skeleton overlay is mounted and the content is visually hidden. |
| `children` | `ReactNode` | Required | The content shown beneath the loading overlay. |
| `skeletonComponent` | `ReactNode` | Required | The skeleton rendered inside the loading region while loading. |
| `className` | `string` | `undefined` | Additional classes appended to the outer container. |
| `minHeight` | `string` | `min-h-[300px] content-md:min-h-[800px]` | Classes that preserve a minimum content height and reduce layout shift. |
| `loadingOpacity` | `number` | `1` | Inline opacity applied to the loading overlay. Intended for values from `0` through `1`. |
| `transitionDuration` | `number` | `300` | Transition duration in milliseconds for the outer container, overlay opacity, and content opacity. |

The props interface is local to the source file and is not listed as a separate exported type. Consumers should configure the component through the component props rather than depending on the internal interface name.

### `useContentLoading`

`useContentLoading(isLoading: boolean)` returns a small convention layer:

| Returned value | Shape | Purpose |
| --- | --- | --- |
| `containerProps` | `{ 'aria-busy': boolean; 'data-loading': boolean }` | Metadata for a consumer-owned container or test selector. |
| `getSkeletonCount` | `(contentType: 'vendor' \| 'blog') => number` | Returns `12` for vendor content and `6` for blog content. |
| `getMinHeight` | `(contentType: 'vendor' \| 'blog') => string` | Returns content-type-specific minimum-height classes. |

The hook does not render anything and does not change `ContentLoadingContainer` props automatically. A consumer must spread or apply the returned values explicitly.

## Render Behavior

The outer element is a relatively positioned, full-width `div`. It always receives the `minHeight` classes and a transition duration. When loading, two layers are present:

1. The loading overlay is mounted as an absolutely positioned region covering the container.
2. The actual content remains mounted underneath, but its opacity changes to zero and it receives `aria-hidden={true}`.

When loading finishes, the overlay is removed and the content returns to full opacity. Keeping the content mounted avoids replacing the page subtree and allows the browser to preserve the surrounding layout and component state.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> Loading: "isLoading becomes true"
    Loading --> Loaded: "isLoading becomes false"
    Loading: "Overlay mounted"
    Loading: "Content opacity is zero"
    Loading: "Content aria-hidden is true"
    Loaded: "Overlay absent"
    Loaded: "Content visible"
    Loaded: "Content aria-hidden is false"
```

### Loading Overlay

The overlay uses these layout and accessibility characteristics:

- `absolute inset-0` makes it cover the full outer container.
- `z-10` places it above the actual content.
- `bg-ods-bg` gives the loading surface the OpenFrame design-system background.
- `LoadingRegion` supplies the semantic loading announcement boundary.
- The label is fixed to `Loading content`.
- The supplied skeleton is rendered as the region's child.

The source comment states that a skeleton with its own loading region should use `region={false}` so the page exposes one announcement for the content. The current `ContentLoadingContainer` does not pass that prop itself; skeleton implementations that expose such a prop should be configured according to that convention.

### Actual Content Layer

The content layer remains in the DOM during loading and receives:

- `relative` positioning so it participates predictably beneath the overlay.
- `transition-opacity` with the configured duration.
- `opacity-0` while loading.
- `aria-hidden={isLoading}` while loading.

This visual hiding is separate from the overlay's semantic loading announcement. Consumers should avoid adding a second competing loading announcement around the same skeleton.

## Loading State Flow

```mermaid
sequenceDiagram
    participant Consumer as "Page Consumer"
    participant Container as "ContentLoadingContainer"
    participant Region as "LoadingRegion"
    participant Content as "Actual Content"
    Consumer->>Container: "Render with isLoading true"
    Container->>Region: "Mount skeleton with loading label"
    Container->>Content: "Set opacity to zero and aria-hidden true"
    Consumer->>Container: "Render with isLoading false"
    Container->>Region: "Unmount loading overlay"
    Container->>Content: "Restore opacity and aria-hidden false"
```

## Hook Conventions

The hook centralizes conventions used by vendor and blog card surfaces.

| Content type | Skeleton count | Minimum height |
| --- | ---: | --- |
| `vendor` | `12` | `min-h-[400px] content-md:min-h-[900px]` |
| `blog` | `6` | `min-h-[300px] content-md:min-h-[800px]` |

The vendor values are larger because vendor cards are expected to be taller and the page needs more reserved space. The blog values match the module's default minimum-height pattern.

A typical integration combines the hook with a content-specific skeleton:

```tsx
import {
  ContentLoadingContainer,
  useContentLoading,
} from '@flamingo-stack/openframe-frontend-core';

function VendorContent({ isLoading, vendors }) {
  const { containerProps, getSkeletonCount, getMinHeight } =
    useContentLoading(isLoading);

  return (
    <section {...containerProps}>
      <ContentLoadingContainer
        isLoading={isLoading}
        minHeight={getMinHeight('vendor')}
        skeletonComponent={
          <VendorCardSkeletonGrid count={getSkeletonCount('vendor')} />
        }
      >
        <VendorGrid vendors={vendors} />
      </ContentLoadingContainer>
    </section>
  );
}
```

The example shows the intended composition: the hook provides conventions and state metadata, while the component receives the actual skeleton and loaded content from the feature.

## Accessibility Model

Content Loading Container uses two complementary signals:

- `LoadingRegion` identifies the active loading surface and announces `Loading content`.
- `aria-hidden` prevents the obscured content subtree from being presented as available while loading.

The hook's `aria-busy` value is available for a consumer-owned wrapper. This is useful when the feature wants a broader busy boundary than the visual overlay. Because the hook returns attributes rather than applying them internally, the consumer controls the exact DOM boundary.

Recommended practices:

- Use one loading announcement for a single content surface.
- Keep interactive controls outside the overlay when they must remain usable during loading.
- Do not put actionable controls inside a skeleton unless the skeleton explicitly supports that interaction.
- Use a meaningful skeleton that matches the eventual content dimensions.
- Treat `loadingOpacity` as a visual setting, not as an accessibility replacement for semantic loading state.

## Layout And Transition Design

The component addresses layout stability in three ways:

1. The outer container has a minimum-height class even before loading begins.
2. The skeleton is absolutely positioned, so mounting it does not add a second block to normal flow.
3. The loaded content remains mounted while its opacity transitions.

The same `transitionDuration` value is applied to the outer container, overlay opacity, and content opacity. This keeps the visual layers synchronized. The value is interpolated into inline CSS as milliseconds, so callers should pass a finite non-negative duration.

`loadingOpacity` is passed directly into the overlay style. The documented intended range is `0` through `1`; the component does not clamp or validate the value. Values outside that range should therefore be treated as caller errors.

## Integration Guidance

### Choosing A Minimum Height

Use the default when the feature has a compact or unknown content shape. Provide a custom value when:

- The skeleton grid is substantially taller than the default.
- The surrounding page has a known viewport-sized content area.
- The loaded content has a stable minimum height that should be preserved.

The prop expects CSS class text, not a pixel number. In this repository's styling conventions, responsive classes such as `content-md:min-h-[800px]` can be supplied together with the base class.

### Choosing A Skeleton

The caller should provide a skeleton that matches the final content's approximate geometry. For example, a card grid should use a grid skeleton with a matching number of columns and representative card heights. The container does not inspect or transform the `skeletonComponent` node.

### Keeping Controls Persistent

Place filters, pagination controls, headings, or action bars outside the container when they must stay visible. The component's overlay covers its own relative container only; it does not provide a separate control slot.

### Handling Errors And Empty Results

Loading completion does not imply success or non-empty data. A feature should independently choose among loading, error, empty, and loaded states, then pass the appropriate loaded-state content as `children` once loading has ended.

## Dependency Relationships

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend App"] --> Artifact["OpenFrame Frontend Core Artifact"]
    Artifact --> Module["Content Loading Container"]
    Module --> ClassNames["cn Utility"]
    Module --> Loading["LoadingRegion"]
    Consumer["Feature Consumer"] --> Module
    Consumer --> Skeleton["Feature Skeleton"]
    Skeleton --> Module
```

`ContentLoadingContainer` is defined in the shared OpenFrame OSS Library and run by applications in this repository through the `@flamingo-stack/openframe-frontend-core` dependency. The source component directly depends on the shared class-name utility and loading-region primitive. The feature layer supplies domain-specific content and skeletons.

## Testing Considerations

Tests for a consumer using this module should verify behavior rather than implementation details:

- Loaded content is rendered when `isLoading` is false.
- The skeleton appears only when `isLoading` is true.
- The content layer is marked `aria-hidden` while loading and is not hidden after loading completes.
- The loading region exposes the `Loading content` label.
- A custom `minHeight` and `className` reach the outer container.
- `loadingOpacity` and `transitionDuration` are reflected in the relevant styles.
- `useContentLoading` returns the expected vendor and blog counts and minimum heights.
- The hook's `containerProps` reflects the current boolean state.

When testing transitions, avoid relying solely on elapsed wall-clock time. Assert the rendered style and state attributes, and use fake timers only when the surrounding test setup specifically needs to model animation timing.

## Operational Limitations

- The module does not delay unmounting the overlay after `isLoading` changes to false; the overlay is removed immediately on the next render.
- The content is visually transparent but remains mounted during loading. It should not be treated as interactive while `aria-hidden` is true.
- The component does not prevent pointer events on the hidden content itself. The overlay's stacking order normally intercepts interaction, but feature-specific layering should be reviewed if children render portals or unusual positioned elements.
- The hook supports only the `vendor` and `blog` content-type literals. Other feature types require explicit values or a separate convention.
- The component is marked `'use client'`, so it is intended for client-side React rendering.

## Summary

Content Loading Container standardizes loading presentation for OpenFrame content surfaces. Its core design is a stable, relatively positioned container with an accessible skeleton overlay and a still-mounted, visually faded content subtree. `useContentLoading` complements it with reusable vendor/blog sizing conventions and state metadata, while leaving data loading, skeleton construction, errors, and empty states to the consuming feature.
