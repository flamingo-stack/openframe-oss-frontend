# Ui Content Loader

The Ui Content Loader module provides a reusable loading-state surface for common OpenFrame frontend content shapes. It replaces repeated placeholder implementations with a single, themed `ContentLoader` component and convenience wrappers for card, form, detail, and list states.

The module is implemented in the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Ui Content Loader is responsible for rendering a consistent skeleton while content is unavailable. It provides:

- Four layout variants: card, form, detail, and list.
- Configurable item counts for repeated skeleton rows or fields.
- Optional title placeholders.
- Custom classes for the outer container and inner content.
- A screen-reader loading label.
- Opt-in or nested loading-region announcements.
- Consistent visual treatment through the shared loading primitives and ODS design tokens.

It does not fetch data, determine when a request completes, or own application data. The host screen supplies the component's lifecycle by rendering it while its content is loading and replacing it with real content afterward.

## Module Location and Ownership

The implementation is defined by `content-loader.tsx` in the OpenFrame frontend core library:

[View the Content Loader source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/content-loader.tsx)

The source file is part of the published `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The module is therefore a library-provided UI primitive rather than application-specific data logic.

## Architecture Overview

The module is a thin composition layer. `ContentLoader` selects a skeleton layout, delegates repeated rendering to `LoadingItems`, delegates accessibility behavior to `LoadingRegion`, and delegates visual placeholders to `UnifiedSkeleton`.

```mermaid
flowchart TD
    Host["Loading screen"] --> Loader["ContentLoader"]
    Loader --> Variant["Variant renderer"]
    Variant --> Items["LoadingItems"]
    Variant --> Skeleton["UnifiedSkeleton"]
    Loader --> Region["LoadingRegion"]
    Region --> Announce["Screen reader loading state"]
    Skeleton --> Tokens["ODS design tokens"]
```

### Dependency Responsibilities

| Dependency | Responsibility in Ui Content Loader |
| --- | --- |
| `LoadingRegion` | Provides the loading-region container, loading label, and announcement behavior. |
| `UnifiedSkeleton` | Draws the individual placeholder surfaces and text-like blocks. |
| `LoadingItems` | Repeats a skeleton item a requested number of times. |
| `cn` | Combines optional class names with the module's default classes. |
| ODS classes | Supply shared border, card, spacing, and theme styling. |

These dependencies are imported from the OpenFrame frontend core library alongside Ui Content Loader. Their implementations are not included in the supplied component code, so this document describes their observed integration contract rather than duplicating their internals.

## Component Model

```mermaid
classDiagram
    class ContentLoaderProps {
        +variant: card | form | detail | list
        +items: number
        +showTitle: boolean
        +className: string
        +containerClassName: string
        +label: string
        +region: boolean
    }
    class ContentLoader {
        +ContentLoader(props): ReactElement
        -renderCardSkeleton()
        -renderFormSkeleton()
        -renderDetailSkeleton()
        -renderListSkeleton()
        -renderSkeleton()
    }
    class CardLoader {
        +variant: card
    }
    class FormLoader {
        +variant: form
    }
    class DetailLoader {
        +variant: detail
    }
    class ListLoader {
        +variant: list
    }
    ContentLoader --> ContentLoaderProps
    CardLoader ..> ContentLoader
    FormLoader ..> ContentLoader
    DetailLoader ..> ContentLoader
    ListLoader ..> ContentLoader
