# Dev Section Card Row

The Dev Section Card Row module provides the shared presentation layer for rows displayed in development-oriented section lists. It is implemented by `DevCardRowContent`, a client-side React component from the OpenFrame Frontend Core library.

The component standardizes the visual contract for a row while leaving ownership of the surrounding interaction to the caller. A delivery list can place the content in a static container, while a ticket list can place the same content in a clickable control. The row owns its text layout, badge column, loading behavior, and list-marker forwarding, but it does not own navigation, selection, or record fetching.

The implementation is maintained in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/dev-section/dev-card-row.tsx).

## Module Role

Dev Section Card Row is a shared child of the broader development-section presentation. A typical page composes the surrounding page and view layers first, then supplies each record row with the data and badges needed by this component.

```mermaid
flowchart TD
    DevPage["Dev Section Page"] --> DevView["Dev Section View"]
    DevView --> RowHost["List Row Host"]
    RowHost --> DevCardRow["Dev Card Row Content"]
    DevCardRow --> TextLayout["Title, Subtitle, Description"]
    DevCardRow --> BadgeColumn["Caller Supplied Badge Column"]
    DevCardRow --> LoadingState["Row Sized Loading State"]
```

`DevCardRowContent` is not a complete card or list item. The host supplies the outer element and decides whether the row is static or interactive. This keeps the shared row reusable across delivery records, tickets, and future development-section record types.

## Architecture Overview

The module has one exported component and one internal skeleton component:

| Component | Responsibility |
| --- | --- |
| `DevCardRowContent` | Renders the loaded row or delegates to the loading skeleton when a loading scope or explicit loading flag is active. |
| `DevCardRowContentSkeleton` | Mirrors the loaded row's columns, spacing, and minimum line heights while the record is unavailable. |

The component is deliberately small. It does not fetch data, interpret record types, create badges, or decide whether the row is clickable.

```mermaid
flowchart LR
    Props["Dev Card Row Content Props"] --> StateCheck{{"Loading active?"}}
    StateCheck -->|"Yes"| Skeleton["Dev Card Row Content Skeleton"]
    StateCheck -->|"No"| Content["Loaded Row Content"]
    Content --> TextColumn["Text Column"]
    Content --> RightBadges["Right Badges React Node"]
    Skeleton --> SkeletonText["Text Line Skeletons"]
    Skeleton --> SkeletonBadge["Loading Status Badge"]
```

## Component Contract

### `DevCardRowContentProps`

The public props describe the row's semantic content and its extensibility points.

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Primary record title. It is rendered as a level-three heading and can wrap to two lines. |
| `subtitle` | `string` | Yes | Single-line uppercase metadata, such as an update marker, record number, or category. |
| `description` | `string` | Yes | Secondary description rendered in a three-line clamped block. |
| `emptyDescription` | `string` | No | Fallback copy used when `description` is empty. Defaults to `No description provided`. |
| `rightBadges` | `ReactNode` | Yes | Caller-owned badge content rendered as a vertically stacked right column. |
| `loading` | `boolean` | No | Explicitly requests the row loading state. |
| `data-*` markers | `unknown` | No | Arbitrary list markers, including loading markers, forwarded to the row root. |

The `rightBadges` prop is intentionally a `ReactNode` rather than a fixed badge model. Different list types can provide different badge counts without changing the shared row implementation.

## Layout Structure

The loaded row uses two responsive columns:

1. The text column contains the title, subtitle, and description.
2. The badge column contains caller-supplied badges aligned vertically at the start of the row.

On narrow layouts, the columns stack. At the `content-md` breakpoint, the text and badge columns become horizontal and use the wider inter-column gap.

```mermaid
flowchart TD
    Row["Row Inner Container"] --> Text["Text Column"]
    Row --> Badges["Badge Column"]
    Text --> Title["Title: H3, Two-Line Clamp"]
    Text --> Subtitle["Subtitle: H5, Uppercase, Truncated"]
    Text --> Description["Description: H4, Three-Line Clamp"]
    Badges --> CallerBadges["Caller Supplied Stacked Badges"]
```

### Text Blocks

Each text block is wrapped in a fixed minimum-height line container. The minimum heights come from the shared `TEXT_LINES_MIN` style tokens. This means rows with different title or description lengths maintain consistent vertical alignment in a grid.

- The title uses `text-h3`, allows word breaking, and is clamped to two lines. On medium content layouts it truncates within the available width.
- The subtitle uses `text-h5`, uppercase styling, secondary text color, and single-line truncation.
- The description uses `text-h4`, secondary text color, word breaking, and a three-line clamp.
- An empty description is replaced with `emptyDescription`, preventing the description block from collapsing.

### Badge Column

The badge column is non-shrinking, vertical, and aligned to the start of the row. The row does not prescribe how many badges the caller renders. The source comments identify two badges as a common delivery use case and one or two badges as a common ticket use case, but those counts are not enforced by the component.

## Loading Behavior

The row switches to its skeleton when either of these conditions is true:

- `useLoadingScope()` reports that the surrounding loading scope is active.
- The caller passes `loading={true}`.

