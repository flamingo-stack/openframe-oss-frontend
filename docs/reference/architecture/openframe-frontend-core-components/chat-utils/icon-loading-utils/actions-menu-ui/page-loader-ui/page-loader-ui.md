# Page Loader Ui

The Page Loader Ui module provides reusable loading-state components for OpenFrame applications. It exposes a full-viewport `PageLoader` and a container-friendly `CompactPageLoader`, both using the OpenFrame logo as a pulsing loading mark and configurable text content.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source is available in [`page-loader.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-loader.tsx).

## Module Purpose

Page Loader Ui standardizes loading feedback across page-level and embedded UI states:

- `PageLoader` occupies the available viewport with a centered loading state.
- `CompactPageLoader` provides the same visual language inside a smaller layout region.
- `PageLoaderProps` gives both components consistent configuration.
- `LoaderMark` centralizes the animated OpenFrame logo used by both public components.

The module is presentation-only. It does not fetch data, manage loading state, or determine when loading has completed. The parent component controls whether a loader is rendered and supplies any contextual title or description.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> LoaderApi["Page Loader Ui API"]
    LoaderApi --> PageLoader["Page Loader"]
    LoaderApi --> CompactLoader["Compact Page Loader"]
    PageLoader --> LoaderMark["Loader Mark"]
    CompactLoader --> LoaderMark
    LoaderMark --> Logo["OpenFrame Logo Icon"]
    LoaderMark --> Pulse["Live Pulse Class"]
    PageLoader --> ClassMerge["Class Name Merge"]
    CompactLoader --> ClassMerge
```

The two exported loaders share the same mark and prop contract, but use different layout primitives. Both call the class-name utility to combine their default classes with an optional caller-supplied `className`.

## Components

### Page Loader

`PageLoader` is intended for loading states that represent an entire page or route transition. Its outer container:

- Uses a full width layout.
- Uses `min-h-screen` so the content is at least viewport height.
- Centers the loader horizontally and vertically.
- Applies the OpenFrame background token through `bg-ods-bg`.
- Adds a six-unit gap between the mark and the text block.
- Renders the icon by default.

The default copy is:

- Title: `Loading`
- Description: `Getting your data ready`

The title and description are centered. The title uses the `text-h4` typography class, while the description uses `text-h6` with reduced opacity.

### Compact Page Loader

`CompactPageLoader` is intended for loading states inside a panel, card, list, dialog, or other bounded region. It does not impose a minimum viewport height or background color. Instead, it centers its content with padding:

- The outer container uses `p-12`.
- The inner group uses a four-unit gap.
- The title uses `text-h6`.
- The description is rendered only when a truthy `description` is supplied.
- The icon is shown by default.

The compact component defaults to the title `Loading`, but unlike `PageLoader`, its description has no default value.

### Loader Mark

`LoaderMark` is an internal helper shared by both exported loaders. It renders a 24-by-24 OpenFrame logo inside a relatively positioned 24-by-24 container. The logo receives:

- `color="currentColor"` so its primary color follows the component styling.
- `secondaryColor="var(--color-text-tertiary)"` for the secondary logo color.
- `text-ods-accent` for the primary accent token.
- `LIVE_PULSE_CLASS` to provide the pulsing loading treatment.

Because `LoaderMark` is not exported, consumers configure its visibility through `showIcon` rather than rendering or replacing it directly.

## Public API

### PageLoaderProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | `Loading` | Main loading text. |
| `description` | `string` | `Getting your data ready` for `PageLoader`; absent for `CompactPageLoader` | Secondary loading text. |
| `className` | `string` | None | Additional classes merged with the component's default classes. |
| `showIcon` | `boolean` | `true` | Controls whether the pulsing OpenFrame logo is rendered. |

The interface is shared by both loader components. The different description behavior comes from each component's own default parameter and conditional rendering logic.

### Exported Components

| Export | Role | Suitable Context |
| --- | --- | --- |
| `PageLoader` | Full-page loading presentation | Route-level, page-level, or viewport loading states |
| `CompactPageLoader` | Bounded loading presentation | Panels, cards, lists, dialogs, and nested content regions |

## Rendering Flow

```mermaid
flowchart TD
    Start["Parent Renders Loader"] --> Select["Select Loader Variant"]
    Select --> Full["Page Loader"]
    Select --> Compact["Compact Page Loader"]
    Full --> FullDefaults["Apply Full Page Defaults"]
    Compact --> CompactDefaults["Apply Compact Defaults"]
    FullDefaults --> IconCheck["Check Show Icon"]
    CompactDefaults --> IconCheck
    IconCheck -->|"true"| Mark["Render Pulsing Loader Mark"]
    IconCheck -->|"false"| Text["Render Loading Text"]
    Mark --> Text
    Text --> Done["Display Loading State"]
```

The loader does not include an asynchronous branch or an internal completion event. The parent removes or replaces it when the surrounding operation reaches the desired state.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Parent Component
    participant Loader as Page Loader or Compact Page Loader
    participant Mark as Loader Mark
    participant Logo as OpenFrame Logo Icon
    Parent->>Loader: Render with optional props
    Loader->>Loader: Merge default and custom classes
    alt showIcon is true
        Loader->>Mark: Render shared mark
        Mark->>Logo: Apply colors and pulse class
    else showIcon is false
        Loader->>Loader: Skip shared mark
    end
    Loader-->>Parent: Return centered loading UI
    Parent->>Loader: Stop rendering when loading completes
```

## Layout Differences

| Concern | `PageLoader` | `CompactPageLoader` |
| --- | --- | --- |
| Minimum height | `min-h-screen` | None |
| Width | `w-full` | Intrinsic/container width |
| Background | `bg-ods-bg` | Inherited from parent |
| Outer padding | Inner content uses `p-6` | Outer container uses `p-12` |
| Content gap | `gap-6` | `gap-4` |
| Default description | Yes | No |
| Intended scope | Full page or viewport | Nested or bounded region |

## Styling And Theming

The module uses design-system utility classes and CSS custom properties rather than hard-coded color values for its visible surfaces and typography:

- `bg-ods-bg` controls the full-page background.
- `text-ods-text-tertiary` styles the loading text.
- `text-ods-accent` supplies the logo's primary accent color.
- `var(--color-text-tertiary)` supplies the logo's secondary color.
- `LIVE_PULSE_CLASS` supplies the shared pulse animation treatment.

The optional `className` is merged with the defaults through the shared `cn` utility, which combines conditional class values and resolves Tailwind-style conflicts. Consumers can therefore add layout classes or intentionally override compatible utility classes without editing the component.

## Usage Patterns

### Full-Page Loading State

Use `PageLoader` when the loading state should visually occupy the page and establish the background surface.

```tsx
<PageLoader />
```

Customize the copy or hide the icon when the surrounding context already provides a loading indicator:

```tsx
<PageLoader
  title="Loading device details"
  description="Preparing the device information"
  showIcon={false}
/>
```

### Bounded Loading State

Use `CompactPageLoader` when the parent layout should remain responsible for the surrounding surface and dimensions.

```tsx
<CompactPageLoader
  title="Loading tickets"
  description="Fetching the latest ticket list"
/>
```

A title-only compact state is also supported:

```tsx
<CompactPageLoader title="Loading results" />
```

## Integration Guidance

1. Keep loading-state ownership in the parent component. Render the appropriate loader while the parent operation is pending.
2. Choose `PageLoader` for page-level states and `CompactPageLoader` for nested regions. The distinction is primarily layout scope, not data behavior.
3. Provide specific `title` and `description` values when the operation benefits from contextual feedback.
4. Set `showIcon` to `false` only when another indicator is already present or the icon is not appropriate for the surrounding design.
5. Use `className` for local layout adjustments, while preserving the component's centered structure unless the containing design requires otherwise.

## State And Error Boundaries

Page Loader Ui represents only a loading state. It has no props for errors, retries, progress percentages, cancellation, or completion callbacks. Those concerns belong to the parent state machine or data-fetching layer. A parent should replace the loader with an error, empty, or content state rather than expecting either loader component to transition internally.

## Dependency Boundaries

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Package["OpenFrame Frontend Core Package"]
    Package --> LoaderFile["Page Loader Source"]
    LoaderFile --> Cn["Class Name Utility"]
    LoaderFile --> Logo["OpenFrame Logo Icon"]
    LoaderFile --> Pulse["Skeleton Surface Pulse Constant"]
    LoaderFile --> Tokens["ODS Utility Classes and CSS Tokens"]
```

The module belongs to the `openframe-frontend-core` library rather than defining application-specific loading behavior in this repository. The consuming application supplies the lifecycle and context; the library supplies the reusable visual implementation.

## Source Reference

- [`page-loader.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-loader.tsx)
