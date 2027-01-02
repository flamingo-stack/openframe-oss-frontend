# Assets

The Assets module provides packaged visual assets for the OpenFrame frontend. Its current public surface is a single constant, `SAD_FLAMINGO_SVG_DATA_URI`, which contains the “sad flamingo” illustration used by the “Don’t set it up alone” modal.

The asset is supplied as a data URI rather than as a separately served image file. Consumers can assign the constant directly to an image source without configuring a host-asset path, static-file route, or additional network request.

## Module Scope

The Assets module is part of the `openframe-frontend-core-assets-and-fixtures` area of the OpenFrame OSS Library. It is consumed at runtime by applications that use the `@flamingo-stack/openframe-frontend-core` artifact, including this repository’s `apps/web` application.

The module currently contains one source file and one exported value:

| Source | Export | Purpose |
| --- | --- | --- |
| `openframe-frontend-core/src/assets/sad-flamingo.ts` | `SAD_FLAMINGO_SVG_DATA_URI` | Inline SVG data URI for the sad flamingo illustration |

## Architecture Overview

Assets has no service, state store, fetch client, or runtime initialization. It is a static resource module assembled into the frontend-core package and imported by UI code when an illustration is required.

```mermaid
flowchart LR
    SourceFile["sad-flamingo.ts"] --> ExportedAsset["SAD_FLAMINGO_SVG_DATA_URI"]
    ExportedAsset --> FrontendCore["openframe-frontend-core artifact"]
    FrontendCore --> WebApp["apps/web application"]
    WebApp --> Modal["Don't set it up alone modal"]
    Modal --> Browser["Browser image renderer"]
```

### Package Boundary

The implementation belongs to the OpenFrame OSS Library, not to this repository’s source tree. The consuming frontend receives the exported constant through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The source file is maintained here:

[View `sad-flamingo.ts` in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/assets/sad-flamingo.ts)

## Exported API

### `SAD_FLAMINGO_SVG_DATA_URI`

`SAD_FLAMINGO_SVG_DATA_URI` is a string constant containing a URL-encoded SVG document. The SVG is 192 by 192 pixels and contains an embedded PNG image payload.

The export is intentionally a value rather than a function or component:

- It has no parameters.
- It has no side effects when imported.
- It performs no decoding or transformation at runtime.
- It does not perform I/O.
- It can be reused by any UI surface that accepts an image source string.

Conceptually, its value has the following structure:

```text
data:image/svg+xml,%3Csvg ...%3E%3Cimage ... href='data:image/png;base64,...'/%3E%3C/svg%3E
```

The actual source contains the complete encoded SVG and base64 image payload. Documentation intentionally omits that payload because it is binary asset data rather than an API contract.

## Asset Composition

The source comment records the design provenance and explains why the asset is packaged in its current form:

1. The illustration corresponds to the Figma node identified as `4975:36807`.
2. Figma stores the artwork as an image fill.
3. The SVG export therefore wraps a raster image instead of tracing the artwork into vector paths.
4. The packaged SVG uses a 192 by 192 display slot.
5. The embedded raster is exported at 384 by 384 pixels, providing a 2x source for the 192-pixel slot.
6. The entire SVG is URL-encoded and stored inline as a data URI.

```mermaid
flowchart TD
    Figma["Figma image fill"] --> Export["SVG export with embedded raster"]
    Export --> Encode["URL-encoded SVG data URI"]
    Encode --> Constant["SAD_FLAMINGO_SVG_DATA_URI"]
    Constant --> Render["Browser renders 192 by 192 illustration"]
```

## Runtime Data Flow

The module’s runtime behavior is deliberately simple. The application imports a constant, passes it to an image-rendering surface, and lets the browser decode the URI.

```mermaid
sequenceDiagram
    participant App as Web application
    participant Bundle as Frontend bundle
    participant UI as Modal UI
    participant Browser as Browser

    App->>Bundle: Import SAD_FLAMINGO_SVG_DATA_URI
    Bundle-->>App: Return static string
    App->>UI: Provide data URI as image source
    UI->>Browser: Create image element with inline URI
    Browser-->>UI: Decode SVG and embedded PNG
    Browser-->>App: Display sad flamingo illustration
```

No asset-server request is needed for the illustration. The browser receives all image data from the bundled string.

## Component Interaction

The export is a leaf dependency from the perspective of application behavior. It does not depend on the authentication, chat, NATS, configuration, or fixture modules listed elsewhere in the module tree. Those modules may participate in the surrounding application, but they are not required to evaluate this asset constant.

