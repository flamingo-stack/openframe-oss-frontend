# Features Ticket Status Config List

The Features Ticket Status Config List module provides a reusable, accessible list for configuration rows that can be reordered. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend application.

The component supports desktop drag-and-drop, keyboard interaction through the sortable-list primitives, and explicit up/down controls for touch or narrow layouts. While data is loading, it preserves the same list structure and row controls visually but makes the skeleton content inert.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `src/components/features/ticket-status-config-list/ticket-status-config-list.tsx`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ticket-status-config-list/ticket-status-config-list.tsx)
- **Primary exported contract:** `TicketStatusConfigListProps<T>`
- **Default skeleton count:** `TICKET_STATUS_CONFIG_LIST_SKELETON_ROWS`, set to `4`

## Purpose and Responsibilities

Features Ticket Status Config List separates list orchestration from row presentation. The host supplies the records and a row renderer, while the module manages ordering affordances and loading behavior.

Its responsibilities are to:

- Render a vertical list of configuration records.
- Use each record's `id` as the React key.
- Report reordering through `onReorder(oldIndex, newIndex)`.
- Provide drag-handle state and touch-friendly move controls to each rendered row.
- Expose optional labels to the sortable list's live region and move buttons.
- Render configurable skeleton rows when loading begins before records are available.
- Keep loading rows visually consistent with ordinary sortable rows while preventing interaction.

It does not own the configuration records, persist changes, validate status names, or define the visual contents of a normal row. Those concerns remain with the consuming feature through `renderRow` and `onReorder`.

## Architecture Overview

The module is a thin composition layer around three library primitives:

1. `SortableList` owns list-level ordering behavior.
2. `SortableRow` binds each row to `useSortableItem` and selects the appropriate reorder affordance.
3. `TicketStatusConfigRow` supplies the default loading representation when the list has no loaded records.

```mermaid
flowchart TD
    Host["Consuming Feature"] --> List["TicketStatusConfigList"]
    List --> State["Loading Scope"]
    List --> Sortable["SortableList"]
    Sortable --> Row["SortableRow"]
    Row --> Hook["useSortableItem"]
    Hook --> Desktop["Drag Handle"]
    Hook --> Touch["SortableMoveButtons"]
    Row --> Renderer["renderRow"]
    Renderer --> Custom["Host-Defined Configuration Row"]
    List --> Loading["LoadingItems"]
    Loading --> ConfigRow["TicketStatusConfigRow"]
```

### Runtime Ownership

| Concern | Owner | Behavior |
| --- | --- | --- |
| Record collection | Host application | Supplies `items` and updates them after a reorder. |
| Reorder callback | Host application | Receives the old and new DOM-order indexes. |
| List semantics and ordering | `SortableList` | Coordinates desktop drag-and-drop and keyboard behavior. |
| Per-row affordance | `SortableRow` and `useSortableItem` | Uses a drag handle when drag-and-drop is available, otherwise move buttons. |
| Normal row content | `renderRow` | Renders the host's ticket-status or other configuration row. |
| Loading representation | Features Ticket Status Config List | Renders four skeleton rows by default. |
| Loading interaction lock | `inert`, `aria-hidden`, and a no-op reorder callback | Prevents interaction while the empty list is loading. |

## Public API

### `TicketStatusConfigListProps<T>`

`TicketStatusConfigListProps<T>` is generic over a record type that contains at least an `id: string` property.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `T[]` | Yes | Records to render in DOM order. |
| `onReorder` | `(oldIndex: number, newIndex: number) => void` | Yes | Called when a record moves from one index to another. |
| `renderRow` | `(item: T, args: SortableRowRenderArgs) => ReactNode` | Yes | Renders one normal row using the supplied sortable state and controls. |
| `getItemLabel` | `(index: number) => string \| undefined` | No | Supplies an accessible label for a row and its touch move buttons. |
| `loading` | `boolean` | No | Indicates that the host is reading rows. Defaults to a falsy value. |
| `skeletonRows` | `number` | No | Number of skeleton rows to render when loading with no items. Defaults to `4`. |
| `className` | `string` | No | Additional classes appended to the module's vertical-list classes. |

The component also accepts the `useLoadingScope()` state from the surrounding loading context. The effective loading state is true when either the local `loading` prop or the loading scope is active.

### `SortableRowRenderArgs`

`renderRow` receives a `SortableRowRenderArgs` object for each loaded item.

| Property | Type | Description |
| --- | --- | --- |
| `dragHandleProps` | `SortableDragHandleProps` | Props and ref-related behavior for the desktop or keyboard drag handle. |
| `isDragging` | `boolean` | Indicates that the current row is actively being dragged. |
| `moveButtons` | `ReactNode \| null` | An up/down `SortableMoveButtons` pair when drag-and-drop is unavailable; otherwise `null`. |

