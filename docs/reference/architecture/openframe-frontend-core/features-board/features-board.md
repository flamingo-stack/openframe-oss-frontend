# Features Board

The Features Board module provides a reusable ticket workflow board for OpenFrame applications. It renders tickets in status-oriented columns, supports pointer drag-and-drop on capable desktop input devices, provides keyboard movement through the same placement model, and switches to a touch-friendly horizontal pager on narrow or touch-first devices.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/board.tsx). The consuming application owns ticket data and persistence through `BoardProps.onChange`; the board owns presentation, placement calculation, optimistic rendering, accessibility behavior, loading states, and input-mode selection.

## Purpose and Responsibilities

Features Board is designed around a single placement abstraction: a ticket points to a column and an insertion index among the other tickets in that column. Pointer drops, keyboard movement, insertion-line previews, and emitted changes all use that same model. This prevents the visual insertion point and the persisted move from disagreeing when a pointer crosses a card boundary.

The module is responsible for:

- Rendering ticket columns and ticket cards.
- Normalizing known ticket statuses into columns with `groupTicketsByStatus`.
- Resolving pointer drops into a `BoardChange`.
- Supporting keyboard lift, arrow-key navigation, commit, and cancellation.
- Applying short-lived optimistic moves until host-provided columns catch up.
- Showing approval requests inline on ticket cards.
- Loading each column incrementally with an intersection sentinel.
- Preserving scroll position when live ticket updates insert cards above the viewport.
- Persisting or remembering collapsed-column state.
- Selecting a drag board or touch board based on live device capabilities.

The module does not own the server mutation. A host receives the emitted change and supplies updated `columns` after its data layer accepts or rejects the move.

## Architecture Overview

```mermaid
flowchart TD
    Host["Host application"] --> Board["Board"]
    Board --> Mode["Input-mode selection"]
    Mode --> DragBoard["Desktop drag board"]
    Mode --> TouchBoard["Touch scroll-snap board"]
    DragBoard --> Columns["Board columns"]
    TouchBoard --> Columns
    Columns --> Header["Column headers"]
    Columns --> Cards["Ticket cards"]
    Cards --> Approval["Inline approval section"]
    DragBoard --> Aim["Aim and drop resolution"]
    Aim --> Change["BoardChange"]
    Change --> Host
    Host --> Data["Updated columns"]
    Data --> Optimistic["Pending-move reconciliation"]
    Optimistic --> Columns
```

### Runtime Dependency

The implementation runs from the OpenFrame OSS Library artifact consumed by this repository. Its board files use shared library primitives for drag-and-drop, ticket status tags, loading scopes, date formatting, avatars, icons, color utilities, and chat approval rendering. The board-specific source files are:

- [`aim.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/aim.ts)
- [`board.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/board.tsx)
- [`board-column.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/board-column.tsx)
- [`board-column-header.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/board-column-header.tsx)
- [`ticket-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/ticket-card.tsx)
- [`touch-board.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/touch-board.tsx)

## Public Data Model

The public model is defined in [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/types.ts).

### Board Props

`Board` accepts a `BoardProps` object with these important inputs and callbacks:

- `columns`: ordered `BoardColumnDef` values containing ticket lists and column behavior flags.
- `onChange`: required callback receiving a `BoardChange` after a valid pointer or keyboard move.
- `onLoadMore`: optional callback used when a column's next page enters its intersection margin.
- `onAddTicket` and `onArchiveColumn`: optional column actions.
- `getTicketHref`: optional ticket navigation resolver.
- `renderAssignSlot`: optional host-provided assignee control.
- `onApprove` and `onReject`: optional approval handlers.
- `collapseStorageKey` and `initialCollapsed`: persistence and initial state for collapsed columns.
- `loadMoreRootMargin`, `laneEndInset`, and `className`: scrolling and layout customization.

A host should keep callback identities stable where practical, especially for card rendering and assignment controls, because the board memoizes columns and cards to avoid broad rerenders during drag interaction.

### Ticket Data

`BoardTicket` contains the ticket identity and presentation data: title, display-ready ticket number, status, device hostnames, organization, priority, assignees, tags, creation time, new-message state, escalation state, owning AI agent, a single live-activity indicator, and an optional pending approval request.

Activity kinds are `ai-working`, `user-typing`, `waiting-external`, and `stale`. The consumer selects the one signal that should be displayed; the board does not arbitrate competing signals.

### Column Data

`BoardColumnDef` contains the column identity, label, color, tickets, optional total and paging state, and behavior controls:

- `system` uses the standard card surface instead of a color tint.
- `dropDisabled` prevents drops into the column.
- `dragDisabled` prevents cards in the column from being lifted.
- `allowedFromColumns` restricts which source columns may enter it.
- `archivable` enables the archive action in the header.
- `statusKey` lets custom column IDs use a canonical ticket-status appearance.

`BoardChange` reports `ticketId`, source and destination column IDs, and both neighboring IDs: `afterTicketId` and `beforeTicketId`. The host can use these values to persist either a status change, a reorder, or both.

