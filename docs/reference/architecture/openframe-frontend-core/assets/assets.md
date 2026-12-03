# Assets

The Assets module provides packaged, self-contained visual resources for OpenFrame frontend consumers. Its current public asset is `SAD_FLAMINGO_SVG_DATA_URI`, a data URI containing a 192 by 192 SVG wrapper around an embedded PNG illustration.

The asset is defined in the shared OpenFrame frontend library and consumed by applications that depend on that library. Because the image data is embedded in the exported string, consumers do not need a separate static-file route, host-asset directory, or runtime asset server.

## Module Scope

The Assets module is intentionally small and resource-oriented:

- It exports a constant rather than a React component.
- It stores the illustration as a string that can be assigned to an image source.
- It preserves the design export's raster image inside an SVG container.
- It makes the resource portable across applications and deployment environments.

The module does not perform network requests, authentication, caching, image transformation, or rendering by itself. Rendering behavior belongs to the consuming UI component or browser.

## Architecture Overview

The shared library owns the encoded asset. An application imports the constant and passes it to an image-rendering surface, such as an image element or an image-oriented UI component.

```mermaid
flowchart LR
    Library["OpenFrame Frontend Core Library"] --> Asset["SAD_FLAMINGO_SVG_DATA_URI"]
    Asset --> Consumer["Application Consumer"]
    Consumer --> Renderer["Image Rendering Surface"]
    Renderer --> Browser["Browser Rendering"]
```

