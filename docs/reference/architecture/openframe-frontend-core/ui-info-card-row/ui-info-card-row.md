# Ui Info Card Row

The Ui Info Card Row module provides a responsive summary component for presenting one lead entity or label alongside two related statistics. It is implemented by the shared OpenFrame frontend library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The component combines a compact information hierarchy, responsive layout behavior, optional icons, truncation, and loading-scope-aware skeleton rendering in one reusable surface.

## Module Scope

The module contains three core public definitions from the shared library source file:

| Definition | Kind | Responsibility |
|---|---|---|
| `InfoCardRow` | React component | Renders the loaded row or switches to its skeleton state. |
| `InfoCardRowProps` | TypeScript interface | Defines the lead section, two statistic sections, and optional styling hook. |
| `InfoCardRowSection` | TypeScript interface | Defines the title, caption, and optional icon for one information section. |

The implementation source is maintained in the [OpenFrame OSS Library `info-card-row.tsx` file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/info-card-row.tsx).

## Architectural Role

Ui Info Card Row is a presentation-level component. It does not fetch data, perform calculations, own navigation, or manage business state. A page supplies already-formatted strings and optional visual content. The component then lays those values out using shared design tokens and shared loading primitives.

At runtime, the dependency boundary is:

```mermaid
flowchart LR
    App["OpenFrame Frontend Web App"] --> Core["OpenFrame Frontend Core Artifact"]
    Core --> Row["InfoCardRow"]
    Row --> Loading["Loading Scope Context"]
    Row --> Skeleton["Unified Skeleton Primitives"]
    Row --> Tokens["ODS Styling Tokens"]
```

The repository consumes the shared artifact at the pinned package URL recorded in the repository ecosystem metadata. The row's implementation therefore executes as library code while its inputs and placement are controlled by application pages.

## Component Structure

The rendered surface has three logical areas:

1. **Lead cell** — identifies the primary item with a title, supporting caption, and optional icon.
2. **First statistic cell** — presents the first statistic title and caption, with an optional icon.
3. **Second statistic cell** — presents the second statistic title and caption, with an optional icon.

The lead cell and statistic area share a bordered frame. On wider content breakpoints, the three areas become a horizontal row. On narrower layouts, the lead remains above the two statistics and the statistics remain side by side.

```mermaid
flowchart TD
    Frame["Info Card Row Frame"] --> Lead["Lead Cell"]
    Frame --> Stats["Statistics Area"]
    Lead --> LeadIcon["Optional Lead Icon"]
    Lead --> LeadText["Lead Title and Caption"]
    Stats --> First["First Stat Cell"]
    Stats --> Second["Second Stat Cell"]
    First --> FirstText["Title and Caption"]
    First --> FirstIcon["Optional Stat Icon"]
    Second --> SecondText["Title and Caption"]
    Second --> SecondIcon["Optional Stat Icon"]
```

## Public Data Model

### Info Card Row Section

`InfoCardRowSection` is the reusable value object for the lead and each statistic:

- `title: string` — the label shown above the caption. Statistic titles are rendered uppercase through the component's typography classes.
- `caption: string` — the primary displayed value or supporting text.
- `icon?: ReactNode` — optional React content. The component does not constrain the icon implementation; callers can provide an image, glyph, or another React element.

The same shape is deliberately used for all three sections, while the lead and statistics receive different visual treatment.

### Info Card Row Props

`InfoCardRowProps` contains:

- `lead: InfoCardRowSection` — the primary section.
- `stats: [InfoCardRowSection, InfoCardRowSection]` — a fixed two-element tuple. The API requires exactly two statistics, which keeps the layout and skeleton geometry stable.
- `className?: string` — an optional class-name extension merged onto the outer frame with the shared `cn` utility.

No callback, event handler, data-fetching option, or loading boolean is exposed. Loading is inferred from the surrounding loading scope and the lead title sentinel described below.

## Rendering And Loading Behavior

The component first reads the nearest loading scope through `useLoadingScope()`.

