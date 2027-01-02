# Delivery Row

The Delivery Row module provides the canonical single-row presentation for a ClickUp delivery item in the OpenFrame frontend. It is a client-side React component from the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by application surfaces such as the public delivery list and linked-delivery cards on tickets.

The component keeps those surfaces visually consistent while supporting navigation, deep-link focus, loading placeholders, responsive metadata layout, and status and task-type presentation.

## Purpose and Scope

Delivery Row renders one delivery item or an equivalent skeleton while the item is loading. Its contract covers:

- A title, relative update time, list membership, external task identifier, and description.
- Status and task-type badges.
- An optional assignee avatar stack.
- Optional caption text for contextual variants such as `LINKED DELIVERY`.
- Internal or external navigation through an environment-aware link shim.
- A DOM identifier and scroll offset for focus links.
- A highlighted state in the documented intent, although the current component signature does not expose a `highlighted` prop.

The implementation is intentionally presentational. It does not fetch delivery data, mutate task state, resolve routes, or own page-level filtering. Those responsibilities remain with the consuming application surfaces and their data sources.

## Module Context

Delivery Row is defined in the OpenFrame OSS Library and executed by applications in this repository through the frontend-core artifact. The repository ecosystem records the dependency at the pinned package preview version shown below.

| Concern | Source or role |
| --- | --- |
| Component implementation | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/delivery/delivery-row.tsx) |
| Consumed artifact | `@flamingo-stack/openframe-frontend-core` |
| Recorded package version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| Domain data | `DeliveryItem` from the delivery types module |
| Main consumers described by the source | `DeliveryTable` and `TicketLinkedDeliveryCard` |

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core"]
    Core --> Row["Delivery Row"]
    Row --> Table["Delivery table surface"]
    Row --> Ticket["Ticket linked-delivery surface"]
    Row --> Types["Delivery item types"]
    Row --> UI["Shared UI primitives"]
```

## Architecture Overview

Delivery Row has one public component and one internal loading variant. The public component chooses between a populated row and a skeleton, then chooses the outer element based on navigation props. The inner layout is shared by all populated variants.

```mermaid
flowchart TD
    Props["Delivery Row props"] --> Scope["Loading scope check"]
    Scope -->|"Loading"| Skeleton["Delivery Row skeleton"]
    Scope -->|"Ready"| Item["Delivery item"]
    Item --> Format["Format display values"]
    Format --> Content["Build shared row content"]
    Content --> Outer["Choose outer element"]
    Outer --> AnchorExternal["External anchor behavior"]
    Outer --> AnchorInternal["Internal link behavior"]
    Outer --> Plain["Non-clickable div behavior"]
    Skeleton --> Placeholder["Text and badge skeletons"]
```

### Public Components and Types

#### `DeliveryRow`

`DeliveryRow` accepts either a populated `DeliveryItem` or a loading state. It renders the same structural content whether the row is displayed in a delivery list or in a linked-delivery card, with optional caption and navigation behavior supplied by the caller.

#### `DeliveryRowProps`

`DeliveryRowProps` is a discriminated union:

- Ready state: `{ item: DeliveryItem; loading?: false }`.
- Loading state: `{ item?: undefined; loading: true }`.

The shared base properties are:

| Prop | Type | Behavior |
| --- | --- | --- |
| `item` | `DeliveryItem` | Supplies task data for the populated row. Required when `loading` is false or omitted. |
| `loading` | `true` or `false` | Forces the skeleton variant when true. |
| `href` | `string` | Makes the entire row navigable. |
| `target` | `'_blank'` | Selects a hardened new-tab link when used with `href`. |
| `caption` | `string` | Displays a small secondary label above the title. |
| `id` | `string` | Applies a DOM identifier to the outer element. |
| `className` | `string` | Adds caller-provided classes to the outer row. |

## Rendered Row Structure

A populated row contains two responsive regions:

1. A text column with the optional caption, title, subtitle, and description.
2. A metadata region with status, task-type, and optional assignee information.

On wider content layouts, metadata is a right-aligned vertical column. On smaller layouts, it becomes a horizontal footer row, with the avatar stack pushed to the trailing edge.

```mermaid
flowchart LR
    Row["Delivery Row"] --> Text["Text column"]
    Text --> Caption["Optional caption"]
    Text --> Title["Task title"]
    Text --> Subtitle["Active time, lists, identifier"]
    Text --> Description["Description or fallback"]
    Row --> Meta["Metadata region"]
    Meta --> Status["Status badge"]
    Meta --> Type["Task type badge"]
    Meta --> Avatars["Assignee avatar stack"]
