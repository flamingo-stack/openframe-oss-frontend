# Chat Message Sources

## Overview

The Chat Message Sources module renders the source strip beneath an assistant answer. It turns the source rows embedded in a `ChatMessage` into grouped, interactive chips that let a user:

- Open the referenced record using the same destination resolution used by record cards and citations.
- Ask Mingo about an individual source row when a discussion action is available.
- See cited sources first and expand the remaining retrieved sources on demand.
- View a bounded fallback list of top retrieved sources when the answer contains no explicit citations.

The component is intentionally isolated from the rest of the chat surface so a live conversation and a host transcript viewer can render the same source presentation without loading the entire chat interface.

## Ownership and Source Location

The implementation is supplied by the OpenFrame OSS Library frontend artifact and consumed by this repository's web application.

- **Component:** `ChatMessageSources`
- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [chat-message-sources.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-message-sources.tsx)
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Responsibilities

`ChatMessageSources` has three primary responsibilities:

1. **Determine whether a source strip applies.** It accepts a `ChatMessage`, ignores non-assistant messages, and returns no UI when the message has no cited or retrieved source groups.
2. **Partition source groups for presentation.** It calls `splitCitedSources` and presents cited groups immediately while keeping uncited groups behind an expander.
3. **Delegate source behavior to shared infrastructure.** It resolves destinations, record links, icons, and discussion actions through the runtime, record-action, entity-card, and citation utilities rather than reproducing navigation rules locally.

It does not fetch sources, mutate the message, create chat turns, or decide which rows are citations. Those decisions are made earlier by the chat message and source-grouping utilities.

## Architecture Overview

The module is a presentation boundary between normalized chat message data and the record-navigation and discussion systems.

```mermaid
flowchart LR
    Message["ChatMessage"] --> Sources["ChatMessageSources"]
    Sources --> Split["splitCitedSources"]
    Split --> Cited["Cited Source Groups"]
    Split --> Uncited["Uncited Source Groups"]
    Cited --> Chips["SourceChips"]
    Uncited --> Chips
    Chips --> Chip["SourceChip"]
    Chip --> Runtime["Chat Runtime"]
    Chip --> Destination["Record Destination Resolver"]
    Destination --> Anchor["Record Anchor"]
    Destination --> Ask["Record Discussion Action"]
    Anchor --> Host["Host Navigation"]
    Ask --> Chat["Chat Discussion Flow"]
```

### Runtime Context

Each `SourceChip` obtains the required chat runtime with `useRequiredChatRuntime`. The runtime is passed to `resolveRecordDestination`, which produces the canonical CTA metadata for a source row. This keeps source chips consistent with record cards and citation links, including host-specific routing behavior.

### Shared Record Actions

`useRecordActions` supplies the host's record action handlers. When an `onDiscuss` callback is supplied to `ChatMessageSources`, it is merged into those handlers. The resulting action is created with `recordDiscussAction`, allowing a source chip to expose the same Ask Mingo or Display behavior offered by a record's action menu.

### Navigation

Openable sources use `RecordAnchor` with the target returned by `recordLinkTargetOf`. A source therefore follows the shared record navigation path rather than implementing a direct anchor or route. If no destination exists, the chip becomes a non-navigating label while retaining its discussion affordance when one is available.

## Rendering Flow

The rendering pipeline is deliberately small and deterministic.

```mermaid
flowchart TD
    Start["Receive ChatMessage"] --> Role{"Assistant message?"}
    Role -->|"No"| Empty["Render nothing"]
    Role -->|"Yes"| Memo["Split cited and uncited sources"]
    Memo --> Any{"Any source groups?"}
    Any -->|"No"| Empty
    Any -->|"Yes"| Render["Render source strip"]
    Render --> CitedCheck{"Cited groups present?"}
    CitedCheck -->|"Yes"| CitedFirst["Render cited chips"]
    CitedCheck -->|"No"| Fallback["Render top retrieved fallback"]
    CitedFirst --> Overflow{"Uncited rows remain?"}
    Overflow -->|"Yes"| Expander["Render expansion control"]
    Overflow -->|"No"| Complete["Finish"]
    Expander --> Complete
    Fallback --> Complete
```

## Component Contract

### `ChatMessageSources`

```typescript
function ChatMessageSources(props: {
  message: ChatMessage;
  onDiscuss?: (ref: ChatRef) => void;
}): React.ReactElement | null;
```

Behavior:

- Uses `useMemo` keyed by `message.parts` to calculate `{ cited, uncited }` through `splitCitedSources`.
- Returns `null` when `message.role` is not `assistant`.
- Returns `null` when both source collections are empty.
- Adds bottom padding around the source strip.
- Passes the optional discussion callback into `SourceChips` and then into each `SourceChip`.

