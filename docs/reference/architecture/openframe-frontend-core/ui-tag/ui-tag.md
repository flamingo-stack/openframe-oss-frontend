# Ui Tag

The Ui Tag module provides the shared tag and chip primitive used throughout OpenFrame interfaces. It combines a consistent design-system surface with semantic variants, multiple scales, optional icons, dismiss actions, truncation feedback, wrapping labels, disabled behavior, and loading-state rendering.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tag.tsx). OpenFrame OSS Frontend consumes that artifact from the pinned preview package version `0.0.977`.

## Module Scope

The Ui Tag module contains two public helpers and the tag implementation:

- `Tag`: the rendered tag or chip component.
- `tagVariants`: the class-variance-authority configuration used to compose size and visual variant classes.
- `TAG_SIZE_CLASS`: the canonical size-to-class mapping.
- `tagVariantForBadgeColor`: a normalization helper that maps stored badge colors to tag tones.

The implementation also contains internal label, skeleton, and layout helpers. These helpers are not separate modules, but they define the tag's runtime behavior.

## Architecture Overview

Ui Tag is a presentation-layer primitive. It does not fetch data or own domain state. Callers provide the label, visual state, optional icon, and callbacks; the component composes those inputs with shared UI infrastructure from the frontend core library.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> Tag["Tag Component"]
    Tag --> Variants["Variant And Size Classes"]
    Tag --> Label["Label Presentation"]
    Tag --> Loading["Loading Scope And Skeleton"]
    Tag --> Close["Optional Close Button"]
    Label --> Truncation["Truncation Detection"]
    Label --> Tooltip["Floating Tooltip When Clipped"]
    Variants --> Theme["OpenFrame Design Tokens"]
```

### Component Relationships

| Area | Implementation | Responsibility |
| --- | --- | --- |
| Visual composition | `tagVariants` | Combines the shared frame, transition, size, and semantic variant classes. |
| Size system | `TAG_SIZE_CLASS` | Defines height, spacing, padding, and typography for each supported size. |
| Label rendering | `TagLabel` | Handles strings, React nodes, truncation, tooltips, and wrapping. |
| Loading rendering | `TagSkeleton` | Preserves the tag frame and selected size while the label is unavailable. |
| Dismiss interaction | Inline `Button` | Renders the optional remove action and stops event propagation. |
| Badge color mapping | `tagVariantForBadgeColor` | Converts stored badge colors into supported tag tones. |

## Public API

### `Tag`

`Tag` accepts standard `HTMLAttributes<HTMLDivElement>` properties, except that `children` is replaced by an explicit `label` prop. It also accepts the variant and size properties generated from `tagVariants`.

| Property | Type | Description |
| --- | --- | --- |
| `label` | `React.ReactNode` | Content displayed in the label slot. A string receives truncation-aware tooltip behavior. |
| `variant` | `primary`, `outline`, `success`, `warning`, `error`, `critical`, `grey`, `selected`, `selectedCyan`, or `badge` | Controls the semantic surface, border, text, hover, and active colors. Defaults to `primary`. |
| `size` | `default`, `compact`, `stamp`, `large`, or `sentence` | Selects the tag scale. Defaults to `default`. |
| `icon` | `React.ReactNode` | Optional leading content rendered in a size-specific icon box. |
| `onClose` | `() => void` | Adds an inline remove button. The click is stopped from propagating before the callback runs. |
| `disabled` | `boolean` | Applies disabled styling, sets `aria-disabled`, disables the close button, and prevents pointer interaction through CSS. |
| `as` | `div` or `span` | Selects the root element. The default is `div`; `span` is intended for tags inside phrasing content. |
| `wrap` | `boolean` | Allows the label to occupy multiple lines and changes the tag height from fixed to minimum height. |
| `loading` | `boolean` | Replaces the tag with a loading skeleton. |
| `labelClassName` | `string` | Adds classes to the label slot without changing the outer frame. |
| `className` | `string` | Adds classes to the root element or skeleton. |
| `...props` | HTML attributes | Additional attributes are forwarded to the root element. Loading markers are forwarded to the skeleton. |

A `Tag` uses `label` rather than `children` so that empty-label handling can distinguish data that has not arrived from written static copy such as “Beta” or “Coming Soon”.

### `TAG_SIZE_CLASS`

`TAG_SIZE_CLASS` is a read-only mapping used by both the live tag and its skeleton. The values are design-token classes rather than hard-coded colors or arbitrary component-local styles.

| Size | Intended Use | Layout Characteristics |
| --- | --- | --- |
| `default` | General-purpose tags | 32-pixel frame, mono-uppercase label treatment, standard icon and spacing. |
| `compact` | Dense chip rows and quick actions | 28-pixel frame with a smaller icon box. |
| `stamp` | Inline status markers | 18-pixel frame with reduced spacing and badge typography. |
| `large` | Feature-item chips and category-like tab groups | 48-pixel frame with larger, bold typography. |
| `sentence` | Visitor-facing question or sentence chips | 36-pixel frame with body-style, case-preserving text. |

The exact design-token classes are defined in the source implementation and should be reused through this mapping rather than duplicated by callers.

### `tagVariantForBadgeColor`

`tagVariantForBadgeColor(color)` accepts a nullable string and returns one of the semantic tag tones or `grey`:

- `success` remains `success`.
- `warning` remains `warning`.
- `error` remains `error`.
- Any other value, including `null` and `undefined`, becomes `grey`.

This keeps a data-driven status visually consistent when it moves from a badge surface to a tag surface. It intentionally does not pass through unsupported badge colors such as `primary` or `critical`.

```tsx
const variant = tagVariantForBadgeColor(statusColor);

