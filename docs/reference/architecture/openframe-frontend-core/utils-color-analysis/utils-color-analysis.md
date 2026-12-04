# Utils Color Analysis

The Utils Color Analysis module provides browser-side utilities for extracting useful colors from images and selecting accessible foreground or badge colors. It combines canvas-based image sampling with WCAG-style relative luminance calculations and a constrained design palette.

The module is implemented by the shared OpenFrame Frontend Core artifact and is consumed at runtime by the frontend application. Its source of truth is [`color-analysis.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/color-analysis.ts).

## Purpose And Scope

Utils Color Analysis supports three related presentation tasks:

- Normalize hexadecimal colors into RGB tuples.
- Measure contrast and choose readable text or badge colors.
- Inspect images in the browser and derive either a dominant image color or an edge color.

The module does not persist colors, manipulate application state, or define a complete theme. It returns values that callers can map into their own design-system tokens, themes, badges, cards, or email presentation surfaces.

## Architecture Overview

The module is a small functional utility layer. Public functions are organized around two pipelines: color mathematics and browser image analysis.

```mermaid
flowchart TD
    Caller["Frontend Caller"] --> ColorApi["Color Analysis Utilities"]
    ColorApi --> Parsing["Hex Parsing"]
    ColorApi --> Contrast["Luminance And Contrast"]
    ColorApi --> Palette["Design Palette"]
    ColorApi --> Canvas["Browser Image And Canvas APIs"]
    Parsing --> Contrast
    Canvas --> Sampling["Pixel Sampling And Bucketing"]
    Sampling --> Contrast
    Sampling --> Palette
    Contrast --> Result["Palette Color, Text Shade, Or Edge Hex"]
```

### Runtime Ownership

| Concern | Responsibility | Implementation Location |
|---|---|---|
| Public utility API | Exposes palette, parsing, contrast, and image-analysis functions | Shared OpenFrame Frontend Core |
| Image decoding | Loads an image through the browser `Image` API | Browser runtime |
| Pixel access | Draws and reads pixels through a two-dimensional canvas context | Browser runtime |
| Theme application | Maps `'dark'` or `'light'` into active ODS theme tokens | Calling application |
| Design palette definition | Restricts badge-color selection to yellow, black, and gray | `DESIGN_PALETTE` |

## Public Components

### ColorPalette

`ColorPalette` describes one design-system color:

```typescript
interface ColorPalette {
  name: string;
  hex: string;
  rgb: [number, number, number];
}
```

The `hex` value is suitable for CSS-oriented consumers, while `rgb` is used directly by contrast calculations. The tuple shape makes the three color channels explicit and ordered as red, green, and blue.

### DESIGN_PALETTE

`DESIGN_PALETTE` is the module's selectable badge-color palette:

| Name | Hex | RGB |
|---|---|---|
| `yellow` | `#FFC008` | `[255, 192, 8]` |
| `black` | `#161616` | `[22, 22, 22]` |
| `gray` | `#888888` | `[136, 136, 136]` |

Only these colors are returned by `getBestContrastColor`. Image analysis may discover arbitrary RGB values internally, but the final badge choice is constrained to this palette.

## Color Mathematics

### Hexadecimal Conversion

`hexToRgb(hex)` accepts a full six-digit hexadecimal color with or without a leading `#`. It also expands three-digit shorthand values, such as `#fc0`, before parsing. Invalid input falls back to `[0, 0, 0]` rather than throwing.

This fallback is intentionally deterministic, but callers that accept user-entered colors should validate input separately if treating black as a valid value would be ambiguous.

### Relative Luminance

The private `getLuminance` helper converts each RGB channel from the sRGB range into a linearized value and combines the channels using the standard luminance weights:

- Red: `0.2126`
- Green: `0.7152`
- Blue: `0.0722`

This makes contrast comparisons perceptual rather than simple channel averages.

### Contrast Ratio

`getContrastRatio(color1, color2)` computes:

```text
(brighter luminance + 0.05) / (darker luminance + 0.05)
```

The result is at least `1`, with larger values representing stronger contrast. The same calculation is reused for palette selection and readable text selection.

### Readable Text Selection

`pickReadableTextColor(bgHex)` compares a dark foreground `[26, 26, 26]` with a light foreground `[250, 250, 250]`. It returns:

- `'dark'` when dark text has equal or better contrast.
- `'light'` when light text has better contrast.

The function returns a semantic shade rather than a literal CSS color. Callers are expected to map that result to the active ODS theme, such as a light-on-light or dark-on-light content scope, so the active theme remains the source of actual color tokens.

```mermaid
flowchart TD
    Background["Background Hex"] --> RGB["hexToRgb"]
    RGB --> DarkTest["Contrast Against Dark Foreground"]
    RGB --> LightTest["Contrast Against Light Foreground"]
    DarkTest --> Compare["Compare Contrast Ratios"]
    LightTest --> Compare
    Compare --> Shade["Return dark Or light"]
    Shade --> Theme["Caller Maps Shade To ODS Theme"]
```

### Best Design-Palette Color

`getBestContrastColor(imageColor)` evaluates the input RGB color against every entry in `DESIGN_PALETTE` and selects the highest contrast result. If the best contrast is below `3:1`, it returns the palette's black entry when available.

The `3:1` threshold is a module-level safeguard for badge readability. It is not a substitute for validating the complete component context, because surrounding borders, font sizes, and visual states can affect accessibility outcomes.

## Image Analysis Pipeline

### Dominant Color Extraction

`extractDominantColor(canvas)` operates on an existing `HTMLCanvasElement`:

1. Obtains a two-dimensional rendering context.
2. Reads the complete canvas pixel buffer.
3. Samples pixels at approximately 1,000 positions by stepping through the RGBA array.
4. Skips pixels with alpha below `128`.
5. Rounds each channel to the nearest multiple of `32` to reduce noise.
6. Counts bucket occurrences.
7. Returns the most frequent bucket.

If a canvas context is unavailable, or if no usable bucket is found, the function returns neutral gray `[128, 128, 128]`.

The sampling strategy trades exactness for speed. It is appropriate for selecting a representative presentation color, not for image segmentation or color-science analysis.

### Full Image Analysis

`analyzeImageColor(imageSrc)` loads an image and returns a `Promise<ColorPalette>`:

1. Creates a browser `Image` object.
2. Sets `crossOrigin` to `'anonymous'` before assigning the source.
3. Creates a canvas after the image loads.
4. Resizes the image so its largest dimension is at most `100` pixels.
5. Draws the image to the resized canvas.
6. Extracts the dominant RGB color.
7. Finds the best contrasting entry in `DESIGN_PALETTE`.
8. Resolves with that palette entry.

The promise rejects when the image cannot load, a canvas context cannot be created, or an exception occurs during processing. Cross-origin image servers must provide compatible CORS headers for pixel reads to succeed.

### Edge Color Extraction

`extractImageEdgeColorAsync(imageUrl)` returns a `Promise<string>` containing a hexadecimal edge color. It is intended for fills behind images in cards and email layouts.

Its algorithm differs from dominant-color extraction:

- It returns `'#000000'` during server-side rendering, because canvas and `window` are unavailable.
- It scales the image to a maximum dimension of `50` pixels.
- It samples only a `15%` band around the four edges.
- It ignores pixels with alpha below `128`.
- It buckets channels into `32`-wide ranges using floor-based bucketing.
- It averages the original RGB values in the most frequent bucket.
- It formats the average as a six-digit lowercase hexadecimal string.

Load failures, missing canvas contexts, empty edge samples, and processing exceptions all resolve to `'#000000'` instead of rejecting. This makes the function convenient for decorative background fallback behavior.

```mermaid
sequenceDiagram
    participant Caller as Frontend Caller
    participant Image as Browser Image
    participant Canvas as Canvas Context
    participant Analyzer as Color Analyzer
    Caller->>Analyzer: analyzeImageColor(imageSrc)
    Analyzer->>Image: Load with anonymous CORS mode
    Image-->>Analyzer: Image loaded
    Analyzer->>Canvas: Draw scaled image
    Canvas-->>Analyzer: Pixel buffer
    Analyzer->>Analyzer: Sample and bucket pixels
    Analyzer->>Analyzer: Select dominant color
    Analyzer->>Analyzer: Select contrasting design color
    Analyzer-->>Caller: Promise of ColorPalette
```

## Function Reference

| Function | Input | Output | Failure Or Fallback Behavior |
|---|---|---|---|
| `hexToRgb` | Hex string | RGB tuple | Invalid input returns `[0, 0, 0]` |
| `getContrastRatio` | Two RGB tuples | Number | Pure calculation; no expected throw for valid tuples |
| `pickReadableTextColor` | Background hex string | `'dark'` or `'light'` | Invalid hex is treated as black by `hexToRgb` |
| `extractDominantColor` | Canvas element | RGB tuple | Missing context or no sample returns `[128, 128, 128]` |
| `getBestContrastColor` | Image RGB tuple | `ColorPalette` | Low contrast falls back to black palette entry |
| `analyzeImageColor` | Image URL or source string | `Promise<ColorPalette>` | Rejects on image, canvas, or processing errors |
| `extractImageEdgeColorAsync` | Image URL | `Promise<string>` | Resolves to `'#000000'` for SSR, load, canvas, or processing failures |

## End-To-End Data Flows

### Badge Color Flow

```mermaid
flowchart LR
    Source["Image Source"] --> Analyze["analyzeImageColor"]
    Analyze --> Resize["Resize To Max 100 Pixels"]
    Resize --> Dominant["extractDominantColor"]
    Dominant --> Contrast["getBestContrastColor"]
    Contrast --> Palette["ColorPalette Result"]
    Palette --> Badge["Badge Or Accent Surface"]
```

### Image Background Flow

```mermaid
flowchart LR
    ImageUrl["Image URL"] --> Edge["extractImageEdgeColorAsync"]
    Edge --> EdgeBand["Sample 15 Percent Edge Band"]
    EdgeBand --> Bucket["Bucket And Average"]
    Bucket --> Hex["Hex Background Color"]
    Hex --> Surface["Card Or Email Background"]
```

## Browser And Rendering Constraints

- `analyzeImageColor`, `extractDominantColor`, and `extractImageEdgeColorAsync` depend on browser canvas APIs when performing image work.
- `extractImageEdgeColorAsync` explicitly guards server-side rendering and supplies a black fallback.
- Cross-origin images require successful anonymous CORS access before `getImageData` can read their pixels.
- The utility does not revoke object URLs or manage image caching; callers own those concerns when using blob URLs or repeated image sources.
- The resized canvases limit work and memory usage, but the full-canvas dominant-color helper still reads the canvas buffer that it receives.

## Accessibility And Design-System Considerations

Utils Color Analysis separates color computation from theme application. In particular, `pickReadableTextColor` returns a semantic foreground direction, not a hard-coded text color. This allows the caller to use the appropriate active ODS theme tokens.

`getBestContrastColor` uses a restricted palette and a `3:1` minimum safeguard. Consumers should still check the final rendered component against the relevant accessibility target, especially when using small text, icons, borders, or overlays.

Transparent pixels are excluded from both image sampling strategies. Images with large transparent regions may therefore produce a fallback or a color representative only of their opaque content.

## Error Handling Guide

Use the two asynchronous APIs according to the desired error policy:

- Use `analyzeImageColor` when failure should be visible to the caller and can be handled with a rejected promise.
- Use `extractImageEdgeColorAsync` when the color is decorative and a safe black fallback is preferable to interrupting rendering.

For predictable output, callers should also account for invalid hex values, unavailable browser APIs, CORS restrictions, zero-dimension images, and transparent or nearly empty images.

## Maintenance Notes

When changing this module, preserve the following behavioral contracts unless the consuming surfaces are updated together:

1. Keep `ColorPalette` fields synchronized: `hex` and `rgb` must describe the same color.
2. Keep `DESIGN_PALETTE` limited to colors approved for badge selection.
3. Preserve shorthand hexadecimal support in `hexToRgb`.
4. Preserve deterministic fallbacks for canvas and edge-color failures.
5. Keep semantic text-shade results separate from literal theme colors.
6. Consider CORS and server-side rendering behavior when adding browser-dependent work.
7. Re-evaluate sampling sizes and contrast thresholds against performance and accessibility requirements before changing them.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. In this frontend, the module is runtime code assembled from that shared library rather than a locally duplicated implementation.

For the exact implementation and line-level changes, refer to [`color-analysis.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/color-analysis.ts).
