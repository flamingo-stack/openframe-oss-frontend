# Categories And Category Card

The Categories And Category Card module provides reusable React presentation components for displaying category-oriented product information. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's `apps/web` application.

The module contains two related but distinct components:

- `CategoriesCart`, from `categories-cart.tsx`, renders a linked category tile backed by a `RealCategoryCardProps` data shape. Despite the component name, the exported symbol is `CategoriesCart`.
- `CategoryCard`, from `category-card.tsx`, renders a non-linked category summary card with caller-provided icon nodes and aggregate counts.

Both components use the shared loading scope to switch from their normal presentation to a dimensionally similar skeleton. This keeps loading layouts stable and avoids displaying incomplete category data.

## Source Files

The implementation is maintained in the OpenFrame OSS Library:

- [`categories-cart.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/categories-cart.tsx)
- [`category-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/category-card.tsx)

## Architecture Overview

The module is a presentation layer. Hosts provide category data, counts, vendor data, and optional visual content. The components apply OpenFrame design tokens and shared primitives for links, buttons, icons, loading scopes, skeletons, and class-name composition.

```mermaid
flowchart LR
    Host["Web Application Host"] --> Cart["CategoriesCart"]
    Host --> Card["CategoryCard"]
    Cart --> RealProps["RealCategoryCardProps"]
    Cart --> VendorIcon["VendorIcon"]
    Cart --> LinkShim["Next Link Embed Shim"]
    Card --> Button["Outline Icon Button"]
    Cart --> LoadingScope["Loading Scope"]
    Card --> LoadingScope
    LoadingScope --> CartSkeleton["CategoriesCart Skeleton"]
    LoadingScope --> CardSkeleton["CategoryCard Skeleton"]
    CartSkeleton --> UnifiedSkeleton["Unified Skeleton Primitives"]
    CardSkeleton --> UnifiedSkeleton
```

## Component Responsibilities

### CategoriesCart

`CategoriesCart` is the data-driven, navigable category tile. It accepts a category object and renders:

- A vendor icon strip using the supplied `vendors` collection.
- The category name and description.
- A summary line containing subcategory and product counts.
- A chevron affordance that visually signals navigation.
- A link to `/vendors?category={category.slug}`.

The component defaults `vendors` to an empty array, `vendorCount` and `subcategoryCount` to zero, and `isLoading` to `false`. A category without vendors preserves the icon strip's height but does not create stand-in icons in the loaded state.

The normal card uses a rounded, bordered surface with OpenFrame design tokens. Hovering the card changes the border to the accent color. The chevron container also receives an accent background on hover, and the chevron changes to the on-accent text color.

#### Loading Behavior

The component renders `CategoriesCartSkeleton` when either of these conditions is true:

1. The surrounding `useLoadingScope()` reports that the page is loading.
2. The caller explicitly passes `isLoading`.

The skeleton is intentionally built from the same layout constants as the loaded card. It renders vendor icon placeholders, a title bar, a counts bar, two description lines, and the arrow box. The default skeleton vendor count is `CATEGORIES_CART_SKELETON_VENDORS`, currently 14, unless the caller supplies `vendorLimit`.

The skeleton is a non-link container because no category destination exists until category data has been read.

### CategoryCard

`CategoryCard` is a compact, non-navigational category summary. Its public props are:

| Prop | Type | Purpose |
| --- | --- | --- |
| `name` | `string` | Category title. |
| `description` | `string` | Supporting category description. |
| `categoryCount` | `number` | Number displayed in the categories portion of the summary line. |
| `productCount` | `number` | Number displayed in the products portion of the summary line. |
| `icons` | `React.ReactNode[]` | Optional icon content rendered in fixed-size tiles. Defaults to an empty array. |

The component renders a bordered card with a centered icon row, title, counts, description, and an outline icon button. The action button is visual and accessible through an `aria-label` of `View {name}`; this component does not define navigation or an action callback.

When no icons are supplied, the icon row still retains its minimum height. This preserves consistent card dimensions across populated and unpopulated data sets.

#### Loading Behavior

`CategoryCard` uses the page loading scope as its single loading switch. When the scope is active, it renders `CategoryCardSkeleton` instead of the populated card.

