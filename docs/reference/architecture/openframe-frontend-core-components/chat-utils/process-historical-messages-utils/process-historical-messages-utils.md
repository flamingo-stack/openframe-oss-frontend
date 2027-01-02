# Process Historical Messages Utils

## Overview

The Process Historical Messages Utils module reconstructs a renderable chat thread from persisted Mingo `HistoricalMessage` rows. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The module's primary entry point is `processHistoricalMessages`, which replays persisted message data through the same decoder and chunk application path used by live chat updates.

The module also contains the shared DataTable implementation used by the frontend. These table components are exposed by the same upstream artifact and provide the table layout, loading, filtering, pagination, row interaction, infinite scrolling, and accessibility primitives used by application screens.

The historical-message implementation is maintained in the upstream library source:

- [Process historical messages source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/process-historical-messages.ts)
- [DataTable source directory](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table)

## Module Responsibilities

The module has two closely related responsibilities:

1. **Historical chat reconstruction**: Convert persisted rows into `ChatMessage` objects while preserving author identity, timestamps, attachments, email envelopes, context items, assistant metadata, tool outcomes, approvals, escalation state, applied rules, and stream sequence information.
2. **DataTable presentation infrastructure**: Render resilient card and grid tables with stable row identity, responsive columns, loading placeholders, filtering, sorting, pagination, infinite loading, row trees, column preferences, and keyboard-accessible interactions.

The first responsibility is a stateful replay pipeline. The second is a UI composition system. They are independent at runtime, but are documented together because the supplied module tree assigns both groups to Process Historical Messages Utils.

## Architecture Overview

```mermaid
flowchart TD
    HistoricalRows["Persisted HistoricalMessage rows"] --> HistoricalProcessor["processHistoricalMessages"]
    HistoricalProcessor --> RowClassification["Classify system, ticket, user, and assistant rows"]
    RowClassification --> UserMessages["User ChatMessage objects"]
    RowClassification --> SystemMessages["System ChatMessage objects"]
    RowClassification --> AssistantRows["Assistant rows"]
    AssistantRows --> Decoder["Mingo decoder"]
    Decoder --> UiChunks["Decoded UiChunk values"]
    UiChunks --> ChunkReducer["applyChunkToMessages"]
    ChunkReducer --> AssistantMessages["Replayed assistant ChatMessage objects"]
    AssistantRows --> Rules["Applied rules and session notes"]
    Rules --> ChunkReducer
    UserMessages --> Thread["Reconstructed chat thread"]
    SystemMessages --> Thread
    AssistantMessages --> Thread
```

For the DataTable side, the principal composition is:

```mermaid
flowchart LR
    TableHook["useDataTable"] --> TanStack["TanStack table instance"]
    TanStack --> TableRoot["DataTable root"]
    TableRoot --> Header["Header and controls"]
    TableRoot --> Body["Body and rows"]
    TableRoot --> Footer["Infinite footer"]
    TableRoot --> GridState["Grid geometry and preferences"]
    Header --> SortFilter["Sort and filter controls"]
    Body --> CardRows["Card rows"]
    Body --> GridRows["Grid rows"]
    Footer --> LoadStore["Load-more store"]
    LoadStore --> Body
```

## Historical Message Reconstruction

### Core Components

The historical-message portion is defined in the upstream `process-historical-messages.ts` file:

- `ProcessHistoricalMessagesResult` — result contract containing the reconstructed `messages` array.
- `processHistoricalMessages` — transforms ordered historical rows into the chat thread they represent.

The function accepts `HistoricalMessage[]` and optional `MessageProcessingOptions`. Important options include the assistant's display name, assistant type, assistant avatar, a chat-type filter, known approval statuses, and known escalation-offer states.

### Row Classification

Rows are processed in input order. A row can represent one or more logical entries, so classification happens before decoding:

- **System rows** flush any open assistant turn and become standalone system messages.
- **Ticket-file rows** become system messages containing an OpenFrame ticket-file receipt. Rows without a decodable receipt are skipped.
- **User rows** are identified by client, admin, or email ownership. They flush the assistant turn and become one or more user messages.
- **Assistant rows** extend the current assistant turn and are decoded into chunks.

A `chatTypeFilter` excludes rows before any other processing. This allows callers to reconstruct only the relevant conversation type without changing the persisted data.

### Assistant Turn Grouping

Assistant rows do not define their own turn boundary. The processor opens a turn when the first assistant-owned row is encountered and keeps adding rows until the next user row or the end of the input.

The open turn initially receives the first row's identifier. As rows are added, `lastRowId` advances. On flush, the final row identifier becomes the message identifier, which keeps React keys stable when historical pages are appended.

A turn that contains only source parts is removed. This prevents metadata-only or card-supporting tool rows from producing an empty visible assistant message.

### Decoder Replay

