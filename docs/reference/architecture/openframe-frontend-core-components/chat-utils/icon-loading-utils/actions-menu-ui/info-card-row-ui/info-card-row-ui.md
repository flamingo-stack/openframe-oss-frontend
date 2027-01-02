# Info Card Row Ui

The Info Card Row Ui module provides a compact, responsive summary row for a lead item and exactly two related statistics. It is implemented in the OpenFrame frontend component library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The component combines presentation, responsive layout, truncation, optional icons, and loading placeholders in one reusable surface. It does not fetch data, transform records, or manage application state. Callers supply the lead section and the two statistic sections as props.

## Module Scope

The module contains two public TypeScript interfaces and one public React component:

| Symbol | Role |
| --- | --- |
| `InfoCardRowSection` | Describes one visible section with a title, caption, and optional icon. |
| `InfoCardRowProps` | Describes the row input: one lead section, a tuple of two statistics, and an optional class name. |
| `InfoCardRow` | Renders the loaded row or automatically selects its skeleton representation during scoped loading. |

The implementation also contains private layout constants, a private `StatCell` helper, and a private `InfoCardRowSkeleton` helper.

## Architecture Overview

The module is a leaf-level UI component. Data and loading ownership remain with the parent, while the row owns only the visual mapping from props to cells and the loading-state presentation.

```mermaid
flowchart LR
    Parent["Parent View"] -->|"lead and two stats"| InfoCardRow["Info Card Row"]
    LoadingScope["Loading Scope Context"] -->|"in-scope state"| InfoCardRow
    InfoCardRow -->|"loaded props"| LeadCell["Lead Cell"]
    InfoCardRow -->|"loaded props"| StatCells["Two Stat Cells"]
    InfoCardRow -->|"empty lead title while loading"| Skeleton["Info Card Row Skeleton"]
    Skeleton --> UnifiedSkeleton["Unified Skeleton"]
    Skeleton --> TextLineSkeleton["Text Line Skeleton"]
    InfoCardRow --> ClassMerge["Class Name Utility"]
```

### Runtime Ownership

- The component is marked as a client component because it reads the loading scope through `useLoadingScope`.
- The component library supplies `useLoadingScope`, `UnifiedSkeleton`, `TextLineSkeleton`, and `cn`.
- The application supplies content, including any icon React nodes.
- The component does not subscribe to a data source or issue a network request.

The implementation source is [Info Card Row source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/info-card-row.tsx).

## Public Data Model

### Info Card Row Section

`InfoCardRowSection` is the atomic content model used by both the lead and statistic cells.

| Property | Type | Required | Rendering behavior |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Displayed as the primary label. Statistic titles are uppercase and use the secondary text tone. |
| `caption` | `string` | Yes | Displayed as the value or supporting line. Long values are truncated. |
| `icon` | `ReactNode` | No | Displayed when provided. The lead icon is always in the lead cell; statistic icons move according to the responsive breakpoint. |

### Info Card Row Props

`InfoCardRowProps` has the following shape:

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `lead` | `InfoCardRowSection` | Yes | Supplies the row's identifying content and optional leading image or icon. |
| `stats` | `[InfoCardRowSection, InfoCardRowSection]` | Yes | Supplies exactly two statistic sections. The tuple enforces the two-cell design at compile time. |
| `className` | `string` | No | Adds caller-provided classes to the outer frame through `cn`. |

A conceptual usage shape is:

```typescript
const rowProps: InfoCardRowProps = {
  lead: {
    title: 'Device fleet',
    caption: 'Managed devices',
    icon: deviceIcon,
  },
  stats: [
    { title: 'Online', caption: '42', icon: onlineIcon },
    { title: 'Needs attention', caption: '3', icon: warningIcon },
  ],
};
```

The example illustrates the required data shape; the module does not prescribe the surrounding page, data source, icon library, or navigation behavior.

## Rendered Structure

The loaded state is composed of an outer frame, a lead cell, and a two-cell statistics region.

```mermaid
flowchart TD
    Frame["Rounded bordered row frame"] --> Lead["Lead cell"]
    Frame --> Stats["Statistics region"]
    Lead --> LeadIcon["Optional lead icon"]
    Lead --> LeadText["Lead title and caption"]
    Stats --> FirstStat["First statistic"]
    Stats --> Divider["Vertical divider"]
    Stats --> SecondStat["Second statistic"]
    FirstStat --> FirstText["Title and caption"]
    SecondStat --> SecondText["Title and caption"]
    FirstStat --> FirstIcon["Optional statistic icon"]
    SecondStat --> SecondIcon["Optional statistic icon"]
```