```mermaid
flowchart TD
    Consumer["UI consumer"] --> Import["Static import"]
    Import --> Asset["SAD_FLAMINGO_SVG_DATA_URI"]
    Asset --> ImageProp["Image source property"]
    ImageProp --> Decode["Browser SVG and PNG decoding"]
    Decode --> Illustration["Rendered illustration"]
```

## Usage Pattern

A consumer should import the named export from the frontend-core package and provide it to the image abstraction used by the surrounding UI.

```typescript
import { SAD_FLAMINGO_SVG_DATA_URI } from '@flamingo-stack/openframe-frontend-core'

const illustrationSource = SAD_FLAMINGO_SVG_DATA_URI
```

The exact component used to render the image is determined by the consuming application. The Assets module only guarantees the source string.

## Rendering and Packaging Characteristics

### Self-Contained Delivery

Because the value includes the SVG wrapper and the embedded PNG payload, the illustration is delivered with the JavaScript bundle. This avoids coupling the modal to a static asset directory or an asset-host origin.

### Browser Decoding

The URI declares the `image/svg+xml` media type. The browser decodes the URL-encoded SVG, then resolves the nested base64 PNG referenced by the SVG image element.

### Fixed Design Dimensions

The SVG declares a 192 by 192 viewport and image dimensions. Consumers should preserve the intended square aspect ratio when resizing the illustration. Scaling beyond the design slot is possible, but the underlying artwork is raster-based and may not behave like a purely vector illustration at arbitrary sizes.

### No Authentication Boundary

The data URI contains no request URL and does not use the authenticated-image or asset-proxy hooks. It is suitable for a bundled, non-user-specific illustration. User-uploaded or protected media should continue to use the application’s authenticated media mechanisms instead of this module.

## Operational Considerations

### Bundle Size

The embedded base64 PNG is large compared with a small vector icon. Keeping it as a single constant makes distribution self-contained, but every bundle that includes the export carries the encoded payload unless the bundler removes an unused export.

When changing the asset, evaluate the resulting frontend bundle size and the effect on initial-load performance for the consuming application.

### Caching

The browser cannot cache the image as an independent HTTP resource because it is embedded in the JavaScript bundle. Normal JavaScript bundle caching still applies, but changing the illustration can invalidate the containing bundle.

### Security

The value is static source data. It does not interpolate user input, execute script, or make a network request. Changes should preserve the image-only nature of the SVG and avoid adding active content or event handlers to the encoded document.

### Accessibility

The constant supplies image data only. The consuming UI is responsible for providing an appropriate accessible name, alternative text, or decorative-image behavior based on the modal’s context.

## Change Guidance

When modifying the asset:

1. Preserve the named export unless all consumers have been checked and migrated.
2. Keep the value a valid `image/svg+xml` data URI.
3. Confirm that the SVG remains image-only and does not introduce scripts or interactive markup.
4. Preserve the intended 192 by 192 design slot unless the consuming UI is updated as part of the same change.
5. Check that the embedded image decodes in supported browsers.
6. Review bundle-size impact because the raster is embedded in source.
7. Retain the design provenance comment so future maintainers understand why the SVG wraps a raster image.

## Testing Considerations

The module has no algorithmic branches or asynchronous behavior, so unit tests do not need to exercise state transitions. Useful validation focuses on the asset contract:

- The named export is present.
- The value is a string.
- The value begins with an `image/svg+xml` data URI declaration.
- The encoded SVG can be decoded by a browser or SVG parser.
- The resulting image preserves the expected square dimensions.
- A consuming modal renders the illustration without requesting a separate host asset.

Visual regression or browser-level testing is preferable when the embedded image changes, because syntactically valid data can still produce an incorrect or degraded illustration.

## Relationship to the Wider Module Tree

Assets is a leaf module under `openframe-frontend-core-assets-and-fixtures`. Its neighboring fixture modules support test data and protocol examples, while the broader frontend-core areas provide configuration, hooks, components, styles, types, and utilities. Assets does not implement those concerns; it supplies one reusable visual constant that can be consumed by UI code in those areas.

For the surrounding frontend architecture, consult the documentation for the relevant parent or consuming module when available. This document is intentionally limited to the exported asset and its packaging and rendering behavior.

## Summary

The Assets module is a static, dependency-light asset boundary. `SAD_FLAMINGO_SVG_DATA_URI` packages the sad flamingo illustration as a self-contained SVG data URI containing a 2x raster image. Applications import the constant from frontend-core and pass it to their image-rendering UI, allowing the browser to render the illustration without a host-asset request or runtime transformation.
