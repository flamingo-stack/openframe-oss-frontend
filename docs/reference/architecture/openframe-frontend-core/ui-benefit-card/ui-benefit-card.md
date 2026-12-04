# Ui Benefit Card

The Ui Benefit Card module provides a small, reusable presentation layer for highlighting a benefit with an optional icon, title, and description. It also provides a responsive container for arranging multiple benefit cards with consistent spacing, borders, and breakpoint-aware divider behavior.

The module is implemented in the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` package. The source implementation is available in [the Benefit Card source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/benefit-card.tsx).

## Purpose And Scope

Ui Benefit Card has two responsibilities:

- Render one benefit as a title-and-description block with an optional leading icon.
- Render a collection of benefit cards in a two-, three-, or four-column responsive arrangement while applying the correct internal dividers.

The module is presentational. It does not fetch data, own application state, navigate, submit forms, or communicate with a backend. Callers provide the content and choose the visual variant and grid layout.

## Architecture Overview

The module has one visual leaf component, one collection component, and one pure styling helper.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> Grid["BenefitCardGrid"]
    Caller --> Card["BenefitCard"]
    Grid --> Border["benefitCardBorderClass"]
    Grid --> Card
    Card --> Merge["cn Class Merger"]
    Grid --> Merge
    Merge --> Render["Responsive Card Markup"]
```

### Component Responsibilities

| Component | Responsibility | State | Output |
| --- | --- | --- | --- |
| `BenefitCard` | Displays an optional icon, title, and description | None | A single semantic card-like content block |
| `BenefitCardGrid` | Arranges children and injects divider classes | None | A responsive bordered collection container |
| `benefitCardBorderClass` | Computes divider classes for a child position | None | A deterministic class-name string |

## `BenefitCard` Component

`BenefitCard` is a client-compatible React function component. It uses a shared `cn` utility to merge base, variant, and caller-provided classes.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `icon` | `React.ReactNode` | Not rendered | Optional content placed before the text block |
| `title` | `string` | Required | Short heading rendered as an `h3` element |
| `description` | `string` | Required | Supporting text rendered as a paragraph |
| `variant` | `'default' \| 'dark' \| 'auth-figma'` | `'default'` | Selects spacing, surface, typography, and shadow styles |
| `className` | `string` | `''` | Additional classes, including grid divider classes injected by `BenefitCardGrid` |

### Render Structure

The component uses a horizontal flex container. When an icon is present, it is rendered before a flexible text column. The text column uses `min-w-0`, allowing long content to shrink inside a grid cell instead of forcing the surrounding layout wider.

```text
BenefitCard
├── Optional icon wrapper
└── Text column
    ├── Title heading
    └── Description paragraph
```

The title and description are always rendered. The icon wrapper is omitted when `icon` is falsy.

### Visual Variants

#### Default Variant

The default variant is intended for standard benefit panels. It uses the OpenFrame Design System background, responsive padding, primary title text, and secondary description text.

- Uses a card background surface.
- Adds compact spacing on smaller content widths and larger padding at the medium breakpoint.
- Uses body typography for both title and description.

#### Dark Variant

The dark variant is intended for presentation surfaces where the surrounding area supplies the visual context.

- Uses a transparent container with no internal padding.
- Adds a large shadow treatment.
- Uses heading typography for the title.
- Uses tertiary text for the description.

#### Auth Figma Variant

The `auth-figma` variant is intended for authentication-oriented layouts that follow the Figma-derived spacing and typography scale.

- Uses a transparent container.
- Uses larger spacing between the icon and text.
- Applies larger internal padding.
- Uses the authentication display text scale for title and description.

## `BenefitCardGrid` Component

`BenefitCardGrid` accepts React children and places them inside a bordered, rounded container. The component converts its children with `React.Children.toArray`, then clones each child to add the divider classes computed by `benefitCardBorderClass`.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | The cards to render in order |
| `className` | `string` | `''` | Additional classes for the outer collection container |
| `columns` | `2 \| 3 \| 4` | `2` | Selects the responsive layout and divider algorithm |

