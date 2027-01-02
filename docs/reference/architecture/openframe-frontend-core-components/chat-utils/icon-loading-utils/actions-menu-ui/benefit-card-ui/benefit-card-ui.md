# Benefit Card Ui

The Benefit Card Ui module provides a reusable presentation layer for showing a titled benefit with an optional icon and a supporting description. It also provides a responsive grid or two-column layout that adds card dividers according to the configured column count and the number of children.

The implementation is supplied at runtime by the OpenFrame OSS Library frontend-core artifact consumed by OpenFrame OSS Frontend. The source of truth is [`benefit-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/benefit-card.tsx).

## Module Scope

Benefit Card Ui contains three public symbols:

- `BenefitCard`: renders one benefit item.
- `BenefitCardGrid`: provides the surrounding card surface, responsive layout, and per-card divider classes.
- `benefitCardBorderClass`: computes divider classes for one card at a specific index.

The module is presentational. It does not fetch data, manage application state, navigate, or submit forms. Callers provide the icon, title, description, children, and optional styling configuration.

## Architecture Overview

The module separates content rendering from collection layout:

```mermaid
flowchart TD
    Consumer["Feature or Page Consumer"] --> Card["BenefitCard"]
    Consumer --> Grid["BenefitCardGrid"]
    Grid --> Border["benefitCardBorderClass"]
    Grid --> Clone["Clone Child With Divider Class"]
    Card --> Utility["cn Class Name Utility"]
    Grid --> Utility
    Card --> Output["Benefit Card Markup"]
    Clone --> OutputGrid["Responsive Benefit Card Surface"]
```

`BenefitCard` owns the internal content structure and variant-specific typography. `BenefitCardGrid` owns the outer surface and layout. The pure `benefitCardBorderClass` helper keeps responsive divider rules out of the JSX rendering loop.

## Core Components

### Benefit Card

`BenefitCard` is a client-side React component with the following input contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `icon` | `React.ReactNode` | Not rendered | Optional content placed before the text column. |
| `title` | `string` | Required | Heading text rendered as an `h3`. |
| `description` | `string` | Required | Supporting text rendered as a paragraph. |
| `variant` | `'default' \| 'dark' \| 'auth-figma'` | `'default'` | Selects the spacing, background, typography, and text tones. |
| `className` | `string` | `''` | Additional classes applied to the card root. |

The component always starts with the shared layout classes `flex items-start justify-start relative`. Its content column uses `min-w-0 flex-1 flex-col`, which lets long text shrink within the available width. The title and description are separated by a small vertical gap.

The icon is conditional: when `icon` is absent, no placeholder is rendered. When present, it is wrapped in a simple `div` before the text column.

### Benefit Card Grid

`BenefitCardGrid` accepts:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Benefit card elements to render and decorate. |
| `className` | `string` | `''` | Additional classes applied to the grid root. |
| `columns` | `2 \| 3 \| 4` | `2` | Selects the responsive layout and divider algorithm. |

The root always includes:

- Hidden overflow to keep child borders inside the rounded surface.
- A rounded border using `border-ods-border`.
- The `bg-ods-card` background token.
- The `shadow-ods-card` card shadow token.

The layout changes with `columns`:

| `columns` value | Base layout | Medium content breakpoint | Large content breakpoint |
| --- | --- | --- | --- |
| `2` | Vertical flex column | Horizontal flex row | Inherits the medium layout |
| `3` | One-column grid | Two-column grid | Three-column grid |
| `4` | One-column grid | Two-column grid | Four-column grid |

The breakpoint names are expressed through the project-specific `content-md` and `content-lg` utility variants. The component does not calculate viewport width in JavaScript; CSS controls the final arrangement.

### Benefit Card Border Class

`benefitCardBorderClass(index, totalItems, columns)` is a pure helper that returns a class string for one child. It receives the child index, total child count, and selected column count. Its purpose is to retain visible separators between cards while removing outer or bottom borders where a row ends.

The helper uses `cn` to combine conditional classes. This means the returned value is a Tailwind-style class string rather than a style object, and the caller can apply it directly to a card's `className`.

## Variant Styling

The component centralizes variant-specific values in `variantStyles`. Each variant provides a `container`, `title`, and `description` class group.

### Default Variant

The default variant is designed for the standard card surface:

- Uses the `ods-bg` background token.
- Applies responsive padding.
- Uses body typography for the title and description.
- Uses primary text for the title and secondary text for the description.
- Adds the configured small spacing between icon and text.

### Dark Variant

The dark variant is transparent and uses a large shadow treatment:

- Removes container padding.
- Uses heading typography for the title.
- Uses tertiary text for the description.
- Preserves transparent background behavior so the surrounding surface controls the visual context.

Despite its name, the component does not hard-code a dark background. The variant selects transparent container styling and darker-context typography treatment; the parent surface or theme supplies the surrounding appearance.

### Auth Figma Variant

The `auth-figma` variant is tailored to the authentication-oriented design treatment:

- Uses transparent container styling.
- Applies the larger spacing token between icon and text.
- Applies the larger padding token.
- Uses `h3` and `h4` typography tokens for title and description.
- Uses primary and secondary text tones.

## Rendering Flow

The rendering sequence is deliberately small. `BenefitCardGrid` first normalizes children, then computes a border class for each child, and finally clones each child with the computed class.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Grid as BenefitCardGrid
    participant Helper as benefitCardBorderClass
    participant Card as BenefitCard
    participant Browser as Browser
    Consumer->>Grid: Provide children and columns
    Grid->>Grid: Convert children to an array
    loop For each child
        Grid->>Helper: Compute index, count, and columns
        Helper-->>Grid: Return divider classes
        Grid->>Card: Clone child with className
    end
    Grid-->>Browser: Render responsive card surface
    Card-->>Browser: Render icon, title, and description
```

A child is expected to be a React element that can accept a `className` prop. The implementation casts the child to that shape before cloning it. In normal usage, the children should therefore be `BenefitCard` elements rather than arbitrary text nodes or components that reject `className`.

## Divider Algorithms

### Two-Column Mode

Two-column mode uses a vertical flex layout on small screens and a horizontal flex layout from the medium content breakpoint onward. The helper returns:

- `border-b-0` for the final item.
- A bottom border for other items on the small layout.
- No bottom border and a right border from the medium breakpoint for non-final items.

This matches the layout transition: cards are stacked initially, then become a single horizontal row.

### Three-Column Mode

Three-column mode requires separate calculations because the layout is one column, two columns, and three columns at different breakpoints. The helper therefore calculates row membership independently for medium and large layouts:

- `isLastInMdRow` identifies the final card in a two-column medium row.
- `isInLastMdRow` identifies cards in the final medium row, including an incomplete row.
- `isLastInLgRow` identifies the final card in a three-column large row.
- `isInLastLgRow` identifies cards in the final large row, including an incomplete row.

The resulting classes remove bottom borders at the ends of rows and add right borders only where another card follows in the same row. The final item is also protected from an unnecessary trailing bottom divider.

### Four-Column Mode

Four-column mode calculates row boundaries for the large four-column layout while retaining the intermediate two-column behavior through responsive classes. The helper uses:

- A right border for cards that are not last in a four-card row at the large breakpoint.
- Bottom borders between rows.
- A last-row check based on the final four items.
- A special condition for the first two cards to avoid an unnecessary large-layout bottom divider during the responsive transition.

The calculations are index-based, so they also handle incomplete final rows without requiring callers to pad the children array.

## Data And Styling Flow

Benefit Card Ui does not transform domain data. The caller turns domain data into component props, while the module transforms layout inputs into CSS classes.

```mermaid
flowchart LR
    Data["Caller-Owned Benefit Data"] --> Props["title, description, icon, variant"]
    Props --> Card["BenefitCard"]
    Card --> CardClasses["Variant And Layout Classes"]
    Children["BenefitCard Children"] --> Grid["BenefitCardGrid"]
    Columns["columns: 2, 3, or 4"] --> Grid
    Grid --> BorderInput["Child Index And Total Count"]
    BorderInput --> Border["benefitCardBorderClass"]
    Border --> DividerClasses["Responsive Border Classes"]
    CardClasses --> Render["Rendered UI"]
    DividerClasses --> Render
```

The module relies on the shared `cn` utility for class composition and on design-system tokens such as `ods-border`, `ods-card`, `ods-bg`, and text and spacing variables. Those tokens are consumed as class names; Benefit Card Ui does not define or persist them.

## Usage Pattern

A typical composition places several `BenefitCard` elements inside one `BenefitCardGrid`:

```tsx
<BenefitCardGrid columns={3}>
  <BenefitCard
    icon={icon}
    title="Fast setup"
    description="Start using the workspace with a guided setup flow."
  />
  <BenefitCard
    title="Shared visibility"
    description="Keep benefit details visible to the whole team."
    variant="dark"
  />
  <BenefitCard
    title="Responsive layout"
    description="Present the same content across compact and wide surfaces."
  />
</BenefitCardGrid>
```

The example demonstrates composition only. The module does not prescribe where `icon` comes from, how benefit text is localized, or how the surrounding page is structured.

## Integration Boundaries

### Upstream Library

The implementation belongs to `@flamingo-stack/openframe-frontend-core`, an upstream OpenFrame OSS Library artifact consumed by OpenFrame OSS Frontend. The frontend application uses the library component at runtime rather than defining the component locally.

### Internal Utility

Both public React components use the library's `cn` utility to combine base, variant, responsive, and caller-provided classes. The utility is an implementation dependency, not a data dependency.

### Design Tokens

Visual behavior depends on the design-system utility classes and CSS custom properties referenced by the component. A host application must load the compatible frontend-core styles for spacing variables, typography tokens, color tokens, breakpoint variants, and shadow tokens to render the intended design.

## Accessibility Considerations

- The title is rendered as an `h3`, providing a semantic heading for each card.
- The description is rendered as a paragraph.
- The icon is treated as caller-provided content. If it conveys meaning, callers should supply an accessible label or otherwise ensure that the title and description communicate the same information.
- The component does not add interactive behavior, keyboard handlers, or focus states because a benefit card is informational by design.

## Responsive And Edge-Case Behavior

- An empty grid renders the outer card surface with no children. The helper is not called because there are no children to map.
- A one-item grid receives the final-item border treatment and does not need a trailing divider.
- Three- and four-column layouts support incomplete final rows through index and total-count calculations.
- `React.Children.toArray` normalizes the children before indexing, which gives the border algorithm a stable sequence for the current render.
- `className` supplied by `BenefitCardGrid` replaces the child's existing `className` during cloning. Consumers should place additional card styling on the grid or ensure that the child does not rely on a pre-existing class name that must be preserved.

## Maintenance Guidance

When changing this module:

1. Keep the three variants centralized in `variantStyles` so spacing and typography remain easy to compare.
2. Update the grid class and `benefitCardBorderClass` together when changing a breakpoint or column count.
3. Test incomplete final rows for three- and four-column configurations.
4. Test the same child count at small, medium, and large content breakpoints because row membership changes across layouts.
5. Preserve the semantic `h3` and paragraph structure unless the component's role changes.
6. Keep the helper pure so divider behavior can be reasoned about independently from React rendering.

## Source Reference

- [Benefit Card Ui implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/benefit-card.tsx)
