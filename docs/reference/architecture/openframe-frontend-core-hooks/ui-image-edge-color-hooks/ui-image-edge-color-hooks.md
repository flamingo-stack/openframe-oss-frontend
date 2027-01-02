# Ui Image Edge Color Hooks

## Overview

The Ui Image Edge Color Hooks module provides adaptive background colors for images rendered with `object-contain`. It belongs to the OpenFrame Frontend Core hook library and is consumed by the OpenFrame OSS Frontend web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module has two responsibilities:

- `groundColorOf` analyzes an RGBA pixel buffer and returns the dominant color in the image's outer edge ring.
- `useImageEdgeColor` loads an image, samples it through a canvas, and exposes a CSS color string for use behind the image.

The implementation is intentionally tolerant of mixed borders, compression artifacts, transparent padding, and image hosts that cannot provide a resized asset or CORS headers.

Source implementation: [use-image-edge-color.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-image-edge-color.ts)

## Module Position

The module is a UI hook within OpenFrame Frontend Core. It does not call an application API directly. Instead, it coordinates browser image loading, the canvas pixel-reading API, and shared image-loading helpers.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["Ui Image Edge Color Hooks"]
    Hook --> Loading["Loading Scope"]
    Hook --> Resize["Resized Image URL Helper"]
    Hook --> Sizes["Image Size Tokens"]
    Hook --> Browser["Browser Image and Canvas APIs"]
```

The repository ecosystem identifies the library dependency as the pinned prerelease artifact `@flamingo-stack/openframe-frontend-core@0.0.1124`, consumed by the frontend application.

## Public Components

### `groundColorOf`

`groundColorOf(data, w, h)` is a pure function that converts an RGBA pixel buffer into either a CSS `rgb(...)` string or `null`.

| Parameter | Type | Description |
| --- | --- | --- |
| `data` | `ArrayLike<number>` | RGBA values in row-major order, with four values per pixel |
| `w` | `number` | Pixel-buffer width |
| `h` | `number` | Pixel-buffer height |
| Return value | `string \| null` | Dominant ground color, or `null` when the edge is insufficiently opaque |

The function is independent of the DOM and canvas. This separation makes the color-selection algorithm suitable for deterministic unit tests using synthetic RGBA buffers.

### `useImageEdgeColor`

`useImageEdgeColor(givenUrl, fallback)` returns a CSS color string for a supplied image URL.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `givenUrl` | `string \| undefined \| null` | None | Image URL to sample |
| `fallback` | `string` | `#000000` | Color used while sampling, when no image is supplied, or when sampling fails |
| Return value | `string` | Fallback color | Color to place behind the image |

The hook is client-only because it uses `Image`, `document`, `canvas`, and React effects. It resets immediately when the URL disappears or the fallback changes so a removed image cannot leave its previous color painted for an extra committed frame.

## Architecture And Responsibilities

```mermaid
flowchart TD
    Input["Image URL and fallback"] --> Scope["Read loading scope"]
    Scope --> Gate{{"Loading scope active?"}}
    Gate -->|"Yes"| Disabled["Disable sampling URL"]
    Gate -->|"No"| Active["Use supplied URL"]
    Disabled --> State["Return fallback state"]
    Active --> Effect["Start image-loading effect"]
    Effect --> Sample["Build resized sample URL"]
    Sample --> Image["Load anonymous image"]
    Image --> Canvas["Draw into readable canvas"]
    Canvas --> Pixels["Read RGBA pixels"]
    Pixels --> Ground["Run groundColorOf"]
    Ground --> State["Return CSS background color"]
    Image --> Failure["CORS, load, or canvas failure"]
    Failure --> State
```

### Loading Scope Integration

`useLoadingScope` acts as a rendering gate. When the surrounding loading scope is active, the hook treats the image URL as absent. This avoids downloading and analyzing an image that is not currently being displayed. When the scope closes, the supplied URL becomes eligible for sampling again.

### Resized Image Integration