The grid container always includes these structural characteristics:

- Clipped overflow to keep child borders inside rounded corners.
- Rounded corners.
- An OpenFrame Design System border and card background.
- Card shadow styling.
- A responsive layout selected by `columns`.

### Responsive Layouts

| `columns` value | Small content width | Medium content width | Large content width |
| --- | --- | --- | --- |
| `2` | One-column vertical flex layout | Two-column horizontal flex layout | Two-column horizontal flex layout |
| `3` | One-column grid | Two-column grid | Three-column grid |
| `4` | One-column grid | Two-column grid | Four-column grid |

The component uses content breakpoints rather than viewport-specific behavior in its own logic. This allows the layout to respond to the available content region, which is useful inside the application shell.

## Divider Calculation

`benefitCardBorderClass` is a pure function with the following inputs:

- `index`: Zero-based child position.
- `totalItems`: Number of rendered children.
- `columns`: Requested grid mode.

It returns utility classes that determine whether a card has a bottom or right divider at each relevant breakpoint.

```mermaid
flowchart TD
    Start["Receive Index, Item Count, And Columns"] --> Mode{"Columns Mode"}
    Mode -->|"2"| Two["Use Vertical Dividers On Small Widths And Right Dividers At Medium Widths"]
    Mode -->|"3"| Three["Calculate Medium Two-Column Rows And Large Three-Column Rows"]
    Mode -->|"4"| Four["Calculate Four-Column Rows And Breakpoint Dividers"]
    Two --> Result["Return Class String"]
    Three --> Result
    Four --> Result
```

### Two-Column Mode

Two-column mode uses a flex layout. The function therefore needs only a simple positional rule:

- Every card except the final card receives a bottom border at small widths.
- At the medium breakpoint, the bottom border is removed and a right border is used instead.
- The final card has no divider.

This rule matches the actual layout because the cards become one horizontal row at the medium breakpoint.

### Three-Column Mode

Three-column mode requires separate row calculations because the same children are displayed as:

- One column at small widths.
- Two columns at medium widths.
- Three columns at large widths.

The function independently determines whether a card is in the final row, at the end of a row, or between rows for each breakpoint. It then combines those conditions to avoid trailing borders and preserve dividers between adjacent cards.

This prevents errors such as applying a right divider to the wrong medium-width card or removing the divider between medium-width rows.

### Four-Column Mode

Four-column mode applies four-column row math for the large breakpoint and two-column row math for the medium breakpoint. The function suppresses borders on cards in the final row and removes large-width bottom borders where the four-column layout has completed its rows.

## Rendering And Data Flow

The module has no asynchronous data flow. Its data flow is a synchronous transformation from caller-provided React nodes to styled markup.

```mermaid
sequenceDiagram
    participant Caller as Feature Or Page
    participant Grid as BenefitCardGrid
    participant Helper as Border Helper
    participant Card as BenefitCard
    Caller->>Grid: Provide children and columns
    Grid->>Grid: Normalize children to an array
    loop For each child
        Grid->>Helper: Calculate classes for index
        Helper-->>Grid: Return divider classes
        Grid->>Grid: Clone child with merged className
    end
    Grid-->>Caller: Render responsive collection
    Card->>Card: Resolve selected variant styles
    Card-->>Caller: Render icon, title, and description
```

## Interaction Between The Components

`BenefitCardGrid` does not require children to be created by `BenefitCard`; it only assumes that each child can accept a `className` prop because it clones each child and supplies one. In normal usage, the children should therefore be `BenefitCard` elements or compatible React elements that forward or apply `className`.

The interaction follows this sequence:

1. The caller creates one or more `BenefitCard` elements.
2. The caller wraps them in `BenefitCardGrid` and selects `columns` when the default two-column mode is not appropriate.
3. The grid normalizes the children so fragments and supported React child forms are handled consistently.
4. For each child, the grid computes breakpoint-specific border classes.
5. The grid clones the child and replaces its `className` with the computed divider classes.
6. `BenefitCard` merges the injected classes with its own base and variant styles.
7. The browser lays out the resulting collection according to the selected responsive classes.

## Usage Pattern

A typical composition uses the grid for collection-level layout and the card for item-level content.

```tsx
import { BenefitCard, BenefitCardGrid } from '@flamingo-stack/openframe-frontend-core';

export function BenefitsPanel() {
  return (
    <BenefitCardGrid columns={3}>
      <BenefitCard
        title="Centralized visibility"
        description="Keep service information available in one operational workspace."
      />
      <BenefitCard
        title="Faster response"
        description="Give technicians the context they need to act quickly."
      />
      <BenefitCard
        title="Flexible workflows"
        description="Adapt the presentation to the surrounding product experience."
      />
    </BenefitCardGrid>
  );
}
```

The import path is illustrative of the published library API. Confirm the consuming application’s package export configuration before adding a new import.

## Styling And Design-System Integration

The components use utility classes and OpenFrame Design System tokens rather than hard-coded component-specific colors. Important styling concepts include:

- `bg-ods-bg` and `bg-ods-card` for surfaces.
- `text-ods-text-primary`, `text-ods-text-secondary`, and `text-ods-text-tertiary` for text hierarchy.
- `border-ods-border` for collection and divider borders.
- `shadow-ods-card` for the grid container and a dedicated shadow treatment for the dark variant.
- `var(--spacing-system-xsf)`, `var(--spacing-system-mf)`, and `var(--spacing-system-lf)` for spacing.
- `content-md:` and `content-lg:` variants for content-region breakpoints.

The `cn` utility is used to compose classes. This is especially important for grid integration because the card receives divider classes through its `className` prop.

## Accessibility Considerations

The module provides semantic heading and paragraph elements, which gives each card a basic document structure. Callers remain responsible for:

- Supplying meaningful, concise title and description text.
- Providing accessible content when an icon conveys information rather than decoration.
- Avoiding duplicate heading levels when cards are embedded in a larger page hierarchy.
- Ensuring interactive controls are not placed inside a card unless the surrounding design and keyboard behavior support that interaction.

The module itself does not add ARIA attributes, keyboard handlers, focus management, or interactive behavior.

## Testing Considerations

The highest-risk behavior is the pure divider calculation, not the static title-and-description markup. Tests should cover:

- Two-column layouts with one item, an even number of items, and an odd number of items.
- Three-column layouts where the final row is complete and where it is partial.
- Three-column layouts at medium and large breakpoints, especially the transition from two to three columns.
- Four-column layouts with one or more complete rows and a partial final row.
- Empty children and children containing non-element nodes, according to the consuming application’s supported usage.
- Preservation of card content when the grid clones children.
- Variant selection and caller-provided classes on `BenefitCard`.

Because `benefitCardBorderClass` is pure, its expected output can be tested without rendering React components or a browser layout.

## Runtime Dependencies And Ownership

Ui Benefit Card is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The application consumes that artifact at the pinned preview version recorded for this repository:

```text
https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977
```

The module depends on React for rendering and on the library’s shared `cn` class-composition utility. It does not directly depend on application APIs, GraphQL, NATS, stores, or route configuration.

## Maintenance Guidance

When changing this module:

1. Keep variant-specific values together in the variant style map so spacing and typography remain auditable.
2. Preserve the distinction between content breakpoints and viewport assumptions.
3. Update divider logic and tests together whenever a grid breakpoint changes.
4. Keep `benefitCardBorderClass` deterministic and free of rendering or browser APIs.
5. Verify that cloned children continue to accept `className`.
6. Prefer Design System tokens and existing utility classes over new hard-coded visual values.