## Input-Mode Selection

```mermaid
flowchart TD
    Start["Board receives columns"] --> Query["Evaluate drag-and-drop media query"]
    Query --> Unknown{{"Capability known?"}}
    Unknown -->|"No"| Shell["Inert pre-hydration board shell"]
    Unknown -->|"Yes"| Desktop{{"Pointer, hover, and width support drag?"}}
    Desktop -->|"Yes"| Drag["Drag board"]
    Desktop -->|"No"| Touch["Touch board"]
    Shell --> Hydrate["Hydration completes"]
    Hydrate --> Query
```

`Board` uses the shared drag-and-drop media query and a live media-query hook. Before hydration has established the answer, it renders an inert shell with the same lane geometry but no drag effects. This avoids registering desktop drag behavior on a touch device and avoids painting an empty board during hydration.

The drag board is intended for pointer devices with suitable width and hover support. The touch board intentionally registers no drag-and-drop monitor, drop targets, auto-scroll handlers, or keyboard lift. Instead, it displays full-height lanes in a horizontal `scroll-snap` track, with the next lane partially visible as navigation affordance.

## Column and Card Rendering

`BoardColumn` is memoized. It renders a header, a scrollable body, loading cards, empty state, ticket cards, a load-more sentinel, and optional column-level drop behavior. Adjacent system columns can visually join into a continuous strip. Collapsed columns render as narrow vertical lanes.

`BoardColumnHeader` displays a canonical `TicketStatusTag` when the status is known and otherwise falls back to the configured column color. It can expose information, collapse, archive, and add-ticket actions. Its collapsed form uses vertical writing mode for the status label and keeps the ticket count visible.

`TicketCard` is also memoized and separates the visual body from interaction behavior:

- `TicketCardBody` renders the title, device and organization context, priority, agent mark, assignees, tags, ticket metadata, escalation marker, activity, new-message marker, and approval row.
- `TicketCardView` renders the same visual card without drag-and-drop or board context. The drag board uses it for the short landing animation.
- `TicketCard` switches between a skeleton and the interactive card based on loading scope or a null ticket.

The card uses the browser's native drag image, produced from a clone of the current card DOM. During a drag, the source card remains in place with reduced opacity and the destination is communicated by an insertion line rather than by moving cards or opening layout gaps.

## Placement and Drop Resolution

The placement pipeline is deliberately shared by pointer and keyboard input.

```mermaid
sequenceDiagram
    participant Pointer as "Pointer or keyboard"
    participant Aim as "Aim model"
    participant Preview as "Insertion preview"
    participant Resolve as "Drop resolver"
    participant Host as "Host application"
    Pointer->>Aim: Identify column and insertion index
    Aim->>Preview: Draw line or keyboard target
    Pointer->>Resolve: Commit the selected target
    Resolve->>Aim: Convert target to the same slot model
    Aim->>Host: Emit BoardChange
    Host-->>Pointer: Return updated columns
```

### Aim Model

`BoardAim` has `columnId` and `index`. The index is measured among tickets other than the ticket being moved, so it remains stable when the source ticket is still present in its original lane. The related helpers provide these operations:

- `laneOf` finds the current column.
- `initialAim` records the ticket's current position.
- `aimFromTarget` converts a ticket or lane drop target into an insertion index.
- `moveAim` moves the index with Up and Down, or searches eligible columns with Left and Right.
- `aimAnchor` converts an index into the ticket and edge used to draw the insertion line.
- `aimToChange` converts an aim into a `BoardChange`, returning `null` when the ticket would remain in the same effective position.

`resolveBoardDrop` is the pointer-drop adapter. It reads the innermost target, delegates target-to-slot conversion to the aim helpers, and emits no change for an outside-board drop or a no-op.

### Drop Targets and Geometry

The whole expanded lane is a drop target, including its header and padding. Individual cards are also sticky drop targets. A lane target resolves the nearest card by live vertical geometry and attaches the closest edge; an empty lane appends the ticket. `nearestCardIn` and `cardById` use live DOM rectangles and opaque-ID comparisons rather than embedding ticket IDs in selectors.

`DropAimContext` publishes one board-wide answer to cards. Cards only render a line when both the target column and target ticket match, preventing duplicate lines when the source ticket is temporarily present in two independently updating lane queries. `isSameAim` suppresses redundant rerenders while the pointer remains within the same logical slot.

## Keyboard Accessibility

On the drag board, a focusable ticket card can be lifted with Space when dragging is enabled. Once lifted:

- Arrow keys move within a column or across eligible columns.
- Left and Right skip columns that reject the ticket.
- Space or Enter commits the move.
- Escape cancels and restores the original aim.
- The board announces lift, position, cancellation, and drop results through a polite live region.
- The insertion line is scrolled into view after each keyboard move.

Keyboard movement does not write one server change per arrow key. It accumulates a local aim and calls `onChange` once when the user drops the ticket.

## Optimistic Moves and Reconciliation

