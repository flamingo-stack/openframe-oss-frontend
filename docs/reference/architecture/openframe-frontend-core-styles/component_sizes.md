# Component Sizes

The Component Sizes module is the centralized size-token layer for the OpenFrame frontend component library. It defines reusable Tailwind class strings and synchronized pixel dimensions for avatars, icons, status dots, tiles, controls, media boxes, and text blocks.

The module has one primary implementation file in the OpenFrame OSS Library:

- [Source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/component-sizes.ts)

The OpenFrame OSS Frontend consumes this code through `@flamingo-stack/openframe-frontend-core`. The module is intentionally import-free so that application modules, server-side code, and configuration code can read the constants without introducing runtime dependencies.

## Purpose and Design Principles

Component Sizes provides a single source of truth for dimensions that must remain consistent across rendered components and their loading states. Its design addresses several common causes of visual drift:

- A component and its skeleton can use the same named token instead of maintaining separate class copies.
- Text heights are expressed in `lh`, so they follow the line height of the text class applied to the same element.
- Tailwind classes are stored as complete static strings, allowing Tailwind's source scanner to discover every class during the build.
- Avatar class sizes and intrinsic image dimensions are maintained as parallel, type-checked maps.
- Layout concerns such as gaps, borders, radii, and framing remain with the consuming component; this module owns sizes only.

```mermaid
flowchart TD
    Source["Component Sizes Tokens"] --> Components["Frontend Components"]
    Source --> Skeletons["Loading Skeletons"]
    Source --> Server["Server Modules"]
    Source --> Config["Configuration Code"]
    Components --> Consistent["Consistent Rendered Dimensions"]
    Skeletons --> Consistent
```

## Module Contents

The implementation exports ten size-oriented values and one derived type:

| Export | Role | Value form |
| --- | --- | --- |
| `TEXT_LINES_MIN` | Minimum height for one to three lines of an element's own text style | Static Tailwind classes |
| `TEXT_LINES_HEIGHT` | Exact height for one to six text lines, commonly used by skeletons | Static Tailwind classes |
| `MEDIA_ASPECT` | Aspect-ratio presets for media and cover boxes | Static Tailwind classes |
| `AVATAR_SIZE` | Responsive-independent avatar box sizes | Static Tailwind classes |
| `AVATAR_SIZE_PX` | Intrinsic image dimensions matching `AVATAR_SIZE` | Numbers in pixels |
| `AvatarSize` | Union of the keys accepted by the avatar scale | TypeScript key type |
| `ICON_SIZE` | Inline glyph and control icon sizes | Static Tailwind classes |
| `DOT_SIZE` | Status-light and live-indicator sizes | Static Tailwind classes |
| `TILE_SIZE` | Square containers for icons, logos, thumbnails, QR codes, and touch targets | Static Tailwind classes |
| `CONTROL_SIZE` | Form-control dimensions | Static Tailwind classes |
| `PHONE_FULL_WIDTH_CLASS` | Phone-first action width with a content breakpoint override | Static Tailwind class string |

## Architecture Overview

The module is a leaf-level styling contract. It does not render UI, calculate dimensions at runtime, access browser APIs, or import another module. Consumers select a semantic token and apply its complete class string to the relevant element.

```mermaid
flowchart LR
    Frontend["OpenFrame Frontend"] --> Package["openframe-frontend-core Package"]
    Package --> Sizes["Component Sizes Module"]
    Sizes --> Text["Text Tokens"]
    Sizes --> Media["Media Tokens"]
    Sizes --> Avatar["Avatar Tokens"]
    Sizes --> Glyph["Icon and Dot Tokens"]
    Sizes --> Tile["Tile Tokens"]
    Sizes --> Control["Control Tokens"]
    Text --> Rendered["Rendered UI"]
    Media --> Rendered
    Avatar --> Rendered
    Glyph --> Rendered
    Tile --> Rendered
    Control --> Rendered
```

