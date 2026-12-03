# Navigation Work Area Squeeze

The Navigation Work Area Squeeze module provides shared CSS utility constants for navigation and chat chrome rendered inside an `AppLayoutWorkArea` column. The utilities respond to the column's `data-squeezed` state and preserve essential header controls when a resizable divider reduces a column below its normal minimum width.

The module is a small, dependency-free part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. It does not render components, manage state, or perform navigation itself. Instead, it supplies class strings that can be applied to elements rendered in a work-area column, including content rendered through a portal.

## Module Scope

The module contains three exported squeeze-state utilities:

| Export | Role |
| --- | --- |
| `SQUEEZED_HIDDEN` | Hides optional chrome while its containing work-area column is squeezed. |
| `SQUEEZED_KEPT_CELL` | Allows essential header cells to shrink so required controls remain visible near the work-area floor. |
| `SQUEEZED_STICKY_HEADER` | Keeps a chat column header aligned with the visible start of a horizontally scrolling squeezed column. |

The source file also defines two shared, non-squeeze header-cell class strings: `COLUMN_HEADER_CELL` and `COLUMN_HEADER_BACK_CELL`. These establish the common 56-pixel header-cell treatment used by chat and page headers.

Source implementation: [`work-area-squeeze.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/work-area-squeeze.ts) in the OpenFrame OSS Library.

## Architectural Context

Navigation Work Area Squeeze sits at the boundary between the shared layout primitives and the header chrome supplied by consuming applications. `AppLayoutWorkArea` owns the layout condition and exposes it through `data-squeezed`. Header cells and optional controls consume the utility classes without importing one another's implementation.

```mermaid
flowchart LR
    Layout["AppLayoutWorkArea"] --> State["data-squeezed state"]
    State --> Chat["Chat column header"]
    State --> Page["Page column header"]
    Utilities["Navigation Work Area Squeeze utilities"] --> Chat
    Utilities --> Page
    Chat --> Controls["Essential controls"]
    Page --> Controls
```

This arrangement keeps the squeeze behavior available wherever the relevant DOM is placed. A portal-rendered element can participate as long as it is ultimately mounted inside the work-area column's DOM subtree.

## Layout Contract

The utilities rely on two layout conventions:

1. Chat work-area columns use the Tailwind group name `work-area-chat`.
2. Page work-area columns use the Tailwind group name `work-area-page`.

The consuming column must expose its squeeze state through a `data-squeezed` attribute associated with one of those groups. The utility strings then use group-data variants to apply styles only while that column is squeezed.

```mermaid
flowchart TD
    Column["Work-area column"] --> Group["work-area-chat or work-area-page"]
    Group --> Attribute["data-squeezed"]
    Attribute --> Variants["Group-data utility variants"]
    Variants --> Optional["Hide optional chrome"]
    Variants --> Essential["Shrink essential cells"]
    Variants --> Sticky["Pin chat header to visible start"]
```

The module does not set `data-squeezed`, calculate the squeeze floor, or define `--work-area-visible-width`. Those responsibilities remain with the surrounding layout implementation.

## Shared Header Cells

Although the squeeze-specific API consists of the three exports above, the source file includes two related class definitions used to keep chat and page headers visually consistent.

### Column Header Cell

`COLUMN_HEADER_CELL` describes a trailing header action cell:

- Fixed width of `w-14`, corresponding to a 56-pixel square in the configured spacing scale.
- A left border using `border-ods-border`.
- Primary text color through `text-ods-text-primary`.
- Twenty-pixel SVG glyph dimensions.

It is intended for controls such as Full screen and Close that appear at the end of a column header.

### Column Header Back Cell

`COLUMN_HEADER_BACK_CELL` describes the leading Back cell in a page column header:

- Fixed width of `w-14`.
- A right border rather than a left border.
- No leading border, avoiding a doubled line against the column edge.
- The same primary text and SVG sizing as the trailing action cell.

Together, the two definitions establish the visual cell geometry before squeeze behavior modifies sizing.

## Squeeze-State Behavior

### Optional Chrome

`SQUEEZED_HIDDEN` applies `hidden` to elements in either supported work-area group when that group is marked squeezed. It is intended for nonessential content such as avatars, overflow menus, or additional host cells.

The utility intentionally contains both group variants in one string. A shared header implementation can use the same class value in chat and page columns without branching on column type.

### Essential Header Cells

`SQUEEZED_KEPT_CELL` changes the sizing behavior of cells that must remain available, such as Full screen and Close:

- `min-w-0` removes the minimum intrinsic width.
- `shrink` permits flex shrinking.
- `px-0` removes horizontal padding once the column is squeezed.

The normal 56-pixel cell geometry is retained while there is room. When the available width is exhausted, the cells can narrow so that essential controls continue to fit within the documented 108-pixel work-area floor.

### Sticky Chat Header

`SQUEEZED_STICKY_HEADER` applies only to the chat work-area group. While squeezed, the header:

- Becomes sticky with `sticky`.
- Anchors to the visible left edge with `left-0`.
- Renders above adjacent content using `z-10`.
- Uses `w-[var(--work-area-visible-width)]` so its width tracks the visible portion of the horizontally scrolling column.

This behavior is chat-specific because the source contract describes the chat column as the horizontally scrolling work area whose header must remain aligned with the viewport-visible segment.

## Component Interaction

The module coordinates behavior among the layout column, optional chrome, essential controls, and the chat header. It does not directly import the chat or navigation components; both sides read the same class constants from the shared library.

```mermaid
sequenceDiagram
    LayoutColumn->>LayoutColumn: Set data-squeezed when width crosses squeeze floor
    LayoutColumn->>OptionalChrome: Apply SQUEEZED_HIDDEN
    LayoutColumn->>EssentialCell: Apply SQUEEZED_KEPT_CELL
    LayoutColumn->>ChatHeader: Apply SQUEEZED_STICKY_HEADER when chat column is squeezed
    OptionalChrome-->>LayoutColumn: Remove nonessential content from layout
    EssentialCell-->>LayoutColumn: Preserve Full screen and Close controls
    ChatHeader-->>LayoutColumn: Track visible width during horizontal scrolling
```

## Rendering And Data Flow

The data flow is entirely DOM- and CSS-driven. No values are fetched from an API, persisted to storage, or transformed at runtime by this module.

```mermaid
flowchart TD
    Width["Available column width"] --> LayoutLogic["Work-area layout logic"]
    LayoutLogic --> Squeezed["data-squeezed attribute"]
    Squeezed --> Hidden["SQUEEZED_HIDDEN"]
    Squeezed --> Kept["SQUEEZED_KEPT_CELL"]
    Squeezed --> Header["SQUEEZED_STICKY_HEADER"]
    Hidden --> OptionalResult["Optional chrome hidden"]
    Kept --> ControlResult["Essential cells shrink"]
    Header --> HeaderResult["Chat header follows visible width"]
```

The only layout value consumed directly by the squeeze utilities is the CSS custom property `--work-area-visible-width`, referenced by the sticky chat header class. The code that measures or updates that property is outside this module.

## Operational Process

The expected process for a squeezed column is:

1. The work-area layout detects that the divider has reduced a column below its normal minimum width.
2. The layout marks the relevant group with `data-squeezed`.
3. Optional controls receive `SQUEEZED_HIDDEN` and leave the constrained layout.
4. Required header cells receive `SQUEEZED_KEPT_CELL` and may shrink by removing their minimum width and horizontal padding.
5. A chat header receiving `SQUEEZED_STICKY_HEADER` becomes fixed to the visible start of the horizontally scrolling area.
6. When the column grows again, the attribute-driven variants stop applying and the normal header geometry returns.

## Usage Considerations

### Applying The Utilities

Apply the class constants to elements inside the corresponding work-area group. The utilities are class strings, not React components or hooks, so they can be composed with other class names using the consuming application's normal class-name helper.

```typescript
import {
  SQUEEZED_HIDDEN,
  SQUEEZED_KEPT_CELL,
  SQUEEZED_STICKY_HEADER,
} from '@flamingo-stack/openframe-frontend-core'

const optionalChromeClassName = SQUEEZED_HIDDEN
const essentialCellClassName = SQUEEZED_KEPT_CELL
const chatHeaderClassName = SQUEEZED_STICKY_HEADER
```

The example shows the exported contract only. It does not establish a route, component structure, or a particular rendering framework beyond the TypeScript class-string API.

### Portal Content

Portal rendering does not prevent the utilities from working when the resulting element is inside the work-area column's DOM subtree. If portal content is mounted elsewhere, it will not match the group-data selectors and must be positioned or styled through a different layout contract.

### Shared Class String

The utilities include both chat and page group variants where the behavior is shared. This is deliberate: a consumer can apply one class string to equivalent header elements without duplicating the squeeze condition.

## Failure Modes And Boundaries

The module has a narrow responsibility. Common integration failures are therefore layout-contract failures rather than algorithmic failures:

- The work-area group name does not match `work-area-chat` or `work-area-page`.
- The column does not expose the `data-squeezed` state.
- The chat layout does not define `--work-area-visible-width`.
- A supposedly essential cell is not given `SQUEEZED_KEPT_CELL` and therefore retains an intrinsic minimum width.
- Optional chrome is not given `SQUEEZED_HIDDEN` and competes with essential controls.
- Portal content is mounted outside the column subtree.

The module does not validate any of these conditions. Its output is static CSS class text, and the browser applies the behavior only when the surrounding DOM and CSS contracts are present.

## Testing And Verification

Because the module exports constants rather than executable logic, verification should focus on rendered layout behavior:

- Confirm optional chrome disappears when the relevant column receives `data-squeezed`.
- Confirm Full screen and Close cells remain available at the squeeze floor.
- Confirm the chat header remains aligned to the visible start while the squeezed column scrolls horizontally.
- Confirm page-column elements use the page group variant and do not accidentally depend on chat-only sticky behavior.
- Confirm normal 56-pixel header cells return when the squeezed attribute is removed.

## Dependency And Delivery Context

Navigation Work Area Squeeze is implemented in the OpenFrame OSS Library and consumed at runtime by apps in OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. The module has no direct dependency on NATS, GraphQL, application routes, or backend services.

Its relationship to the frontend can be summarized as follows:

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] --> Artifact["openframe-frontend-core artifact"]
    Artifact --> Frontend["OpenFrame OSS Frontend"]
    Frontend --> Layout["AppLayoutWorkArea"]
    Layout --> Utilities["Navigation Work Area Squeeze utilities"]
```

## Maintenance Guidance

When changing this module:

- Preserve the `work-area-chat` and `work-area-page` group contracts unless all consumers are updated together.
- Keep essential controls usable at the squeeze floor before hiding additional content.
- Treat `--work-area-visible-width` as an external layout contract rather than calculating it here.
- Keep the utilities dependency-free so chat and navigation can share them without circular imports.
- Verify both chat and page column behavior, including portal-rendered chrome, after any class-string change.
