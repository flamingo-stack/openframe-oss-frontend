# Compact Card Skeleton Utils

The Compact Card Skeleton Utils module provides loading-state building blocks for compact entity cards and one-line activity rows in the OpenFrame frontend. It lives in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application through that package.

The module preserves the geometry of loaded cards while content is unavailable. It does this with configurable skeleton bars, optional image or icon slots, title badges, metadata rows, trailing external-link affordances, and activity-row leading and trailing cells.

## Module Scope

The module is implemented by three exported components in the OpenFrame OSS Library:

- `CompactCardSkeleton` renders the compact entity-card loading state.
- `CompactCardSkeletonRow` describes one metadata or preview row consumed by `CompactCardSkeleton`.
- `ActivityRowSkeleton` renders the loading state for a single compact activity row.

The same module also depends on shared loading, status, styling, and icon primitives from the OpenFrame frontend core library. Those dependencies are implementation details of the published library rather than components defined in this repository.

## Architecture Overview

The module has two presentation paths that share the same design goal: reserve the layout used by loaded content so that loading does not cause card or row reflow.

```mermaid
flowchart TD
    Consumer["Chat or entity-card consumer"] --> Card["CompactCardSkeleton"]
    Consumer --> Activity["ActivityRowSkeleton"]
    Card --> Slot["Optional image or icon slot"]
    Card --> Title["Title skeleton and optional status badges"]
    Card --> Metadata["Configurable metadata rows"]
    Card --> Link["Optional external-link icon"]
    Activity --> Lead["Loaded row leading cells"]
    Activity --> Flexible["Flexible text skeleton"]
    Activity --> Trailing["Fixed trailing-cell skeletons"]
    Card --> Loading["UnifiedSkeleton and TextLineSkeleton"]
    Card --> Status["StatusBadge loading variant"]
    Activity --> Loading
```

## Component Responsibilities

### Compact Card Skeleton

`CompactCardSkeleton` models a compact card with a standard 56-pixel visual slot, a title row, metadata or preview rows, and an optional trailing external-link icon. It renders an `aria-hidden` outer span because the skeleton is visual scaffolding rather than user-facing content.

Its layout is controlled by the following props:

| Prop | Default | Purpose |
| --- | --- | --- |
| `slot` | `true` | Enables the leading image or icon skeleton. Set it to `false` for cards without a leading slot. |
| `slotClassName` | The standard skeleton image-slot class | Replaces the standard slot styling for a special card, such as a bordered logo box. |
| `titleWidth` | `w-3/5` | Sets the width class of the title bar. |
| `titleBadges` | `[]` | Supplies width classes for loading status badges placed after the title. |
| `rows` | Two default rows | Controls metadata and preview rows beneath the title. |
| `trailingIcon` | `false` | Adds the loaded card's external-link affordance to the skeleton. |
| `className` | None | Adds consumer-specific classes to the skeleton outer container. |

The component uses the title layout with wrapping when `titleBadges` is non-empty. This mirrors cards whose title and status stamps can occupy more than one visual line. Each badge is rendered with `StatusBadge` in its loading button variant, rather than approximated with a generic bar.

### Compact Card Skeleton Row

`CompactCardSkeletonRow` is the configuration shape for one row beneath a card title:

| Field | Meaning |
| --- | --- |
| `width` | Width class for the text skeleton. When omitted for a single-line row, the row remains an empty fixed-height box. |
| `lines` | Number of text lines. One line uses the card's fixed metadata-row box; more than one line becomes a free preview block. |
| `after` | Optional React content drawn after the text bar, such as an avatar box or a short count bar. |

The default row configuration is a short meta bar followed by a nearly full-width summary bar. Consumers can replace the defaults to match cards with different information density.

### Activity Row Skeleton

`ActivityRowSkeleton` models a one-line activity row, such as a GitHub or Slack activity card. It accepts:

- `lead`, the already-shaped leading cells, such as a kind icon and identifier or author.
- `trailingWidths`, an ordered list of width classes for fixed cells after the flexible text, such as repository, channel, or date.
- `className`, optional additional classes for the row container.

The middle text skeleton is flexible and fills the available space. Every trailing skeleton is non-shrinking, preserving the columns of the loaded activity row.

## Rendering Flow

```mermaid
flowchart LR
    Input["Consumer configuration"] --> CardBranch{"Card or activity row?"}
    CardBranch -->|"Card"| CardLayout["Build slot, title, rows, and optional icon"]
    CardLayout --> BadgeCheck{"Title badges present?"}
    BadgeCheck -->|"Yes"| WrappedTitle["Use wrapping title row"]
    BadgeCheck -->|"No"| SingleTitle["Use single title row"]
    WrappedTitle --> RowCheck{"Row has multiple lines?"}
    SingleTitle --> RowCheck
    RowCheck -->|"Yes"| Preview["Render multi-line preview block"]
    RowCheck -->|"No"| Meta["Render fixed metadata row"]
    Meta --> CardEnd["Return aria-hidden card skeleton"]
    Preview --> CardEnd
    CardBranch -->|"Activity row"| ActivityLayout["Render lead and flexible text"]
    ActivityLayout --> Trailing["Append fixed trailing skeletons"]
    Trailing --> ActivityEnd["Return activity row skeleton"]
```