The intended rendering rule is to place `moveButtons` where the reorder control belongs and not render a second grip beside it. The component deliberately makes the fallback mutually exclusive with the drag handle.

### `TICKET_STATUS_CONFIG_LIST_SKELETON_ROWS`

`TICKET_STATUS_CONFIG_LIST_SKELETON_ROWS` is the default value for `skeletonRows`. Its value is `4`, representing a typical unpaged configuration list.

## Normal Rendering Flow

When the effective loading state is false, the module passes the host's `onReorder` callback to `SortableList` and maps each item into a `SortableRow`.

```mermaid
sequenceDiagram
    participant Host as Consuming Feature
    participant List as Config List
    participant Sortable as Sortable List
    participant Row as Sortable Row
    participant Renderer as Row Renderer

    Host->>List: Provide items and callbacks
    List->>Sortable: Pass onReorder and optional labels
    loop Each item in DOM order
        List->>Row: Provide index, count, and label
        Row->>Row: Read sortable item state
        Row->>Renderer: Provide drag handle and moveButtons
        Renderer-->>Host: Render configured row
    end
    Sortable-->>Host: Report oldIndex and newIndex
    Host->>List: Update items
```

### Ordering Semantics

The reorder operation is based on DOM order and indexes, not on the uniqueness of record identifiers. The `id` is used as the React key, while `oldIndex` and `newIndex` identify positions in the rendered list. Consumers should therefore provide stable, unique IDs for predictable React reconciliation even though the implementation's reorder calculation is position-based.

The callback is intentionally not coupled to a persistence mechanism. A consumer can update local state immediately, persist the new order through its own API layer, or apply an optimistic update and recover from a failed save.

## Loading and Skeleton Behavior

The component uses one effective loading switch:

```text
loading = useLoadingScope() OR Boolean(loading prop)
```

When loading is true and `items` is empty, the module renders a skeleton list. When loading is true but items already exist, it continues rendering the existing rows instead of replacing them with skeletons. This avoids discarding useful content during a refresh.

```mermaid
flowchart TD
    Start["Render Component"] --> Read["Read Loading Scope"]
    Read --> Combine["Combine Scope and Prop"]
    Combine --> HasRows{{"Loading and Empty?"}}
    HasRows -->|"Yes"| Skeleton["Render Inert Skeleton List"]
    HasRows -->|"No"| Loaded["Render Loaded Items"]
    Skeleton --> SameList["Use SortableList with No-Op Reorder"]
    SameList --> SkeletonRows["Render Configurable Skeleton Rows"]
    Loaded --> NormalList["Use SortableList with Host Reorder"]
```

### Skeleton Details

Each skeleton row:

- Is created through `LoadingItems`.
- Uses the same `SortableRow` wrapper as a normal row.
- Receives the same drag-handle and touch-move-button shape as a real row.
- Renders `TicketStatusConfigRow` with `variant="custom"` and `loading` enabled.
- Uses no-op color-change and reorder handlers.

The outer skeleton container is marked inert and hidden from assistive technology. The sortable list also receives a no-op reorder callback. Together, these choices preserve layout and affordance geometry without allowing a user to drag, press, or activate controls against incomplete data.

## Interaction Model

### Desktop and Keyboard

`useSortableItem()` supplies `dragHandleProps`, `isDragging`, and `dragAndDropEnabled`. When drag-and-drop is available, `moveButtons` is `null`, allowing the host row to render the drag handle. The sortable primitives are responsible for the underlying drag and keyboard path.

The active row receives `relative z-10`. This raises a row above its siblings while it is being dragged, including the case where it moves downward and would otherwise be painted beneath later DOM siblings.

### Touch and Narrow Viewports

HTML5 drag events are not reliable on touch devices. When `dragAndDropEnabled` is false, `SortableRow` creates `SortableMoveButtons` with the current index, list count, and optional accessible label. The host should render this node as the row's reorder control and omit the drag grip in that mode.

```mermaid
flowchart LR
    RowState["Sortable Item State"] --> Available{{"Drag and Drop Available?"}}
    Available -->|"Yes"| Grip["Render Drag Handle"]
    Available -->|"No"| Buttons["Render Up and Down Buttons"]
    Grip --> Reorder["Sortable List Reorder"]
    Buttons --> Reorder
    Reorder --> Callback["Host onReorder"]
```

## Data and Control Flow

The data flow is intentionally unidirectional:

1. The host supplies an ordered `items` array.
2. Features Ticket Status Config List maps that array to sortable rows.
3. A user reorders a row through a drag handle or move buttons.
4. `SortableList` reports the old and new positions.
5. The host decides how to update and persist the array.
6. The host renders the next ordered `items` array.

