# Content Loader Ui

The Content Loader Ui module provides a consistent loading-state presentation for cards, forms, detail views, and lists. It is implemented in the OpenFrame frontend core library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module combines an accessible loading region, ODS-themed skeleton primitives, and a repeatable loading-item helper. Its public API centers on `ContentLoaderProps`, `ContentLoader`, and the specialized `CardLoader`, `FormLoader`, `DetailLoader`, and `ListLoader` exports.

## Purpose and Responsibilities

Content Loader Ui is responsible for:

- Providing one configurable component for common page and section loading states.
- Keeping skeleton layouts visually consistent with ODS border, card, spacing, and responsive design tokens.
- Rendering a predictable number of placeholder items through `LoadingItems`.
- Announcing loading state to screen readers through `LoadingRegion`.
- Supporting nested loading regions without producing duplicate announcements.
- Exposing convenience wrappers for callers that need a fixed skeleton variant.

It does not fetch data, decide when a request is pending, or manage application state. The host component supplies the loading component and controls its lifecycle.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than being defined locally in this application:

- Source file: [`content-loader.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/content-loader.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned dependency: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The implementation imports three supporting primitives from the same frontend core library:

- `cn` merges optional class names.
- `LoadingRegion` supplies the loading-region accessibility boundary and announcement behavior.
- `UnifiedSkeleton` renders the themed visual placeholder.
- `LoadingItems` repeats a skeleton body for a requested item count.

```mermaid
flowchart LR
    Host["Application host"] --> Loader["Content Loader Ui"]
    Loader --> Region["LoadingRegion"]
    Loader --> Skeleton["UnifiedSkeleton"]
    Loader --> Items["LoadingItems"]
    Loader --> Classes["cn class merger"]
    Region --> ScreenReader["Screen reader announcement"]
    Skeleton --> VisualState["ODS themed placeholder"]
    Items --> Repeated["Repeated loading items"]
```

## Architecture Overview

`ContentLoader` is a client-side React component. It accepts a small set of layout and accessibility options, selects one renderer based on `variant`, and wraps the resulting skeleton tree in a `LoadingRegion`.

The component contains four internal renderers:

- `renderCardSkeleton` creates a titled, bordered card with repeated label/value placeholders and a footer line.
- `renderFormSkeleton` creates a titled card with repeated field-label and input placeholders.
- `renderDetailSkeleton` creates a two-column detail layout with a large primary placeholder, body lines, and a secondary information column.
- `renderListSkeleton` creates repeated bordered list rows with an avatar, text lines, and an action placeholder.

```mermaid
flowchart TD
    Props["ContentLoaderProps"] --> Defaults["Apply defaults"]
    Defaults --> Variant["Select variant"]
    Variant --> Card["Card skeleton"]
    Variant --> Form["Form skeleton"]
    Variant --> Detail["Detail skeleton"]
    Variant --> List["List skeleton"]
    Card --> Wrap["Wrap in LoadingRegion"]
    Form --> Wrap
    Detail --> Wrap
    List --> Wrap
    Wrap --> Output["Accessible loading UI"]
```

## Public API

### `ContentLoaderProps`

`ContentLoaderProps` configures both the shape and accessibility behavior of the placeholder.

| Property | Type | Default | Description |
|---|---|---:|---|
| `variant` | `'card' \| 'form' \| 'detail' \| 'list'` | `'card'` | Selects the skeleton layout. |
| `items` | `number` | `4` | Number of repeated items or fields. The detail body always uses three paragraph lines. |
| `showTitle` | `boolean` | `true` | Adds the title placeholder to the selected layout. |
| `className` | `string` | — | Classes applied to the inner content wrapper. |
| `containerClassName` | `string` | — | Classes applied to the outer loading-region container. |
| `label` | `string` | `'Loading'` | Text announced by the loading region. |
| `region` | `boolean` | `true` | Controls whether this instance announces itself as a loading region. Set to `false` when nested inside another loading region. |

The props interface extends no external data or request types. This keeps the component presentation-only and makes it suitable for any data source.

### `ContentLoader`

`ContentLoader` is the configurable entry point. Its high-level behavior is:

1. Apply defaults for the variant, item count, title, label, and announcement setting.
2. Select one internal renderer using a `switch` on `variant`.
3. Merge the default outer padding with `containerClassName`.
4. Render the selected skeleton inside `LoadingRegion`.
5. Merge `className` onto the inner wrapper.

Unknown runtime values fall through to the card renderer because the switch default is the card layout. TypeScript callers should use one of the four declared variant values.

### Specialized Loader Exports

Each specialized loader is a thin wrapper around `ContentLoader` and fixes the `variant` prop:

| Export | Fixed variant | Intended use |
|---|---|---|
| `CardLoader` | `card` | Summary cards and key-value card sections. |
| `FormLoader` | `form` | Settings, edit, and create forms. |
| `DetailLoader` | `detail` | Record or article detail pages. |
| `ListLoader` | `list` | Repeated rows, search results, and collection views. |

Their props are `Omit<ContentLoaderProps, 'variant'>`, so callers can customize item count, title visibility, classes, and accessibility label without accidentally overriding the wrapper's layout choice.

## Skeleton Variants

### Card Variant

The card variant is the default. It optionally renders a title placeholder, followed by a bordered ODS card. Inside the card, `LoadingItems` repeats a label placeholder and a value placeholder for each requested item. A horizontal divider and footer line complete the card shape.

This layout is appropriate when the loaded content is a compact summary with several fields.

### Form Variant

The form variant optionally renders a title placeholder and then a card surface containing vertically spaced fields. Every field has a label placeholder followed by a full-width input placeholder.

The form layout uses the caller-provided `items` count for the number of fields, allowing the loading shape to match the expected form size.

### Detail Variant

The detail variant optionally renders a title placeholder and then a bordered card with a responsive three-column grid at the `content-lg` breakpoint:

- The primary area spans two columns and contains a large content placeholder plus exactly three body lines.
- The secondary area contains a smaller block and `items` short metadata lines.

This gives detail pages a recognizable loading silhouette while preserving responsive behavior on narrow screens.

### List Variant

The list variant optionally renders a title placeholder and then repeats rows with vertical spacing. Each row includes:

- A square leading placeholder.
- A primary and secondary text placeholder.
- A trailing action placeholder.

The `data-loading-item` attribute is placed on repeated item containers in the card, form, and list layouts, and on the metadata lines in the detail layout. This provides a stable marker for loading-item styling or inspection without changing the component's data behavior.

```mermaid
flowchart LR
    Card["Card: labels and values"]
    Form["Form: labels and inputs"]
    Detail["Detail: content and metadata"]
    List["List: avatar, text, action"]
    Card --> Shared["Unified skeleton language"]
    Form --> Shared
    Detail --> Shared
    List --> Shared
```

## Accessibility and Loading Announcements

`LoadingRegion` is the accessibility boundary for every `ContentLoader` instance. The `label` prop is passed directly to it, with `Loading` as the default. The `region` prop is passed as `announce`, which allows the host to suppress a duplicate announcement when a loader is already inside a parent loading region.

Recommended behavior:

- Keep the default `region={true}` for a top-level page or panel loader.
- Use `region={false}` for a nested loader whose parent already announces the loading state.
- Provide a more specific `label` when the loading target is not obvious, such as `Loading device details`.
- Keep the loader mounted only for the pending state so the announcement corresponds to visible content.

The component itself does not add interactive controls, focus management, or error handling. Those concerns remain with the host view and the surrounding loading primitives.

## Styling and Responsive Behavior

The implementation uses utility classes and ODS tokens rather than hard-coded color values. Important styling decisions include:

- `border-ods-border` for card and list borders.
- `bg-ods-card` for card surfaces.
- `p-6`, `gap-6`, and `space-y-*` utilities for consistent spacing.
- `content-md:grid-cols-4` for the card's responsive field grid.
- `content-lg:grid-cols-3` and `content-lg:col-span-2` for the detail layout.
- Rounded corners on cards, rows, and skeleton blocks.

The outer `LoadingRegion` always receives `p-6`, then merges `containerClassName`. The inner wrapper receives `className`. This separation lets a caller change the region's placement independently from the skeleton content's layout.

```mermaid
flowchart TD
    Region["LoadingRegion outer container"] --> Padding["Default p-6"]
    Padding --> ContainerClasses["containerClassName"]
    ContainerClasses --> Inner["Inner content wrapper"]
    Inner --> ContentClasses["className"]
    ContentClasses --> VariantLayout["Selected responsive skeleton"]
```

## Rendering and Data Flow

The loader has no asynchronous control flow. Data loading occurs outside the module, while this module renders a deterministic placeholder from props.

```mermaid
sequenceDiagram
    participant Host as Application host
    participant Loader as Content Loader Ui
    participant Region as LoadingRegion
    participant Items as LoadingItems
    participant Skeleton as UnifiedSkeleton
    Host->>Loader: Render with loading props
    Loader->>Loader: Apply defaults and select variant
    Loader->>Region: Create accessible loading boundary
    Loader->>Items: Request repeated item count
    Items->>Skeleton: Render skeleton children
    Skeleton-->>Host: Display themed placeholder
    Host->>Loader: Replace with real content when ready
```

## Usage Guidance

Choose the smallest layout that matches the eventual content:

- Use `CardLoader` for dashboard cards or compact record summaries.
- Use `FormLoader` when users will see editable fields after loading.
- Use `DetailLoader` for a primary content area with related metadata.
- Use `ListLoader` for collections where each result has leading content and a trailing action.
- Use `ContentLoader` directly when the variant is selected dynamically.

For a dynamic layout, keep the variant value constrained to the declared union and pass a stable `items` value so the page does not visually jump while loading.

```typescript
<ContentLoader
  variant="list"
  items={6}
  label="Loading search results"
  showTitle={false}
/>
```

The example describes the component contract without assuming a local import path. The exported component is supplied by the OpenFrame frontend core artifact identified above.

## Operational Considerations

### Nested Loaders

Nested loading regions should not compete for the same announcement. Set `region={false}` on an inner loader when an ancestor already communicates the loading state. The visual skeleton still renders; only the nested announcement is suppressed.

### Item Counts

`items` controls repeated visual elements but does not affect the fixed three-line paragraph in the detail primary area. Avoid using very large values because each item creates additional skeleton nodes and can make the loading state heavier than the eventual content.

### Layout Stability

Skeleton dimensions are intentionally representative rather than data-driven. To reduce layout shift, choose a variant and item count that approximate the loaded view. Keep `showTitle` aligned with whether the loaded section has a heading.

### Error and Empty States

Content Loader Ui only represents pending content. Once loading completes, the host should render the loaded, empty, or error state instead. Error messaging, retry controls, and empty-state presentation are outside this module's responsibility.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep the public variant names stable because specialized wrappers depend on them.
- Preserve `region` forwarding to `LoadingRegion` so nested accessibility behavior remains controllable.
- Preserve the distinction between `className` and `containerClassName`.
- Use `UnifiedSkeleton` and ODS tokens for new placeholders rather than introducing one-off loading styles.
- Keep repeated structures inside `LoadingItems` so item counts remain predictable.
- Update the source-linked implementation documentation when the upstream component contract changes.

## Summary

Content Loader Ui is a presentation-focused loading system for common OpenFrame frontend layouts. `ContentLoader` selects among card, form, detail, and list skeletons, while specialized wrappers provide safer fixed-layout entry points. `LoadingRegion` supplies the accessibility boundary, `UnifiedSkeleton` supplies consistent visual primitives, and `LoadingItems` standardizes repetition. The result is a reusable, responsive, and accessible placeholder that leaves data fetching and state transitions to its host application.