The hook first requests a resized version of the image at `EDGE_SAMPLE_WIDTH`. That width comes from the fourth entry in the shared `IMAGE_FIXED_WIDTHS` ladder and is currently documented by the implementation as 256 pixels. The requested sample limits network and canvas work while preserving enough border detail for the analysis.

If the resized request fails, the hook retries the original URL once. If the original request also fails, it returns the fallback.

### Browser Boundary

The hook creates an `HTMLImageElement` and sets `crossOrigin` to `anonymous` before assigning its source. This is required for reading image pixels from a canvas without creating a tainted canvas. Image hosts must therefore return compatible CORS headers. The implementation expects common image infrastructure, including an image proxy or CDN, to provide them, but safely falls back when they do not.

## Ground-Color Algorithm

The algorithm defines an image's ground as its outermost border band rather than an interior sample. This is appropriate for a contained image because the border is the region that visually meets the surrounding box.

```mermaid
flowchart TD
    Buffer["RGBA buffer"] --> Depth["Calculate ring depth"]
    Depth --> Ring["Collect outer ring pixels"]
    Ring --> Alpha["Keep pixels with alpha at least 128"]
    Alpha --> Coverage{{"At least 50 percent opaque?"}}
    Coverage -->|"No"| NoGround["Return null"]
    Coverage -->|"Yes"| Buckets["Group RGB values into 16-level buckets"]
    Buckets --> Common["Select most populated bucket"]
    Common --> Near["Keep pixels within 24 levels per channel"]
    Near --> Median["Take per-channel medians"]
    Median --> Color["Return rgb(r, g, b)"]
```

### Ring Construction

The ring depth is calculated as 2 percent of the image's shorter side, rounded to the nearest whole pixel and clamped to at least one pixel. Every pixel in the top, bottom, left, and right bands is included; pixels in the interior are skipped.

For each ring pixel, the alpha channel is checked against 128. Transparent and mostly transparent pixels do not contribute to the color estimate, but they still count toward the total ring area used for the opacity-coverage test.

### Transparency Handling

If fewer than half of the ring pixels are sufficiently opaque, `groundColorOf` returns `null`. This represents images such as logos surrounded by transparent padding. The caller can then preserve its own background rather than applying an arbitrary color extracted from a small opaque fragment.

### Dominant-Color Selection

Opaque RGB values are grouped into buckets whose red, green, and blue coordinates each advance in steps of 16. The most populated bucket identifies the likely border color even when the edge contains multiple related shades, such as a sky gradient or sandy background.

The function then keeps ring pixels whose three channels are each within 24 levels of the bucket's average. The final result is the independent median of the selected red, green, and blue channel values. Median selection limits the influence of isolated artwork pixels, compression specks, bucket-boundary effects, and small vignettes.

## Image Sampling Lifecycle

```mermaid
sequenceDiagram
    participant Component as "Component"
    participant Hook as "useImageEdgeColor"
    participant Browser as "Image Loader"
    participant Canvas as "Canvas"
    participant Analyzer as "groundColorOf"

    Component->>Hook: Provide URL and fallback
    Hook->>Browser: Request resized URL with anonymous CORS
    Browser-->>Hook: Load success
    Hook->>Canvas: Draw scaled image
    Canvas-->>Hook: Return RGBA image data
    Hook->>Analyzer: Analyze outer ring
    Analyzer-->>Hook: Return rgb color or null
    Hook-->>Component: Return extracted color or fallback
    Browser-->>Hook: Load error
    Hook->>Browser: Retry original URL once
    Browser-->>Hook: Final failure
    Hook-->>Component: Return fallback
```

The effect depends on both the effective image URL and the fallback. Each effect run owns a `cancelled` flag. Cleanup marks that flag so a late `onload` or `onerror` callback cannot update state after the URL has changed or the component has unmounted.

### URL And Fallback Changes

The hook uses render-time state adjustment for prop-driven resets:

- When the effective URL changes, an old extracted color is not retained for a new image.
- When the effective URL becomes absent, the current color is reset to the fallback immediately.
- When only the fallback changes, the fallback is used for future failures and for the no-URL state.
- A successful load can replace the fallback with the extracted ground color.

