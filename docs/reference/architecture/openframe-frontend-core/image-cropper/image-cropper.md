# Image Cropper

The Image Cropper module is a reusable client-side React component for selecting, zooming, rotating, and exporting a portion of an image. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository.

The component produces a PNG data URL and a PNG `Blob` after the user applies a crop. It supports fixed aspect ratios, free-form cropping, circular avatar-style masking, keyboard actions, and automatic output-size limiting.

## Module Location

The Image Cropper implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact:

- Source file: [`image-cropper.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/image-cropper.tsx)
- Exported component: `ImageCropper`
- Exported types: `ImageCropperProps`, `ImageCropperResult`

This module does not define a route, persistence layer, or server endpoint. It performs image manipulation in the browser and returns the exported result through a callback supplied by the host application.

## Purpose And Responsibilities

The Image Cropper has five primary responsibilities:

1. Display an image inside an interactive crop viewport.
2. Track crop position, zoom, and rotation as local component state.
3. Record the selected crop rectangle in source-image pixel coordinates.
4. Render the selected region to a canvas while applying the configured size limit and optional circular mask.
5. Return a PNG data URL and `Blob` when the user confirms the crop.

The host application remains responsible for deciding what to do with the returned result, such as uploading the `Blob`, previewing the data URL, or storing the image metadata.

## Architecture Overview

The module is a presentation and export boundary. User interaction is delegated to `react-easy-crop`, while the final image transformation uses browser image, canvas, and file APIs.

```mermaid
flowchart LR
    Host["Host Application"] --> Cropper["ImageCropper"]
    Cropper --> EasyCrop["react-easy-crop"]
    Cropper --> Controls["Button And Slider"]
    Cropper --> Loader["Image Loader"]
    Loader --> Canvas["Browser Canvas"]
    Canvas --> Result["ImageCropperResult"]
    Result --> Host
```

### Component Boundaries

| Boundary | Responsibility |
| --- | --- |
| `ImageCropper` | Owns interaction state, rendering, export orchestration, and keyboard handling. |
| `react-easy-crop` | Provides the draggable and zoomable crop viewport and reports the selected crop area. |
| `Button` | Renders reset, cancel, and apply actions using the shared UI system. |
| `Slider` | Renders zoom and rotation controls. |
| `loadImage` | Loads the source into an `HTMLImageElement` with anonymous cross-origin mode. |
| Canvas APIs | Draw the selected source rectangle and serialize it as PNG. |
| Host callback | Receives the resulting `ImageCropperResult` after confirmation. |

## Public API

### `ImageCropperProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `src` | `string` | Required | Source image URL or data URI. |
| `onComplete` | `(result: ImageCropperResult) => void` | Required | Called after a valid crop is exported. |
| `onCancel` | `() => void` | Not set | Called when the user cancels the crop. |
| `aspectRatio` | `number` | Not set | Width-to-height ratio. When omitted, the crop is free-form. |
| `circular` | `boolean` | `false` | Uses a round crop overlay and circular output mask. |
| `maxSizePx` | `number` | `512` | Maximum output width or height in pixels. |
| `className` | `string` | Not set | Additional class name for the outer wrapper. |

### `ImageCropperResult`

| Property | Type | Description |
| --- | --- | --- |
| `dataUrl` | `string` | PNG data URL generated from the exported canvas. |
| `blob` | `Blob` | PNG blob containing the same exported image. |

The result is always requested as `image/png`. The component does not preserve the original file format or expose JPEG quality controls.

## Internal State And Interaction Model

The component stores four pieces of state:

- `crop`: The current crop position reported to `react-easy-crop`.
- `zoom`: The viewport zoom level, constrained by the control to `1` through `3`.
- `rotation`: The rotation angle in degrees, constrained by the control to `0` through `360`.
- `croppedAreaPixels`: The latest selected crop rectangle in source-image pixel coordinates.

`react-easy-crop` invokes `onCropComplete` after crop interaction changes. The component ignores the percentage representation and retains the pixel-area representation because that is the coordinate system required by `CanvasRenderingContext2D.drawImage`.

```mermaid
stateDiagram-v2
    [*] --> Editing
    Editing --> Editing: Drag, zoom, or rotate
    Editing --> Editing: Reset rotation
    Editing --> Exporting: Apply or Enter
    Editing --> Cancelled: Cancel or Escape
    Exporting --> Completed: PNG export succeeds
    Exporting --> Editing: No crop area available
    Exporting --> Failed: Image, canvas, or export error
    Completed --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

## Rendering And Controls

### Crop Viewport

The viewport:

- Uses a responsive square layout on small screens.
- Uses a video-like aspect layout at the medium breakpoint and above.
- Hides overflow and rounds the outer frame.
- Uses a checkerboard background to make transparent output visible.
- Configures the crop library with `objectFit="contain"`.
- Disables the crop grid.
- Uses a rectangular crop shape by default or a round shape when `circular` is enabled.

The viewport shape is a visual editing aid. The final circular transparency is applied during canvas export, not merely by the overlay.

### Zoom Control

The zoom slider has these limits:

- Minimum: `1`
- Maximum: `3`
- Step: `0.01`

The current value is passed to `react-easy-crop` through its `zoom` property.

### Rotation Control

The rotation slider has these limits:

- Minimum: `0` degrees
- Maximum: `360` degrees
- Step: `1` degree

The reset button sets the rotation back to `0` without changing the crop position or zoom level.

### Action Buttons

The optional Cancel button calls `onCancel` without exporting an image. The Apply button invokes the export process and calls `onComplete` only when an export result is returned.

## Export Pipeline

The export operation is asynchronous and begins only after the user applies the crop or presses Enter. It follows this sequence:

```mermaid
sequenceDiagram
    participant User
    participant Cropper
    participant Image
    participant Canvas
    participant Host
    User->>Cropper: Apply crop
    Cropper->>Cropper: Read croppedAreaPixels
    Cropper->>Image: Load source with anonymous CORS mode
    Image-->>Cropper: Loaded HTMLImageElement
    Cropper->>Canvas: Create output canvas
    Cropper->>Canvas: Draw selected source rectangle
    Cropper->>Canvas: Apply circular mask when enabled
    Canvas-->>Cropper: PNG Blob
    Cropper->>Cropper: Convert Blob to data URL
    Cropper-->>Host: onComplete(ImageCropperResult)
```

### Export Dimensions

The source crop rectangle is represented by `x`, `y`, `width`, and `height`. The output scale is calculated as:

```text
scale = min(1, maxSizePx / max(cropWidth, cropHeight))
outputWidth = round(cropWidth * scale)
outputHeight = round(cropHeight * scale)
```

This means the component only downscales. A crop smaller than `maxSizePx` is not enlarged, while a larger crop is reduced until neither output dimension exceeds the configured maximum.

### Canvas Rendering

The component creates a canvas sized to the calculated output dimensions and draws the selected source rectangle into the complete output canvas. It explicitly checks that a 2D rendering context is available. If the browser cannot provide one, the operation fails with a descriptive error rather than attempting to call methods on a null context.

When `circular` is enabled, the component:

1. Creates a temporary canvas with the output dimensions.
2. Defines a circular clipping path centered on the output.
3. Draws the first canvas through that clipping path.
4. Clears the original canvas.
5. Draws the masked result back onto the original canvas.

The corners outside the circle remain transparent in the PNG output.

### PNG Serialization

The final canvas is serialized with `canvas.toBlob` using the `image/png` MIME type. A `FileReader` then converts the blob to a data URL. Both values are returned together so callers can choose a convenient representation for preview or upload.

## Accessibility And Keyboard Behavior

The outer wrapper is focusable with `tabIndex={0}` and exposes the accessible name `Image cropper`.

Keyboard behavior is intentionally limited to the primary actions:

| Key | Behavior |
| --- | --- |
| Enter | Prevents the default action, exports the crop, and calls `onComplete` when successful. |
| Escape | Prevents the default action and calls `onCancel` when provided. |

The sliders and action buttons also provide accessible labels, including `Zoom`, `Rotation`, `Reset rotation`, `Cancel crop`, and `Apply crop`.

## Data Flow

```mermaid
flowchart TD
    Source["src URL Or Data URI"] --> View["Crop Viewport"]
    View --> Position["Crop Position"]
    View --> Zoom["Zoom State"]
    View --> Rotation["Rotation State"]
    Position --> Area["croppedAreaPixels"]
    Zoom --> View
    Rotation --> View
    Area --> Export["Export Crop"]
    Source --> Export
    Export --> Size["Apply maxSizePx"]
    Size --> Draw["Draw To Canvas"]
    Draw --> Mask{"Circular?"}
    Mask -->|"Yes"| Circle["Clip To Circle"]
    Mask -->|"No"| Encode["Encode PNG"]
    Circle --> Encode
    Encode --> Output["dataUrl And blob"]
```

## Dependency Relationships

The Image Cropper is a leaf-style UI module with no application-specific data dependencies. Its runtime relationships are limited to the following:

- `react-easy-crop` supplies crop gestures, viewport rendering, and crop-area callbacks.
- `lucide-react` supplies the check and reset icons.
- The shared `cn` utility combines Tailwind class names.
- Shared `Button` and `Slider` components provide the design-system controls.
- Browser APIs provide image loading, canvas rendering, blob creation, and data-URL conversion.

```mermaid
flowchart TD
    Module["Image Cropper"] --> React["React Client Component"]
    Module --> CropLibrary["react-easy-crop"]
    Module --> Icons["lucide-react"]
    Module --> ClassUtility["cn Utility"]
    Module --> Button["Shared Button"]
    Module --> Slider["Shared Slider"]
    Module --> Browser["Image, Canvas, Blob, FileReader"]
```

## Integration Guidance

A host should render the component with a source image and handle the completion callback. The host should also decide how to handle asynchronous export failures because the component allows image-loading and canvas-export errors to propagate from the asynchronous operation.

Conceptually, integration follows this contract:

```tsx
<ImageCropper
  src={imageSource}
  aspectRatio={1}
  circular
  maxSizePx={512}
  onComplete={({ dataUrl, blob }) => {
    // Preview, upload, or persist the result.
  }}
  onCancel={() => {
    // Close the crop UI.
  }}
/>
```

When documenting or implementing an integration, treat the example as a usage shape rather than a route or storage contract. The Image Cropper does not upload files by itself.

## Operational Considerations

### Cross-Origin Sources

The image loader sets `crossOrigin` to `anonymous` before assigning `src` to reduce the risk of a tainted canvas. The source server must still provide compatible cross-origin headers for browser canvas export to succeed. A source that loads visually but cannot be read by canvas may fail during serialization.

### Missing Crop Area

If the crop library has not reported a pixel crop area, export returns `undefined` and the completion callback is not called. Normal interaction should establish the crop area before the user applies the crop.

### Canvas Availability

The component explicitly throws if it cannot acquire a 2D context for either the output canvas or the circular-mask canvas. Callers should treat these as export failures and provide an appropriate error surface if needed.

### Output Format And Size

Every successful result is a PNG. The default maximum dimension is `512` pixels, but callers can lower or raise it through `maxSizePx`. The size limit applies to the exported crop, not the source image or editing viewport.

### Source Changes

The cropper keeps editing state locally. If a host changes `src` while the component remains mounted, the crop, zoom, rotation, and previously recorded crop area are not explicitly reset by this module. Hosts that replace the source should remount the component or otherwise manage that lifecycle deliberately.

## Testing Focus

Tests or manual verification for this module should cover:

- Rendering with a data URI and a remote image URL.
- Free-form cropping when `aspectRatio` is omitted.
- Fixed-ratio cropping with a representative ratio such as `1` or `16 / 9`.
- Zoom changes across the slider range.
- Rotation changes and reset behavior.
- Apply behavior with and without a recorded crop area.
- Cancel behavior when `onCancel` is provided and when it is omitted.
- Enter and Escape keyboard behavior.
- PNG output dimensions when the crop is below and above `maxSizePx`.
- Transparent corners in circular mode.
- Image-load, canvas-context, and blob-export failures.
- Completion payload shape, including both the PNG data URL and `Blob`.

## Summary

Image Cropper provides a self-contained browser workflow for producing bounded PNG crops. `react-easy-crop` handles the interactive editing surface, local React state records the user’s choices, and browser canvas APIs perform the final transformation. The host application receives the result through `onComplete` and retains control over upload, persistence, and presentation.