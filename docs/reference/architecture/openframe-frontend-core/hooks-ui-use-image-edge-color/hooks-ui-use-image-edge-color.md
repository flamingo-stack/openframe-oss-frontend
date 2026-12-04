# Hooks Ui Use Image Edge Color

The Hooks Ui Use Image Edge Color module provides the `useImageEdgeColor` React hook. The hook samples the visible edges of an image, identifies the most common edge-color bucket, and returns a CSS color suitable for the background behind an `object-contain` image.

The implementation belongs to the OpenFrame frontend core library and is consumed at runtime by applications such as the OpenFrame OSS Frontend. The documented source is [`use-image-edge-color.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-image-edge-color.ts).

## Purpose And Scope

The Hooks Ui Use Image Edge Color module addresses a presentation problem: an image displayed with `object-contain` may leave letterbox areas around the image. A background derived from the image edges makes those areas visually blend with the artwork instead of exposing a fixed, unrelated color.

The hook is responsible for:

- Disabling sampling while a loading scope is active.
- Loading a bounded-size image sample rather than always downloading the original.
- Enabling anonymous CORS so the browser canvas can read pixels.
- Sampling a 15% band around all four image edges.
- Grouping similar colors into 32-value RGB buckets.
- Returning the average color inside the most frequent bucket.
- Falling back safely when an image cannot be loaded, read, or sampled.
- Preventing stale asynchronous image loads from updating current component state.

The module does not alter the image URL rendered by the caller, persist extracted colors, or expose the pixel data itself.

## Core Component

| Component | Role |
| --- | --- |
| `useImageEdgeColor` | React hook that coordinates loading, sampling, cancellation, reset behavior, and fallback handling. |
| `extractEdgeColor` | Internal canvas-based routine that reduces an image to a dominant edge color. |
| `EDGE_SAMPLE_WIDTH` | Internal sample width selected from the shared fixed image-width ladder. |

The public API is the `useImageEdgeColor` hook:

```typescript
useImageEdgeColor(
  givenUrl: string | undefined | null,
  fallback?: string,
): string
```

`givenUrl` is the image to inspect. `fallback` is the CSS color returned when sampling is disabled or fails, and defaults to `#000000`. The result is a CSS color string such as `rgb(34, 28, 22)` or the supplied fallback.

## Architecture Overview

The hook is a small client-side presentation pipeline. The caller supplies an image URL, the loading-scope context can temporarily suppress work, the shared image resizer can produce a smaller request, and the browser canvas performs the actual pixel analysis.

```mermaid
flowchart TD
    Caller["Image-rendering component"] --> Hook["useImageEdgeColor"]
    LoadingScope["Loading-scope context"] --> Hook
    Hook --> Resizer["resizedImageUrl"]
    Resizer --> BrowserImage["Anonymous browser image"]
    BrowserImage --> Canvas["Canvas pixel buffer"]
    Canvas --> Analyzer["extractEdgeColor"]
    Analyzer --> Color["CSS edge color"]
    Hook --> Fallback["Fallback CSS color"]
    Color --> Caller
    Fallback --> Caller
```

The hook is part of the `openframe-frontend-core` artifact rather than an application-specific page module. Its dependencies are intentionally narrow:

- `useLoadingScope` supplies loading-state awareness through React context.
- `resizedImageUrl` optionally maps the image URL to a requested width through the registered image-resizer adapter.
- `IMAGE_FIXED_WIDTHS` supplies the shared fixed-width ladder from which the sample width is selected.
- Browser APIs provide `Image`, `HTMLCanvasElement`, and `CanvasRenderingContext2D`.

## Image Sampling Pipeline

The processing flow has two stages: request preparation and color extraction.

```mermaid
flowchart LR
    Url["Given image URL"] --> Width["Select fixed sample width"]
    Width --> Resize["Build resized sample URL"]
    Resize --> Load["Load with anonymous CORS"]
    Load --> Draw["Draw scaled image to canvas"]
    Draw --> Pixels["Read RGBA pixel data"]
    Pixels --> Bands["Keep 15% edge bands"]
    Bands --> Buckets["Quantize RGB into 32-step buckets"]
    Buckets --> Winner["Choose most frequent bucket"]
    Winner --> Average["Average winning bucket"]
    Average --> Result["Return rgb color"]
```

### Sample Request Selection

`EDGE_SAMPLE_WIDTH` is assigned from the third entry in `IMAGE_FIXED_WIDTHS`. The source comment identifies this fixed ladder entry as 128 pixels wide. Using a shared ladder has two benefits:

1. The analysis request is bounded, which limits network and canvas work.
2. The result can reuse a cached thumbnail when another part of the interface has requested the same fixed width.

The hook first calls `resizedImageUrl(imageUrl, EDGE_SAMPLE_WIDTH)`. If the resizer is not registered, that helper returns the original URL. If the resized request fails and it differs from the original URL, the hook retries the original URL once.

### Canvas Scaling

After the image loads, `extractEdgeColor` scales the natural dimensions so the larger dimension is at most `EDGE_SAMPLE_WIDTH`. It then draws the scaled image into a canvas and reads the RGBA buffer.

This bounds the number of pixels inspected while preserving the image's aspect ratio. If the browser cannot create a 2D canvas context, the analyzer immediately returns `#000000`.

### Edge Bands

The analyzer considers a pixel an edge pixel when it lies within a 15% band of any side:

- Left: `x < edgeW`
- Right: `x >= w - edgeW`
- Top: `y < edgeH`
- Bottom: `y >= h - edgeH`

Both edge dimensions have a minimum of two pixels. Interior pixels are ignored because the intended background is derived from the image boundary, not the image's overall average.

Transparent pixels with alpha below 128 are also ignored. If every sampled pixel is transparent, the analyzer returns `#000000`.

## Color Bucketing

A simple average across all edge pixels can produce a muddy color when an image has different regions, such as sky on one side and sand on another. The module instead quantizes each RGB channel into 32-value steps:

```text
bucketRed = floor(red / 32) * 32
bucketGreen = floor(green / 32) * 32
bucketBlue = floor(blue / 32) * 32
```

The three quantized values form a bucket key. For every bucket, the analyzer stores:

- The accumulated red, green, and blue channel values.
- The number of pixels assigned to the bucket.

The bucket with the highest count wins. The returned color is the channel-wise average of the original, unquantized pixels in that bucket. Consequently, bucketing determines which color family is dominant while averaging preserves a more natural final shade.

If no bucket exists, or the winning bucket has no pixels, the analyzer returns `#000000`.

## Hook Lifecycle

The hook coordinates React state and an asynchronous image load. Its behavior changes when the URL, fallback, or loading-scope state changes.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Suppressed: "Loading scope is active"
    Initial --> Loading: "Usable URL is present"
    Suppressed --> Suppressed: "No image sampling"
    Suppressed --> Loading: "Loading scope ends"
    Loading --> Sampling: "Image load succeeds"
    Loading --> OriginalRetry: "Sample URL fails"
    OriginalRetry --> Sampling: "Original URL succeeds"
    Loading --> FallbackState: "Final load fails"
    OriginalRetry --> FallbackState: "Original URL fails"
    Sampling --> Ready: "Color extraction succeeds"
    Sampling --> FallbackState: "Canvas or pixel extraction fails"
    Ready --> Loading: "Image URL changes"
    Ready --> FallbackState: "URL is removed"
    FallbackState --> Loading: "A new usable URL appears"
```

### Loading-Scope Suppression

`useLoadingScope()` determines whether the image is currently being rendered inside a loading scope. When the scope is active, the hook converts the supplied URL to `null`.

This prevents sampling an image that is not actually drawn yet. It also causes the hook to reset to the fallback while the image is unavailable. When the loading scope ends, the effective URL becomes available and normal sampling begins.

### State Initialization And Prop-Driven Reset

The color state starts with the supplied fallback. The hook also tracks the pair `{ imageUrl, fallback }` in a separate state value. During rendering, it detects changes to either value:

- A changed URL establishes a new sampling identity.
- A changed fallback establishes a new fallback identity.
- A missing effective URL immediately sets the current color to the fallback.

The render-time reset avoids committing a frame in which the old image's color remains behind an image that has already been removed. The effect is reserved for asynchronous loading rather than synchronous prop synchronization.

### Asynchronous Cancellation

Each sampling effect creates a local `cancelled` flag. The cleanup function sets that flag when the URL or fallback changes, or when the component unmounts. Both `onload` and `onerror` check the flag before changing state.

This prevents a slow request for an earlier image from overwriting the color associated with the current image.

## Request And Failure Handling

The image element is created with `new Image()` and configured with `crossOrigin = 'anonymous'`. This is required before assigning `src` when the image is intended for canvas pixel access.

The request sequence is:

1. Build a resized URL using the selected sample width.
2. Mark whether the sample URL is already the original URL.
3. Assign the sample URL to the image element.
4. If that request fails and it was a resized URL, retry the original once.
5. If the original also fails, set the fallback.
6. If loading succeeds but extraction throws, set the fallback.

```mermaid
sequenceDiagram
    participant Hook as "useImageEdgeColor"
    participant Resize as "Image resizer"
    participant Image as "Browser image"
    participant Canvas as "Canvas analyzer"

    Hook->>Resize: "Request sample URL"
    Resize-->>Hook: "Sample URL or original URL"
    Hook->>Image: "Set anonymous CORS and src"
    alt "Sample request succeeds"
        Image-->>Hook: "onload"
        Hook->>Canvas: "Draw and read pixels"
        Canvas-->>Hook: "Dominant edge color"
    else "Sample request fails"
        Image-->>Hook: "onerror"
        Hook->>Image: "Retry original URL once"
        alt "Original request succeeds"
            Image-->>Hook: "onload"
            Hook->>Canvas: "Draw and read pixels"
            Canvas-->>Hook: "Dominant edge color"
        else "Original request fails"
            Image-->>Hook: "onerror"
            Hook-->>Hook: "Use fallback color"
        end
    end
```

The fallback is deliberately used for all failure classes visible to the hook: missing URL, loading failure, unsupported CORS, unavailable canvas context, empty sampled data, and extraction exceptions.

## Usage Pattern

A caller can use the returned value as the background for a wrapper around an image that preserves its intrinsic aspect ratio.

```tsx
import { useImageEdgeColor } from '@flamingo-stack/openframe-frontend-core'

function ImageCard({ imageUrl }: { imageUrl?: string }) {
  const edgeColor = useImageEdgeColor(imageUrl, '#111827')

  return (
    <div style={{ backgroundColor: edgeColor }}>
      <img src={imageUrl} alt="" style={{ objectFit: 'contain' }} />
    </div>
  )
}
```

The example illustrates the contract rather than prescribing a particular layout or component library. The image element itself remains under the caller's control.

## Performance Characteristics

The module limits work in several ways:

- It requests a fixed-width sample instead of necessarily downloading the full-size image.
- It scales the image before reading pixels.
- It inspects only the outer edge bands for color counting.
- It performs at most one fallback request to the original URL after a resized request fails.
- It skips all sampling while a loading scope is active.
- It ignores stale completion callbacks after cleanup.

The canvas scan is proportional to the bounded sample canvas, not to the original asset's natural resolution. Within that canvas, the implementation still visits every pixel to determine whether it belongs to an edge band and to update the corresponding bucket.

## Browser And Deployment Considerations

### CORS Requirements

Canvas pixel reads are subject to browser origin rules. The image host must provide compatible CORS headers for anonymous requests. The source comments specifically anticipate CDN, Supabase, Cloudflare, and image-proxy responses that permit this access.

If the host does not support the required CORS behavior, the load or pixel read fails and the hook returns the fallback instead of exposing a canvas security error to the caller.

### Client-Only Execution

The source begins with the `use client` directive because the hook uses React effects and browser-only APIs. It must run in a client-capable rendering boundary. The implementation does not attempt to sample during server rendering.

### Image URL Changes

Consumers should pass the effective image URL as a stable string when possible. A URL change intentionally starts a new sampling cycle, while a fallback change also resets the hook's identity and failure behavior.

## Testing And Troubleshooting Guidance

When testing or diagnosing this module, cover the following cases:

| Scenario | Expected behavior |
| --- | --- |
| Valid same-origin or CORS-enabled image | Returns a dominant edge color in `rgb(r, g, b)` form. |
| `undefined`, `null`, or empty effective URL | Returns the supplied fallback. |
| Loading scope active | Does not sample and uses the fallback. |
| Resized URL fails, original URL succeeds | Retries the original and returns its sampled color. |
| Both sample and original requests fail | Returns the fallback. |
| Canvas context unavailable | Returns the analyzer's black fallback, which is then exposed as the extracted result. |
| Transparent edge pixels only | Returns the analyzer's black fallback. |
| Extraction throws | Returns the hook fallback. |
| Old request completes after URL change | Does not update current state. |
| Mixed edge colors | Chooses the most frequent 32-step bucket rather than averaging unrelated regions. |

A distinction is important when interpreting fallback behavior: analyzer-level failures return `#000000`, while hook-level loading and caught extraction failures use the caller-provided `fallback`. This follows the implementation's separate internal and public fallback paths.

## Design Trade-Offs

The implementation favors predictable, bounded presentation behavior over exact color science:

- **Edge sampling over whole-image sampling:** better matches letterbox backgrounds, but ignores dominant colors in the interior.
- **32-step buckets:** reduces noise and prevents mixed regions from producing muddy averages, but lowers color precision during bucket selection.
- **Average within the winning bucket:** improves the final shade while retaining the dominant-bucket decision.
- **Anonymous CORS:** enables canvas access without credentials, but requires the host to permit anonymous cross-origin reads.
- **Resized request with one original retry:** reduces bandwidth in the common case, while retaining compatibility with hosts that cannot serve the requested size.
- **Render-time reset:** prevents stale visual frames, but uses an intentional state update during render when the tracked input identity changes.

## Module Boundaries

The Hooks Ui Use Image Edge Color module should remain focused on deriving a CSS color from an image. Related concerns belong outside this module:

- Image rendering, sizing, alt text, and layout belong to the calling component.
- Image URL transformation belongs to the shared image-resizer integration.
- Authentication and asset authorization belong to the image-loading layer.
- Design-system color tokens belong to the caller if the caller needs tokenized rather than sampled colors.
- Caching policy belongs to the image platform or a higher-level presentation component.

This separation keeps the hook reusable across cards, galleries, media previews, and other `object-contain` surfaces without coupling it to a particular UI layout.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library used by this repository's frontend applications. For exact code, update history, and the authoritative implementation, refer to [`use-image-edge-color.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-image-edge-color.ts).
