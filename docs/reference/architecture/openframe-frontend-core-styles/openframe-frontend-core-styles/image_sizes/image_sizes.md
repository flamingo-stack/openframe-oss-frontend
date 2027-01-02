# Image Sizes

Image Sizes is the canonical image delivery policy for OpenFrame frontend applications. It is supplied by `@flamingo-stack/openframe-frontend-core` and coordinates browser images with server-generated media.

Source: [image-sizes.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/image-sizes.ts)

## Responsibilities

- `IMAGE_WIDTHS` is the responsive ladder: 640, 828, 1200, and 1920 pixels.
- `IMAGE_FIXED_WIDTHS` is the fixed-image ladder: 32, 64, 128, 256, and 384 pixels.
- `IMAGE_QUALITY` keeps resized images at one quality, 75.
- `IMAGE_MAX_WIDTH` derives the maximum from the responsive ladder.
- `IMAGE_SLOT` provides semantic `sizes` values such as `hero`, `card`, `panel`, `inline`, and `column`.
- `IMAGE_FIXED_PX` names fixed boxes for icons, logos, tiles, thumbnails, marks, features, previews, and covers.
- `IMAGE_FRAME` defines concrete server outputs for social cards, email imagery, and video posters.

## Helpers

`fixedImageSlot(size)` converts a fixed box name into a pixel `sizes` string, such as `thumb` to `64px`.

`imageWidthFor(drawnPx)` returns the smallest responsive ladder entry that covers the requested width, or 1920 when the request exceeds the ladder.

```mermaid
flowchart LR
    Layout["Image Layout Role"] --> Slot["Select Semantic Slot"]
    Slot --> Browser["Browser Estimates Width"]
    Widths["Shared Width Ladder"] --> Browser
    Browser --> Variant["Select Cached Variant"]
    Fixed["Fixed Box"] --> FixedHelper["fixedImageSlot"]
    Measured["Measured Width"] --> WidthHelper["imageWidthFor"]
    FixedHelper --> Variant
    WidthHelper --> Variant
    Frame["Server Image Request"] --> Output["Canonical Image Frame"]
```

## Usage Rules

Responsive consumers should choose an `IMAGE_SLOT` entry rather than inventing a width or quality. Fixed-box consumers should use `IMAGE_FIXED_PX` and `fixedImageSlot`. Server producers should use `IMAGE_FRAME` for social previews, email images, and posters. These rules reduce duplicate resized files and improve cache reuse.
