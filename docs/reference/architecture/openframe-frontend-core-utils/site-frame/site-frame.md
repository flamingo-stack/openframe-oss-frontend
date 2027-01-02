# Site Frame

The Site Frame module defines the shared layout geometry for OpenFrame pages. It exports Tailwind class strings that keep headers, content, footers, full-width panels, and navigation bars aligned to a common centered content column.

The module is provided by the `@flamingo-stack/openframe-frontend-core` library and is consumed by the web application in this repository. Its source is [`site-frame.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/site-frame.ts).

## Module Role

Site Frame is a layout-primitive module rather than a rendered component. It contains no React components, browser effects, event handlers, or runtime state. Instead, it centralizes the class strings and CSS-variable expressions required to apply the site's horizontal geometry consistently.

The module has two especially important responsibilities:

- Define the centered page column and its responsive side padding.
- Define inset and bleed patterns for bars and panels that span the viewport while their contents remain aligned with the page column.

The module tree lists two core components for Site Frame: `SITE_BAR_INSET_AFTER_CELL_CLASS` and `SITE_BAR_INSET_BEFORE_CELLS_CLASS`. The source file also contains the related page-width, frame, bleed, and bar-inset constants described below because those constants form one cohesive layout contract.

## Architecture Overview

Site Frame sits at the boundary between shared frontend utilities and host application layout. The host supplies CSS variables such as `--site-content-width`, while Site Frame translates those variables into reusable Tailwind classes.

```mermaid
flowchart LR
    HostApp["Web Application"] --> Layout["Page and Bar Layouts"]
    Layout --> SiteFrame["Site Frame Utility"]
    SiteFrame --> Classes["Tailwind Class Strings"]
    Classes --> CSSVars["Layout CSS Variables"]
    CSSVars --> Browser["Rendered Horizontal Geometry"]
    Library["OpenFrame Frontend Core Library"] --> SiteFrame
```

The utility deliberately exports strings from a utility path instead of a component barrel. This keeps the module usable by server-rendered code and avoids coupling layout constants to browser-only component exports.

## Layout Contract

### Shared Content Width

The main content width is controlled by the `--site-content-width` CSS variable. The source documentation describes a default width of 1440 pixels. Site Frame does not hard-code that value in its class strings; it references the variable so the host stylesheet remains the authority for the width.

The page column is centered with `mx-auto` and spans the available width up to its configured maximum. At medium breakpoints and above, the standard frame reserves 80 pixels on each side. Smaller viewports use 24-pixel horizontal padding.

```mermaid
flowchart TD
    Viewport["Browser Viewport"] --> Frame["Centered Site Frame"]
    Frame --> SmallPadding["Small Viewport: 24px Sides"]
    Frame --> LargePadding["Medium and Larger: 80px Sides"]
    Frame --> ContentColumn["Content Column: site-content-width"]
```

### Host-Controlled Page Shell

The `PAGE_SHELL_WIDTH_CLASS` constant differs from the standard frame. It includes the host's page-shell padding variable, `--page-shell-px-md`, instead of assuming that the utility owns the side padding. This supports layouts where a `PageShell` determines the horizontal inset externally.

A host-embedded page using `shell={false}` does not take a Site Frame. In that mode, the host layout determines the available width.

## Exported Layout Constants

### Content And Frame Classes

| Constant | Purpose |
| --- | --- |
| `SITE_CONTENT_WIDTH_CLASS` | Applies only the configured content-column maximum width. Use this when side padding is owned by an outer box. |
| `SITE_FRAME_WIDTH_CLASS` | Applies a maximum width equal to the content width plus 10 rem, accounting for 80-pixel sides. |
| `SITE_FRAME_CLASS` | Centers the frame, makes it full width, applies the frame maximum width, and adds 24-pixel padding that becomes 80 pixels at the medium breakpoint. |
| `PAGE_SHELL_WIDTH_CLASS` | Applies the content width plus twice the host-controlled page-shell padding. |

`SITE_FRAME_CLASS` is the usual choice for a complete page frame. `SITE_CONTENT_WIDTH_CLASS` is more appropriate when the caller needs the column itself but already handles horizontal padding elsewhere.

### Bleed And Inset Classes

These classes support a full-width block whose visual panels reach the viewport edges while its text remains aligned to the content column.

| Constant | Purpose |
| --- | --- |
| `SITE_BLEED_CLASS` | Enables inline-size container queries on the block that owns the bleed behavior. |
| `SITE_INSET_START_CLASS` | Adds a large-screen start inset based on the larger of 5 rem and the calculated space outside the content width. |
| `SITE_INSET_END_CLASS` | Adds the corresponding large-screen end inset. |

The start and end classes are intentionally responsive. Below the large breakpoint, the panel keeps its own padding rather than calculating a viewport-relative inset.

### Bar Inset Classes

Bars such as the site header and its open menu can span the full viewport. Their content still needs to line up with the shared page column.

| Constant | Purpose |
| --- | --- |
| `SITE_BAR_INSET_CLASS` | Applies the calculated horizontal inset on both sides of a full-width bar. |
| `SITE_BAR_INSET_START_CLASS` | Applies the bar inset only at the start edge on large screens. |
| `SITE_BAR_INSET_END_CLASS` | Applies the bar inset only at the end edge on large screens. |
| `SITE_BAR_INSET_AFTER_CELL_CLASS` | Applies a start inset after a fixed-width edge cell, such as a sidebar button or alert cell. |
| `SITE_BAR_INSET_BEFORE_CELLS_CLASS` | Applies an end inset before trailing side cells when a following `data-side-cells` element is non-empty. |

The cell-aware variants account for `--top-nav-cell` so a fixed navigation cell is not counted twice. They also preserve a minimum gap using `--spacing-system-lf`.

## Core Component Behavior

### Site Bar Inset After Cell

`SITE_BAR_INSET_AFTER_CELL_CLASS` is a large-screen start-padding expression:

- It applies only from the large breakpoint.
- It uses the larger of the standard spacing-system value and the remaining space after subtracting the content-column half-gap and the top-navigation cell width.
- It is intended for a bar region that follows a fixed-width cell at the edge of the viewport.

This allows the flexible portion of a header to align with the content column without forcing the edge cell into the page's regular inset calculation.

### Site Bar Inset Before Cells

`SITE_BAR_INSET_BEFORE_CELLS_CLASS` is a conditional large-screen end-padding expression:

- It applies only when the current element has a following sibling with `data-side-cells` whose content is not empty.
- It uses the same minimum spacing and top-navigation-cell adjustment as the after-cell variant.
- It is intended for the last flexible group before trailing side cells.

The selector uses `:has` to make the class respond to the structure of the bar without requiring a separate state flag in the component tree.

```mermaid
flowchart TD
    Bar["Full-Width Navigation Bar"] --> StartCell["Leading Fixed Cell"]
    StartCell --> FlexibleStart["After-Cell Start Inset"]
    FlexibleStart --> MainGroup["Flexible Navigation Group"]
    MainGroup --> ConditionalEnd["Before-Cells End Inset"]
    ConditionalEnd --> SideCells["Trailing Side Cells"]
```

## Data And Calculation Flow

Site Frame calculations are entirely CSS-driven. JavaScript selects a class string, and the browser evaluates the CSS variable and viewport expressions.

```mermaid
sequenceDiagram
    participant Host as Host Layout
    participant Utility as Site Frame Utility
    participant Tailwind as Tailwind CSS
    participant Browser as Browser Layout Engine
    Host->>Utility: Import a layout class constant
    Utility-->>Host: Return a complete class string
    Host->>Tailwind: Render the class string in markup
    Tailwind-->>Browser: Provide generated utility rules
    Browser->>Browser: Read layout variables and viewport size
    Browser-->>Host: Render aligned content and panels
```

This design has several consequences:

- Changing the content width is a CSS configuration concern, not a JavaScript change.
- Responsive behavior is evaluated at layout time by the browser.
- Consumers do not need to duplicate `calc`, `max`, breakpoint, or sibling-selector expressions.
- The exported values remain safe to use in server-rendered markup because they are plain strings.

## Usage Guidance

### Use A Complete Page Frame

Use `SITE_FRAME_CLASS` when the element owns both the centered maximum width and the page's horizontal padding.

```typescript
import { SITE_FRAME_CLASS } from '@flamingo-stack/openframe-frontend-core/utils/site-frame';

const pageClassName = SITE_FRAME_CLASS;
```

### Use Only The Content Column

Use `SITE_CONTENT_WIDTH_CLASS` when an outer layout already supplies side padding or when the column must be composed with another spacing rule.

```typescript
import { SITE_CONTENT_WIDTH_CLASS } from '@flamingo-stack/openframe-frontend-core/utils/site-frame';

const columnClassName = `mx-auto w-full ${SITE_CONTENT_WIDTH_CLASS}`;
```

### Build A Full-Width Bleeding Panel

Apply `SITE_BLEED_CLASS` to the block that establishes the inline-size container, then apply the start and end inset classes to the corresponding panel edges.

```typescript
import {
  SITE_BLEED_CLASS,
  SITE_INSET_END_CLASS,
  SITE_INSET_START_CLASS,
} from '@flamingo-stack/openframe-frontend-core/utils/site-frame';

const blockClassName = SITE_BLEED_CLASS;
const startPanelClassName = SITE_INSET_START_CLASS;
const endPanelClassName = SITE_INSET_END_CLASS;
```

### Align A Full-Width Bar

Use the general bar inset for a bar without special edge cells. Use the after-cell and before-cells variants when fixed navigation cells occupy the edges.

```typescript
import {
  SITE_BAR_INSET_CLASS,
  SITE_BAR_INSET_AFTER_CELL_CLASS,
  SITE_BAR_INSET_BEFORE_CELLS_CLASS,
} from '@flamingo-stack/openframe-frontend-core/utils/site-frame';

const barClassName = SITE_BAR_INSET_CLASS;
const contentAfterCellClassName = SITE_BAR_INSET_AFTER_CELL_CLASS;
const contentBeforeCellsClassName = SITE_BAR_INSET_BEFORE_CELLS_CLASS;
```

## Responsive Behavior

| Viewport range | Frame behavior | Bleed and bar behavior |
| --- | --- | --- |
| Below `md` | The standard frame uses 24-pixel horizontal padding. | Inset variants that are large-screen-only do not calculate the desktop inset. Panels retain their own padding. |
| `md` through below `lg` | The standard frame uses 80-pixel horizontal padding. | The basic frame remains active, while large-screen bleed and cell-aware bar rules wait for `lg`. |
| `lg` and larger | The centered content width and 80-pixel sides define the desktop geometry. | Bleed panels and cell-aware bar groups calculate their insets against the viewport and configured content width. |

The breakpoint distinction is intentional: the module avoids imposing desktop alignment calculations on compact layouts where the host's local panel padding is more appropriate.

## Integration With The Host Application

Site Frame depends on the host application's layout variables, not on application data or network services. The relevant variables include:

- `--site-content-width`, which defines the shared content-column width.
- `--page-shell-px-md`, which lets a host-controlled page shell define its medium-and-up padding.
- `--top-nav-cell`, which describes the width of fixed navigation cells.
- `--spacing-system-lf`, which supplies the minimum spacing used by cell-aware bar insets.

The module therefore belongs at the utility layer of the frontend architecture:

```mermaid
flowchart TD
    Variables["Host CSS Variables"] --> Width["Width and Padding Expressions"]
    Width --> FrameConstants["Frame Constants"]
    Width --> PanelConstants["Bleed and Panel Constants"]
    Width --> BarConstants["Navigation Bar Constants"]
    FrameConstants --> Pages["Page Layouts"]
    PanelConstants --> Panels["Full-Width Panels"]
    BarConstants --> Navigation["Headers and Menus"]
```

If a host does not define the expected variables, the fallback embedded in `PAGE_SHELL_WIDTH_CLASS` provides a 5-rem page-shell padding value, but the other expressions still depend on the host's layout contract. Consumers should configure the variables centrally rather than overriding individual utility strings.

## Tailwind And Server Rendering Considerations

The module exports whole class strings because Tailwind's scanner must see the utility classes in their complete form. Splitting the expressions across dynamically assembled fragments can prevent the corresponding rules from being generated.

The constants are exported from a utility module rather than a component barrel for two reasons:

1. Layout values can be imported by server-rendered code without pulling in browser-only component references.
2. The complete class strings remain statically discoverable by the Tailwind build process.

Consumers should import the named constants directly and should avoid reconstructing the `calc` expressions locally. This preserves one source of truth for horizontal alignment.

## Operational Characteristics

- **State:** Stateless constants only.
- **I/O:** None.
- **Network access:** None.
- **Runtime calculations:** Performed by CSS, using viewport units, CSS variables, `max`, and `calc`.
- **Rendering responsibility:** The consuming page, panel, or navigation component applies the exported class string.
- **Primary failure mode:** Missing or inconsistent host CSS variables can produce misaligned or unexpectedly sized regions.

## Maintenance Guidelines

When changing Site Frame:

1. Preserve complete class strings so Tailwind can discover every utility.
2. Keep the content width controlled by CSS variables rather than duplicating a pixel value in multiple exports.
3. Check both compact and large viewport behavior for frame, bleed, and bar variants.
4. Treat `data-side-cells` and `--top-nav-cell` as part of the cell-aware bar contract.
5. Keep the utility free of browser-only dependencies so server-rendered consumers remain safe.
6. Update consumers together when changing the meaning of an inset or the width of a fixed navigation cell.

## Summary

Site Frame provides the shared horizontal layout vocabulary for OpenFrame. Its constants standardize centered page columns, responsive padding, full-width panel bleeds, and navigation-bar insets. The module keeps layout decisions in CSS while giving application code stable, statically discoverable class strings to apply across pages and shells.