- When the component is inside a loading scope and `lead.title` is empty, it renders `InfoCardRowSkeleton`.
- Otherwise, it renders the populated row.
- The skeleton is an internal implementation detail rather than a public export.

This design allows a page to pass the static statistic labels as soon as they are known while the lead and figures are still loading. The skeleton preserves the same frame, cell arrangement, and approximate text geometry, reducing layout shift.

```mermaid
flowchart TD
    Render["Render InfoCardRow"] --> Scope["Read Loading Scope"]
    Scope --> Decision{{"Loading Scope Active and Lead Title Empty?"}}
    Decision -->|"Yes"| Skeleton["Render Matching Skeleton"]
    Decision -->|"No"| Loaded["Render Lead and Two Statistics"]
    Skeleton --> StaticLabels["Use Available Statistic Titles"]
    Loaded --> Truncate["Apply Truncation and Responsive Layout"]
```

### Skeleton Details

The internal skeleton uses two shared primitives:

- `UnifiedSkeleton` for the optional lead icon box.
- `TextLineSkeleton` for lead text, statistic titles without labels, and statistic captions.

The lead skeleton uses an `h3` line at half width and an `h6` line at one-third width. Each statistic uses an `h3` bar for its value. A statistic title is rendered as real text when supplied through `statTitles`; otherwise, an `h5` skeleton bar is used.

The skeleton is marked `aria-hidden`, because it is decorative loading content and should not introduce duplicate content to assistive technologies.

## Responsive Layout

The component uses the `content-md` breakpoint to change from a stacked frame to a horizontal frame.

```mermaid
flowchart TD
    View["Available Content Width"] --> Narrow["Below Content Medium"]
    View --> Wide["Content Medium And Above"]
    Narrow --> Stack["Lead Above Statistics"]
    Stack --> NarrowStats["Two Statistics Side By Side"]
    Wide --> Horizontal["Lead And Statistics In One Row"]
    Horizontal --> LeadGrow["Lead Uses Flexible Width"]
    Horizontal --> StatsGrow["Statistics Area Uses Flexible Width"]
```

### Narrow Layout

- The outer frame is a column.
- The lead cell has a bottom border.
- The statistic area follows below the lead.
- Statistic icons are displayed within the statistic text line.

### Wide Layout

- The outer frame becomes a row.
- The lead cell uses flexible width and a right border.
- The statistic area uses flexible width.
- Statistic icons move to the right side of each statistic cell.
- The lead icon remains a dedicated square at the start of the lead content.

The responsive icon relocation is implemented with `content-md:hidden` and `content-md:flex`, so the same supplied icon is positioned appropriately without changing the caller's data model.

## Styling And Visual Contracts

The implementation defines shared class constants for the frame, cells, icons, text, and divider. These constants establish the visual contract for both loaded and loading states.

- **Frame:** rounded, bordered, card-colored, overflow-hidden surface.
- **Cell:** flex alignment, minimum-width protection, tokenized gap and padding, and breakpoint-specific minimum height.
- **Lead icon:** fixed square, clipped contents, border, and object-cover behavior for nested images.
- **Text regions:** `min-w-0` enables truncation inside flex layouts.
- **Statistic title:** uppercase, secondary text color, and `h5` typography.
- **Statistic caption:** primary text color, `h3` typography, and truncation.
- **Divider:** a border between the two statistic cells and, on wide layouts, between the lead and statistics.

The component uses ODS design tokens such as `--spacing-system-s`, `--spacing-system-xsf`, `--spacing-system-m`, `ods-border`, `ods-card`, `ods-text-primary`, and `ods-text-secondary`. Consumers should prefer `className` for page-level composition rather than duplicating the component's internal layout classes.

## Data Flow

Ui Info Card Row has a one-way data flow from the consuming page into the presentation component:

```mermaid
sequenceDiagram
    participant Page as Page Or Container
    participant Row as InfoCardRow
    participant Scope as Loading Scope
    participant Surface as Rendered Surface
    Page->>Row: Provide lead, two stats, and optional className
    Row->>Scope: Read current loading state
    Scope-->>Row: Return scope status
    alt Loading state uses empty lead title
        Row->>Surface: Render skeleton with static stat titles
    else Loaded or partially supplied content
        Row->>Surface: Render lead and two StatCell views
    end
```

