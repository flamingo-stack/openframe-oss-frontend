# Tag Ui

The Tag Ui module provides the shared tag and chip primitive used by OpenFrame interfaces. It defines the tag's visual variants, scale-specific dimensions, optional icon and close affordance, truncation behavior, wrapping mode, disabled state, and loading skeleton behavior. It also maps data-driven badge colors to the semantic tag tones used across the interface.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [tag.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tag.tsx).

## Module Scope

Tag Ui is a focused presentation module rather than a data-management feature. It owns the rendering contract for one tag, while callers own the label data, interaction state, and any collection-level behavior. The module is used alongside related tag-oriented controls such as tag selectors, tag search inputs, tags inputs, and tags managers, but those controls are separate modules and are not duplicated here.

```mermaid
flowchart LR
    Caller["Feature or Form Caller"] --> Tag["Tag Component"]
    Tag --> Variants["Variant and Size Classes"]
    Tag --> Label["Label Rendering"]
    Tag --> Close["Optional Close Button"]
    Tag --> Loading["Tag Skeleton"]
    Label --> Truncation["Truncation Detection"]
    Label --> Tooltip["Floating Tooltip"]
    Loading --> Scope["Loading Scope"]
    Tag --> Tokens["ODS Design Tokens"]
```

## Responsibilities

- Render a single inline-flex tag with a consistent frame and design-token-based styling.
- Select one of five supported sizes: `default`, `compact`, `stamp`, `large`, or `sentence`.
- Select a visual tone such as `primary`, `outline`, `success`, `warning`, `error`, `critical`, `grey`, `selected`, `selectedCyan`, or `badge`.
- Render optional leading content through the `icon` property.
- Render an optional close action through `onClose`.
- Prevent invalid block markup when a tag is used in phrasing content by supporting `as="span"`.
- Either truncate a single-line label with an on-demand tooltip or wrap it when `wrap` is enabled.
- Replace a loading tag with a size-matched skeleton while the label is being read.
- Convert badge color data into the supported semantic tag tones through `tagVariantForBadgeColor`.

## Architecture Overview

The module is organized around a small rendering pipeline. `Tag` is the public component, `tagVariants` is the class-variance-authority configuration, `TagLabel` handles label presentation, and `TagSkeleton` preserves the tag's geometry during loading.

```mermaid
flowchart TD
    Input["Tag Props"] --> LoadingCheck{"Loading or Empty Label?"}
    LoadingCheck -->|"Yes"| Skeleton["TagSkeleton"]
    LoadingCheck -->|"No"| Root["Div or Span Root"]
    Root --> Style["tagVariants and Disabled Classes"]
    Root --> Icon["Optional Icon Box"]
    Root --> LabelMode{"Wrap Enabled?"}
    LabelMode -->|"Yes"| Wrapped["Balanced Wrapping Label"]
    LabelMode -->|"No"| SingleLine["Single-Line Label"]
    SingleLine --> IsString{"String Label?"}
    IsString -->|"No"| NodeLabel["Truncated Node Wrapper"]
    IsString -->|"Yes"| Measure["useIsTruncated"]
    Measure --> TooltipState{"Actually Truncated?"}
    TooltipState -->|"Yes"| Tooltip["Floating Tooltip with Full Label"]
    TooltipState -->|"No"| Plain["Truncated Label"]
    Root --> CloseCheck{"onClose Provided?"}
    CloseCheck -->|"Yes"| CloseButton["Transparent Inline Button"]
    CloseCheck -->|"No"| Complete["Rendered Tag"]
    Icon --> Complete
    Wrapped --> Complete
    NodeLabel --> Complete
    Tooltip --> Complete
    Plain --> Complete
    CloseButton --> Complete
    Skeleton --> Complete
```

## Public Components And Exports

### `Tag`

`Tag` is the primary component. It renders a tag root, optional icon, label, and optional close button. Its root element is a `div` by default and can be changed to a `span` with `as`.

The root receives the calculated variant classes, optional wrapping height classes, disabled classes, caller-supplied `className`, and all remaining HTML properties. When disabled, it exposes `aria-disabled` and disables the close button.

### `tagVariants`

`tagVariants` is the exported class-variance-authority configuration. It combines the shared frame and transition classes with the selected size and visual variant. Exporting it allows callers or related components to reuse the exact tag styling without reimplementing the class matrix.

### `TAG_SIZE_CLASS`

`TAG_SIZE_CLASS` is the exported size-to-class mapping. It is also used internally by `TagSkeleton`, ensuring that the loading placeholder has the same height, spacing, typography, and padding as the eventual tag.

### `tagVariantForBadgeColor`

`tagVariantForBadgeColor` accepts a nullable color string. It preserves the three semantic badge tones, `success`, `warning`, and `error`; all other values, including `null` and `undefined`, resolve to `grey`.

```typescript
const variant = tagVariantForBadgeColor(statusColor);

<Tag label={statusLabel} variant={variant} />;
```