## Text Line Sizes

### Minimum Text Heights

`TEXT_LINES_MIN` defines minimum heights for one, two, or three lines:

| Key | Class | Intended use |
| --- | --- | --- |
| `1` | `min-h-[1lh]` | Reserve one line of the element's own text style |
| `2` | `min-h-[2lh]` | Keep two-line cards aligned when content is short |
| `3` | `min-h-[3lh]` | Keep three-line summaries or titles aligned |

The `lh` unit refers to the computed line height of the element. The consuming element must carry its text class itself. For example, a title should receive both its typography class and the selected minimum-height class. The size must not be replaced with a pixel height calculated from a particular breakpoint's current line height.

```typescript
import { TEXT_LINES_MIN } from '@flamingo-stack/openframe-frontend-core'

const titleClasses = `text-h3 ${TEXT_LINES_MIN[2]}`
```

### Exact Text Heights

`TEXT_LINES_HEIGHT` provides exact line-height-based boxes for one through six lines:

| Key | Class | Typical use |
| --- | --- | --- |
| `1` | `h-[1lh]` | One-line skeleton or fixed text row |
| `2` | `h-[2lh]` | Two-line skeleton |
| `3` | `h-[3lh]` | Three-line skeleton |
| `4` | `h-[4lh]` | Four-line skeleton |
| `5` | `h-[5lh]` | Five-line skeleton |
| `6` | `h-[6lh]` | Six-line skeleton |

For more than six lines, the source guidance is to set the height inline in `lh` rather than expanding the shared map without a demonstrated need.

### Text Flow

```mermaid
flowchart TD
    TextClass["Text class sets line height"] --> MinToken["Select TEXT_LINES_MIN or TEXT_LINES_HEIGHT"]
    MinToken --> SameElement["Apply token to the same element"]
    SameElement --> Responsive["Height follows the element at every breakpoint"]
    Responsive --> Aligned["Content and skeleton remain aligned"]
```

## Media Aspect Ratios

`MEDIA_ASPECT` standardizes the shape of cover and media boxes:

| Key | Class | Ratio or behavior | Intended use |
| --- | --- | --- | --- |
| `og` | `aspect-[1200/630]` | Open Graph ratio | Link-preview cards and content covers |
| `video` | `aspect-video` | Tailwind video ratio | Video media |
| `square` | `aspect-square` | One-to-one ratio | Square media and thumbnails |
| `photo` | `aspect-[3/2]` | Three-to-two ratio | Photography and general images |

The token controls the box shape. It does not provide the image source, object-fit behavior, border, radius, or spacing. Those concerns remain with the consuming component.

## Avatar Sizes

### CSS Size Scale

`AVATAR_SIZE` is the shared avatar box scale for person photos and organization logos:

| Key | Class | CSS dimensions |
| --- | --- | --- |
| `xs` | `h-6 w-6` | 24 by 24 pixels |
| `sm` | `h-8 w-8` | 32 by 32 pixels |
| `md` | `h-10 w-10` | 40 by 40 pixels |
| `lg` | `h-12 w-12` | 48 by 48 pixels |
| `byline` | `h-14 w-14` | 56 by 56 pixels |
| `xl` | `h-16 w-16` | 64 by 64 pixels |
| `portrait` | `h-[4.5rem] w-[4.5rem]` | 72 by 72 pixels |
| `profile` | `h-24 w-24` | 96 by 96 pixels |

The named variants communicate usage as well as dimensions. `byline`, `portrait`, and `profile` are semantic sizes for article bylines, author pages, and profile headers respectively.

### Intrinsic Image Dimensions

`AVATAR_SIZE_PX` contains the matching numeric dimensions for image `width` and `height` attributes:

```typescript
export const AVATAR_SIZE_PX = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
  byline: 56,
  xl: 64,
  portrait: 72,
  profile: 96,
} as const
```

