# Features Parallax Image Showcase

The Features Parallax Image Showcase module provides a client-side React presentation component for displaying up to three positioned images with scroll and pointer-driven motion. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and used by this repository's `apps/web` application.

The component supports three visual modes: a layered non-boxed composition, an overlapping boxed composition, and a responsive three-column grid. Image content remains declarative; the component derives placement from each image's position and applies motion at render time.

## Purpose and Scope

The Features Parallax Image Showcase module is responsible for:

- Rendering images in a consistent feature-showcase composition.
- Mapping semantic positions of `left`, `center`, and `right` to layout-specific slots.
- Combining page scroll and global pointer movement into smooth transforms.
- Providing layout-specific animation intensity.
- Applying responsive image sizing through the shared image-size configuration.
- Preserving accessible image descriptions through the required `alt` values.

The module does not fetch images, manage image data, navigate between pages, or persist interaction state. Callers provide image sources and presentation options.

## Ownership and Source

The implementation is the exported `ParallaxImageShowcase` component in the OpenFrame OSS Library:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source file: [`parallax-image-showcase.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/parallax-image-showcase.tsx)
- Runtime consumer: this repository's `apps/web` application

The component is a library-provided feature rather than a locally implemented module in OpenFrame OSS Frontend. Changes to its behavior should therefore be made in the library source and then consumed through the application's pinned library artifact.

## Architecture Overview

The component has four main concerns: input normalization by position, shared motion calculation, layout selection, and image rendering through the library's image shim.

```mermaid
flowchart TD
    Caller["Feature Page"] --> Showcase["ParallaxImageShowcase"]
    Showcase --> Positioning["Position-Based Image Selection"]
    Showcase --> Motion["Scroll and Pointer Motion"]
    Showcase --> Layout["Layout Renderer"]
    Layout --> Layered["Non-Boxed Layout"]
    Layout --> Boxed["Boxed Layout"]
    Layout --> Grid["Grid Layout"]
    Positioning --> Layered
    Positioning --> Boxed
    Positioning --> Grid
    Motion --> Layered
    Motion --> Boxed
    Motion --> Grid
    Layout --> ImageShim["Next Image Shim"]
    ImageShim --> ImageSizing["Shared Image Slot Sizes"]
```

## Component API

The exported component accepts a single props object. The source defines the props interface locally, so it is not exported as a separate public type.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `images` | Array of image records | Required | Image records containing `src`, `alt`, and a `position` of `left`, `center`, or `right`. |
| `className` | String | Empty string | Additional classes appended to the outer container. |
| `layout` | `non-boxed`, `boxed`, or `grid` | `non-boxed` | Selects the visual composition and its image placement rules. |
| `logoElement` | React node | Not rendered | Optional content displayed above the image row in boxed layout. |
| `intensity` | Number | `1` when omitted or falsy | Multiplier for scroll and pointer motion. |
| `shadow` | Boolean | `false` | Adds a fixed shadow to grid images when enabled. It has no effect in the other layouts. |

An image record has this shape:

```typescript
{
  src: string;
  alt: string;
  position: 'left' | 'center' | 'right';
}
```

The component searches the array independently for each position. It does not require the array to be ordered, and each position is optional at render time. A missing position simply causes that slot not to be rendered.

## Layout Modes

### Non-Boxed Layout

Non-boxed layout is the default and creates a three-layer composition:

1. The `right` image is placed behind the other images.
2. The `center` image is placed in the middle layer.
3. The `left` image is placed on top.

Each image uses a positioned container and an object-contain image presentation. The layout uses the full image slot size and applies the same combined transform to all rendered layers, preserving their relative arrangement while the composition moves.

This mode is useful for hero or feature areas where the images should overlap and extend beyond the nominal container at larger content breakpoints.

### Boxed Layout

Boxed layout uses a bounded, overflow-hidden container with two image slots:

- The optional logo is centered near the top and rendered at reduced scale.
- The `left` image occupies the left portion of the image row and is offset from the left edge.
- The `center` image occupies the right portion and is offset downward and from the right edge.

The image row becomes half-width columns at the larger content breakpoint. Each image uses a card-like border, rounded surface styling, cover fitting, and an overlay shadow. The `right` image is not rendered in this mode; the boxed composition intentionally uses the `left` and `center` records.

### Grid Layout

Grid layout renders the available `left`, `center`, and `right` images in a responsive grid:

- One column is used at the base breakpoint.
- Three columns are used at the larger content breakpoint.
- Images use fixed intrinsic dimensions of 800 by 500 and card-sized responsive image hints.
- Images use object-contain fitting.
- The optional `shadow` prop applies the same dark 20 by 40 pixel shadow to every rendered image.

Grid layout uses gentler motion transforms than the other modes. This prevents a compact card grid from moving as aggressively as the layered composition.

## Motion Model

The component uses Framer Motion values rather than React state for continuously changing animation values. This keeps pointer and scroll updates on the motion system and avoids re-rendering the image tree for every movement.

### Scroll Motion

The component reads the page-level `scrollY` value and maps the range from 0 to 1000 pixels into transform values. Values are multiplied by the effective intensity:

- Standard layouts: horizontal movement up to 5 units, vertical movement down to negative 10 units, and rotation up to 0.5 degrees.
- Grid layout: vertical movement down to negative 3 units and rotation up to 0.05 degrees.

The transforms are extrapolated by Framer Motion outside the declared input range. The component does not clamp page scrolling to 1000 pixels.

### Pointer Motion

A global mouse listener compares the pointer location with the center of the component's current bounding rectangle. The normalized horizontal and vertical offsets are clamped to the range from -1 to 1, then converted to motion values from -20 to 20.

Those values are passed through springs configured with stiffness 100 and damping 30. The spring values are then mapped to layout transforms:

- Standard layouts: horizontal and vertical translation up to 2 units, with horizontal-pointer rotation up to 0.3 degrees.
- Grid layout: vertical translation up to 1 unit, with horizontal-pointer rotation up to 0.03 degrees.

The pointer listener is attached to `window`, so the component responds to pointer movement even when the pointer is outside the component. It ignores movement until the component rectangle has been measured.

### Transform Combination

Scroll and pointer transforms are added together independently for horizontal translation, vertical translation, and rotation. In standard layouts, the resulting values are shared by all image layers. In grid layout, the gentler vertical and rotation values are shared by all grid cards.

```mermaid
flowchart LR
    Scroll["Page Scroll"] --> ScrollMap["Scroll Transform Mapping"]
    Pointer["Global Pointer"] --> Normalize["Normalize and Clamp"]
    Normalize --> Spring["Pointer Spring"]
    ScrollMap --> Standard["Standard Transform"]
    Spring --> Standard
    ScrollMap --> GridMotion["Grid Transform"]
    Spring --> GridMotion
    Standard --> Combine["Add Translation and Rotation"]
    GridMotion --> GridCombine["Add Translation and Rotation"]
    Combine --> LayerImages["Layered Images"]
    GridCombine --> GridImages["Grid Images"]
```

## Lifecycle and Event Handling

The component uses two effects for browser interaction:

1. On mount, it measures the outer container and stores its `DOMRect`. It refreshes that measurement on `resize` and `scroll`, and removes both listeners during cleanup.
2. Whenever the measured rectangle is available, it registers a global `mousemove` listener. The listener is removed when the rectangle or motion dependencies change and when the component unmounts.

Because the file is marked as a client component, browser APIs and Framer Motion hooks are evaluated in the browser boundary. The component should be rendered in an environment that supports client-side React behavior.

```mermaid
sequenceDiagram
    participant Browser
    participant Component
    participant Motion
    participant Images
    Browser->>Component: Mount showcase
    Component->>Component: Measure container rectangle
    Component->>Browser: Register resize and scroll listeners
    Component->>Browser: Register global mouse listener
    Browser->>Component: Scroll or pointer event
    Component->>Motion: Update scroll or pointer motion values
    Motion->>Images: Apply translated and rotated styles
    Browser->>Component: Unmount showcase
    Component->>Browser: Remove registered listeners
```

## Rendering Process

The render path first derives the three positional records with `find`. It then chooses exactly one layout branch:

```mermaid
flowchart TD
    Start["Render Component"] --> Find["Find Left, Center, and Right Records"]
    Find --> Decision{{"Selected Layout?"}}
    Decision -->|"grid"| GridRender["Render Available Grid Cards"]
    Decision -->|"boxed"| BoxedRender["Render Logo and Boxed Image Row"]
    Decision -->|"non-boxed"| LayerRender["Render Layered Image Composition"]
    GridRender --> Finish["Return Client-Side View"]
    BoxedRender --> Finish
    LayerRender --> Finish
```

Although the three branches render different DOM structures, the component creates all motion hooks before branching. This maintains React's hook ordering when the `layout` prop changes between renders. Grid-specific motion values are allocated unconditionally and are simply unused by the other branches.

## Image Handling and Sizing

All images are rendered through the library's `next-image` embed shim rather than importing the framework image component directly. The shim receives layout-specific sizing hints from the shared `IMAGE_SLOT` constants:

- `IMAGE_SLOT.full` for full-width layered images.
- `IMAGE_SLOT.half` for the two boxed image areas.
- `IMAGE_SLOT.card` for grid cards.

The component uses fill-style images for non-boxed and boxed compositions, so their parent motion containers must establish usable dimensions. Grid cards use explicit width and height values and a responsive width class.

The component does not define a fallback image, loading state, error state, or image prefetch policy. Those concerns remain with the image shim and the caller's image source strategy.

## Accessibility Considerations

The caller must provide an `alt` string for every image record. That value is passed directly to the rendered image component in all layouts. Since the component can omit an image when its position is absent, callers should ensure that the remaining visual composition still communicates the intended feature without relying on a particular image being present.

The component does not add interactive controls or keyboard handlers. Pointer motion is decorative and does not represent an actionable interaction.

## Performance and Responsiveness

The implementation has several performance characteristics worth preserving:

- Continuous motion is represented with Framer Motion values and springs rather than React state.
- The component measures only its own bounding rectangle, refreshing it on viewport geometry changes.
- Grid mode uses smaller transform ranges to reduce visual movement in dense layouts.
- Image sizing hints allow the image layer to choose an appropriate resource for the rendered slot.
- Event listeners are explicitly removed during effect cleanup.

Potential integration costs include one global pointer listener per mounted showcase and one global scroll listener for rectangle refresh per mounted showcase. Pages that mount many showcases simultaneously should consider the number of active instances and avoid unnecessary remounts.

## Integration Guidance

When integrating the component into a feature page:

1. Supply stable image records with meaningful alternative text.
2. Assign each intended slot a unique position. Duplicate positions are resolved by the first matching record returned by `find`.
3. Select `non-boxed` for layered hero compositions, `boxed` for a logo-plus-card arrangement, or `grid` for a responsive card row.
4. Use a modest `intensity` value for dense pages or smaller viewports. Values below 1 reduce movement; larger values amplify it.
5. Use `logoElement` only when `layout` is `boxed`.
6. Use `shadow` only when `layout` is `grid`, where it is applied directly to each image.
7. Ensure the parent layout gives the showcase a meaningful height, especially for fill-style images.

## Failure Modes and Edge Cases

- An empty `images` array produces the selected outer layout with no image content.
- A missing `left`, `center`, or `right` record leaves that slot empty.
- Boxed layout intentionally ignores the `right` record.
- A falsy `intensity`, including zero, falls back to an effective intensity of 1 because the implementation uses `intensity || 1`. Use a small positive value rather than zero when motion should be minimized.
- Pointer motion is inactive until the first component measurement completes.
- The component tracks only mouse movement. Touch and pen input do not update the pointer motion values.
- The global pointer listener uses the last measured rectangle; resize and scroll events refresh that rectangle.
- Fill-style images depend on their positioned parents for dimensions. An undersized parent can make an image appear missing even when its source is valid.

## Maintenance Notes

The most important invariant is hook ordering: all Framer Motion and React hooks must remain outside conditional layout branches. If a new layout requires additional motion values, create them unconditionally or isolate the layout into a separate component with its own stable hook order.

Changes to image placement should be made together with the relevant `sizes` hint and parent dimensions. Changes to motion ranges should account for both the standard and grid-specific transforms so that the component remains visually coherent across layout modes.

For source-level implementation details, consult the verified [`parallax-image-showcase.tsx` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/parallax-image-showcase.tsx).