The loading state preserves the loaded row's structural dimensions. It renders title, subtitle, and description bars in the same minimum-height containers and adds a loading `StatusBadge` in the badge column. This prevents layout shift when the record data arrives.

```mermaid
flowchart TD
    Render["Render Dev Card Row Content"] --> Scope["Read Loading Scope"]
    Scope --> Check{{"Scope active or loading prop true?"}}
    Check -->|"Yes"| Bars["Render Text Line Skeletons"]
    Bars --> Badge["Render Loading Status Badge"]
    Check -->|"No"| Record["Render Record Text"]
    Record --> Fallback{{"Description empty?"}}
    Fallback -->|"Yes"| EmptyCopy["Render Empty Description Copy"]
    Fallback -->|"No"| Description["Render Record Description"]
    EmptyCopy --> Output["Render Loaded Row"]
    Description --> Output
```

The skeleton also forwards `data-*` markers through `loadingItemProps`, matching the loaded-row behavior. This allows a parent list to observe loading items consistently regardless of which visual state is active.

## Rendering Flow

The following sequence describes a normal render from the list host's perspective.

```mermaid
sequenceDiagram
    participant Host as List Row Host
    participant Row as Dev Card Row Content
    participant Scope as Loading Scope
    participant Child as Row Output
    Host->>Row: Provide title, subtitle, description, badges, and markers
    Row->>Scope: Read current loading state
    alt Loading is active
        Scope-->>Row: Active
        Row->>Child: Render skeleton with forwarded markers
    else Record is available
        Scope-->>Row: Inactive
        Row->>Child: Render text column and badge column
    end
    Child-->>Host: Return row content for the host container
```

The host remains responsible for wrapping the returned content. For example, the same row content can be placed inside a static container for delivery records or a button-like container for clickable ticket records.

```tsx
<article>
  <DevCardRowContent
    title={record.title}
    subtitle={record.subtitle}
    description={record.description}
    rightBadges={badges}
    data-loading-item={isLoading ? '' : undefined}
  />
</article>
```

The example illustrates the composition boundary only. The actual host may use a different semantic element and may provide different list markers or badge content.

## Dependencies

The module relies on shared OpenFrame Frontend Core primitives rather than implementing local equivalents:

| Dependency | Role |
| --- | --- |
| `ReactNode` | Allows callers to provide arbitrary badge markup or components. |
| `TEXT_LINES_MIN` from component sizes | Supplies the minimum-height tokens that align loaded and loading rows. |
| `TextLineSkeleton` | Draws title, subtitle, and description loading bars. |
| `loadingItemProps` | Forwards loading-related `data-*` markers to the row root. |
| `useLoadingScope` | Reads the surrounding list or page loading state. |
| `StatusBadge` | Represents the fixed status-badge area in the skeleton. |

These dependencies are presentation and state-boundary utilities. The row has no direct dependency on an API, record store, router, or navigation system.

## Integration With Development Sections

The surrounding `DevSectionPage` establishes the page shell, title, subtitle, and back navigation. It delegates section controls and child content to `DevSectionView`. `DevSectionView` supplies search and filter controls, establishes the data synchronization context, and renders the list supplied by its children. The row belongs below those layers, where a list host maps records into row content.

```mermaid
flowchart TD
    Page["Dev Section Page"] --> View["Dev Section View"]
    View --> Controls["Search and Filter Controls"]
    View --> List["Section Record List"]
    List --> Host["Record Row Host"]
    Host --> Row["Dev Card Row Content"]
    Row --> Badges["Record-Specific Badges"]
```

This layering keeps responsibilities separate:

- The page layer handles shell and page-level navigation.
- The view layer handles section configuration, URL-backed search, filters, and synchronization messaging.
- The list host handles record iteration and the outer row interaction.
- Dev Section Card Row handles consistent row chrome and loading geometry.

## Accessibility And Semantics

The loaded title is rendered as an `h3`, establishing a heading for the record within the surrounding page hierarchy. The loading skeleton uses `aria-hidden` because its visual bars are decorative while data is unavailable. The status badge remains represented in the skeleton so the badge column retains its dimensions, but the row does not assign badge semantics to caller-provided content; callers remain responsible for the semantics of their badges and outer interactive element.

Because the component does not create an interactive wrapper, callers must provide the appropriate keyboard and interaction semantics when a row is actionable. Static rows should remain non-interactive, while clickable rows should use an appropriate control or link supplied by the host.

## Extension Guidance

When adding a new development-section list that needs this row:

1. Keep record fetching and transformation in the list or its data layer.
2. Pass concise title, metadata subtitle, and description strings to `DevCardRowContent`.
3. Use `emptyDescription` when the section needs domain-specific fallback copy.
4. Build section-specific badges in the caller and pass them through `rightBadges`.
5. Put the row inside the correct static or interactive host element.
6. Forward list loading markers so loaded and skeleton rows can be observed uniformly.
7. Preserve the loading state at the row level rather than replacing the list with a separately sized parent skeleton.

Avoid adding navigation, fetching, record-specific conditionals, or fixed badge counts to the shared component. Those concerns would reduce its ability to serve delivery, ticket, and future development-section lists.

## Source Reference

- [Dev Card Row source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/dev-section/dev-card-row.tsx)
