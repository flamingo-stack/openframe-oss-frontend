# Openframe Frontend Core Styles

## Purpose

The Openframe Frontend Core Styles module centralizes the sizing contracts used by the OpenFrame web interface. It provides shared Tailwind class tokens, image-fetch rules, responsive layout thresholds, and small helpers for selecting consistent image widths.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by this repository's web application. Its design keeps visual dimensions in one place so components, loading skeletons, Tailwind configuration, image-host configuration, and server-rendered media agree on the same values.

## Module Boundaries

Openframe Frontend Core Styles contains three focused source files, documented below:

- [Component Sizes](openframe-frontend-core-styles/component_sizes/component_sizes.md) defines reusable dimensions for text blocks, avatars, icons, dots, tiles, and form controls.
- [Image Sizes](openframe-frontend-core-styles/image_sizes/image_sizes.md) defines responsive and fixed image ladders, slot hints, server-rendered image frames, and image-width selection.
- [Layout Steps](openframe-frontend-core-styles/layout_steps/layout_steps.md) defines viewport and content breakpoints plus the media query used to enable drag and drop.

The source files are published by the OpenFrame OSS Library. Their verified source locations are:

- [Component sizes source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/component-sizes.ts)
- [Image sizes source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/image-sizes.ts)
- [Layout steps source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/layout-steps.ts)

## Architecture Overview

The module separates three kinds of layout decisions:

1. **Component dimensions** describe the box or line height a component owns.
2. **Image policy** describes which image widths and server-rendered frames are allowed.
3. **Layout steps** describe when viewport or content-area behavior changes.

```mermaid
flowchart TD
    App["OpenFrame Web Application"] --> Styles["Openframe Frontend Core Styles"]
    Styles --> ComponentSizes["Component Sizes"]
    Styles --> ImageSizes["Image Sizes"]
    Styles --> LayoutSteps["Layout Steps"]
    ComponentSizes --> Components["Components and Skeletons"]
    ImageSizes --> ImageRuntime["Image Components and Host Configuration"]
    ImageSizes --> ServerMedia["Server-Rendered Media"]
    LayoutSteps --> ResponsiveUI["Responsive UI and Tailwind Variants"]
```

## Design Principles

### One Source of Truth for Dimensions

A component and its loading skeleton should read the same token rather than independently calculating heights or copying Tailwind classes. This prevents content and loading states from shifting at different breakpoints.

### Static Utility Classes

Component size values are static Tailwind class strings. They are not assembled from fragments, which allows Tailwind's source scanner to discover every class. The style modules are import-free where configuration or server code needs to read them.

### Slots Instead of Ad Hoc Image Widths

Image consumers select a semantic slot such as `card`, `hero`, or `panel`. The browser then selects a width from the shared ladder. This reduces duplicate resized assets and improves cache reuse.

### Viewport and Content Breakpoints Are Distinct

A viewport breakpoint describes the browser window. A content breakpoint accounts for navigation and describes the usable content area. The distinction supports responsive behavior that remains correct when the navigation rail changes available width.

## Data and Rendering Flow

```mermaid
sequenceDiagram
    participant Component as "UI Component"
    participant Tokens as "Style Tokens"
    participant Browser as "Browser"
    participant ImageHost as "Image Host"

    Component->>Tokens: Read component or image contract
    Tokens-->>Component: Return static class, slot, or dimension
    Component->>Browser: Render responsive layout and image sizes
    Browser->>ImageHost: Request nearest shared image width
    ImageHost-->>Browser: Return resized image
```

## Core Component Reference

### Component Size Contracts

The Component Sizes source exports text line heights, media aspect ratios, avatar scales, icon and status-dot sizes, tile sizes, form-control sizes, and a full-width phone action class. It also keeps CSS pixel avatar dimensions alongside Tailwind classes for intrinsic image attributes.

The principal relationships are:

- `TEXT_LINES_MIN` reserves one to three lines using the element's own line-height.
- `TEXT_LINES_HEIGHT` provides exact one-to-six line skeleton heights.
- `MEDIA_ASPECT` standardizes Open Graph, video, square, and photo proportions.
- `AVATAR_SIZE` and `AVATAR_SIZE_PX` provide matching CSS and intrinsic dimensions.
- `ICON_SIZE`, `DOT_SIZE`, and `TILE_SIZE` standardize small visual primitives and touch targets.
- `CONTROL_SIZE` covers checkboxes, selection controls, and the minimum textarea height.
- `PHONE_FULL_WIDTH_CLASS` makes actions full width on phones and content-sized at the content medium breakpoint.

### Image Delivery Contracts

The Image Sizes source owns the responsive image ladder, fixed-size ladder, single image quality, semantic `sizes` values, fixed box dimensions, and server-rendered image frames. `fixedImageSlot` converts a named fixed box into a pixel `sizes` value, while `imageWidthFor` selects the smallest shared responsive width that covers a requested drawn width.

### Responsive Layout Contracts

The Layout Steps source defines viewport and content-area thresholds from small through double-extra-large layouts. It also derives a pointer, hover, and minimum-width media query for drag-and-drop behavior.

## Dependency Relationships

```mermaid
flowchart LR
    LayoutSteps["Layout Steps"] --> Tailwind["Tailwind Configuration"]
    LayoutSteps --> ResponsiveVariants["Responsive Variants"]
    ComponentSizes["Component Sizes"] --> UIComponents["UI Components"]
    ComponentSizes --> Skeletons["Loading Skeletons"]
    ImageSizes["Image Sizes"] --> ImageComponents["Image Components"]
    ImageSizes --> HostConfig["Image Host Configuration"]
    ImageSizes --> MediaWorkers["Server Media Workers"]
    UIComponents --> OpenFrameApp["OpenFrame Web Application"]
    Skeletons --> OpenFrameApp
    ImageComponents --> OpenFrameApp
    ResponsiveVariants --> OpenFrameApp
```

## Operational Guidance

- Use an existing semantic token before adding a local dimension.
- Keep a component and its skeleton on the same size contract.
- Use `IMAGE_SLOT` for responsive images and `fixedImageSlot` for fixed boxes.
- Use `imageWidthFor` when code measures a rendered slot and needs one URL from the shared ladder.
- Treat layout values as configuration: the layout source must remain import-free because Tailwind configuration reads it.
- When changing a shared value, review both browser rendering and server-generated media because image contracts are consumed in both places.

## Artifact and Version

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The style definitions documented here are library code assembled by the consuming application rather than locally owned application code.

## Scope Notes

This module documents the verified style contracts supplied in the provided source files. It does not duplicate the behavior of the Components, Hooks, or Utils modules. Refer to those modules' documentation when investigating how a particular component consumes these contracts.
