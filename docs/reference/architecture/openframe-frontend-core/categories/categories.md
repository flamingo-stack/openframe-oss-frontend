# Categories

The Categories module provides a reusable category card for the OpenFrame vendor catalog. It presents a category's identity, vendor imagery, product and subcategory counts, description, and navigation affordance in a responsive card. While data is loading, it renders a size-matched skeleton instead of a link.

The module is implemented in the upstream `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's `apps/web` application. Its primary exported component is `CategoriesCart`.

## Purpose And Scope

Categories is a presentation and navigation component rather than a data-fetching module. The host supplies the category and its related counts and vendors through props. The component then:

- Displays the category name and description.
- Shows the supplied vendor icons in a horizontally clipped strip.
- Reports the number of subcategories and products.
- Links the completed card to the vendor listing for the selected category.
- Coordinates with the shared loading scope so parent-level loading can produce the same skeleton as an explicitly loading card.
- Preserves the card's layout during loading to reduce visual movement.

The component does not fetch categories or vendors, mutate catalog data, or manage navigation state itself.

## Module Architecture

```mermaid
flowchart LR
    Host["Category Page Or Parent"] --> Cart["CategoriesCart"]
    Cart --> Loading["Loading Scope"]
    Cart --> Vendor["VendorIcon"]
    Cart --> Link["Next Link Shim"]
    Cart --> Types["Category Card Props"]
    Loading --> Skeleton["CategoriesCart Skeleton"]
    Skeleton --> Vendor
    Skeleton --> Text["Text Line Skeleton"]
    Skeleton --> Items["Loading Items"]
    Cart --> Sizes["Component Size Tokens"]
```

The component is assembled from shared upstream primitives:

| Concern | Component Or Utility | Role |
|---|---|---|
| Category card | `CategoriesCart` | Chooses the loaded or loading presentation and composes the card. |
| Navigation | `Link` from the Next navigation shim | Creates the category-specific vendor-list destination. |
| Vendor imagery | `VendorIcon` | Renders each vendor icon, or a loading icon in the skeleton. |
| Loading coordination | `useLoadingScope` | Allows an enclosing loading scope to force the skeleton. |
| Loading repetition | `LoadingItems` | Produces the configured number of skeleton vendor slots. |
| Text placeholders | `TextLineSkeleton` | Represents the title, counts, and description while data is unavailable. |
| Styling composition | `cn` | Combines fixed layout classes with caller-provided classes and state classes. |
| Sizing | `ICON_SIZE` | Supplies the arrow icon size token. |
| Data contract | `RealCategoryCardProps` | Defines the category-card input shape used by the component. |

## Component Contract

### CategoriesCart

`CategoriesCart` is the public component exported by the module. Its props are read from `RealCategoryCardProps` and include the following values used by the implementation:

| Prop | Observed Behavior |
|---|---|
| `category` | Supplies `slug`, `name`, and `description`. The slug is used in the destination URL; the name and description are rendered in the card. |
| `vendors` | Supplies vendor records for the icon strip. It defaults to an empty array. Each vendor must provide the identity expected by `VendorIcon`, including the `id` used as the React key. |
| `vendorCount` | Appears in the products count line. It defaults to `0`. |
| `subcategoryCount` | Appears in the subcategories count line. It defaults to `0`. |
| `isLoading` | When true, renders the skeleton rather than the linked card. It defaults to false. |
| `vendorLimit` | Controls the number of vendor placeholders in the skeleton. If omitted, the skeleton uses its default count. |
| `className` | Adds caller-supplied classes to the card shell. It defaults to an empty string. |

The implementation uses fallback expressions for the count values, so missing or falsy counts are presented as `0`.

### Navigation Contract

A loaded card is rendered as a link whose destination is built as follows:

```text
/vendors?category={category.slug}
```

The component does not encode additional query parameters or perform navigation callbacks. The host application is responsible for serving the destination and interpreting the category query parameter.

### Public Loading Constant

`CATEGORIES_CART_SKELETON_VENDORS` is exported as a public layout constant with a value of `14`. It represents the typical number of vendor icons shown by the host when no explicit `vendorLimit` is provided. Consumers can use the constant when they need to align surrounding loading UI with the component's default.

## Render States

The component has two top-level render states:

1. **Loading state** — selected when `useLoadingScope()` is active or `isLoading` is true.
2. **Loaded state** — selected otherwise.

```mermaid
flowchart TD
    Start["Render CategoriesCart"] --> Scope["Loading scope active?"]
    Scope -->|"Yes"| Skeleton["Render CategoriesCart Skeleton"]
    Scope -->|"No"| Explicit["isLoading true?"]
    Explicit -->|"Yes"| Skeleton
    Explicit -->|"No"| Loaded["Render linked category card"]
    Skeleton --> Placeholders["Render vendor and text placeholders"]
    Loaded --> Icons["Render supplied vendor icons"]
    Loaded --> Counts["Render category counts and description"]
    Loaded --> Destination["Link to category vendor listing"]