Each assistant row is decoded using `createMingoDecoder`. The processor creates a wire state whose clock is set to the row's normalized creation time. Decoded chunks are passed through `applyChunkToMessages`, matching the live-stream path rather than separately rebuilding the final message shape.

Start, finish, and abort chunks are ignored as turn-boundary signals because row order provides the boundary. A single-entry ticket event may receive the row's `lastChunkStreamSeq`; bundled rows do not apply that sequence to every entry because the sequence belongs to the final chunk in the row.

### Approval and Escalation State

Persisted history may not contain the row that records a resolution. The caller can supply authoritative state through `approvalStatuses` and `escalationOfferStates`:

- Answered approval responses are converted through `resolutionChunks`, retaining the resolver name and approved rule scope when available.
- Denied tool output is suppressed when the approval is already known to be answered.
- Pending escalation offers are replaced with a known external state when one is supplied.
- Approval requests can synthesize their known answer after the entry has been decoded, allowing the resolution to apply even when the corresponding result row is outside the fetched page.

This makes a partially fetched history visually agree with the current approval or escalation state.

### User, Email, and Attachment Data

User-owned rows preserve the row's author information:

- Client, admin, and email owners are mapped to user messages.
- Admin names are built from first and last name, with `Admin` as the fallback.
- Email senders use the sender's display name, address, or `Email` as fallback.
- Owner profile images become author avatars.
- Relative image URLs are deliberately passed through for downstream host resolution.

Email entries become a `data-email` part with direction, sender, recipients, copied recipients, subject, quoted text, delivery state, failure reason, and automatic-delivery state. Email or attachment-only rows receive an empty text part so the row still communicates that a message exists.

OpenFrame attachments are attached once, to the final body generated for a row. User context items are normalized to `{ type, id, label }`, using the identifier as the label because the persisted wire shape does not include one. Playbook commands are preserved in message metadata.

### Metadata Normalization

`isoOf` converts parseable timestamps to canonical ISO strings while preserving invalid timestamp strings rather than discarding them. Assistant metadata includes the configured assistant identity and optional avatar. Assistant-owned rows can additionally set the model, model label, provider, and highest persisted stream sequence.

Applied Mingo rules and session notes are appended as a `data-applied-rules` chunk after the row's normal entries have been decoded. This keeps the same reducer path responsible for rendering the replayed result.

### Historical Replay Flow

```mermaid
sequenceDiagram
    participant Caller as "Chat history caller"
    participant Processor as "processHistoricalMessages"
    participant Decoder as "Mingo decoder"
    participant Reducer as "applyChunkToMessages"
    participant Result as "Reconstructed thread"

    Caller->>Processor: Ordered HistoricalMessage rows and options
    Processor->>Processor: Filter by chat type
    Processor->>Processor: Classify each row
    Processor->>Decoder: Decode assistant entry with row metadata
    Decoder-->>Processor: UiChunk values
    Processor->>Reducer: Apply replayable chunks
    Reducer-->>Processor: Updated ChatMessage list
    Processor->>Reducer: Apply rules, notes, and known resolutions
    Processor->>Processor: Flush at user boundary or end
    Processor-->>Result: ChatMessage array
```

## DataTable Infrastructure

### Table Lifecycle

`useDataTable` wraps TanStack Table with frontend defaults. Server sorting and filtering are the default; client-side row models are enabled only when `clientSideSorting` or `clientSideFiltering` is set. The hook uses a stable core row model and returns a fresh proxy handle so React's compiler and consumers observe row changes even though TanStack mutates one table instance.

`DataTableRoot` provides the table instance and, for grid layouts, provides scroll, geometry, preference, settings, and load-more contexts. The root supports two layouts:

- **Cards**: each row is an independent responsive card.
- **Grid**: rows share a 48px columnar surface with horizontal scrolling, pinned utility columns, optional settings, and sticky headers.

### Stable Row Models

`getStableCoreRowModel` reuses a TanStack `Row` when the row item and identifier are unchanged. This is important for infinite lists: adding a page does not recreate and redraw every earlier row. Tables with sub-rows or grouping use TanStack's standard model because those features mutate row structure.

Consumers should keep `data`, `columns`, and feature state arrays reference-stable. The table wrapper can then preserve row and feature-model caches and allow memoized row components to work effectively.

### Grid Geometry and Preferences

Grid layout is calculated by `buildGridLayout`:

- Selection columns are first and pinned left.
- The first data column joins the left-pinned block on sufficiently wide desktop content.
- Action columns are last and pinned right.
- The final data column grows into unused width.
- If settings are enabled, a final settings utility column is added.
- Hidden and default-hidden columns are excluded while ensuring at least one data column remains.