There is no reverse data flow. Icons and strings are rendered as supplied, and the component does not mutate them.

## Integration Guidance

### Supplying Loaded Data

Callers should provide concise, presentation-ready strings. Format counts, dates, statuses, and other domain values before passing them to the component. This keeps domain formatting outside the reusable UI layer.

```tsx
<InfoCardRow
  lead={{
    title: customerName,
    caption: customerSubtitle,
    icon: customerIcon,
  }}
  stats={[
    { title: 'Devices', caption: deviceCount },
    { title: 'Open Tickets', caption: ticketCount, icon: ticketIcon },
  ]}
/>
```

### Supplying Loading Data

When using the surrounding loading-scope system, callers can retain the known statistic titles and leave the lead title empty while figures are unavailable. The component will choose the skeleton path only when the loading scope is active.

```tsx
<InfoCardRow
  lead={{ title: '', caption: '', icon: customerIcon }}
  stats={[
    { title: 'Devices', caption: '' },
    { title: 'Open Tickets', caption: '' },
  ]}
/>
```

The empty lead title is a loading sentinel only within an active loading scope. Outside that scope, the same input renders an ordinary row with empty text, so callers should ensure the scope is configured consistently.

## Accessibility And Content Behavior

- The skeleton is hidden from assistive technology with `aria-hidden`.
- Text content is rendered in paragraph elements rather than relying on visual-only text.
- Long titles and captions are truncated to protect the row's geometry.
- Icons are optional and are not assigned semantic meaning by the component. If an icon conveys information not present in the text, the caller should provide an accessible alternative through the icon implementation or surrounding content.
- The fixed two-stat tuple provides predictable keyboard and visual structure, although the component itself does not create interactive controls.

## Dependencies

The module's direct implementation dependencies are:

| Dependency | Role |
|---|---|
| `cn` from the shared utility layer | Merges internal and caller-provided class names. |
| `TextLineSkeleton` | Renders text-shaped loading bars. |
| `UnifiedSkeleton` | Renders the lead icon loading surface. |
| `useLoadingScope` | Reads the active page loading context. |
| React `ReactNode` type | Allows caller-provided icon content. |

These dependencies are all part of the shared OpenFrame frontend core artifact. Ui Info Card Row does not directly depend on API clients, GraphQL, NATS, stores, routing, or feature flags.

## Runtime Placement In This Repository

OpenFrame OSS Frontend is an application that consumes `@flamingo-stack/openframe-frontend-core`. The module tree places Ui Info Card Row under the shared library's UI components, so this repository integrates it as a library-provided building block rather than defining a local implementation.

At runtime, a consuming page supplies domain data from its own feature area, while the shared component owns only layout, typography, responsive behavior, and loading presentation. This separation lets modules such as dashboard, customers, devices, tickets, or settings use the same summary-row contract without coupling those domains to one another.

## Maintenance Considerations

When changing Ui Info Card Row, preserve these invariants unless the public contract is intentionally revised:

1. `stats` remains a two-element tuple so loaded and skeleton layouts remain aligned.
2. Loaded and loading states continue to use the same frame and cell geometry.
3. `min-w-0` remains on flex text containers so truncation works in constrained columns.
4. The breakpoint-specific icon placement remains synchronized between narrow and wide layouts.
5. The loading sentinel remains scoped to `useLoadingScope`; an empty title alone should not imply loading globally.
6. ODS spacing, color, and typography tokens remain the source of visual values.
7. Any new public prop should be justified against the component's intentionally presentation-only responsibility.

## Summary

Ui Info Card Row is a small but structurally important shared UI primitive. It standardizes a lead-plus-two-statistics presentation, adapts the layout at the content breakpoint, supports optional icons, protects text with truncation, and renders a geometry-preserving skeleton when used inside a loading scope. Its public API is intentionally narrow, making it suitable for reuse across independent OpenFrame application modules while keeping domain data and formatting in the consuming feature.