<Tag label={statusLabel} variant={variant} size="compact" />;
```

## Visual Variants

All variants share the inline-flex rounded frame and a 150-millisecond color transition. Their semantic roles are:

| Variant | Role |
| --- | --- |
| `primary` | Accent-filled, high-emphasis tag. |
| `outline` | Card-colored tag with a neutral border. |
| `success` | Secondary success surface and success text. |
| `warning` | Secondary warning surface and warning text. |
| `error` | Secondary error surface and error text. |
| `critical` | Strong error-colored surface for critical states. |
| `grey` | Neutral surface with secondary text. |
| `selected` | Pink active or selected chip. |
| `selectedCyan` | Cyan active or selected chip for Mingo-aligned groups. |
| `badge` | Badge-compatible card surface with heading typography and uppercase tracking. |

Hover and active classes are included in the variant definitions. The selected variants are separate from `outline` so an active chip is not repainted by outline hover rules.

## Label Rendering And Truncation

The label path depends on the label type and the `wrap` option.

```mermaid
flowchart TD
    Start["Receive Label"] --> WrapCheck{{"Wrap Enabled?"}}
    WrapCheck -->|"Yes"| Wrapped["Render Balanced Wrapping Label"]
    WrapCheck -->|"No"| StringCheck{{"Label Is String?"}}
    StringCheck -->|"No"| NodeLabel["Render Truncated Node Slot"]
    StringCheck -->|"Yes"| Measure["Measure Text Overflow"]
    Measure --> Clipped{{"Actually Truncated?"}}
    Clipped -->|"No"| Plain["Render String Without Tooltip"]
    Clipped -->|"Yes"| FullValue["Show Full Value In Floating Tooltip"]
```

- A wrapping label uses balanced text and `overflow-wrap:anywhere`; it does not receive a tooltip because it is not cut off.
- A non-string React node is rendered in a truncating span. The caller owns any specialized tooltip behavior for that node.
- A string is measured with `useIsTruncated`.
- A `FloatingTooltip` is enabled only when the string is actually clipped, replacing unconditional native-title behavior.
- The tooltip trigger is a `span`, which allows `as="span"` tags to remain valid inside phrasing content.

## Loading Behavior

The component has two loading inputs:

1. Explicit `loading={true}` always renders `TagSkeleton`.
2. When the component is inside a loading scope and its label is empty, it also renders `TagSkeleton`.

An empty label is `null`, `undefined`, `false`, or a string containing only whitespace. A non-empty written label remains visible even inside a loading scope, which prevents static copy from being mistaken for missing data.

`TagSkeleton` uses the tag frame and the selected size classes, adds a fixed label-width placeholder, and forwards loading-item markers. Consequently, a loading tag preserves the layout footprint expected by its surrounding list or table.

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> Skeleton: loading is true
    Reading --> Skeleton: loading scope and label is empty
    Reading --> Rendered: label is available
    Skeleton --> Rendered: label becomes available
    Rendered --> Skeleton: explicit loading starts
```