The source file is [`sad-flamingo.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/assets/sad-flamingo.ts) in the `openframe-oss-lib` repository. The current application consumes the shared library through the `@flamingo-stack/openframe-frontend-core` package.

## Exported API

### `SAD_FLAMINGO_SVG_DATA_URI`

`SAD_FLAMINGO_SVG_DATA_URI` is a module-level exported string.

| Property | Value |
| --- | --- |
| Export kind | Named constant |
| Type | `string` |
| Media format | `image/svg+xml` data URI |
| Outer dimensions | 192 by 192 pixels |
| View box | `0 0 192 192` |
| Embedded payload | PNG image encoded as Base64 |
| Runtime network dependency | None |
| Intended design context | “Don’t set it up alone” modal |

The constant is suitable for any consumer API that accepts an image source string. The module does not expose alternate sizes, an image component, or a loading state.

## Asset Encoding

The value uses two nested representations:

1. The outer value is a percent-encoded SVG data URI.
2. The SVG contains an `image` element whose `href` is a Base64-encoded PNG.

This structure reflects the design export described in the source comment: the Figma asset is an image fill, so the SVG export wraps the raster rather than tracing it into vector paths.

```mermaid
flowchart TD
    Source["Figma Image Fill"] --> Export["SVG Export Wrapper"]
    Export --> Raster["Embedded PNG Payload"]
    Raster --> Base64["Base64 Encoding"]
    Base64 --> Uri["Percent-Encoded SVG Data URI"]
    Uri --> SourceProp["Image Source Property"]
```

The resulting value is self-contained. Consumers should treat it as opaque data and should not attempt to edit or reconstruct the encoded payload in application code.

## Rendering Flow

At runtime, the flow is entirely local to the application and browser. There is no asset fetch to an image host or application endpoint.

```mermaid
sequenceDiagram
    participant App as Application
    participant Module as Assets Module
    participant Browser as Browser
    App->>Module: Import SAD_FLAMINGO_SVG_DATA_URI
    Module-->>App: Return encoded string
    App->>Browser: Assign string to image source
    Browser->>Browser: Decode SVG data URI
    Browser->>Browser: Decode embedded PNG payload
    Browser-->>App: Render illustration
```

## Component Interaction

The module has one exported resource and no internal component graph. The important interaction is between the constant, the consuming presentation layer, and the browser's image decoder.

```mermaid
classDiagram
    class AssetsModule {
        +SAD_FLAMINGO_SVG_DATA_URI: string
    }
    class ApplicationView {
        +renderIllustration(src: string)
    }
    class BrowserImageDecoder {
        +decodeDataUri(src: string)
        +renderPixels()
    }
    AssetsModule --> ApplicationView : provides source
    ApplicationView --> BrowserImageDecoder : supplies data URI
```

## Usage Guidance

Import the named constant from the shared library and pass it to the image-rendering API used by the application. Keep the asset reference in presentation code rather than duplicating the encoded string.

```typescript
import { SAD_FLAMINGO_SVG_DATA_URI } from '@flamingo-stack/openframe-frontend-core'

const emptyStateImageSource = SAD_FLAMINGO_SVG_DATA_URI
```

The example demonstrates the data flow without prescribing a particular UI framework or component. The consuming view remains responsible for accessible alternative text, sizing, layout, and any fallback behavior.

## Runtime Characteristics

### Deployment Independence

Because the asset is embedded in the module value, deployment does not require:

- A copied image file in a public directory.
- A static asset URL.
- A CDN route for this illustration.
- A runtime request for the image data.

This is useful for shared components that run in multiple applications, including applications with different asset-hosting arrangements.

### Bundle Considerations

The encoded payload is large compared with a typical vector icon because it contains a raster image. Importing the constant can therefore add the complete payload to a consumer's module graph. Consumers should import it only where the illustration is needed and should avoid creating additional copies of the string.

The source comment identifies the raster as a 384-pixel export used in a 192-pixel slot. The outer SVG dimensions define the intended display coordinate system; the browser handles the embedded raster's scaling.

### Security And Privacy

The data URI is static application content. It does not contain credentials, user data, or tenant-specific information, and it does not initiate a network request. Normal application policies still apply to where and how the resulting image is rendered.

## Process Flow For Changes

Changes to this asset should preserve the public export name and the data URI contract unless all consumers are updated together.

```mermaid
flowchart TD
    Design["Design Source"] --> Export["Export Asset"]
    Export --> Encode["Encode SVG And PNG"]
    Encode --> Constant["Update Named Constant"]
    Constant --> Build["Build Shared Library"]
    Build --> Verify["Verify Consumer Rendering"]
    Verify --> Release["Release Library Version"]
```

When updating the illustration:

1. Confirm the source artwork and intended display slot.
2. Preserve valid SVG and data URI encoding.
3. Verify that the exported value remains a string and begins with the expected image media type.
4. Build the shared library and exercise at least one consuming view.
5. Check visual rendering at the intended 192 by 192 slot and at common high-density displays.
6. Publish the library update before changing consumers that rely on a new export contract.

## Failure Modes And Diagnostics

| Symptom | Likely Cause | Diagnostic Action |
| --- | --- | --- |
| Broken image icon | Malformed percent encoding or truncated constant | Inspect the URI prefix and validate the generated SVG payload |
| Empty image area | Consumer did not pass the constant to an image source property | Inspect the consuming view's props or source binding |
| Blurry rendering | Raster payload is being displayed substantially larger than its intended slot | Keep the illustration near its 192 by 192 design slot |
| Unexpected network behavior | A consumer replaced the data URI with a remote URL | Trace the final source value passed to the renderer |
| Large bundle increase | The asset is imported into a broad shared entry point | Narrow the import boundary or lazy-load the view that needs it |

## Testing Recommendations

The module has no runtime algorithm, so tests should focus on the exported contract and consumer behavior:

- Assert that `SAD_FLAMINGO_SVG_DATA_URI` is a non-empty string.
- Assert that the value uses the `data:image/svg+xml` media type.
- Assert that a consuming view receives the value as its image source.
- Render the consuming view and verify that the illustration is present without a network request.
- Perform a visual check for the intended dimensions and aspect ratio.

Do not compare the entire Base64 payload in ordinary application tests. Such snapshots are large and make harmless asset regeneration difficult to review. Prefer contract checks and a targeted visual-regression test when pixel-level stability matters.

## Maintenance Notes

- Keep the constant named `SAD_FLAMINGO_SVG_DATA_URI` so existing imports remain stable.
- Treat the encoded string as generated or opaque content.
- Keep descriptive design provenance in the source comment.
- Avoid adding application-specific behavior to this resource module.
- If the asset becomes a family of related resources, group them by purpose and document each public export separately.

## Summary

Assets is a self-contained resource module with one public export. `SAD_FLAMINGO_SVG_DATA_URI` packages the sad flamingo illustration as an SVG data URI containing a Base64 PNG, allowing OpenFrame applications to render the image without host-asset serving or runtime fetching. Its primary engineering concerns are export stability, encoding validity, bundle impact, and correct consumer rendering.