### Outer Frame

The frame uses a flex layout, rounded corners, an ODS border, and an ODS card background. It clips overflowing content and does not shrink. The `className` prop is merged onto this frame, allowing callers to add contextual layout or state classes without replacing the component's base styling.

### Lead Cell

The lead cell contains:

1. An optional icon container with a fixed square size, border, rounded corners, and overflow protection.
2. A text column containing the lead title and caption.

The lead text column is allowed to shrink, and both lines truncate rather than expanding the row. At the content breakpoint, the lead cell becomes the flexible left portion of a horizontal row and receives a right border. Below that breakpoint, it occupies the first full-width line and receives a bottom border.

### Statistic Cells

Each statistic cell contains a title and a caption. The two cells share the available statistic-region width. The first statistic receives the divider; the second does not.

Statistic titles use the uppercase secondary-text style. Captions use the primary-text heading style and truncate when necessary. If an icon is provided, it is rendered beside the statistic text on wider layouts and within the caption line on narrower layouts.

## Responsive Behavior

The component uses the library's `content-md` breakpoint rather than JavaScript media-query logic. This keeps the responsive transition in CSS and makes server-rendered markup structurally stable.

```mermaid
flowchart TD
    Viewport["Viewport width"] --> Narrow{{"Below content breakpoint?"}}
    Narrow -->|"Yes"| Stacked["Lead above statistics"]
    Narrow -->|"No"| Horizontal["Lead beside statistics"]
    Stacked --> LeadBottom["Lead uses bottom border"]
    Stacked --> StatInline["Stat icons sit in caption row"]
    Horizontal --> LeadRight["Lead uses right border"]
    Horizontal --> StatSide["Stat icons sit beside text"]
```

| Layout concern | Narrow layout | Content-width layout |
| --- | --- | --- |
| Main direction | Column | Row |
| Lead separator | Bottom border | Right border |
| Statistic region | Full-width row beneath lead | Flexible region beside lead |
| Statistic icon | Inline with the caption | Separate trailing icon area |
| Cell minimum height | 60 pixels | 76 pixels |
| Cell padding | Extra-small spacing token | Medium spacing token |

The layout uses `min-w-0`, flex growth, and truncation classes throughout the text paths. These details are important when captions contain long device names, counts, or localized text.

## Loading Behavior

Loading is intentionally inferred from two inputs: the loading scope and an empty lead title. When `useLoadingScope()` reports that the row is inside a loading scope and `lead.title` is empty, `InfoCardRow` renders `InfoCardRowSkeleton` instead of the loaded markup.

The statistic titles are preserved when available, so static labels can remain readable while values are loading. If a statistic title is empty, the skeleton renders a title bar instead.

```mermaid
flowchart TD
    Render["Info Card Row render"] --> Scope["Read loading scope"]
    Scope --> InScope{{"Inside loading scope?"}}
    InScope -->|"No"| Loaded["Render loaded row"]
    InScope -->|"Yes"| LeadTitle{{"Lead title is empty?"}}
    LeadTitle -->|"No"| Loaded
    LeadTitle -->|"Yes"| LoadingRow["Render row skeleton"]
    LoadingRow --> LeadSkeleton["Lead icon box and text bars"]
    LoadingRow --> StatSkeleton["Two statistic title/value bars"]
```

### Skeleton Mapping

The skeleton preserves the same frame and cell geometry as the loaded row:

- The lead icon becomes a `UnifiedSkeleton` box when `lead.icon` is truthy.
- The lead title and caption become `TextLineSkeleton` bars sized like the corresponding heading levels.
- Each statistic keeps its supplied title when non-empty.
- Each statistic always receives a value bar.
- The skeleton is marked `aria-hidden` because it is decorative loading content rather than user-facing data.

