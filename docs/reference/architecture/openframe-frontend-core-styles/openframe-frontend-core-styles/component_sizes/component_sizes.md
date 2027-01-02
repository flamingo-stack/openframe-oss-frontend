# Component Sizes

Component Sizes is the shared dimension contract for OpenFrame frontend components and their loading skeletons. It is supplied by `@flamingo-stack/openframe-frontend-core`.

Source: [component-sizes.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/component-sizes.ts)

## Responsibilities

- `TEXT_LINES_MIN` reserves one to three lines using the element's own line height.
- `TEXT_LINES_HEIGHT` provides exact one to six line heights for skeletons.
- `MEDIA_ASPECT` standardizes Open Graph, video, square, and photo proportions.
- `AVATAR_SIZE` and `AVATAR_SIZE_PX` keep CSS avatar boxes and intrinsic image dimensions synchronized.
- `ICON_SIZE`, `DOT_SIZE`, and `TILE_SIZE` standardize glyphs, status indicators, logos, thumbnails, QR codes, and touch targets.
- `CONTROL_SIZE` defines checkbox, selection, and textarea dimensions.
- `PHONE_FULL_WIDTH_CLASS` makes actions full width on phones and content-sized from the content medium breakpoint.

All class values are complete static Tailwind strings so source scanning can discover them. The module is import-free and therefore safe for configuration and server-side consumers.

## Key Contracts

`TEXT_LINES_MIN` and `TEXT_LINES_HEIGHT` use the `lh` unit. Apply the typography class and the line token to the same element so the height follows responsive typography rather than a hand-calculated pixel value.

`AVATAR_SIZE_PX` mirrors every key in `AVATAR_SIZE`; its type constraint prevents adding a CSS avatar size without a matching intrinsic image dimension.

```mermaid
flowchart TD
    Token["Shared Size Token"] --> Component["Rendered Component"]
    Token --> Skeleton["Loading Skeleton"]
    Component --> Alignment["Stable Dimensions"]
    Skeleton --> Alignment
    Avatar["Avatar CSS Size"] --> Pixel["Avatar Pixel Size"]
    Pixel --> Image["Intrinsic Image Attributes"]
```

## Maintenance Guidance

Prefer semantic keys such as `byline`, `profile`, `touch`, and `qr` when they match the visual role. Keep gaps, borders, radii, colors, and other layout concerns in the consuming component. When changing an avatar entry, update both avatar maps and verify rendered and loading states.