After a valid move, `Board` stores a `PendingMove` and derives a display view with `applyPendingMove`. This makes the card appear in its destination immediately while the host processes `onChange`. Untouched columns retain their object identity where possible, allowing memoized lanes to skip rerendering.

`hasMoveSettled` determines when the host's raw `columns` have caught up:

- For a cross-column move, the ticket must be absent from its source column while present in the destination.
- For a reorder within one column, the ticket's preceding neighbor must match `afterTicketId`.

The board stops standing in for the host as soon as the move is settled. If the host never reflects the change, the pending view expires after two seconds and the board returns to the host's data. This prevents a failed mutation from appearing successful indefinitely.

The pointer-drop handoff also uses a short portal-based landing preview. The source card's geometry is measured at drag start, a static `TicketCardView` is placed at the release point, and it glides into the committed slot for 160 milliseconds. The real card is hidden only while that preview covers it.

## Loading, Paging, and Scroll Stability

Each expanded column owns a vertical scroll container. `BoardColumn` supports three loading states:

1. Initial loading renders a page-sized set of ticket skeletons. The default page size is 20.
2. Loaded empty columns render an empty state and, during an active pointer aim, can render the insertion line directly.
3. Incremental loading renders a trailing skeleton and observes a sentinel with `IntersectionObserver` using `loadMoreRootMargin`.

`useLaneScrollAnchor` records each card's `offsetTop` and compensates `scrollTop` when a list change shifts the visible anchor card. Native scroll anchoring is disabled on the lane to avoid double correction. The board also registers lane-local vertical auto-scroll and board-level horizontal or page-level auto-scroll only on the drag board.

## Column Collapse and Persistence

`useBoardCollapse` chooses between two state modes:

- With `collapseStorageKey`, the map is stored in local storage and survives remounts and input-mode changes.
- Without a storage key, the map is held in memory and initialized from `initialCollapsed`.

The hook exposes stable `toggle` and `setCollapsed` callbacks. A collapsed column is not a valid drop destination, and its header omits add-ticket and archive actions. On touch layouts, the collapsed state becomes a narrow snap-track stop.

## Ticket Approval Interaction

`BoardTicketApproval` is collapsed by default and appears when a ticket has `pendingApproval`. The row distinguishes client approval from technician or administrator approval:

- Client approval uses a neutral pending indicator and the “Pending client approval” label.
- Administrative approval uses a shield and the “Technician approval required” label.

Expanding the row mounts the shared `ApprovalBatchMessage` component from the library. Approval and rejection callbacks receive the request ID, while `TicketCard` adapts them to the host's ticket-aware callback signature.

## Theming and Visual Rules

`color-utils.ts` provides `tintOnDark`, which blends a column's configured hex color at 10% over the dark `#161616` background. Non-system columns use this tint as their lane background. System columns use the standard card surface. Ticket cards use the column color for new-message tags and, when present, the card border.

The board relies on shared OpenFrame design tokens for spacing, typography, borders, focus outlines, loading skeletons, status tags, and iconography. Custom statuses use their supplied color when no canonical status variant can be resolved.

## Host Integration Guidance

A host integrating Features Board should:

1. Build ordered `BoardColumnDef` values and pass stable ticket IDs.
2. Supply a stable `onChange` that persists status and ordering according to `BoardChange`.
3. Return refreshed columns after mutation so pending reconciliation can settle.
4. Set `dropDisabled`, `dragDisabled`, and `allowedFromColumns` consistently with server authorization.
5. Provide `onLoadMore` when columns are paginated, and update `hasMore`, `isLoadingMore`, and `tickets` from the host data layer.
6. Pass stable callbacks for assignment, approval, rejection, and navigation where possible.
7. Use `collapseStorageKey` when users should retain lane preferences.
8. Provide `laneEndInset` when a floating composer or bottom overlay could cover the final card.
9. Treat touch mode as status-change/navigation oriented: it intentionally does not call `onChange` from drag interaction because no drag interaction exists there.

## Failure and Boundary Behavior

The board intentionally treats these situations as no-ops or safe fallbacks:

- A drop outside all board targets emits no change.
- A drop on the ticket's current effective slot emits no change.
- An unknown target column or missing target ticket resolves to the end of the target lane when the lane itself is valid.
- A missing neighbor during optimistic insertion places the ticket at the end until host data replaces it.
- A host move that is never acknowledged expires after the pending timeout.
- A collapsed, disabled, or unauthorized destination is skipped by keyboard movement and rejected by pointer drop targets.
- A missing ticket or missing destination column leaves the supplied column data unchanged during optimistic application.

## Source Coverage

The implementation details described here are based on the supplied core components from the OpenFrame OSS Library. The board's principal source files are linked in the architecture section, with supporting algorithms in:

- [`color-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/color-utils.ts)
- [`drop-aim.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/drop-aim.ts)
- [`lane-geometry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/lane-geometry.ts)
- [`pending-move.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/pending-move.ts)
- [`resolve-drop.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/resolve-drop.ts)
- [`use-board-collapse.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/use-board-collapse.ts)
- [`use-lane-scroll-anchor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/board/use-lane-scroll-anchor.ts)