The `onDiscuss` callback is an integration point for transcript and host surfaces. It allows the host to handle discussion navigation while the component continues to use the common record action model.

### `SourceChips`

`SourceChips` owns the source-list presentation state:

- `expanded` starts as `false` and is local to one message's source strip.
- Cited groups are always shown first.
- Uncited groups are rendered only after the user expands the strip.
- `hiddenCount` counts source rows, not source groups. The control therefore communicates the number of additional retrieved rows.
- The expanded list is capped visually at 200 pixels and becomes vertically scrollable.

When there are no cited groups, the component uses `FALLBACK_TOP_RETRIEVED` to show only the leading retrieved groups and labels the section **Top retrieved sources**. When citations exist, the section label is **Sources**.

### `SourceChip`

A source group is represented by one chip. A group can contain one row or multiple rows from the same table.

The chip derives:

- Its icon from the first row's resolved destination CTA.
- Its citation prefix from every numbered row in the group.
- Its visible label from the group label.
- Its Ask action from the first row for a non-table group, or separately for every row in a table group.

Citation numbers are formatted with `formatCitationIndices`. Groups with no citation numbers intentionally omit a citation prefix.

## Source Interaction Models

### Single-Row or Untabled Sources

For a group without `tableId`:

1. The component resolves the first row's destination.
2. If a target exists, the chip body is wrapped in `RecordAnchor`.
3. If no target exists, the chip body is a static label.
4. A trailing `SourceActionButton` is rendered for the row's discussion action when available.

This gives the source two independent affordances: the main chip opens the source, and the trailing action asks about it.

### Table-Grouped Sources

For a group with `tableId`, the main chip opens a non-modal `DropdownMenu` rather than navigating directly. Each row in the menu receives:

- A row label from `groupedRowLabels`.
- Its own resolved destination and icon.
- An Open action when `recordLinkTargetOf` returns a target.
- Its own Ask action when `recordDiscussAction` produces an enabled action.

The menu is intentionally non-modal. The thread can continue scrolling under the menu, and the portalled menu is not clipped by the chat thread or composer dock.

```mermaid
sequenceDiagram
    participant User as User
    participant Chip as Source Chip
    participant Resolver as Destination Resolver
    participant Menu as Source Row Menu
    participant Anchor as Record Anchor
    participant Actions as Record Actions

    User->>Chip: Select source chip
    Chip->>Resolver: Resolve group row destination
    alt Group has a table
        Resolver-->>Chip: Return row destinations
        Chip->>Menu: Open row menu
        User->>Menu: Select Open or Ask
        alt Open selected
            Menu->>Anchor: Navigate to record target
            Anchor-->>User: Show record in host navigation
        else Ask selected
            Menu->>Actions: Run row discussion action
            Actions-->>User: Start source-specific discussion
        end
    else Group has no table
        Resolver-->>Chip: Return first row destination
        alt Openable source
            Chip->>Anchor: Follow record target
        else Non-openable source
            Chip-->>User: Keep static label and optional Ask action
        end
    end
```

## Data and Grouping Model

The module consumes a normalized `ChatMessage` rather than a separate source API response. The source grouping utilities derive `SourceGroup` values from `message.parts`.

Conceptually, a group contains:

- A stable group key used as the React key.
- A display label.
- Optional table identity.
- One or more source rows.
- Optional citation numbers on individual rows.
- The row data needed by destination resolution and discussion actions.

The module does not assume that every retrieved row is cited. This distinction supports the default cited-first experience while preserving access to the broader retrieval set.

```mermaid
erDiagram
    CHAT_MESSAGE ||--o{ MESSAGE_PART : contains
    MESSAGE_PART ||--o{ SOURCE_GROUP : contributes
    SOURCE_GROUP ||--|{ SOURCE_ROW : groups
    SOURCE_ROW }o--o| CITATION : may_have
    SOURCE_ROW }o--o| RECORD_DESTINATION : resolves_to
    SOURCE_ROW }o--o| DISCUSSION_ACTION : offers
```

## Accessibility and Interaction Details

The implementation includes several accessibility and interaction safeguards:

- The expansion control is a button with `aria-expanded` that reflects the local expanded state.
- Its `aria-label` distinguishes between showing additional retrieved sources and showing fewer sources.
- Table-row Ask actions expose an accessible name and tooltip through the action label.
- Openable table rows use menu items with link semantics supplied by `RecordAnchor`.
- Non-openable rows are rendered as text rather than misleading interactive controls.
- Chip text is truncated visually while retaining a title for ordinary internal destinations.
- The component carries `data-loading-item` through `loadingItemProps`, preserving loading and streaming instrumentation on the chip frame.