```

### Text Content

- **Caption:** Rendered only when `caption` is truthy. The ticket-side linked-delivery variant can use this to identify the relationship between the ticket and the task.
- **Title:** Uses `item.title`, wraps to two lines on compact layouts, and truncates on wider layouts.
- **Subtitle:** Built as `ACTIVE`, followed by a relative time, optional list names, and `item.id`. It is uppercase and suppresses hydration warnings because relative time depends on the wall clock.
- **Description:** Uses `item.description`. When the value is empty, the row displays `No description provided`.

### Metadata

The status badge receives the uppercase status and a color scheme from `getStatusColorScheme`. The task-type badge resolves its label and text color from `TASK_TYPE_LABELS` and `TASK_TYPE_TEXT_COLORS`, defaulting to `TASK` when the task type is not known.

When assignees exist, the component maps each assignee to the avatar stack's `{ key, name, avatarUrl }` shape. Missing assignee names are displayed as `Unknown`. An empty or absent assignee list produces no avatar stack.

## Data and Formatting Flow

Delivery Row derives display values locally so every consumer gets the same presentation. The relative-time helper uses `item.dateUpdated` and the current browser or server time.

```mermaid
flowchart TD
    Data["Delivery item"] --> Timestamp["dateUpdated"]
    Timestamp --> Missing{{"Timestamp present?"}}
    Missing -->|"No"| Recently["recently"]
    Missing -->|"Yes"| Age["Calculate elapsed days"]
    Age --> Month{{"At least one month?"}}
    Month -->|"Yes"| MonthText["last month or months ago"]
    Month -->|"No"| Week{{"At least one week?"}}
    Week -->|"Yes"| WeekText["last week or weeks ago"]
    Week -->|"No"| Day{{"At least one day?"}}
    Day -->|"Yes"| DayText["yesterday or days ago"]
    Day -->|"No"| Today["today"]
    Recently --> Subtitle["Subtitle"]
    MonthText --> Subtitle
    WeekText --> Subtitle
    DayText --> Subtitle
    Today --> Subtitle
    Subtitle --> RowText["Rendered row metadata"]
```

The helper intentionally treats a missing or zero timestamp as absent data rather than as the Unix epoch. This prevents an undated task from appearing to be hundreds of months old. The resulting relative-time text is approximate: months are calculated as 30-day periods and weeks as seven-day periods.

## Navigation and Deep Linking

The outer element is selected from `href` and `target`:

- With `href` and `target="_blank"`, the component renders the environment-aware link shim with `target="_blank"` and `rel="noopener noreferrer"`.
- With `href` and no target, it renders the link shim with `prefetch={false}`. The shim uses `next/link` in a Next.js host and can fall back to a plain anchor for non-Next embedders.
- Without `href`, it renders a non-clickable `div`.

The row always receives `scroll-mt-24`. When a caller supplies `id`, a deep-linking page can scroll the row into view while leaving room below sticky navigation. The component source describes identifiers such as `delivery-<external_id>` and links that combine a search or focus query with a hash target.

```mermaid
sequenceDiagram
    participant User as User
    participant Surface as Delivery surface
    participant Row as Delivery Row
    participant LinkShim as Link shim
    participant Page as Delivery page

    User->>Surface: Selects a linked delivery row
    Surface->>Row: Provides href and optional id
    Row->>LinkShim: Renders an environment-aware link
    LinkShim->>Page: Navigates without unnecessary prefetch
    Page->>Page: Applies query filtering or focus
    Page->>Row: Renders target row with DOM id
    Page->>Row: Scrolls target below sticky chrome
```

The link shim is important for host compatibility and navigation state. In a Next.js host, soft navigation preserves more application state than a raw hard-navigation anchor. In non-Next embedders, the shim can provide the appropriate anchor fallback.

## Loading Behavior

Loading is determined by either the explicit `loading` prop or the ambient `useLoadingScope` result. When either indicates loading, the populated row is not rendered and `DeliveryRowSkeleton` is returned instead.

The skeleton deliberately reuses the same layout constants as the populated row:

- The optional caption remains in the same position.
- The title uses an `h3` text-line skeleton at approximately three-fifths width.
- The subtitle uses an `h5` skeleton at approximately two-fifths width.
- The description uses an `h4` skeleton with two lines.
- Two loading status badges occupy the metadata region.
- The wrapper is marked `aria-hidden` because it is a visual placeholder rather than task content.

```mermaid
flowchart TD
    Read["Host begins reading task"] --> Scope["Loading scope or loading prop"]
    Scope --> Skeleton["Render row skeleton"]
    Skeleton --> Layout["Preserve row dimensions"]
    Layout --> CaptionPlaceholder["Optional caption"]
    Layout --> TextPlaceholder["Title, subtitle, description bars"]
    Layout --> BadgePlaceholder["Two badge placeholders"]
    Scope --> Ready["Task available"]
    Ready --> Populated["Render populated row"]
