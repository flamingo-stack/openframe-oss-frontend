# Branding Check Brand Icon Types

The Branding Check Brand Icon Types module defines the pixel payload used by the branding icon validator. It is a small boundary module in the branding settings flow: the validator reads PNG metadata first, decodes the image only after structural checks pass, and then supplies decoded pixels to macOS-specific visual checks.

The module currently exposes one core type, `IconPixels`, from the branding icon check implementation. The surrounding validation behavior is implemented in [`check-brand-icon.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/branding/utils/check-brand-icon.ts).

## Purpose And Scope

Brand icons are user-provided files, so validation must protect both the upload contract and the eventual display surface. The Branding Check Brand Icon Types module supports that contract by describing the decoded image data passed between browser decoding and pixel-analysis helpers.

The module is concerned with:

- Representing decoded RGBA pixel data.
- Preserving the decoded image width needed by shape analysis.
- Providing a stable, test-friendly input for transparency, solidity, and detail-loss checks.

It does not perform file validation by itself. File signature checks, file-size checks, dimension checks, complete-PNG checks, and user-facing messages remain in the `checkBrandIcon` workflow.

## Core Type

### `IconPixels`

`IconPixels` is an internal interface with two fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `data` | `Uint8ClampedArray` | Decoded image data, normally the RGBA byte sequence returned by canvas image-data APIs. |
| `width` | `number` | Decoded image width in pixels. |

The pixel buffer is intentionally represented as `Uint8ClampedArray`, matching the browser `ImageData.data` contract. The validator can therefore pass the same structure to pixel-analysis helpers without converting or copying the buffer.

```typescript
interface IconPixels {
  data: Uint8ClampedArray;
  width: number;
}
```

The interface is not exported as a public package API. It is a local implementation contract between the default decoder and `checkBrandIcon`'s injectable `readPixels` parameter.

## Architecture Overview

```mermaid
flowchart TD
    FileInput["Selected File"] --> Metadata["PNG Signature And Header Checks"]
    Metadata --> Complete["Complete PNG Check"]
    Complete --> Decode["Browser Pixel Decoder"]
    Decode --> IconPixels["IconPixels"]
    IconPixels --> Transparency["Transparency Analysis"]
    IconPixels --> Solidity["Mostly Solid Analysis"]
    IconPixels --> Details["Detail Loss Analysis"]
    Transparency --> Result["Accepted Result Or Refusal"]
    Solidity --> Result
    Details --> Result
```

The type sits at the transition from browser decoding to semantic icon analysis. Keeping this transition explicit separates byte-level validation from pixel-level validation and allows tests to replace browser decoding with deterministic pixel data.

## Validation Flow

`checkBrandIcon` evaluates the file in a deliberately cheap-to-expensive order:

1. Read the first 24 bytes from the file.
2. Verify the PNG signature using the file's bytes rather than its filename.
3. Reject files larger than the configured byte limit.
4. Read width and height from the PNG header.
5. Require a square image and enforce the icon-specific minimum and maximum dimensions.
6. Read the complete file and verify that it is a whole, readable PNG.
7. Decode the image into `IconPixels`.
8. For the macOS menu-bar icon, require transparency and calculate advisory warnings about solid shapes and disappearing details.
9. Return either a refusal or an accepted result with zero or more warnings.

```mermaid
flowchart LR
    Start["File Selected"] --> Header["Read Header"]
    Header --> Signature{"PNG Signature?"}
    Signature -->|"No"| RefuseType["Refuse Format"]
    Signature -->|"Yes"| Size{"Within Byte Limit?"}
    Size -->|"No"| RefuseSize["Refuse Size"]
    Size -->|"Yes"| Dimensions["Read Header Dimensions"]
    Dimensions --> Shape{"Square And Allowed Size?"}
    Shape -->|"No"| RefuseDimensions["Refuse Dimensions"]
    Shape -->|"Yes"| Whole["Verify Complete PNG"]
    Whole --> Decode["Decode To IconPixels"]
    Decode --> Macos{"macOS Menu-Bar Icon?"}
    Macos -->|"No"| Accept["Accept Without Pixel Warnings"]
    Macos -->|"Yes"| Alpha{"Has Transparency?"}
    Alpha -->|"No"| RefuseAlpha["Refuse Solid Background"]
    Alpha -->|"Yes"| Analyze["Analyze Shape And Details"]
    Analyze --> AcceptWarnings["Accept With Optional Warnings"]
```

## Component Interaction

The type is consumed by three pixel-analysis helpers:

- `hasTransparency` checks whether the decoded buffer contains transparent pixels.
- `isMostlySolid` uses the pixel buffer and width to identify shapes likely to render as a plain block in the macOS menu bar.
- `losesDetails` identifies detail that would disappear when macOS renders the icon as a single-color shape.

The complete-file helper `isWholePng` runs before decoding and does not consume `IconPixels`. The shared `formatFileSize` utility is used only to format an oversized-file refusal message.

```mermaid
flowchart TD
    Check["checkBrandIcon"] --> HeaderBytes["PNG Header Bytes"]
    Check --> WholePng["isWholePng"]
    Check --> Decoder["decodePixels"]
    Decoder --> Pixels["IconPixels"]
    Pixels --> HasAlpha["hasTransparency"]
    Pixels --> Solid["isMostlySolid"]
    Pixels --> Lost["losesDetails"]
    Check --> SizeFormat["formatFileSize"]
```

## Browser Decode Contract

The default decoder creates an `ImageBitmap`, draws it to a canvas, and reads the resulting image data. The returned object maps directly to `IconPixels`:

- `data` comes from the canvas image-data buffer.
- `width` comes from the bitmap width.
- The temporary bitmap is closed in a `finally` block after pixel extraction.

If the browser cannot create a bitmap, create a canvas context, or read image data, the validator converts the failure into the standard unreadable-PNG refusal rather than allowing the decode exception to escape.

The decoder is intentionally injected into `checkBrandIcon` through `readPixels`. That parameter keeps the validation logic testable in environments such as jsdom, where a real canvas implementation may not be available.

## Result Semantics

The validator returns a discriminated union:

```typescript
type BrandIconCheck =
  | { ok: true; warnings: string[] }
  | { ok: false; reason: string };
```

An accepted icon always has a `warnings` array. Warnings are advisory and do not prevent saving. A refused icon has a single `reason` string intended for display to the person selecting the file.

The macOS path distinguishes hard requirements from visual guidance:

- Missing transparency is a refusal because macOS would render a solid square.
- A mostly solid shape produces a warning because it may look like a plain block.
- Details that disappear during one-color rendering produce a warning.
- Other brand icon keys return success after the shared structural and decode checks, without running macOS-specific pixel warnings.

## Failure Handling

There are three byte-reading points with a common null result:

- Header reads can fail when the file has moved, was deleted, or is not locally available.
- Complete-file reads can fail before the whole-PNG check.
- Pixel decoding can throw after the file has passed byte-level checks.

All of these cases become the same unreadable-PNG refusal. This keeps the user-facing contract stable and prevents implementation details from leaking into the branding settings UI.

The PNG header is read before decoding, so a file that is too large or has invalid dimensions can be refused without allocating a canvas or decoding its pixels. This ordering is important for large or hostile inputs.

## Testing Considerations

Tests can construct `IconPixels` directly and inject a `readPixels` function into `checkBrandIcon`. This makes it possible to cover:

- Transparent and non-transparent buffers.
- Mostly solid and non-solid shapes.
- Pixel data with details that would be lost during macOS rendering.
- Decoder failures without requiring `createImageBitmap` or a canvas.
- Correct separation between hard refusals and accepted warnings.

The repository contains a focused test file at `apps/web/src/app/(app)/settings/branding/utils/check-brand-icon.test.ts`, which imports the validator. When changing `IconPixels`, update both the decoder result and any injected test fixtures that implement the same shape.

## Maintenance Guidance

When extending this module or its consumers:

- Keep `IconPixels.data` compatible with browser `ImageData.data`.
- Preserve `width` whenever an analysis depends on row boundaries.
- Avoid decoding before signature, size, and dimension checks have passed.
- Keep hard validation failures separate from visual warnings.
- Use the injected decoder in tests rather than relying on browser canvas support.
- Treat unreadable-file handling as a user-facing contract; callers should receive the stable refusal rather than a thrown decode error.

## Module Boundaries

The Branding Check Brand Icon Types module is part of the settings branding validation path. Its direct implementation boundary is the local `check-brand-icon.ts` file. The module tree identifies related branding type and hook modules, but no generated documentation files for those modules are available in this run, so this document does not add links to unverified documentation paths.