## Layout and Visual Behavior

The source strip:

- Adds a top margin, top border, and top padding to separate sources from the answer body.
- Uses a wrapping flex layout so chips adapt to narrow chat widths.
- Uses compact chip styling with a secondary tone from `chatChipClass`.
- Limits expanded source content to a 200-pixel scrolling region.
- Limits table menus to the available viewport height, with a maximum height of 420 pixels and a width range suitable for row labels.
- Places the discussion action beside a non-table chip and beside each table row where supported.

## Failure and Empty States

The component fails closed rather than rendering an empty frame:

| Condition | Result |
|---|---|
| Message role is not assistant | No source strip |
| No cited or uncited source groups | No source strip |
| No citations but retrieved groups exist | Show up to `FALLBACK_TOP_RETRIEVED` groups under **Top retrieved sources** |
| Group has no openable destination | Show a static label; preserve Ask when available |
| Group has a table but a row has no destination | Show the row label and icon without an Open action |
| Discussion action is disabled or absent | Omit the Ask control |
| Source row has no citation number | Do not add a citation prefix |

## Integration with Chat Surfaces

The same component is suitable for two rendering contexts:

1. **Live chat:** An assistant message renders its source strip directly below the answer.
2. **Transcript viewing:** A stored answer can render the same component after its stored representation has been mapped to a `ChatMessage`.

Keeping this behavior in a dedicated module avoids coupling transcript viewers to the full chat composer, thread store, or streaming transport. Source presentation remains driven by message parts and shared runtime capabilities.

The module sits above the chat protocol and message model, but below the larger chat message row and message-parts presentation layers. It complements citation-specific components by presenting grouped record sources as a compact action surface rather than duplicating message-body rendering.

## Dependency Boundaries

The module relies on the following categories of collaborators from the OpenFrame frontend core:

| Dependency area | Collaborators | Role |
|---|---|---|
| Chat data | `ChatMessage`, `ChatRef` | Message and discussion-reference contracts |
| Source normalization | `splitCitedSources`, `SourceGroup`, `groupedRowLabels`, `sourceRowInputOf`, `sourceTitleOf` | Grouping, labels, and row extraction |
| Citation formatting | `formatCitationIndices` | Stable citation-number presentation |
| Runtime | `useRequiredChatRuntime` | Host-aware destination resolution |
| Record navigation | `resolveRecordDestination`, `recordLinkTargetOf`, `RecordAnchor` | Canonical record target and navigation behavior |
| Record actions | `useRecordActions`, `recordDiscussAction`, `SourceActionButton` | Ask or Display actions for source rows |
| UI primitives | `Button`, `DropdownMenu`, `loadingItemProps` | Expansion, table-row menus, and loading instrumentation |
| Styling | `chatChipClass` | Shared chat chip appearance |

The module should not replace these collaborators with local route construction, ad hoc icons, or independent action handlers. Doing so would cause source chips to diverge from record cards, citations, and host navigation.

## State and Performance Characteristics

- Source grouping is memoized against `message.parts`, avoiding repeated partitioning during unrelated parent renders.
- Expansion state is local and does not enter the chat store or message model.
- Each source group has a stable React key from `group.key`.
- Table row entries use `row.sourceId` as their key.
- Destination resolution occurs when a chip or table menu is rendered, ensuring that host runtime configuration is current.
- The component does not introduce network requests. Opening or discussing a source delegates subsequent work to the host navigation and chat action systems.

## Extension Guidance

When changing this module:

1. Preserve the assistant-only and empty-state guards.
2. Keep cited sources visible by default and uncited sources opt-in.
3. Treat citation numbers as row-level metadata; do not infer citations from group position.
4. Use `resolveRecordDestination` and `recordLinkTargetOf` for every open action.
5. Keep table-group behavior row-specific so each row can have a distinct destination and discussion action.
6. Preserve the optional `onDiscuss` integration callback for transcript and host surfaces.
7. Retain accessible labels for expansion and row-level Ask actions.
8. Avoid adding data fetching or chat-store state to this presentation component.

## Summary

Chat Message Sources is the reusable source-strip renderer for assistant answers. It combines citation-aware grouping, canonical record navigation, row-level discussion actions, and a cited-first disclosure model in a small client component. Its central design rule is consistency: source chips use the same destination and action infrastructure as the rest of the OpenFrame chat and record-card experience, while remaining lightweight enough for both live chat and saved transcript viewers.