```

## Public API

### ContentLoader

`ContentLoader` is the primary component. It accepts `ContentLoaderProps` and renders the selected placeholder layout inside a `LoadingRegion`.

```text
ContentLoader(props?: ContentLoaderProps): ReactElement
```

#### ContentLoaderProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `'card' \| 'form' \| 'detail' \| 'list'` | `'card'` | Selects the skeleton layout. Unknown runtime values fall through to the card renderer because the switch has a card default branch. |
| `items` | `number` | `4` | Number of repeated fields, metadata entries, or list rows. |
| `showTitle` | `boolean` | `true` | Adds a title-sized skeleton above the main content. |
| `className` | `string` | Not set | Classes applied to the inner content wrapper. |
| `containerClassName` | `string` | Not set | Classes applied alongside the default `p-6` class on `LoadingRegion`. |
| `label` | `string` | `'Loading'` | Accessible description read by the loading region. |
| `region` | `boolean` | `true` | Controls whether this instance announces itself. Set to `false` when already nested inside another loading region. |

### Convenience Exports

The source also exports four convenience components. Each accepts all `ContentLoaderProps` fields except `variant` and fixes the corresponding variant:

| Export | Fixed variant | Intended use |
| --- | --- | --- |
| `CardLoader` | `card` | Summary cards and compact record summaries. |
| `FormLoader` | `form` | Forms and groups of labeled controls. |
| `DetailLoader` | `detail` | Detail pages with a primary content area and secondary metadata. |
| `ListLoader` | `list` | Repeated rows in a directory or collection. |

For example, a host may use the fixed wrapper when the page's loading shape is known in advance:

```tsx
<ListLoader items={6} label="Loading devices" />
```

## Skeleton Variants

### Card Variant

The card variant renders an optional title followed by a bordered card surface. Inside the card, repeated label/value pairs are arranged in a responsive grid. A final divider and short skeleton provide a trailing summary or status line.

Characteristics:

- Repeated item count is controlled by `items`.
- The grid uses one column by default and four columns at the `content-md` breakpoint.
- The card uses `border-ods-border`, `bg-ods-card`, and padded card styling.
- The title skeleton is rendered when `showTitle` is enabled.

### Form Variant

The form variant renders an optional title followed by a card-colored surface containing vertically stacked field placeholders.

Characteristics:

- Each item contains a label placeholder and a taller control placeholder.
- Items are separated with vertical spacing.
- The layout is intended to approximate labeled inputs without coupling the loader to a particular form library.

### Detail Variant

The detail variant models a two-column detail page. Its primary area contains a large content placeholder followed by three text lines. Its secondary area contains a smaller block followed by `items` metadata lines.

Characteristics:

- The primary area spans two of three columns at the `content-lg` breakpoint.
- The primary placeholder is `h-64`.
- The secondary placeholder is `h-32`.
- The body paragraph always uses three lines, independent of `items`.
- The metadata list uses `items`.

### List Variant

The list variant renders an optional title and a vertical series of row cards.

Each row contains:

1. A square avatar or leading-object placeholder.
2. A flexible area with primary and secondary text placeholders.
3. A trailing action or status placeholder.

The rows are separated by vertical spacing, and the number of rows is controlled by `items`.

## Rendering and Data Flow

Ui Content Loader does not transform or request application data. Its data flow is entirely prop-driven: a host supplies layout and accessibility options, the component selects a renderer, and the renderer composes skeleton primitives.

```mermaid
flowchart LR
    Props["ContentLoader props"] --> Defaults["Apply defaults"]
    Defaults --> Select["Select variant"]
    Select --> Card["Card skeleton"]
    Select --> Form["Form skeleton"]
    Select --> Detail["Detail skeleton"]
    Select --> List["List skeleton"]
    Card --> Repeat["LoadingItems repetition"]
    Form --> Repeat
    Detail --> Repeat
    List --> Repeat
    Repeat --> Blocks["UnifiedSkeleton blocks"]
    Blocks --> Region["LoadingRegion output"]
