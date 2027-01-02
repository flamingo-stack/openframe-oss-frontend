# Feature List Ui

The Feature List Ui module provides a reusable React component for presenting a small collection of titled features, product capabilities, or process steps. It supports two presentation modes: a bordered, icon-led feature card and an open numbered sequence. The component also includes loading placeholders that integrate with the frontend loading-scope system.

The implementation is supplied by the OpenFrame OSS Library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package. The source of truth for the implementation is [`feature-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/feature-list.tsx).

## Module Position

Feature List Ui is part of the shared `openframe-frontend-core` component library, within the library's UI component collection. It is presentation-focused: callers provide immutable item data and optional interaction and loading configuration, while the component owns layout, semantics, visual states, and skeleton rendering.

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["openframe-frontend-core package"]
    Package --> FeatureList["Feature List Ui"]
    FeatureList --> NumberedStep["NumberedStep"]
    FeatureList --> Button["Button"]
    FeatureList --> LoadingScope["useLoadingScope"]
    FeatureList --> Skeletons["UnifiedSkeleton and TextLineSkeleton"]
```

## Responsibilities

The module is responsible for:

- Rendering a collection of feature items with a title and description.
- Rendering an optional icon in the boxed presentation.
- Rendering process-oriented numbered steps with an optional active step.
- Applying an accent colour to the active numbered step.
- Turning numbered rows into keyboard-accessible selectable controls when `onSelect` is provided.
- Preserving list semantics with an ordered list for numbered content.
- Rendering a shape-compatible loading state when the surrounding loading scope contains no items.
- Providing stable default values for the icon size, variant, and skeleton row count.

It does not fetch data, manage item state, perform navigation, or define feature-specific copy. Those concerns remain with the consuming page or application.

## Public API

### Feature List Item Data

`FeatureListItemData` describes one row:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `React.ReactNode` | No | Content displayed in the boxed icon slot. It is ignored by the numbered variant. |
| `title` | `string` | Yes | The row or step heading. |
| `description` | `string` | Yes | Supporting text shown below the title. |

The component accepts a readonly array of these objects, so callers can pass static data or a derived immutable collection without changing the component's rendering model.

### Feature List Props

| Property | Type | Default | Applies to | Description |
| --- | --- | --- | --- | --- |
| `items` | `readonly FeatureListItemData[]` | None | All variants | Items to render. |
| `className` | `string` | `''` | All variants | Additional classes applied to the outer list frame. |
| `iconBoxSize` | `number` | `72` | Boxed | Width and height of each icon slot, in pixels. |
| `variant` | `'boxed' \| 'numbered'` | `'boxed'` | All variants | Selects the card-like feature list or ordered process list. |
| `activeIndex` | `number` | None | Numbered | Zero-based index of the currently active step. |
| `accent` | `string` | Platform accent | Numbered | CSS colour applied to the active step when an active index is supplied. |
| `onSelect` | `(index: number) => void` | None | Numbered | Callback that makes each step selectable and reports its zero-based index. |
| `skeletonCount` | `number` | `3` | Loading state | Number of placeholder rows rendered when the list is loading and no items are available. |

The exported `FEATURE_LIST_SKELETON_COUNT` constant exposes the default placeholder count for callers that need to align another loading surface with the component.

## Rendering Architecture

The component has three principal rendering paths. The loading path is evaluated first. If the component is inside a loading scope and receives an empty item array, it renders `FeatureListSkeleton`. Otherwise, it selects the numbered or boxed path from `variant`.

```mermaid
flowchart TD
    Props["FeatureList props"] --> Scope["Read loading scope"]
    Scope --> Loading{"Loading scope and no items?"}
    Loading -->|"Yes"| Skeleton["Render FeatureListSkeleton"]
    Loading -->|"No"| Variant{"variant is numbered?"}
    Variant -->|"Yes"| Numbered["Render ordered numbered rows"]
    Variant -->|"No"| Boxed["Render bordered boxed rows"]
    Numbered --> Selectable{"onSelect provided?"}
    Selectable -->|"Yes"| Wrapped["Wrap each row with transparent Button"]
    Selectable -->|"No"| ReadOnly["Render NumberedStep directly"]
```

### Boxed Variant

The boxed variant renders a `div` containing one row per item. The outer frame has a border, rounded corners, a background, and clipped overflow. Each row contains:

1. A fixed-size icon box, using `iconBoxSize` for both dimensions.
2. A flexible text column containing the title and description.
3. A divider below every row except the final row.

The icon slot remains present even when an item does not provide an icon. This keeps text alignment consistent across the list. The text column is allowed to shrink, which helps long content fit within constrained layouts.

### Numbered Variant

The numbered variant renders an ordered list. Each item is passed to `NumberedStep` with a one-based display number, its title, and its description. The `activeIndex` prop is compared to the item's zero-based array index; the matching item receives the current state and `aria-current="step"`.

The component deliberately separates display numbering from selection indexing:

- Display numbers start at `1` because they describe human-readable process order.
- `activeIndex` and the `onSelect` callback use zero-based indexes because they identify positions in the input array.

When `onSelect` is omitted, numbered rows are read-only. When it is present, every row is wrapped in the shared transparent `Button` with full-width, text-aligned styling. The wrapper supplies button semantics, keyboard activation, focus handling, and the callback while preserving the visual appearance of the numbered row.

## Data And Interaction Flow

```mermaid
sequenceDiagram
    participant Page as Consumer Page
    participant List as FeatureList
    participant Scope as Loading Scope
    participant Step as NumberedStep
    participant Button as Button

    Page->>List: Pass items and presentation props
    List->>Scope: Read current loading state
    alt Loading and items are empty
        List-->>Page: Render matching skeleton rows
    else Items are available
        List->>Step: Render each numbered item when variant is numbered
        opt onSelect is provided
            List->>Button: Wrap each step as a full-width control
            Button-->>Page: Call onSelect with zero-based index
        end
        List-->>Page: Render boxed or numbered content
    end
```

## Loading Behavior

Loading is scope-aware rather than inferred from `items` alone. An empty array outside a loading scope renders an empty list frame, while an empty array inside a loading scope renders placeholders. This distinction allows a caller to represent both an intentionally empty result and data that has not arrived yet.

The skeleton mirrors the selected variant:

| Variant | Skeleton structure |
| --- | --- |
| Boxed | Bordered rows with a square `UnifiedSkeleton`, a half-width title bar, and a three-quarter-width description bar. |
| Numbered | Ordered rows using `NumberedStep` in loading mode, preserving the numbered process shape. |

Skeleton rows use `skeletonCount`, defaulting to `FEATURE_LIST_SKELETON_COUNT`, which is `3`. The skeleton list is marked `aria-hidden` because it is decorative loading content rather than final user-facing information.

```mermaid
flowchart TD
    Empty["items is empty"] --> InScope{"Inside loading scope?"}
    InScope -->|"Yes"| Count["Create skeletonCount rows"]
    InScope -->|"No"| EmptyFrame["Render normal empty list frame"]
    Count --> SkeletonVariant{"Selected variant"}
    SkeletonVariant -->|"boxed"| BoxSkeleton["Icon frame and text bars"]
    SkeletonVariant -->|"numbered"| StepSkeleton["Loading NumberedStep rows"]
```

## Accessibility And Semantics

The module uses different HTML semantics for the two modes:

- Boxed content is a visual collection of rows and does not introduce interactive semantics.
- Numbered content uses an ordered list, making process order available to assistive technologies.
- An active numbered item is marked with `aria-current="step"`.
- Selectable numbered items use the shared `Button` rather than click handlers on non-interactive containers.
- Skeleton content is hidden from assistive technologies with `aria-hidden`.
- The button wrapper preserves a text-left, full-width interaction area without adding a competing visual button surface.

The component does not add labels, descriptions, or announcements for the list as a whole. If the surrounding page needs an accessible heading or status announcement, the consuming page should provide it.

## Styling And Layout Contract

The implementation centralizes its structural classes in named constants. This keeps the regular and loading renderers aligned:

- Numbered rows use a vertical flex layout with the shared spacing token.
- Boxed lists use a rounded border, background, and hidden overflow.
- Boxed rows use a full-width flex layout with a fixed gap and padding.
- Icon boxes do not shrink and use the requested width and height.
- Text columns use `min-w-0` and `flex-1` so content can participate correctly in flexible layouts.
- Numbered selectable rows remove the button's own visual surface and retain the row's layout and hover behaviour.

`className` is appended to the relevant outer frame, allowing a consumer to control placement, width, or surrounding layout without replacing the component's internal structure.

## State And Invariants

The following invariants are important when extending or consuming the module:

1. `items` is the only source of rendered content; the component does not transform or sort items.
2. Item array order determines both boxed row order and numbered step order.
3. `activeIndex` is zero-based and only has an effect in the numbered variant.
4. `accent` is forwarded to `NumberedStep`; it has no effect in the boxed variant.
5. `onSelect` is meaningful only for the numbered variant. Supplying it for boxed content does not create boxed-row interactions.
6. The icon is intentionally ignored by numbered rows because `NumberedStep` supplies the marker.
7. The final boxed row never receives a divider.
8. A loading scope with non-empty items renders real content, even if a caller still supplies `skeletonCount`.

## Usage Pattern

A boxed feature list can be configured with item icons and the default presentation:

```tsx
<FeatureList
  items={features}
  iconBoxSize={64}
/>
```

A read-only process list can use numbered content without an active step:

```tsx
<FeatureList
  items={steps}
  variant="numbered"
/>
```

A timed or guided demonstration can identify and select the current step:

```tsx
<FeatureList
  items={steps}
  variant="numbered"
  activeIndex={currentStep}
  accent={agentAccent}
  onSelect={setCurrentStep}
/>
```

When using the component in a loading scope, pass an empty item array until the page data is ready. The component will choose the matching skeleton automatically:

```tsx
<FeatureList
  items={isLoading ? [] : features}
  skeletonCount={4}
/>
```

## Dependency Boundaries

Feature List Ui assembles several primitives from the same OpenFrame OSS Library artifact:

| Dependency | Role in this module |
| --- | --- |
| `cn` | Combines conditional class names for boxed skeleton rows. |
| `TextLineSkeleton` | Draws title and description placeholder bars. |
| `UnifiedSkeleton` | Draws the boxed icon placeholder. |
| `Button` | Provides the interactive wrapper for selectable numbered rows. |
| `useLoadingScope` | Determines whether an empty item array represents an in-progress load. |
| `NumberedStep` | Renders numbered rows and their loading representation. |

These dependencies are internal library primitives, not application services. Feature List Ui therefore has no network, persistence, authentication, or messaging responsibilities of its own. The frontend application receives the component through its pinned library dependency, documented in the repository's generated ecosystem metadata.

## Extension Guidance

When modifying this module:

- Preserve the zero-based contract for `activeIndex` and `onSelect`.
- Keep the loading renderer structurally parallel to the active renderer so layout does not shift during loading.
- Use the existing `Button` primitive for new selectable behaviour instead of attaching click handlers to list containers.
- Keep boxed and numbered concerns separate; icons belong to boxed rows and step markers belong to numbered rows.
- Maintain ordered-list semantics for process content.
- Update the public prop documentation when adding a variant-specific property.
- Validate long titles and descriptions in narrow layouts because the text column intentionally relies on flexible shrinking.

## Summary

Feature List Ui is a small, composable display primitive with a deliberately narrow responsibility. It turns caller-provided feature data into either a consistent boxed card or an interactive ordered process list, while maintaining matching loading states and accessible interaction semantics. Its rendering is local and deterministic: application code supplies content and state, and the shared OpenFrame OSS Library supplies the visual and behavioural primitives.