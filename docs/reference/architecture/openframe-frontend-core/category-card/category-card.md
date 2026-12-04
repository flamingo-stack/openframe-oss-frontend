# Category Card

The Category Card module provides a reusable React client component for presenting a category summary. It combines a category name, descriptive copy, aggregate category and product counts, an optional row of icons, and a view affordance in a consistent card layout. While the surrounding page is loading, it renders a structure-matched skeleton instead of the populated card.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [Category Card source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/category-card.tsx).

## Purpose And Scope

Category Card is a presentation component rather than a data-fetching or navigation component. The host supplies already-resolved display data and, optionally, icon nodes. The component is responsible for:

- Establishing the card frame and spacing.
- Rendering a stable icon area even when no icons are supplied.
- Displaying category and product totals.
- Providing a labelled view button for the named category.
- Switching the entire card to a loading skeleton when the active loading scope reports that the page is loading.
- Preserving the populated card's geometry in the loading state as closely as possible.

It does not fetch categories or products, calculate totals, choose icons, or implement the view action's navigation behavior.

## Architecture Overview

The module is a thin UI layer assembled from the shared frontend core library. `CategoryCard` owns the layout decision, while shared loading and button primitives provide the loading behavior and action styling.

```mermaid
flowchart TD
    Host["OpenFrame OSS Frontend host"] --> Card["CategoryCard"]
    Card --> Scope["useLoadingScope"]
    Scope --> Decision{{"Loading?"}}
    Decision -->|"yes"| Skeleton["CategoryCardSkeleton"]
    Decision -->|"no"| Content["Populated card"]
    Skeleton --> Loading["LoadingItems and UnifiedSkeleton"]
    Skeleton --> Text["TextLineSkeleton"]
    Content --> Icons["Optional icon nodes"]
    Content --> Counts["Category and product counts"]
    Content --> Action["Outline icon Button"]
```

## Component Inventory

### CategoryCard

`CategoryCard` is the exported component. It accepts display values through `CategoryCardProps`, checks the current loading scope, and chooses either the skeleton or the populated view.

### CategoryCardSkeleton

`CategoryCardSkeleton` is an internal component. It is rendered only when `useLoadingScope()` returns a truthy value. The skeleton mirrors the main card's frame, icon-row height, text hierarchy, counts line, description row, and action footprint.

### CountSkeleton

`CountSkeleton` is an internal helper used twice in the skeleton's counts line. It renders a short inline text skeleton so the numeric portions occupy approximately the same space as the eventual counts.

## Data Contract

The component receives the following props:

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Supplies the heading and is interpolated into the view button's accessible label. |
| `description` | `string` | Yes | Supplies the descriptive paragraph below the counts. |
| `categoryCount` | `number` | Yes | Appears before the `Categories` label. |
| `productCount` | `number` | Yes | Appears before the `Products` label. |
| `icons` | `React.ReactNode[]` | No | Renders one icon tile per item; defaults to an empty array. |

The component does not impose a domain-specific category identifier. The host must provide any identity or routing context needed to make the view action useful.

## Render Modes

### Populated Mode

When the loading scope is inactive, the component renders an `article` containing:

1. An icon row with a minimum height of one icon tile.
2. An `h2` heading containing `name`.
3. A counts line formatted as `categoryCount Categories • productCount Products`.
4. A description paragraph.
5. An outline icon button with the accessible name `View {name}`.

Each supplied icon is wrapped in a fixed `h-10 w-10` tile. The icon row remains present when `icons` is empty, which keeps cards with and without icons aligned.

### Loading Mode

When `useLoadingScope()` returns true, `CategoryCard` returns `CategoryCardSkeleton` immediately and does not render the populated data or action button. The skeleton uses the same frame and layout constants as the populated card:

- Ten circular icon placeholders represent a typical icon row.
- A title bar occupies three quarters of the title width.
- Two short inline bars stand in for the numeric counts.
- A description bar fills the text area.
- A skeleton occupies the action button's layout footprint.

This design avoids a second page-level loading branch and makes the loading state a property of the shared loading scope.

## Layout And Styling

The implementation centralizes the card geometry in constants so the populated and loading modes remain synchronized.

| Constant | Role |
| --- | --- |
| `CATEGORY_CARD_FRAME_CLASS` | Shared bordered card frame, background, padding, flex direction, and rounded corners. |
| `CATEGORY_CARD_ICON_ROW_CLASS` | Shared icon-row spacing and minimum height. |
| `CATEGORY_CARD_ICON_TILE_CLASS` | Shared icon tile dimensions. |
| `CATEGORY_CARD_TEXT_BLOCK_CLASS` | Flexible vertical content column. |
| `CATEGORY_CARD_TITLE_CLASS` | Heading spacing, alignment, color, and type scale. |
| `CATEGORY_CARD_COUNTS_CLASS` | Counts spacing, alignment, color, and type scale. |
| `CATEGORY_CARD_DESCRIPTION_ROW_CLASS` | Horizontal layout for description and action. |
| `CATEGORY_CARD_DESCRIPTION_CLASS` | Flexible description text styling. |
| `CATEGORY_CARD_ACTION_LAYOUT_CLASS` | Prevents the action from shrinking and separates it from the description. |

The styling uses the shared ODS-oriented utility classes `ods-border`, `ods-card`, `ods-text-primary`, and `ods-text-secondary`. The action is marked with `data-tone="accent"` so the shared button styling can apply the accent interaction treatment on hover.

## Render Flow

The following flow describes the component's only runtime decision.

