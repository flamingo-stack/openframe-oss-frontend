# Color Analysis

The Color Analysis module provides browser-side image color analysis and WCAG-based contrast selection for OpenFrame frontend experiences. It turns image pixels into either a design-system palette color or a sampled edge color that can be used behind images in cards and email layouts.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. Its implementation is maintained in [`color-analysis.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/color-analysis.ts).

## Purpose And Scope

Color Analysis addresses two related presentation problems:

- Select a readable foreground palette color based on an image's dominant color.
- Select a background fill based on the colors around an image's edges or corners.

It is a utility module rather than a UI component. It does not render an image, mutate application state, or persist analysis results. Image loading and pixel inspection occur in the browser through `Image`, `HTMLCanvasElement`, and the Canvas 2D context.

## Module Architecture

The module has four logical layers:

1. **Color representation** — `ColorPalette` and `DESIGN_PALETTE` define the allowed output palette.
2. **Color mathematics** — hex parsing, relative luminance, and contrast-ratio helpers provide a shared WCAG 2 calculation path.
3. **Dominant-color analysis** — canvas pixels are sampled and bucketed before the best palette color is selected.
4. **Edge-color analysis** — a reduced image is scanned around its perimeter to produce a CSS hex background color.

```mermaid
flowchart TD
    InputImage["Image URL"] --> ImageLoader["Browser Image Loader"]
    ImageLoader --> Canvas["Reduced Canvas"]
    Canvas --> Dominant["Dominant Color Sampling"]
    Canvas --> Edge["Edge Band Sampling"]
    Dominant --> Contrast["WCAG Contrast Calculation"]
    Contrast --> Palette["Design Palette Selection"]
    Palette --> PaletteResult["ColorPalette Result"]
    Edge --> HexResult["Hex Background Result"]
```

## Runtime Dependency

Color Analysis is part of the upstream OpenFrame OSS Library, not a source file owned by the frontend application repository. The frontend consumes the library's published `@flamingo-stack/openframe-frontend-core` package at the pinned package URL recorded for this application.

At runtime, the consuming application supplies an image URL. The utility creates an anonymous browser image request, draws the image into a temporary canvas, and reads the resulting pixel data. Consequently, the image must be loadable by the browser and usable with canvas pixel inspection. Cross-origin response policy is an external prerequisite; the utility does not provide a proxy or server-side fallback for ordinary image analysis.

## Public Data And Constants

### `ColorPalette`

`ColorPalette` describes an allowed design color:

- `name` — semantic palette name, such as `yellow`, `black`, or `gray`.
- `hex` — CSS hexadecimal color string.
- `rgb` — three integer channels in red, green, blue order.

### `DESIGN_PALETTE`

`DESIGN_PALETTE` is the module's fixed selection set:

| Name | Hex | RGB |
| --- | --- | --- |
| `yellow` | `#FFC008` | `255, 192, 8` |
| `black` | `#161616` | `22, 22, 22` |
| `gray` | `#888888` | `136, 136, 136` |

The palette is intentionally limited. `getBestContrastColor` returns one of these entries rather than an arbitrary sampled color, which keeps the result aligned with the design system.

## Color Mathematics

### Hex Parsing

`hexToRgb(hex)` converts a six-digit or shorthand three-digit hexadecimal value to an RGB tuple. The optional leading `#` is accepted. Invalid input is normalized to `[0, 0, 0]` by `hexToRgb`.

The underlying parser also exposes a nullable parsing path in the implementation. It expands shorthand values such as `#fc0` to `#ffcc00` and returns `null` when the input is not a recognized hexadecimal color.

### Relative Luminance

`relativeLuminance(r, g, b)` converts each sRGB channel to a linear value and combines the channels using WCAG 2 coefficients. The expected channel range is `0` through `255`.

`luminanceContrast(a, b)` converts two relative luminance values into a ratio from `1` through `21`. `getContrastRatio(color1, color2)` combines both operations for RGB tuples.

This shared calculation is used for both palette selection and readable foreground selection, preventing the two features from using different contrast rules.

### Readable Foreground Selection

`pickReadableTextColor(bgHex)` compares two fixed foreground candidates against the supplied background:

- Dark candidate: `[26, 26, 26]`
- Light candidate: `[250, 250, 250]`

It returns `'dark'` when the dark candidate has equal or better contrast, and `'light'` otherwise. The result is a theme choice, not a literal text color. Consumers are expected to map it to the active ODS theme so that the actual foreground colors remain controlled by theme tokens.

```mermaid
flowchart TD
    Background["Background Hex"] --> Parse["Convert To RGB"]
    Parse --> DarkContrast["Contrast With Dark Candidate"]
    Parse --> LightContrast["Contrast With Light Candidate"]
    DarkContrast --> Compare{{"Dark Contrast At Least As Strong?"}}
    LightContrast --> Compare
    Compare -->|"Yes"| DarkTheme["Return dark"]
    Compare -->|"No"| LightTheme["Return light"]
```

## Dominant Color Analysis

### `extractDominantColor(canvas)`

This function receives an existing `HTMLCanvasElement` and returns an RGB tuple.

The algorithm is:

1. Obtain the 2D rendering context.
2. Return fallback gray `[128, 128, 128]` if a context cannot be created.
3. Read the canvas image data.
4. Sample the pixel buffer at a stride intended to produce approximately 1,000 samples.
5. Ignore pixels with alpha below `128`.
6. Round each channel to the nearest bucket of `32` to reduce noise and the number of unique colors.
7. Count bucket occurrences.
8. Return the most frequently observed bucket.
9. Return fallback gray when no sampled bucket wins.

The result is an intentionally approximate dominant color. It is optimized for presentation decisions, not image reconstruction or perceptual color science.

### `getBestContrastColor(imageColor)`

This function compares an RGB image color with every entry in `DESIGN_PALETTE`. The palette entry with the highest WCAG contrast ratio wins. If the winning contrast is below `3:1`, the function prefers the palette's `black` entry as a readability safeguard, falling back to the first palette entry only if the black entry is unavailable.

```mermaid
flowchart TD
    ImageColor["Dominant RGB Color"] --> Iterate["Compare Against Each Palette Entry"]
    Iterate --> Highest["Track Highest Contrast"]
    Highest --> Minimum{{"Best Ratio At Least 3 To 1?"}}
    Minimum -->|"Yes"| Selected["Return Highest Contrast Palette Color"]
    Minimum -->|"No"| Safe["Return Black Palette Color"]
```

## Full Image Analysis

### `analyzeImageColor(imageSrc)`

`analyzeImageColor(imageSrc)` returns a `Promise<ColorPalette>` and orchestrates the dominant-color workflow:

1. Construct a browser `Image` object.
2. Set `crossOrigin` to `anonymous` before assigning the source.
3. Reject if the image fails to load.
4. Create a temporary canvas and 2D context.
5. Scale the image so its largest working dimension is at most `100` pixels while preserving its aspect ratio.
6. Draw the image onto the reduced canvas.
7. Extract the dominant RGB color.
8. Choose the most contrasting design-system palette color.
9. Resolve with the selected `ColorPalette` entry.

Canvas creation or drawing failures reject the promise. This function does not silently convert failures into a palette result, so callers can decide whether to omit a badge, use a static fallback, or report the failure.

```mermaid
sequenceDiagram
    participant Caller
    participant Utility as Color Analysis
    participant Browser as Browser Image And Canvas
    Caller->>Utility: analyzeImageColor(imageSrc)
    Utility->>Browser: Load image with anonymous CORS mode
    Browser-->>Utility: Image loaded
    Utility->>Browser: Draw image at reduced size
    Browser-->>Utility: Canvas pixels
    Utility->>Utility: Extract dominant RGB color
    Utility->>Utility: Select highest-contrast palette entry
    Utility-->>Caller: Promise<ColorPalette>
```

## Edge And Corner Color Analysis

### `extractImageEdgeColorAsync(imageUrl)`

`extractImageEdgeColorAsync(imageUrl)` returns a `Promise<string>` containing a CSS hex color. It is intended for background fills behind images, especially in email and card surfaces where the surrounding color should visually continue the image boundary.

The algorithm differs from dominant-color analysis:

1. Return `#000000` immediately during server-side rendering, where `window` is unavailable.
2. Load the image with an anonymous cross-origin request.
3. Scale it to a maximum working dimension of `50` pixels.
4. Read the reduced canvas pixels.
5. Consider only the outer `15%` band on each side, including corner areas.
6. Ignore pixels with alpha below `128`.
7. Bucket channels into lower `32`-wide ranges.
8. Track the channel sums and sample count for each bucket.
9. Return the average RGB value of the most common edge bucket as a six-digit hex string.

All failure paths resolve to `#000000`: server-side execution, missing canvas context, image errors, empty usable edge data, and canvas exceptions. This makes the function safe for decorative background usage, but callers should treat black as both a valid result and the fallback sentinel.

```mermaid
flowchart TD
    Url["Image URL"] --> Environment{{"Browser Window Available?"}}
    Environment -->|"No"| BlackFallback["Resolve #000000"]
    Environment -->|"Yes"| Load["Load Image"]
    Load --> Loaded{{"Image Loaded And Canvas Readable?"}}
    Loaded -->|"No"| BlackFallback
    Loaded -->|"Yes"| Resize["Resize To Maximum 50 Pixels"]
    Resize --> EdgeBand["Inspect Outer 15 Percent Band"]
    EdgeBand --> Bucket["Bucket And Count Edge Colors"]
    Bucket --> Average["Average Most Common Bucket"]
    Average --> Hex["Resolve CSS Hex Color"]
```

## API Summary

| API | Input | Output | Failure Behavior | Primary Use |
| --- | --- | --- | --- | --- |
| `hexToRgb` | Hex string | RGB tuple | Invalid input becomes black | Convert CSS color to channels |
| `pickReadableTextColor` | Background hex | `'dark'` or `'light'` | Invalid input is evaluated as black through `hexToRgb` | Select a theme foreground |
| `extractDominantColor` | Canvas element | RGB tuple | Missing context or no usable pixels becomes gray | Find an approximate image color |
| `getBestContrastColor` | RGB tuple | `ColorPalette` | Low contrast falls back to black palette entry | Choose a design-system badge color |
| `analyzeImageColor` | Image URL | `Promise<ColorPalette>` | Load and canvas errors reject | Analyze an image end to end |
| `extractImageEdgeColorAsync` | Image URL | `Promise<string>` | All failures resolve to `#000000` | Fill the area around an image |

## Error And Environment Semantics

Color Analysis has deliberately different failure contracts for its two asynchronous workflows:

- `analyzeImageColor` rejects on image, canvas, or processing failure because palette selection is a meaningful operation whose caller may need to handle failure explicitly.
- `extractImageEdgeColorAsync` resolves to black on failure because the output is a decorative background fallback and should not interrupt rendering.
- `extractDominantColor` falls back to neutral gray when a supplied canvas cannot be read.
- `hexToRgb` falls back to black for malformed input.
- `extractImageEdgeColorAsync` is safe to call from server-rendered code because it checks for `window` before accessing browser APIs.

The utilities do not bypass browser security restrictions. If canvas pixel access is blocked because the image response is not compatible with the requested anonymous mode, the caller receives the function's documented rejection or fallback behavior.

## Performance Characteristics

The module reduces work before inspecting pixels:

- Full image analysis uses a canvas whose largest dimension is at most `100` pixels.
- Dominant-color analysis samples a stride targeting roughly 1,000 pixels and buckets channels into increments of `32`.
- Edge-color analysis uses a canvas whose largest dimension is at most `50` pixels and scans only the outer `15%` band.

These choices make the utilities suitable for UI decoration and repeated card rendering, while preserving enough color information for palette and background decisions. They should not be used where exact pixel statistics, high-resolution segmentation, or color-critical processing is required.

## Integration Guidance

When integrating Color Analysis into a component or hook:

1. Call the asynchronous function from a browser-side effect or event path rather than during server rendering.
2. Handle a rejected `analyzeImageColor` promise explicitly.
3. Treat the `ColorPalette` result as a semantic design-system choice and use its `name` or `hex` according to the consuming API.
4. For `pickReadableTextColor`, map `'dark'` and `'light'` to ODS theme scopes instead of hard-coding text colors.
5. Use `extractImageEdgeColorAsync` for visual fallback backgrounds, not as a signal that the image itself failed to load.
6. Avoid repeatedly analyzing the same stable URL without memoization or caching in the consuming layer.
7. Ensure remote image hosts support the anonymous cross-origin behavior required for canvas reads.

## End-To-End Processing Model

The two image workflows share browser image loading and canvas reduction, but they optimize for different outputs:

```mermaid
flowchart LR
    Source["Image Source"] --> LoadImage["Load With Anonymous CORS"]
    LoadImage --> ReducedCanvas["Reduced Canvas"]
    ReducedCanvas --> DominantPath["Dominant Pixel Path"]
    ReducedCanvas --> EdgePath["Perimeter Pixel Path"]
    DominantPath --> ContrastPath["WCAG Contrast Against Design Palette"]
    ContrastPath --> BadgeOutput["ColorPalette For Badge Or Accent"]
    EdgePath --> EdgeOutput["Hex Fill For Image Surround"]
```

## Maintenance Notes

The most important compatibility boundary is the `ColorPalette` contract and the fixed `DESIGN_PALETTE`. Consumers should not depend on the internal sampling bucket size or canvas dimensions unless they are intentionally coordinating a visual regression test. Those are implementation details that can change while preserving the module's semantic outputs.

When changing contrast behavior, update the shared luminance and ratio path consistently. `pickReadableTextColor` and `getBestContrastColor` both depend on WCAG calculations, and changing one independently can produce inconsistent theme and badge decisions.