Column widths, order, hidden columns, and explicitly shown default-hidden columns are held by `GridPrefsStore`. A `storageKey` persists the layout in browser storage. Resizing updates CSS geometry variables, avoiding a render of every row during a drag; persistence occurs when the resize ends.

The settings menu supports showing, hiding, reordering, reset-to-default, and optional auto-refresh. Hiding a column also clears its filter so a filter cannot continue narrowing a list through a control that is no longer visible.

### Headers, Filters, and Sorting

Card headers and grid headers share the same metadata contract. Column metadata can specify width, alignment, responsive hiding, sorting, filters, date filtering, hints, loading state, grid-specific cells, second-line loading, default visibility, and labels.

Filter state is stored under the column id or an explicit filter id. Multi-select filters compare values by direct equality or string representation. Extra filter sections encode values with a section prefix and can be split back into their own groups.

Sorting is consumer-owned. The header receives a sort descriptor and an `onSortChange` callback. `DataTableSortButton` makes the label keyboard reachable, while `DataTableSortStatus` announces sort changes through a live region.

### Loading, Empty, and Stable Layout States

`DataTableBody` and `DataTableGridBody` distinguish three states:

1. Loaded rows, optionally with sub-rows and padding rows.
2. Loading rows, using either generic skeletons or the real cell layout through `loadingCells`.
3. Empty state, using `DataTableEmpty` unless the host supplies custom content.

`minRows` reserves stable space for short pages. Card tables use invisible placeholder rows. Grid tables reserve the missing height below the bordered block. This avoids page movement when filters produce few or no rows.

The default empty state says “No results found” and “Try adjusting your search or filters.” Loading regions expose an accessible “Loading results” status, while skeleton rows remain decorative.

### Infinite Loading

`DataTableInfiniteFooter` watches a sentinel with `IntersectionObserver`. It selects the nearest scrolling parent so the lead distance is measured against the actual application scroller. During a next-page request, the footer communicates the requested skeleton-row count through `DataTableLoadMoreStore`; the body renders those rows inside its own spacing container.

If a fetch finishes without changing the visible or supplied loaded tail, automatic loading pauses and a `Load more` button appears. This prevents failed or empty responses from creating a tight request loop. Consumers that filter already-loaded pages should pass `loadedCount` so progress is measured against the unfiltered source list.

### Row Interaction and Trees

Rows can invoke `onClick` or act as links through `href`. Elements that should not activate the row carry `data-no-row-click`. Link mode includes careful capture and late cancellation so buttons, menus, selection controls, and portalled controls can perform their own actions without navigating the row.

`DataTableRowTree` adds lazy child loading, expansion state, indentation, row expanders, and Expand all / Collapse all. Open rows whose children are still loading reserve child-row slots, keeping the page height stable before and after the child data arrives.

### Accessibility and Responsive Behavior

The table uses semantic control patterns rather than viewport reads during rendering:

- Sort labels are keyboard controls with names that include their sort state.
- Filters and date menus are buttons with accessible labels.
- Resize handles expose separator roles and current widths.
- Loading regions announce state while skeletons are hidden from assistive technology.
- Focused controls scroll clear of pinned columns and edge gradients.
- Grid headers and bodies coordinate horizontal scroll positions.
- Responsive visibility is expressed through deterministic breakpoint classes so server render and first client paint agree.

## Dependencies and Runtime Context

The module is supplied at runtime by the pinned preview artifact `@flamingo-stack/openframe-frontend-core@0.0.1124` from the OpenFrame OSS Library. The historical processor relies on the library's chat protocol modules, including the decoder, wire-state construction, chunk reducer, message types, applied-rule helpers, attachment helpers, and approval mutation helpers.

The DataTable implementation relies on TanStack Table for row, column, filter, sort, expansion, and selection models. React provides context, memoization, layout effects, external-store subscriptions, and client rendering. The frontend's shared loading, navigation, styling, icon, and storage utilities provide the surrounding behavior.

## Operational Considerations

- Pass historical rows in their persisted chronological order. The processor uses adjacency to determine assistant-turn boundaries.
- Supply known approval and escalation state when history can be paginated or when resolution rows may be outside the fetched page.
- Keep table data and column references stable when using large or infinite tables.
- Use `loadedCount` with client-side narrowing in infinite tables.
- Mark row-internal controls with `data-no-row-click`.
- Use `rowHeightClassName` when a table requires a non-default card height so real rows, skeletons, and reserved rows agree.
- Treat source files as upstream library code: application-specific screens should compose the exported contracts rather than duplicate the reconstruction or table algorithms.

## Source References

All implementation references below are from the pinned OpenFrame OSS Library source used by this module:

- [Historical message processor](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/process-historical-messages.ts)
- [DataTable root and context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table/data-table.tsx)
- [DataTable hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table/use-data-table.ts)
- [Historical message processing source directory](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils)
- [DataTable source directory](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table)