```mermaid
flowchart TD
    Data["Ordered Items"] --> Render["Map Items to Rows"]
    Render --> Input["Drag, Keyboard, or Touch Action"]
    Input --> Sort["Resolve New Position"]
    Sort --> Event["onReorder(oldIndex, newIndex)"]
    Event --> Update["Host Updates State or Persists"]
    Update --> Data
```

## Example Integration Shape

The following example shows the intended boundary. The record type and row contents belong to the consuming feature.

```typescript
<TicketStatusConfigList
  items={statuses}
  onReorder={(oldIndex, newIndex) => moveStatus(oldIndex, newIndex)}
  getItemLabel={index => statuses[index]?.name}
  renderRow={(status, { dragHandleProps, isDragging, moveButtons }) => (
    <StatusRow
      status={status}
      dragHandleProps={dragHandleProps}
      isDragging={isDragging}
      moveButtons={moveButtons}
    />
  )}
/>
```

For a loading state, a host can provide `loading` and optionally override the skeleton count:

```typescript
<TicketStatusConfigList
  items={statuses}
  loading={isLoadingStatuses}
  skeletonRows={5}
  onReorder={handleReorder}
  renderRow={renderStatusRow}
/>
```

These examples describe the public contract only. The component does not prescribe a route, API endpoint, persistence format, or status vocabulary.

## Accessibility Considerations

Features Ticket Status Config List delegates sortable semantics to the shared sortable primitives while adding labels and loading safeguards at the module boundary.

- Use `getItemLabel` when a human-readable status or action name is available.
- Keep `moveButtons` in the row's reorder-control position and do not render it beside a drag grip when it is non-null.
- Treat `items` as the source of truth for row order.
- Do not expose loading skeletons as interactive content; the module applies `inert` and `aria-hidden` to the empty loading surface.
- Avoid using a loading row as if it were a real status row. Its handlers are intentionally no-ops.
- Preserve stable IDs so assistive-technology announcements and React reconciliation remain consistent across updates.

## Styling and Layout

The list uses a full-width vertical flex layout with the design-system extra-small spacing token between rows:

```text
flex w-full flex-col gap-[var(--spacing-system-xs)]
```

The optional `className` is merged with this base class through the shared `cn` utility. Row elevation during active dragging is applied only to the active wrapper, preventing unrelated rows from changing stacking behavior.

## Failure Modes and Edge Cases

| Situation | Result |
| --- | --- |
| Loading is true and `items` is empty | Inert skeleton list is rendered. |
| Loading is true and `items` is non-empty | Existing rows remain visible and interactive. |
| Loading is false and `items` is empty | An empty `SortableList` is rendered; no skeletons are inserted. |
| Drag-and-drop is unavailable | `moveButtons` contains the touch or narrow-layout reorder controls. |
| Drag-and-drop is available | `moveButtons` is `null`; the host uses the drag handle props. |
| `getItemLabel` is omitted | Rows and move buttons receive no optional label. |
| `skeletonRows` is omitted | Four skeleton rows are rendered. |
| A reorder callback is triggered | The host receives indexes and owns the state or persistence update. |

## Extension Guidance

When adding behavior around this module:

- Keep row-specific fields and validation in the host's `renderRow` implementation.
- Keep persistence and error recovery in the host's `onReorder` flow.
- Preserve the mutually exclusive drag-handle and move-button contract.
- Preserve the empty-loading distinction: skeletons are for an empty list, while already-loaded rows remain visible during refresh.
- Reuse the existing sortable primitives instead of introducing a second ordering implementation.
- If the row shape changes, update the loading row and the normal `renderRow` contract together so their controls remain aligned.

## Dependency Summary

Features Ticket Status Config List assembles the following library components from `@flamingo-stack/openframe-frontend-core`:

- `SortableList` for list-level reorder coordination.
- `SortableMoveButtons` for touch and narrow-layout reordering.
- `useSortableItem` and `SortableDragHandleProps` for per-row drag state and handle behavior.
- `LoadingItems` and `useLoadingScope` for loading-state composition.
- `TicketStatusConfigRow` for the default custom-row skeleton.
- `cn` for class-name composition.

The module is therefore a presentation and interaction adapter, not a standalone ticket-status data service. Its runtime behavior depends on the shared sortable and loading primitives supplied by the library artifact consumed by the OpenFrame OSS Frontend application.

## Source Reference

For the implementation and inline design rationale, see the verified source file in the OpenFrame OSS Library:

[Ticket Status Config List source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/ticket-status-config-list/ticket-status-config-list.tsx)