```

Preserving dimensions reduces layout shift when the task becomes available and keeps the loading state visually aligned with the final row.

## Responsive Layout and Styling Contract

The component centralizes layout classes in constants so populated and loading rows remain aligned:

- `ROW_BASE_CLASS` establishes block display, padding, inherited text color, no text decoration, and a color transition.
- `ROW_INNER_CLASS` switches from a vertical arrangement to a content-width horizontal arrangement.
- `ROW_TEXT_COLUMN_CLASS` allows the text region to shrink without overflowing the row.
- `ROW_META_CLASS` changes metadata from a trailing vertical column on larger layouts to a full-width horizontal footer on smaller layouts.
- Caption, title, subtitle, and description constants define the typography and minimum text-line sizing.
- `scroll-mt-24` is applied unconditionally so future callers do not need a second class when adding an `id`.

A clickable row adds a pointer cursor and hover background. Custom classes are merged through `cn`, allowing callers to extend the base presentation without replacing the component's structural defaults.

## Dependency Responsibilities

Delivery Row composes shared primitives rather than implementing them locally:

| Dependency | Responsibility in Delivery Row |
| --- | --- |
| Environment-aware link shim | Internal navigation and non-Next embedding behavior |
| `TEXT_LINES_MIN` | Minimum line sizing for typography and skeleton alignment |
| `DeliveryItem` | Delivery-domain input shape |
| `TASK_TYPE_LABELS` | Human-readable task-type badge text |
| `TASK_TYPE_TEXT_COLORS` | Task-type badge color classes |
| `getStatusColorScheme` | Status badge color selection |
| `cn` | Conditional and caller-provided class merging |
| `TextLineSkeleton` | Text loading placeholders |
| `AvatarStack` | Assignee visualization |
| `useLoadingScope` | Ambient loading state |
| `StatusBadge` | Status, task-type, and loading badges |

These dependencies are presentation and type services. Delivery Row does not own their data sources or replace their styling rules.

## State and Behavior Matrix

| State or input | Outer element | Main content | Navigation behavior |
| --- | --- | --- | --- |
| Ready item, no `href` | `div` | Populated row | No navigation |
| Ready item, internal `href` | Link shim | Populated row | Host-aware navigation with prefetch disabled |
| Ready item, external `href`, target `_blank` | Link shim configured as external anchor | Populated row | Opens a new tab with `noopener noreferrer` |
| Explicit loading | `div` skeleton wrapper | Loading placeholders | No navigation |
| Ambient loading scope | `div` skeleton wrapper | Loading placeholders | No navigation |
| Empty description | Same as ready state | `No description provided` | Unchanged |
| Empty assignee list | Same as ready state | No avatar stack | Unchanged |
| Missing timestamp | Same as ready state | `recently` in subtitle | Unchanged |

## Integration Guidance

Consumers should:

1. Pass a complete `DeliveryItem` once delivery data is available.
2. Use `loading={true}` when the host has no item yet, or rely on the surrounding loading scope when that scope is authoritative.
3. Supply `href` when the whole row should act as the navigation target.
4. Use `target="_blank"` only for destinations that intentionally leave the application.
5. Provide a stable `id` when a page or deep link needs to scroll to the row.
6. Keep the identifier and route query conventions consistent with the surrounding delivery surface.
7. Use `caption` only when the surrounding context benefits from an additional relationship label.

Consumers should not duplicate the title, relative-time, badge, avatar, or skeleton layout logic. The component exists as the shared visual contract between the delivery list and linked-delivery surfaces.

## Operational Considerations

- **Hydration:** Relative time is wall-clock-derived. `suppressHydrationWarning` is applied only to the subtitle text because server and client rendering can cross a time boundary.
- **Accessibility:** The loading wrapper is hidden from assistive technology. Populated rows use semantic heading and paragraph elements, while the link shim supplies navigation semantics when the row is clickable.
- **External links:** New-tab links include `noopener noreferrer` to prevent the destination from receiving an opener reference.
- **Unknown task types:** Unknown values remain usable through the `TASK` fallback instead of producing an empty badge label.
- **Undated tasks:** Missing or zero timestamps produce `recently`, avoiding a misleading epoch-based age.
- **Responsive usability:** On compact layouts, assignees occupy the trailing slot of the metadata footer rather than becoming a detached right-aligned column.

## Source Reference

The implementation and inline design rationale are maintained in the OpenFrame OSS Library:

[Delivery Row source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/delivery/delivery-row.tsx)