```

### Loaded State

The loaded state contains three visual layers:

1. **Vendor icon strip** — The supplied vendors are mapped to `VendorIcon` instances. The strip retains a fixed height, clips overflow, and applies fades at both ends so a long vendor list does not expand the card horizontally.
2. **Category information** — The category name appears as the heading. The secondary line displays subcategory and product counts. The description occupies the flexible portion of the footer row.
3. **Navigation affordance** — A right-chevron box sits at the end of the footer row. Hovering the card changes the border, accentuates the category heading, fills the arrow box with the accent color, and changes the arrow to the on-accent text color.

A category with no vendors intentionally leaves the icon strip empty while preserving its height. This keeps cards aligned without displaying fabricated vendor placeholders in the loaded state.

### Loading State

The skeleton preserves the loaded card's outer shell, spacing, icon-strip height, footer alignment, and arrow-box dimensions. It renders:

- Vendor icon placeholders through `LoadingItems`.
- A title placeholder sized like an H3 line.
- A counts placeholder sized like an H6 line.
- Two description lines sized like an H4 block.
- A non-interactive arrow box.

The skeleton is a `div`, not a link, because no category destination exists yet. It is marked `aria-hidden` so placeholder content is not announced as real catalog data.

If `vendorLimit` is supplied, it controls the number of loading vendor items. Otherwise, `CATEGORIES_CART_SKELETON_VENDORS` supplies 14 placeholders.

## Layout And Responsive Behavior

The card shell uses a rounded border, card surface, and responsive padding. Its internal stacks use a single-column grid for information content, avoiding an unnecessary nested column flexbox.

| Area | Small Viewports | Medium Viewports And Larger |
|---|---|---|
| Card padding | Compact padding | Larger padding with a larger bottom inset |
| Vendor strip | 2-unit gaps and 8-unit height | 3-unit gaps and 10-unit height |
| Main vertical spacing | 4-unit gaps | 6-unit gaps |
| Footer alignment | Items align toward the top | Items align toward the bottom |
| Arrow box | 10-by-10 dimensions | 12-by-12 dimensions |
| Strip fades | Narrow fades | Wider fades |

The vendor strip is intentionally non-wrapping. Its overflow is hidden, and the end fades visually communicate that the strip may contain more icons than fit in the available width.

## Data Flow

```mermaid
sequenceDiagram
    participant Parent as Host component
    participant Card as CategoriesCart
    participant Scope as Loading scope
    participant Vendor as VendorIcon
    participant Browser as Browser
    Parent->>Card: Supply category, vendors, counts, and state
    Card->>Scope: Read loading scope status
    alt Loading is active
        Card->>Card: Select skeleton presentation
        Card->>Vendor: Render loading vendor placeholders
    else Data is ready
        Card->>Vendor: Render supplied vendor records
        Card->>Browser: Expose /vendors?category=slug link
    end
```

The component is deliberately prop-driven. A parent owns data acquisition and decides when `isLoading` should change; `CategoriesCart` only translates that state into a stable visual representation.

## Interaction And Accessibility

- The entire loaded card is the navigation target because the card shell is rendered by the link component.
- The category heading and description remain readable text rather than being embedded in imagery.
- The arrow container includes an `aria-label` describing the category action: `View {category.name} category`.
- The loading card is hidden from assistive technology with `aria-hidden` because it is decorative placeholder content.
- The component does not add a click handler, keyboard handler, or custom focus management; those behaviors remain the responsibility of the shared link primitive and host runtime.
- Vendor icons receive stable React keys from `vendor.id`, preventing avoidable remounts when the supplied vendor order is stable.

## Styling And Visual States

The implementation centralizes layout classes in constants shared by the loaded card and its skeleton. This is important because the skeleton must occupy the same geometry as the loaded card.

Key visual states include:

- **Default** — bordered card on the OpenFrame card surface.
- **Hover** — accent border, accent heading, accent arrow box, and on-accent arrow.
- **Vendor presentation** — medium-sized icons with reduced opacity and grayscale treatment.
- **Loading** — vendor icon boxes and text-line placeholders with no navigation affordance.
- **Empty vendor list** — reserved icon-strip space with no stand-in vendor imagery.

The component uses OpenFrame design tokens such as `ods-border`, `ods-card`, `ods-accent`, `ods-text-primary`, `ods-text-secondary`, and `ods-text-on-accent` rather than hard-coded colors.

## Operational Considerations

### Host Responsibilities

The consuming page should:

- Fetch or otherwise assemble the category, vendor, and count data.
- Set `isLoading` while the category data is unavailable.
- Pass a meaningful `vendorLimit` when the host's vendor query uses a limit different from the default visual assumption.
- Ensure the category slug is suitable for use in the generated query string.
- Provide a stable vendor collection and vendor identities compatible with `VendorIcon`.

### Loading Scope Precedence

The loading scope takes precedence over the local `isLoading` prop because the component checks `useLoadingScope()` first in the same conditional expression. Therefore, an active parent loading scope always produces the skeleton, even when `isLoading` is false.

### Count Semantics

The labels are fixed as `Subcategories` and `Products`. The component displays the supplied numeric values as-is and does not pluralize, format, or independently calculate them. Count calculation belongs upstream.

## Source And Ownership

The implementation comes from the upstream OpenFrame frontend library:

- [Categories Cart source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/categories-cart.tsx)

This repository consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for the frontend application. Changes to the component's implementation or its shared types should therefore be coordinated with the upstream library and validated in the consuming web application.

## Summary

Categories is a focused, prop-driven catalog card. `CategoriesCart` combines category metadata, vendor icons, counts, and a generated vendor-list link, while its companion skeleton preserves the same layout during loading. Shared loading, icon, navigation, sizing, and styling primitives keep the module consistent with the rest of OpenFrame and allow it to be embedded in category grids without duplicating presentation logic.