This keeps a data-driven status visually consistent when it is represented as either a badge or a tag.

## `TagProps`

| Property | Type | Default | Description |
|---|---|---:|---|
| `label` | `React.ReactNode` | Required | Visible tag content. String labels receive conditional truncation and tooltip behavior. |
| `variant` | Tag variant | `primary` | Visual tone for the tag surface and text. |
| `size` | `default \| compact \| stamp \| large \| sentence` | `default` | Controls height, spacing, typography, and icon box dimensions. |
| `icon` | `React.ReactNode` | — | Optional leading icon or other visual content. |
| `onClose` | `() => void` | — | Adds a close button. The click handler stops propagation before calling this callback. |
| `disabled` | `boolean` | `false` | Applies disabled styling, sets `aria-disabled`, and disables the close button. |
| `as` | `div \| span` | `div` | Selects the root element. Use `span` when the tag is inside phrasing content. |
| `wrap` | `boolean` | `false` | Allows the label to wrap and changes the fixed height into a minimum height. |
| `loading` | `boolean` | `false` | Renders `TagSkeleton` instead of the live tag. |
| `labelClassName` | `string` | — | Additional classes for the label slot. |
| `className` | `string` | — | Additional classes for the root element. |
| HTML attributes | `React.HTMLAttributes<HTMLDivElement>` | — | Remaining root attributes are forwarded to the selected root element. |

The type intentionally omits the native `children` property. Content is supplied through `label`, which gives the component a single, explicit label contract.

## Sizes

The size map defines both visual scale and typography. The icon box map keeps icons proportional to the selected size.

| Size | Height | Icon box | Intended Use |
|---|---:|---:|---|
| `default` | 2rem | `size-5` | Classic mono-uppercase tag. |
| `compact` | 1.75rem | `size-4` | Dense chip rows, including quick-action-style layouts. |
| `stamp` | 1.125rem | `size-3` | Inline status marker next to a label. |
| `large` | 3rem | `size-6` | Prominent feature or category chip used as a tab-like item. |
| `sentence` | 2.25rem | `size-5` | One-line sentence or question chip. |

When `wrap` is enabled, the fixed height is replaced with a size-specific minimum height. This lets the tag expand without losing its baseline scale.

## Visual Variants

| Variant | Appearance And Meaning |
|---|---|
| `primary` | Accent-colored surface with text on the accent. |
| `outline` | Card-colored surface with a border and primary text. |
| `success` | Success secondary surface and success text. |
| `warning` | Warning secondary surface and warning text. |
| `error` | Error secondary surface and error text. |
| `critical` | Strong error surface with secondary error text. |
| `grey` | Neutral surface with secondary text. |
| `selected` | Flamingo pink selected-chip treatment. |
| `selectedCyan` | Cyan selected-chip treatment for cyan-accented groups. |
| `badge` | Badge-compatible card surface, border, heading typography, uppercase text, and accent hover border. |

All variants share a rounded inline-flex frame and a 150-millisecond color transition. Interactive hover and active classes are defined by the variant, although the component itself does not create a click handler for the tag root.

## Label Rendering

`TagLabel` distinguishes three cases:

1. **Wrapping labels**: The label uses balanced text, left alignment, and `overflow-wrap:anywhere`. No tooltip is added because the content is not clipped.
2. **Non-string labels**: The content is placed in a truncated span without automatically adding a tooltip. Callers that render custom nodes remain responsible for their own accessibility and tooltip behavior.
3. **String labels**: The label is measured with `useIsTruncated`. A `FloatingTooltip` is enabled only when the rendered text is actually clipped. The tooltip contains the complete string and uses a constrained, whitespace-preserving surface.

This avoids the drawbacks of a native `title` attribute: the tooltip is not shown when it is unnecessary, and the displayed tooltip is controlled by the application's UI system.

```mermaid
flowchart LR
    Label["Label"] --> WrapCheck{"wrap?"}
    WrapCheck -->|"Yes"| WrapLabel["Wrap Without Tooltip"]
    WrapCheck -->|"No"| TypeCheck{"String?"}
    TypeCheck -->|"No"| CustomNode["Caller-Owned Node Content"]
    TypeCheck -->|"Yes"| Measure["Measure Rendered Text"]
    Measure --> ClipCheck{"Clipped?"}
    ClipCheck -->|"Yes"| FullValue["Show Full Value in Floating Tooltip"]
    ClipCheck -->|"No"| Visible["Show Truncated-Class Label"]
```

## Loading Behavior

The component has two loading paths:

- Explicit loading: `loading={true}` always renders `TagSkeleton`.
- Loading-scope loading: when `useLoadingScope()` reports an active scope and the label is empty, the component renders `TagSkeleton` automatically.

An empty label is `null`, `undefined`, `false`, or a string containing only whitespace. A written label such as `Beta` or `Coming Soon` remains real content even when a loading scope is active.