The skeleton mirrors the production card's geometry: ten circular icon placeholders, a title bar, number placeholders embedded in the counts line, a description bar, and a placeholder for the action button. The embedded count placeholders preserve the surrounding copy instead of replacing the complete line with an unrelated block.

## Data And Rendering Flow

```mermaid
sequenceDiagram
    participant Host as "Web Application Host"
    participant Scope as "Loading Scope"
    participant Component as "Category Component"
    participant UI as "Rendered Card"

    Host->>Scope: Provide loading state
    Host->>Component: Provide category data and presentation props
    Component->>Scope: Read loading scope
    alt Loading is active
        Scope-->>Component: Loading state
        Component->>UI: Render dimensionally matched skeleton
    else Data is available
        Scope-->>Component: Ready state
        Component->>UI: Render category content
        alt Navigable category tile
            UI->>UI: Link to vendors filtered by category slug
        else Summary card
            UI->>UI: Render non-navigational view action
        end
    end
```

## Layout And Styling Contracts

The components define local layout constants so the populated and loading states share the same visual contract.

### CategoriesCart Layout

- The outer card is a responsive rounded border with compact padding on small screens and larger padding on medium screens.
- The vendor strip has a fixed height and clips overflow so long vendor lists do not change card height.
- Gradient fades at both ends blend the vendor strip into the card surface.
- The information area uses one-column grid stacks rather than nested column flexboxes.
- The footer places the description beside a fixed-size arrow box.
- Vendor icons use a shared medium size and muted grayscale styling.

The exported `CATEGORIES_CART_SKELETON_VENDORS` constant is part of the loading layout contract. Hosts that read a different number of vendors can pass `vendorLimit` so the placeholder count reflects the expected read.

### CategoryCard Layout

- The outer card uses a fixed rounded border and generous padding.
- The icon row is centered, keeps a minimum height, and uses fixed ten-by-ten tiles.
- The title and counts are left-aligned and use OpenFrame heading and secondary-text tokens.
- The description and action button share a horizontal row, with the description allowed to grow.
- The action button uses the shared outline icon-button size and accent tone.

## Accessibility And Interaction

- `CategoriesCart` uses a semantic link around the complete card, making the whole tile a navigation target.
- The arrow container supplies an accessible label identifying the category destination. The enclosing link remains the primary interaction target.
- `CategoryCard` uses an article container and a real button for its view affordance.
- Loading shells are marked as hidden from assistive technology where appropriate. `CategoriesCartSkeleton` uses `aria-hidden` because it contains no user-facing data.
- The components do not implement keyboard management, focus trapping, or data fetching. Those responsibilities remain with the hosting page and shared application infrastructure.

## Dependency Boundaries

The module depends on shared library primitives rather than application-specific state:

- `RealCategoryCardProps` supplies the data contract for `CategoriesCart`.
- `VendorIcon` renders vendor identity and its loading representation.
- The embedded Next link shim provides host-compatible navigation.
- `Button` provides the `CategoryCard` action control.
- `LoadingItems`, `useLoadingScope`, `TextLineSkeleton`, and `UnifiedSkeleton` provide consistent loading behavior.
- `cn` merges conditional class names.
- OpenFrame style tokens provide borders, surfaces, typography, spacing, and accent colors.

The application must provide the data and, for `CategoryCard`, any action behavior. Neither component owns a request lifecycle, cache, mutation, or analytics integration.

## Integration Guidance

Use `CategoriesCart` when a category tile should take the user to the vendor catalog filtered by a category slug. Supply the category object, vendor collection, and the counts that describe the category.

Use `CategoryCard` when a host needs a presentation-only summary with custom icon nodes. If the view button must navigate or perform an operation, the host must add or wrap the behavior because the component currently exposes no callback prop.

For loading pages, prefer the shared loading scope so sibling cards transition consistently. Use the explicit `isLoading` prop on `CategoriesCart` when only that card is waiting independently of the surrounding page scope.

## Runtime Context

This repository consumes the frontend component library at the pinned package edge documented by the repository ecosystem metadata:

- npm artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned source package: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The implementation source and component behavior described here come from the OpenFrame OSS Library revision linked in [Source Files](#source-files).