The `AvatarSize` type is derived from the keys of `AVATAR_SIZE`. The `satisfies Record<keyof typeof AVATAR_SIZE, number>` constraint ensures that the pixel map has every avatar key and that each corresponding value is numeric. This prevents a CSS token from being added without its intrinsic-dimension counterpart.

```mermaid
flowchart LR
    AvatarKey["AvatarSize key"] --> CssMap["AVATAR_SIZE"]
    AvatarKey --> PixelMap["AVATAR_SIZE_PX"]
    CssMap --> Layout["CSS layout dimensions"]
    PixelMap --> Intrinsic["Image width and height attributes"]
    Layout --> AvatarRender["Stable avatar rendering"]
    Intrinsic --> AvatarRender
```

## Icon and Status-Dot Sizes

### Icon Sizes

`ICON_SIZE` is intended for a glyph, mark, check, or other icon placed in a line of text or control:

| Key | Class | Behavior |
| --- | --- | --- |
| `xs` | `size-3` | Extra-small icon |
| `sm` | `size-4` | Small icon |
| `md` | `size-5` | Default icon |
| `lg` | `size-6` | Large icon |
| `step` | `size-5 md:size-6` | Medium on small screens and large from the `md` breakpoint |

`step` is the only icon token with a responsive change. It expresses a one-step size increase at the content breakpoint without requiring a consumer to assemble responsive class fragments.

### Dot Sizes

`DOT_SIZE` provides two square sizes for status lights and live indicators:

| Key | Class |
| --- | --- |
| `sm` | `size-2` |
| `md` | `size-3` |

These values define only the dot's dimensions. Color, animation, and surrounding spacing belong to the consuming status component.

## Tile Sizes

`TILE_SIZE` defines square containers for common visual assets and interaction targets:

| Key | Class | Intended use |
| --- | --- | --- |
| `xs` | `size-7` | Bordered glyph tile in a text line, 28 pixels |
| `sm` | `size-8` | Small square tile |
| `md` | `size-9` | Medium square tile |
| `lg` | `size-10` | Large square tile |
| `xl` | `size-12` | Extra-large square tile |
| `thumb` | `size-14` | Thumbnail tile |
| `feature` | `size-16` | Feature or prominent tile |
| `entity` | `size-[52px] content-md:size-[60px]` | Entity logo beside a name, responsive by content breakpoint |
| `touch` | `size-11 md:size-12` | Tap target, 44 pixels on phones and 48 pixels from `md` |
| `qr` | `size-36` | Scannable QR code tile |

`entity` and `touch` encode responsive behavior directly. Consumers should use these tokens instead of recreating breakpoint-specific classes, which would make the shared sizing contract harder to audit.

## Form-Control Sizes

`CONTROL_SIZE` contains dimensions for controls with distinct sizing rules:

| Key | Class | Intended use |
| --- | --- | --- |
| `checkbox` | `size-4` | Checkbox control |
| `selection` | `size-6` | Selection control with a larger visual box |
| `textarea` | `min-h-[96px]` | Textarea minimum height |

The textarea minimum is described as four rows of its `text-h4` style, with one row represented by vertical padding. The token sets the minimum only; the textarea can grow according to the consuming component's behavior.

## Phone-Width Action Class

`PHONE_FULL_WIDTH_CLASS` is a standalone class string rather than a keyed map:

```typescript
export const PHONE_FULL_WIDTH_CLASS = 'w-full content-md:w-auto'
```

It makes an action full width on a phone and restores its intrinsic width from the content `md` breakpoint. This is useful for phone-first actions that should remain easy to tap on narrow screens without occupying unnecessary width on larger content layouts.

## Component Interaction

The primary interaction is token selection. A component chooses the semantic category and key, applies the static class string, and optionally uses the synchronized pixel map for image attributes. Skeletons follow the same path, which keeps loading and loaded states dimensionally compatible.