`TagSkeleton` uses the tag frame, the selected size classes, a fixed `w-16` placeholder width, and an invisible held-label pseudo-element. This preserves the tag's approximate inline width and baseline while the real label is unavailable. Loading-item data markers are forwarded through `loadingItemProps`, allowing the surrounding loading system to identify the placeholder.

## Close Interaction

Providing `onClose` appends a transparent inline icon button containing the generated X-mark icon. The button:

- Uses `type="button"` so it does not submit a containing form.
- Stops propagation before invoking `onClose`, preventing a parent tag or row click from receiving the close click.
- Uses `Remove <label>` as its accessible name for string labels.
- Falls back to `Remove` for non-string labels.
- Inherits the tag's disabled state.

The component does not remove data itself. The callback is the integration boundary where a parent updates its selected tags or collection.

## Semantic Markup And Accessibility

Use `as="span"` when a tag appears inside phrasing content, such as a paragraph or a text-like card. This prevents a block `div` from being inserted into invalid markup. The tag's base layout is already `inline-flex`, so changing the root element does not change its intended inline presentation.

A closeable tag should not be placed inside an anchor when rendered as a `span`: the close control is a button, and interactive controls must not be nested inside a link. Prefer a non-interactive wrapper or move the close action outside the link.

The disabled state is represented with `aria-disabled`; it is not implemented as a native disabled attribute because the default root is a `div` or `span`. The close button does receive native disabled behavior.

## Dependency Relationships

The source imports the following supporting primitives from the same frontend-core library:

```mermaid
flowchart TD
    TagModule["Tag Ui"] --> CVA["class-variance-authority"]
    TagModule --> TruncatedHook["useIsTruncated"]
    TagModule --> ClassNames["cn"]
    TagModule --> Xmark["XmarkCircleIcon"]
    TagModule --> Skeleton["UnifiedSkeleton"]
    TagModule --> Button["Button"]
    TagModule --> Tooltip["FloatingTooltip"]
    TagModule --> LoadingScope["useLoadingScope and loadingItemProps"]
    TagModule --> Tokens["ODS Color, Spacing, and Typography Tokens"]
```

These dependencies provide styling composition, responsive label measurement, iconography, loading placeholders, accessible interaction primitives, tooltip presentation, and loading-state coordination. Tag Ui does not fetch data, manage application state, or communicate with NATS or backend services.

## Rendering Process

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Tag as Tag
    participant Scope as Loading Scope
    participant Label as Tag Label
    participant Tooltip as Floating Tooltip
    participant Close as Close Button

    Caller->>Tag: Provide label and display props
    Tag->>Scope: Read current loading scope
    alt Explicit loading or empty scoped label
        Tag-->>Caller: Render size-matched skeleton
    else Label is available
        Tag->>Label: Render icon and label slots
        Label->>Tooltip: Enable only when a string is clipped
        Tag->>Close: Render close button when onClose exists
        Close-->>Caller: Stop propagation and invoke callback
        Tag-->>Caller: Render styled tag
    end
```

## Usage Patterns

### Status Tag

Use `tagVariantForBadgeColor` when the tone is supplied by data rather than selected statically.

```tsx
<Tag label={status.label} variant={tagVariantForBadgeColor(status.color)} size="stamp" />
```

### Removable Selection

Use `onClose` for a selected filter, recipient, or other removable item. The parent should perform the removal.

```tsx
<Tag
  label={selectedLabel}
  variant="selected"
  icon={selectedIcon}
  onClose={() => removeSelection(selectedId)}
/>
```

### Inline Content

Use `as="span"` when the tag is embedded in text-like content.

```tsx
<p>
  Current plan: <Tag as="span" label="Standard" size="stamp" variant="badge" />
</p>
```

### Long Names

Use `wrap` when a tag names content that must remain readable on narrow screens. Keep the default single-line behavior for dense rows where clipping plus a tooltip is preferable.

```tsx
<Tag label={longRecordName} wrap variant="outline" />
```

## Extension And Maintenance Guidance

- Add new size behavior to `TAG_SIZE_CLASS`, `TAG_WRAP_HEIGHT_CLASS`, and `TAG_ICON_BOX_CLASS` together so live tags and skeletons remain aligned.
- Keep data-driven badge color conversion centralized in `tagVariantForBadgeColor`; do not duplicate tone fallback logic in individual card components.
- Preserve the string-versus-node distinction in `TagLabel`. Automatic tooltips are intentionally limited to measurable string labels.
- Forward loading markers when changing skeleton behavior so collection-level loading instrumentation remains intact.
- When adding an interactive affordance, preserve keyboard semantics, accessible naming, and event propagation boundaries.
- Prefer ODS tokens and existing shared primitives over hard-coded color or spacing values.

## Limitations

Tag Ui is intentionally not a tag collection manager. It does not provide selection state, filtering, persistence, keyboard navigation across a group, or server synchronization. Those responsibilities belong to the caller or to the separate tag-oriented modules in the frontend component library.
