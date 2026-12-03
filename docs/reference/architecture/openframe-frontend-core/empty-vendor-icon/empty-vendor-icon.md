# Empty Vendor Icon

The Empty Vendor Icon module provides a small, self-contained React SVG component for representing a vendor when no vendor-specific icon is available. It belongs to the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository through the `openframe-frontend-core` artifact.

The module contains one component, `EmptyVendorIcon`. It renders a fixed 24-by-24 icon with a rounded-square background and an embedded PNG image. The optional `className` prop is forwarded to the root SVG element so the consuming application can apply its own layout, sizing, or styling rules.

## Module Location

The implementation is supplied by the OpenFrame OSS Library rather than defined in this repository:

- [Empty Vendor Icon source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/empty-vendor-icon.tsx)
- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Runtime consumer identified by the component metadata: `apps/web`

## Purpose and Scope

`EmptyVendorIcon` is a presentation-only fallback. It does not fetch vendor data, inspect vendor state, select an icon, or perform navigation. The component is useful at the rendering boundary where a vendor record exists but does not provide a usable brand image.

Its responsibilities are limited to:

- Rendering a 24-by-24 SVG viewport.
- Providing a rounded-square visual container.
- Painting that container with a bundled PNG through an SVG pattern.
- Accepting an optional CSS class name from the caller.
- Avoiding external image requests by embedding the PNG as a data URI.

Selection logic, vendor classification, and surrounding empty-state behavior belong to the calling feature. This component should remain a stable visual primitive rather than becoming responsible for those concerns.

## Architecture Overview

The module has a deliberately narrow architecture: a caller renders the component, the component builds one SVG tree, and the browser paints the embedded image.

```mermaid
flowchart LR
    Caller["Vendor-aware caller"] -->|"className optional"| EmptyVendorIcon["EmptyVendorIcon"]
    EmptyVendorIcon --> Svg["24 by 24 SVG"]
    Svg --> RoundedPath["Rounded-square path"]
    Svg --> Pattern["SVG pattern definition"]
    Pattern --> EmbeddedImage["Embedded PNG data URI"]
```

There are no network, state-management, routing, or service dependencies in the component itself.

## Core Component

### `EmptyVendorIcon`

`EmptyVendorIcon` is a React function component with one optional prop:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string \| undefined` | No class | Applied to the root SVG element. |

The props interface is local to the source file and is not exported as a separate public type. Consumers generally only need to provide `className` when the icon must participate in a surrounding layout or inherit application-specific styling.

Conceptually, the component has the following contract:

```typescript
interface EmptyVendorIconProps {
  className?: string;
}

function EmptyVendorIcon(props: EmptyVendorIconProps): JSX.Element;
```

The implementation does not expose callbacks, children, accessibility-specific props, alternate image sources, or size overrides.

## SVG Construction

The rendered SVG is composed of four visual layers:

1. **Root SVG** — defines a 24-by-24 coordinate system, disables the default fill with `fill="none"`, and receives the caller's `className`.
2. **Rounded-square path** — covers the full viewport from `(0, 0)` to `(24, 24)` and rounds the four corners with a radius of four units.
3. **Pattern definition** — defines `pattern0_1643_33816` in object-bounding-box coordinates and uses a scale transform to map the embedded 96-by-96 image into the icon bounds.
4. **Embedded PNG** — defines `image0_1643_33816` with a base64 data URI and preserves the source image's aspect behavior with `preserveAspectRatio="none"`.

The main paint flow is:

```mermaid
flowchart TD
    SvgRoot["Root SVG"] --> Path["Full-size rounded path"]
    Path --> PatternRef["url pattern reference"]
    PatternRef --> PatternDef["Object-bounding-box pattern"]
    PatternDef --> Use["SVG use element"]
    Use --> ImageDef["Embedded 96 by 96 PNG"]
```

The pattern and image identifiers are static. They are internal SVG definitions, not application-level identifiers or DOM hooks intended for consumers.

## Rendering Flow

`EmptyVendorIcon` has no asynchronous work and no state transitions. Rendering is deterministic for a given `className` value.

```mermaid
sequenceDiagram
    participant Parent as "Parent component"
    participant Icon as "EmptyVendorIcon"
    participant Browser as "Browser SVG renderer"
    Parent->>Icon: "Render with optional className"
    Icon->>Browser: "Return SVG element tree"
    Browser->>Browser: "Resolve pattern and embedded image"
    Browser-->>Parent: "Display fallback vendor icon"
```

The browser does not need to resolve a remote asset. The image bytes are already present in the SVG source as a data URI, which makes the icon suitable for offline rendering and avoids a separate image-loading state.

## Visual and Layout Behavior

The component establishes intrinsic dimensions through the SVG `width` and `height` attributes, both set to `24`. Its `viewBox` is also `0 0 24 24`, so the drawing coordinates map directly to the nominal icon size.

The `className` prop can still affect the final presentation through consumer CSS. For example, a caller may use a class to:

- Place the icon beside a vendor name.
- Override the displayed width and height through CSS.
- Add alignment or spacing in a flex or grid layout.
- Apply shared icon utility classes.

The component itself does not define a `size` prop, inline color tokens, hover behavior, click behavior, or responsive breakpoints. The embedded image is painted as part of the SVG pattern, so changing text color or an inherited foreground color does not recolor the artwork.

## Usage

Import the component from the shared frontend-core package and render it wherever a fallback vendor mark is needed:

```tsx
import { EmptyVendorIcon } from '@flamingo-stack/openframe-frontend-core';