```mermaid
sequenceDiagram
    participant Component as Component
    participant Tokens as Component Sizes
    participant Tailwind as Tailwind Build
    participant Browser as Browser
    Component->>Tokens: Select semantic size key
    Tokens-->>Component: Return complete static class string
    Component->>Tailwind: Expose class during source scan
    Tailwind-->>Browser: Emit required utility styles
    Component->>Browser: Render sized element
```

## Usage Guidance

### Prefer Semantic Keys

Choose a named variant that describes the visual role, such as `byline`, `profile`, `touch`, or `qr`, when one exists. Use numeric-looking scale keys such as `sm`, `md`, and `lg` for general-purpose elements.

### Keep Complete Classes Static

Do not construct Tailwind classes by concatenating fragments at runtime. The module deliberately stores complete strings such as `size-5 md:size-6` and `content-md:w-auto` so the build can discover them.

```typescript
import { ICON_SIZE, TILE_SIZE } from '@flamingo-stack/openframe-frontend-core'

const iconClass = ICON_SIZE.step
const entityTileClass = TILE_SIZE.entity
```

### Keep Text and Line Tokens Together

Apply the typography class and the line-height-based size token to the same element. Do not compute a pixel height in a separate constant, because the result can drift when typography changes at a breakpoint.

### Keep Layout Outside This Module

Do not add padding, gap, border, radius, color, or object-position tokens here merely because they are used near a size. Component Sizes is responsible for dimensions and aspect ratios. The consuming component should retain the rest of its layout contract.

### Pair Avatar Maps

When adding an avatar variant:

1. Add the class to `AVATAR_SIZE`.
2. Add the matching numeric dimension to `AVATAR_SIZE_PX`.
3. Allow the `AvatarSize` type and `satisfies` constraint to validate the pairing.
4. Update components and skeletons to consume the named key rather than copying classes.

## Dependency and Runtime Boundaries

The module has no imports and therefore no internal runtime dependency graph. Its effective dependency is the Tailwind utility vocabulary used by the application build, including arbitrary values such as `1lh`, `1200/630`, `4.5rem`, and `96px`, plus the project-specific `content-md` variant.

```mermaid
flowchart TD
    Module["Component Sizes"] --> Static["Static Tailwind class strings"]
    Static --> Scanner["Tailwind source scanner"]
    Scanner --> Css["Generated CSS utilities"]
    Module --> TypeCheck["TypeScript checks"]
    TypeCheck --> AvatarPairing["Avatar class and pixel-map pairing"]
    Css --> Runtime["Browser runtime"]
    AvatarPairing --> Runtime
```

The frontend package consumes the module as part of the OpenFrame OSS Library artifact. The repository ecosystem records the dependency as `@flamingo-stack/openframe-frontend-core` at the pinned package preview version used by the application.

## Maintenance and Extension

A new token belongs in this module when it represents a reusable component dimension needed by multiple components or by both a component and its skeleton. Before adding one, verify that an existing semantic key cannot express the requirement.

When changing a token, check both rendered and loading states, responsive behavior, intrinsic image dimensions, and Tailwind class discovery. A class change can affect many consumers even though the module contains no runtime logic.

Avoid these patterns:

- Copying a token's class into a component file.
- Replacing `lh`-based text sizing with a hand-calculated pixel height.
- Adding a class dynamically from partial strings.
- Adding an avatar CSS size without a matching pixel size.
- Moving gaps, borders, radii, or frames into this size-only contract.
- Treating a responsive token as a fixed pixel measurement.

## Summary

Component Sizes is a small but high-leverage styling contract. It centralizes reusable dimensions, preserves alignment between content and skeleton states, keeps Tailwind classes statically discoverable, and uses TypeScript to keep avatar CSS and intrinsic image dimensions synchronized. Its consumers should select semantic tokens, apply them without reconstructing classes, and leave broader layout decisions to the components that own those layouts.