## Close Action And Disabled State

When `onClose` is supplied, the tag renders a transparent inline icon button with an accessible `Remove` label and an X-mark icon. The click handler stops propagation before calling `onClose`, allowing a removable tag to sit inside a clickable parent without also activating the parent action.

Disabled tags:

- Set `aria-disabled` to `true`.
- Apply neutral surface and secondary-text classes.
- Remove the border visually.
- Use a not-allowed cursor.
- Disable pointer events on the tag.
- Pass `disabled` to the close button.

The component does not use a native disabled attribute on its `div` or `span` root because those elements do not support it. Consumers should still avoid treating an `aria-disabled` tag as actionable.

## Rendering Process

```mermaid
sequenceDiagram
    participant Consumer
    participant Tag
    participant LoadingScope
    participant LabelLogic
    participant Tooltip
    participant CloseButton
    Consumer->>Tag: Provide label, size, variant, and optional actions
    Tag->>LoadingScope: Read loading scope
    alt Loading is active or label is empty in scope
        Tag-->>Consumer: Render sized TagSkeleton
    else Tag is ready
        Tag->>LabelLogic: Render label slot
        LabelLogic->>Tooltip: Enable only when a string is clipped
        Tag->>CloseButton: Render when onClose exists
        Tag-->>Consumer: Render composed tag
    end
```

## Usage Guidance

### Choose The Root Element Carefully

Use the default `div` for ordinary layout content. Use `as="span"` when the tag appears inside phrasing content, such as a paragraph or another inline text structure. Do not combine `as="span"` and `onClose` when the tag is placed inside an anchor, because the close button would create an interactive control inside another interactive control.

### Choose Wrapping Based On Content

Use the default single-line behavior for compact status rows and collections of short labels. Set `wrap` for names, titles, or other values that must remain readable on narrow or touch-oriented layouts. Wrapping changes the fixed height into a minimum height and allows long words to break.

### Prefer Semantic Variants

Use `tagVariantForBadgeColor` when a tag represents a stored badge color. This keeps status tone mapping in one place. Do not recreate the success, warning, error, or fallback mapping in feature code.

### Preserve Loading Layout

Use `loading` when the caller knows the tag itself is waiting for data. In a loading scope, pass an empty label for data-backed tags so the component can select the skeleton automatically. Pass written labels normally when the copy is already known.

## Dependency And System Context

Ui Tag is part of the shared frontend component library consumed by OpenFrame OSS Frontend. Its direct implementation dependencies are shared UI and utility primitives from the same artifact:

- `useIsTruncated` detects actual label clipping.
- `cn` merges conditional class names.
- `XmarkCircleIcon` supplies the close affordance.
- `UnifiedSkeleton` renders the loading surface.
- `Button` supplies the close button behavior and sizing.
- `FloatingTooltip` displays the full clipped string.
- `loadingItemProps` and `useLoadingScope` integrate with page-level loading behavior.
- OpenFrame design-token classes provide semantic color, typography, spacing, and interaction states.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Artifact["Frontend Core Artifact"]
    Artifact --> TagModule["Ui Tag"]
    TagModule --> Truncation["Truncation Hook"]
    TagModule --> LoadingPrimitives["Loading Primitives"]
    TagModule --> InteractionPrimitives["Button And Tooltip"]
    TagModule --> Tokens["OpenFrame Design Tokens"]
```

## Maintenance Considerations

- Keep `TAG_SIZE_CLASS`, the wrapping-height mapping, and the icon-box mapping synchronized when adding a size.
- Add a corresponding size entry to all three mappings before exposing a new size through `TagProps`.
- Preserve the explicit `selected` and `selectedCyan` variants rather than appending selected-state utilities at call sites.
- Keep tooltip activation conditional on actual truncation to avoid unnecessary overlays.
- Preserve the empty-label distinction so static labels do not unexpectedly become skeletons.
- If changing the root element behavior, verify both HTML validity and interactive-content nesting.
- When changing badge color semantics, update `tagVariantForBadgeColor` so badge and tag presentations remain aligned.

## Source Reference

The implementation documented here is defined in the OpenFrame OSS Library source file:

[Tag source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tag.tsx)