export function VendorPlaceholder() {
  return <EmptyVendorIcon className="h-6 w-6 shrink-0" />;
}
```

The example uses CSS classes to control the layout while leaving the component's default rendering contract unchanged. Passing no prop is also valid:

```tsx
<EmptyVendorIcon />
```

## Dependency Boundaries

The module depends only on React's JSX rendering model and browser SVG support. It does not depend on the application's API clients, GraphQL layer, vendor hooks, stores, routing, authentication, or NATS integrations.

```mermaid
flowchart LR
    FrontendApp["OpenFrame frontend app"] --> CorePackage["openframe-frontend-core package"]
    CorePackage --> EmptyVendorIcon["EmptyVendorIcon"]
    EmptyVendorIcon --> React["React JSX runtime"]
    EmptyVendorIcon --> BrowserSvg["Browser SVG support"]
    EmptyVendorIcon -.->|"No request"| Network["Network"]
```

The dotted relationship indicates an intentional absence of a network dependency: the component does not contact the network while rendering.

## Data and Asset Handling

The module has no business data input. The only caller-controlled value is `className`. The visual asset is compiled directly into the component as a base64-encoded PNG inside the SVG definition.

This design provides the following behavior:

- **Self-contained rendering:** no vendor image URL is required.
- **Consistent fallback:** every render uses the same bundled artwork.
- **No image error state:** there is no separate request that can fail while the icon is displayed.
- **Bundle trade-off:** the encoded PNG contributes to the JavaScript or compiled asset size wherever the component is included.

The component should not be changed to accept arbitrary data URIs without considering the security and bundle-size implications of allowing caller-supplied SVG or image content.

## Accessibility Considerations

The source defines the SVG geometry and visual asset but does not add an explicit accessible name, title, or ARIA role. As a result, accessibility semantics are determined by the surrounding UI and the browser's treatment of the SVG in that context.

Recommended integration guidance:

- If the icon is decorative beside visible vendor text, keep it decorative according to the consuming application's icon conventions.
- If the icon conveys information not available elsewhere, provide an accessible label at the surrounding component level rather than assuming the image itself has a meaningful name.
- Do not use the icon as the sole accessible label for an interactive control unless the parent supplies an appropriate name.

These semantics are caller responsibilities because `EmptyVendorIcon` intentionally exposes no text or accessibility prop.

## Performance Characteristics

The component is a static function component with no hooks, effects, state, subscriptions, or event handlers. Its runtime work is limited to creating the SVG element tree during React rendering.

The principal performance consideration is asset duplication and bundle size: the PNG is embedded in the component source. The rendering path itself does not perform network I/O or asynchronous decoding initiated by application code.

## Testing and Verification

Tests for a caller using this module should verify the integration contract rather than the PNG's internal pixels. Useful checks include:

- The component can render without props.
- A supplied `className` reaches the root SVG element.
- The root SVG has the expected 24-by-24 viewport.
- The fallback remains present when the surrounding vendor object has no image.
- The parent does not attempt an unnecessary remote image request for this fallback path.

If visual regression testing is available, it can additionally verify the rounded-square treatment and the embedded fallback artwork. Because the component has no state or asynchronous behavior, it does not require timer, network, or subscription test setup.

## Failure Modes and Integration Notes

The component has few runtime failure modes, but callers should account for the following:

- **Missing styling context:** without a surrounding layout rule, the icon uses its intrinsic 24-by-24 dimensions.
- **Unexpected CSS overrides:** global SVG or image rules may affect appearance when a broad selector targets the root element or descendants.
- **Duplicate SVG identifiers:** if many copies are rendered and a browser or tooling environment mishandles reused definition IDs, inspect the generated SVG output. The source currently uses fixed IDs by design.
- **Incorrect fallback selection:** showing this icon for a vendor that has a valid brand asset is a caller-side selection issue, not a component issue.
- **Accessibility mismatch:** the component does not infer whether it is decorative or meaningful; the parent must establish the correct semantics.

## Maintenance Guidelines

When modifying `EmptyVendorIcon`, preserve the following boundaries:

- Keep the component presentation-only.
- Preserve the optional `className` forwarding behavior.
- Keep the SVG viewBox and intrinsic dimensions aligned unless a deliberate API change is made.
- Avoid introducing remote asset loading for the default fallback.
- Treat the embedded image and SVG definition identifiers as implementation details.
- Update visual regression coverage if the fallback artwork or geometry changes.

Changes to this module should be made in the OpenFrame OSS Library source file and then consumed through the frontend-core package version used by the application. The authoritative implementation is the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/empty-vendor-icon.tsx).