This behavior prevents a stale image color from appearing behind a different image or an empty image slot.

### Failure Paths

The hook returns the fallback when any of the following occurs:

1. The effective URL is absent.
2. The loading scope suppresses sampling.
3. The resized image request fails and the original request also fails.
4. The browser cannot create a 2D canvas context.
5. The image cannot be read because of CORS restrictions or a tainted canvas.
6. Pixel extraction or color analysis throws an exception.
7. The image's edge is mostly transparent and `groundColorOf` returns `null`.

## Scaling And Performance

The image is drawn at no more than the fixed sample width and height needed to preserve its aspect ratio. Images already smaller than the sample remain at their natural dimensions. The scale is calculated as:

```text
min(1, sample width / natural width, sample width / natural height)
```

The canvas is configured with `willReadFrequently: true`, matching the implementation's use of `getImageData`. The dominant-color pass is linear in the number of ring pixels, while the median pass sorts one list per RGB channel for the selected subset.

The network optimization is deliberately limited: the hook requests a resized asset first and performs at most one fallback request for the original URL. It does not introduce a persistent cache, so callers that mount many instances should rely on their image infrastructure or a higher-level image cache where appropriate.

## Usage Pattern

The hook is intended for a component that places an image over a background color. The exact package export path should follow the consuming application's configured OpenFrame Frontend Core exports.

```typescript
const backgroundColor = useImageEdgeColor(imageUrl, '#202126');

return (
  <div style={{ backgroundColor }}>
    <img src={imageUrl ?? undefined} alt={altText} />
  </div>
);
```

The pure analyzer can be used independently in tests or other browser-side image pipelines:

```typescript
const color = groundColorOf(rgbaData, imageWidth, imageHeight);

if (color === null) {
  // Preserve the caller's existing background.
}
```

## Testing Guidance

`groundColorOf` is the preferred unit-test boundary because it requires no DOM, image loader, or canvas implementation. Tests should cover:

- A solid opaque border returning the expected RGB value.
- A mixed border where the most common 16-level bucket wins.
- Isolated edge artwork and compression-like outliers being rejected by the tolerance filter.
- Fully or mostly transparent padding returning `null`.
- Very small images producing a one-pixel ring.
- Non-square images using the shorter side to determine ring depth.
- RGBA buffers with the expected four-channel stride.

Hook-level tests should verify:

- The default fallback is returned before loading completes.
- The loading scope prevents image sampling.
- The resized URL is attempted before the original URL.
- The original URL is attempted at most once after a resized-request failure.
- CORS, canvas-context, pixel-read, and analyzer failures return the fallback.
- Cleanup prevents late image callbacks from updating state.
- URL and fallback changes reset stale state correctly.

## Operational Considerations

### CORS Requirements

Canvas pixel access is only reliable when the image response and the anonymous image request satisfy browser CORS rules. A successful visual image load is not sufficient: the canvas may still reject `getImageData` if the response lacks the required headers.

### Transparent Assets

A transparent asset is not treated as a failure. `null` from `groundColorOf` is a meaningful result that tells the hook to use the caller's fallback. This keeps transparent logos and illustrations from producing an unrelated dark or light background.

### Responsive Rendering

The extracted color describes the source image's edge, not the visible crop of a particular responsive layout. This is appropriate for `object-contain` presentation. Components using `object-cover` or aggressive cropping may need a different visual treatment because the displayed edge may not correspond to the source edge.

### Stale Work And Unmounts

Image loading and canvas work happen asynchronously relative to the component render. The cancellation flag prevents state updates from obsolete effect instances, but it does not cancel a browser request. The main resource control is therefore the small resized request and the single original-request retry.

## Design Summary

Ui Image Edge Color Hooks separates deterministic color analysis from browser-specific image acquisition. `groundColorOf` provides a robust, testable definition of an image's ground, while `useImageEdgeColor` supplies lifecycle management, loading-scope coordination, resizing, CORS configuration, fallback behavior, and stale-update protection. Together they let image containers adapt their background without requiring application-specific color metadata.