```mermaid
flowchart TD
    Start["CategoryCard receives props"] --> Scope["Read useLoadingScope()"]
    Scope --> LoadingCheck{{"Loading scope active?"}}
    LoadingCheck -->|"yes"| BuildSkeleton["Build CategoryCardSkeleton"]
    BuildSkeleton --> IconPlaceholders["Render ten circular placeholders"]
    IconPlaceholders --> TextPlaceholders["Render title, counts, and description placeholders"]
    TextPlaceholders --> ActionPlaceholder["Render action footprint placeholder"]
    LoadingCheck -->|"no"| BuildContent["Build populated card"]
    BuildContent --> IconMap["Map supplied icons into tiles"]
    IconMap --> Copy["Render name, counts, and description"]
    Copy --> ViewButton["Render labelled view button"]
```

## Component Interaction

The card delegates specialized concerns to shared primitives rather than reproducing them locally.

```mermaid
sequenceDiagram
    participant Parent as Host component
    participant Card as CategoryCard
    participant Scope as Loading scope
    participant Skeleton as CategoryCardSkeleton
    participant Button as Shared Button

    Parent->>Card: Render with category data
    Card->>Scope: Read loading state
    alt Loading is active
        Scope-->>Card: true
        Card->>Skeleton: Render matching skeleton
        Skeleton-->>Card: Placeholder layout
    else Loading is inactive
        Scope-->>Card: false
        Card->>Button: Render outline icon action
        Button-->>Card: Styled action control
    end
    Card-->>Parent: Render card surface
```

## Dependency Boundaries

The component's direct implementation dependencies are intentionally small:

- `cn` merges utility class names, including the derived action skeleton class.
- `TextLineSkeleton` provides type-aware text placeholders.
- `UnifiedSkeleton` provides circular icon and action placeholders.
- `LoadingItems` repeats the loading item structure ten times.
- `useLoadingScope` supplies the page or subtree loading decision.
- `Button` and `BUTTON_SIZE_CLASS` provide the populated action and its matching skeleton footprint.
- React supplies the `ReactNode` type for caller-provided icons.

```mermaid
flowchart LR
    Card["CategoryCard"] --> ClassNames["cn"]
    Card --> LoadingScope["useLoadingScope"]
    Card --> SharedButton["Button"]
    Skeleton["CategoryCardSkeleton"] --> TextSkeleton["TextLineSkeleton"]
    Skeleton --> Unified["UnifiedSkeleton"]
    Skeleton --> Items["LoadingItems"]
    Skeleton --> ClassNames
    Skeleton --> ButtonSizes["BUTTON_SIZE_CLASS"]
```

At runtime, the OpenFrame OSS Frontend application consumes this component through the published frontend core artifact. The card itself has no direct dependency on the application's API client, GraphQL layer, NATS client, stores, or router.

## Data And Event Flow

Category Card is a one-way presentation boundary. Data flows into the component; no data flows back through a callback in the current prop contract.

```mermaid
flowchart LR
    Source["Host data source"] --> Props["CategoryCardProps"]
    Props --> Presentation["CategoryCard presentation"]
    Presentation --> Heading["Category name"]
    Presentation --> Metrics["Category and product totals"]
    Presentation --> Summary["Description"]
    Presentation --> Tiles["Icon tiles"]
    Presentation --> View["View button"]
    View -.->|"No handler or href defined here"| HostAction["Host-owned action integration"]
```

The view button is intentionally only a visual and accessible affordance in this implementation. Because no `onClick`, `href`, or navigation prop is declared, a host that needs behavior must extend or wrap the component, or connect behavior through the surrounding integration used by the consuming application.

## Accessibility Considerations

- The outer content is grouped in an `article` landmark-like semantic element.
- The category name is rendered as an `h2`, giving the card a heading in a larger page hierarchy.
- The view control has an explicit accessible label based on the category name.
- The icon tiles do not add their own accessible labels; callers should ensure that any meaningful icon content is represented by surrounding text or appropriate semantics.
- The loading branch uses placeholders instead of exposing the populated card's incomplete values.

## Loading Behavior Guidelines

Use the Category Card inside the loading scope that represents the page or collection being read. The component intentionally has no `loading` prop; adding a second loading flag at the call site would bypass the component's established loading contract.

When changing the card layout:

1. Update the shared layout constants first.
2. Apply the same geometry to `CategoryCardSkeleton`.
3. Keep the icon row's minimum height so cards with no icons do not collapse.
4. Preserve the action footprint in both modes.
5. Verify that the counts line still resembles the populated copy, including its inline numeric placeholders.

## Extension And Maintenance Notes

- Keep `CategoryCardProps` focused on presentation data. Fetching, transformation, and navigation belong to the host layer.
- Prefer stable layout constants over duplicating utility strings in the populated and skeleton branches.
- If the action gains navigation or an event callback, document the new prop and preserve the existing accessible label behavior.
- If icon identity becomes meaningful, replace the index key with a caller-provided identity; the current index key is deliberate because the component treats supplied icons as anonymous presentation nodes.
- If the number of typical icons changes, update `CATEGORY_CARD_SKELETON_ICONS` and validate the resulting loading geometry against representative cards.

## Testing Focus

Tests or visual checks for this module should cover:

- Populated rendering with several icons.
- Populated rendering with the default empty icon array.
- Correct category and product count formatting.
- The accessible label for the view action.
- Loading-scope rendering of the skeleton instead of populated content.
- Matching card height and action placement between populated and loading modes.
- Long names and descriptions within the fixed icon and action layout.

## Source And Ownership

The implementation is owned by the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend through `@flamingo-stack/openframe-frontend-core`. Refer to the verified [Category Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/category-card.tsx) when changing behavior, props, or shared layout constants.