This approach reduces layout shift: the loaded row and its loading representation share the same frame, cell arrangement, spacing, and breakpoint behavior.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant View as Parent View
    participant Row as Info Card Row
    participant Scope as Loading Scope
    participant Skeleton as Row Skeleton
    participant Utility as Class Name Utility

    View->>Row: Provide lead, two stats, and optional class name
    Row->>Scope: Read current loading scope
    Scope-->>Row: Return scope state
    alt Loading scope and empty lead title
        Row->>Skeleton: Pass icon presence and statistic titles
        Skeleton->>Utility: Merge frame and cell classes
        Skeleton-->>View: Return accessible loading geometry
    else Loaded or outside loading state
        Row->>Utility: Merge frame, cell, and caller classes
        Row-->>View: Return lead and two statistic cells
    end
```

## Styling Contracts

The implementation centralizes repeated layout classes in constants so the loaded and skeleton states share the same visual contract:

- `FRAME_CLASS` defines the card frame and breakpoint direction.
- `CELL` defines shared flex alignment, spacing, minimum height, padding, and minimum-width behavior.
- `LEAD_CELL_CLASS` defines the lead separator and flexible sizing.
- `LEAD_ICON_CLASS` defines the lead icon surface and image fitting behavior.
- `LEAD_TEXT_CLASS` and `STAT_TEXT_CLASS` keep text columns shrinkable.
- `STATS_CLASS` defines the statistic region.
- `STAT_DIVIDER_CLASS` separates the two statistic cells.
- `STAT_TITLE_CLASS` defines the statistic label typography and truncation.

The visual tokens are ODS and system spacing tokens, including `ods-border`, `ods-card`, `ods-text-primary`, `ods-text-secondary`, and spacing variables. Consumers should prefer the existing component and its `className` extension point over reproducing these classes in application code.

## Accessibility And Content Constraints

- The skeleton is hidden from assistive technologies with `aria-hidden`.
- Text is rendered as paragraphs rather than interactive controls; the row itself has no built-in click or keyboard behavior.
- Icons are accepted as arbitrary `ReactNode` values. The caller is responsible for supplying meaningful accessible labeling when an icon conveys information not already present in the text.
- Titles and captions are visually truncated. Callers should provide a tooltip or another accessible full-value mechanism if truncation would hide essential information.
- The component does not assign an explicit landmark or heading role. It should be placed within the semantic structure of its parent view.

## Dependencies And Integration Boundary

The module is defined in the OpenFrame OSS Library and consumed by this frontend through the pinned npm artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

Its direct implementation dependencies are:

| Dependency | Function in this module |
| --- | --- |
| `cn` | Merges base, conditional, and caller-provided class names. |
| `UnifiedSkeleton` | Provides the lead icon loading placeholder. |
| `TextLineSkeleton` | Provides title and value loading bars. |
| `useLoadingScope` | Determines whether the row should switch to its skeleton. |
| React `ReactNode` type | Allows callers to provide arbitrary lead and statistic icons. |

The module has no direct dependency on NATS, application APIs, domain records, or navigation. Those concerns belong to the parent feature that constructs `InfoCardRowProps`.

## Data And Control Flow Summary

```mermaid
flowchart LR
    DomainData["Feature data"] --> Mapper["Parent mapping"]
    Mapper --> Props["Info Card Row props"]
    Props --> Row["Info Card Row"]
    LoadingState["Parent loading scope"] --> Row
    Row --> VisualState["Loaded row or skeleton"]
    VisualState --> User["User-visible summary"]
```

The module's boundary is therefore straightforward: application code maps domain data into a fixed visual contract, and the component renders that contract consistently across loading and responsive states.

## Maintenance Guidance

When changing this module:

1. Preserve the two-item tuple for `stats` unless the component's purpose is intentionally expanded.
2. Update both loaded and skeleton markup when changing cell structure or spacing.
3. Keep `min-w-0` and truncation behavior on text containers so long content does not break the row.
4. Test both sides of the `content-md` breakpoint, especially icon placement and separators.
5. Verify loading behavior both inside and outside a loading scope.
6. Retain static statistic titles during loading when they are known, because they provide useful context while values resolve.
7. Treat icon accessibility as a caller responsibility and document any new icon semantics at the integration site.

## Limitations

- The component requires exactly two statistic sections; it is not a general-purpose variable-length card grid.
- Loading detection depends on the convention that an empty lead title represents an unresolved lead value inside a loading scope.
- It does not expose callbacks, links, selection state, or action slots.
- It does not provide built-in tooltips for truncated content.
- It does not perform data validation at runtime; TypeScript enforces the intended shape during compilation.