## Layout And Loading Semantics

### Card Geometry

The card skeleton composes shared classes for the outer container, text column, title row, metadata-row box, title type, skeleton slot, and trailing icon. The result follows the same visual boxes as a compact loaded card rather than presenting a generic list of gray bars.

The leading slot is enabled by default. A consumer can disable it or supply a different slot class while retaining the rest of the card geometry. The title and rows remain in the text column, and the trailing icon occupies its own slot when requested.

### Single-Line And Multi-Line Rows

A row with one line is placed inside the compact card's fixed metadata-row box. This keeps the vertical rhythm stable and allows an optional `after` node to share the row with the text bar.

A row with more than one line uses `TextLineSkeleton` directly. It therefore behaves as a preview block instead of being constrained to the fixed one-line metadata height. The `lines` value is normalized so an omitted value means one line.

### Activity-Row Columns

The activity-row implementation deliberately separates flexible and fixed content:

1. The consumer supplies the loaded row's leading cells through `lead`.
2. A flexible `h-3` skeleton occupies the center and expands into remaining space.
3. Each `trailingWidths` entry becomes a shrinking-resistant `h-3` skeleton.

This arrangement keeps identifiers, repositories, channels, and dates aligned with their loaded counterparts while the central text adapts to the available width.

## Accessibility And Interaction

`CompactCardSkeleton` marks its outer visual tree as `aria-hidden`. It does not expose placeholder bars as meaningful content to assistive technology. The component is therefore suitable while the corresponding card content is still loading, provided the surrounding screen or list communicates loading state where required.

`ActivityRowSkeleton` does not add an accessibility label or interactive behavior. It is a layout placeholder and should be paired with the host surface's loading semantics.

The module does not itself create links, buttons, focus targets, or event handlers. The trailing external-link icon is visual and does not make the skeleton interactive.

## Dependency Relationships

The module is assembled from the following library primitives:

- `UnifiedSkeleton` and `TextLineSkeleton` provide generic bars and text-line placeholders.
- `StatusBadge` provides title badge loading boxes that match the loaded status-stamp shape.
- `cn` combines shared and consumer-provided class names.
- `ExternalLink` supplies the trailing visual affordance.
- Compact-card class constants define the card's slot, title, text-column, metadata, skeleton, and icon geometry.

The source definitions are maintained in the OpenFrame OSS Library:

- [Compact Card Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/compact-card-skeleton.tsx)
- [Filter Pill source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-pill.tsx)
- [Focus Return source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/focus-return.tsx)

`FilterPill`, `DialogPanel`, and `DialogRoot` are included in the module's indexed component context because they are adjacent shared UI primitives in the same library. They are not called by `CompactCardSkeleton` or `ActivityRowSkeleton`; their loading and focus-return behavior belongs to their respective UI surfaces.

## Usage Guidance

Use `CompactCardSkeleton` when the eventual content is a compact entity card and its loaded geometry is known. Configure the skeleton from the card's visible parts rather than using a one-size-fits-all placeholder.

Use `ActivityRowSkeleton` when a row has stable leading and trailing cells. Pass the leading cells in their loaded shapes and provide one width class for each trailing cell.

Prefer the shared class constants and loading primitives already used by the component. Avoid replacing the structured card skeleton with arbitrary bars because doing so can change title wrapping, metadata height, and column alignment during the loading transition.

## State And Data Flow Summary

The module is presentation-only. It accepts layout configuration and React content, then returns skeleton markup. It does not fetch data, manage asynchronous state, or transform domain records.

```mermaid
sequenceDiagram
    participant Consumer as "Card consumer"
    participant Skeleton as "Skeleton component"
    participant Primitive as "Shared loading primitives"
    Consumer->>Skeleton: Provide card or row geometry
    Skeleton->>Primitive: Render configured skeleton bars
    Primitive-->>Skeleton: Return visual loading elements
    Skeleton-->>Consumer: Return stable loading layout
    Consumer->>Skeleton: Replace with loaded content when data arrives
```

## Maintenance Considerations

When a loaded compact-card layout changes, update its corresponding skeleton configuration and shared class constants together. In particular, verify the following:

- The slot dimensions still match the loaded card.
- Title badge widths and wrapping still reflect the loaded title row.
- One-line rows remain inside the fixed metadata box.
- Multi-line previews use the correct line count.
- Activity-row trailing widths preserve the loaded column rhythm.
- The visual-only skeleton remains hidden from assistive technology where appropriate.

Because this module is published from `@flamingo-stack/openframe-frontend-core`, changes to the library source must be available at the version consumed by the frontend before applications can receive them.