```

### Defaulting Behavior

When callers omit optional props, the component applies these defaults:

- `variant` becomes `card`.
- `items` becomes `4`.
- `showTitle` becomes `true`.
- `label` becomes `Loading`.
- `region` becomes `true`.

The `CONTENT_LOADER_SKELETON_LINES` constant is fixed at three and is used only for the detail variant's primary text area.

## Accessibility and Loading Regions

Every `ContentLoader` is wrapped in `LoadingRegion` with the following behavior:

- The accessible label comes from `label`.
- The `region` prop is passed as `announce`.
- Announcement is enabled by default.
- Consumers can disable the announcement for a nested loader by setting `region={false}`.

This arrangement avoids requiring each host page to build its own loading semantics. It also allows larger screens to coordinate multiple loading surfaces without every nested loader announcing independently.

The repeated blocks that represent independent loading entries include `data-loading-item` in the card, form, and list renderers. In the detail renderer, the metadata entries carry that marker; the fixed primary paragraph lines do not. This distinction lets the shared loading infrastructure identify repeated item units without treating every visual line as a separate item.

## Styling and Responsive Behavior

The module uses utility classes and shared ODS tokens rather than hard-coded theme colors. The most important styling contracts are:

- `bg-ods-card` for card surfaces.
- `border-ods-border` for card and divider borders.
- Responsive `content-md` and `content-lg` breakpoints for grid changes.
- `cn` for merging consumer-provided classes with defaults.

`containerClassName` extends the `LoadingRegion` container, which already receives `p-6`. `className` affects the inner wrapper and therefore can be used to alter the rendered skeleton content without replacing the region's outer spacing.

## Component Interaction Flow

The following sequence describes a typical host-screen interaction. The host controls the loading condition; Ui Content Loader only renders the visual and accessible loading representation.

```mermaid
sequenceDiagram
    participant Host as Host screen
    participant Loader as ContentLoader
    participant Region as LoadingRegion
    participant Variant as Variant renderer
    participant Skeleton as UnifiedSkeleton
    Host->>Loader: Render while data is unavailable
    Loader->>Region: Create loading region with label
    Region-->>Host: Establish loading semantics
    Loader->>Variant: Select card, form, detail, or list
    Variant->>Skeleton: Render placeholder blocks
    Skeleton-->>Host: Display themed skeleton
    Host->>Loader: Replace loader after data resolves
    Loader-->>Host: Unmount loading surface
```

## Usage Guidance

### Choose a Variant That Matches the Final Layout

Use the variant whose geometry most closely resembles the loaded screen. Matching the eventual layout reduces visual movement when content arrives:

- Use `CardLoader` for summary panels with labeled values.
- Use `FormLoader` for editable field groups.
- Use `DetailLoader` for a main content area with supporting metadata.
- Use `ListLoader` for directories, tables represented as cards, or repeated records.

### Tune Repetition Conservatively

Set `items` to approximate the number of visible records or fields in the loaded state. The prop affects repeated placeholders only; it does not change the detail variant's fixed three-line primary paragraph.

### Avoid Duplicate Announcements

Keep the default `region` behavior for a standalone loader. Set `region={false}` when a parent loading region already announces the same loading operation.

### Preserve Shared Styling

Prefer `className` and `containerClassName` for local layout adjustments. Avoid replacing the ODS token classes unless the host screen has a deliberate theme requirement, because those classes provide consistency with the rest of the frontend core UI system.

## Failure Modes and Boundaries

Ui Content Loader has a deliberately small failure surface:

- It does not handle network errors. Render an error or empty state from the host screen after loading ends.
- It does not infer an item count from data. The caller supplies `items`.
- It does not preserve loaded content while loading. The host decides whether to show the loader, stale content, or another transitional state.
- It does not expose separate configuration for individual skeleton dimensions. Variant geometry is defined in the component source.
- The `variant` type restricts TypeScript callers to four values. The switch's default branch also makes card rendering the fallback for unexpected runtime values.

## Testing and Maintenance Considerations

When changing this module, verify the following behaviors:

1. Each supported variant renders its expected major regions.
2. `items` changes the number of repeated entries where applicable.
3. `showTitle={false}` removes title placeholders without removing the main content skeleton.
4. `label` reaches the loading-region accessibility surface.
5. `region={false}` suppresses this loader's announcement behavior while preserving its visual skeleton.
6. `className` and `containerClassName` are applied to their intended wrappers.
7. Responsive card and detail layouts retain sensible single-column behavior below their breakpoints.
8. ODS border and card classes remain intact unless a styling change is intentional.

## Summary

Ui Content Loader is the shared loading-state composition primitive for OpenFrame frontend screens. `ContentLoader` centralizes variant selection, accessibility integration, repetition, and ODS-based styling, while `CardLoader`, `FormLoader`, `DetailLoader`, and `ListLoader` provide concise APIs for common page shapes. Its boundary is intentionally presentation-focused: host screens own data fetching and state transitions, and Ui Content Loader owns the consistent placeholder rendered during those transitions.
