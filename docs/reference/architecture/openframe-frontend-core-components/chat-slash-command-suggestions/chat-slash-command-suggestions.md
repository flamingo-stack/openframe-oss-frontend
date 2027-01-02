# Chat Slash Command Suggestions

The Chat Slash Command Suggestions module provides the interactive command palette shown while a person types a slash command in the chat composer. It renders an ordered set of arranged commands, keeps keyboard and pointer selection synchronized, highlights the typed query, exposes command-specific actions on the active row, and preserves the composer caret when a suggestion is clicked.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`slash-command-suggestions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/slash-command-suggestions.tsx).

## Purpose and Scope

Chat Slash Command Suggestions is a presentation and interaction component. It does not discover commands, arrange command sections, execute commands, or submit chat turns. The host supplies the already arranged rows and callbacks that connect selection to the composer and command system.

Its responsibilities are to:

- Render nothing when there are no suggestions.
- Display section headings and row counts for the supplied arrangement.
- Render command identity, description, command syntax, argument hints, and icons.
- Bold matching query text in both the human-readable label and slash syntax.
- Track the highlighted row through keyboard-driven state or pointer hover.
- Keep keyboard-selected rows visible without fighting pointer movement.
- Expose command actions only on the highlighted row.
- Provide menu semantics and keyboard guidance for assistive technologies and users.

## Architectural Position

The module sits between the chat composer and the shared OpenFrame UI primitives. The composer owns the query, highlighted index, and command callbacks. The component owns the menu presentation and the small amount of transient interaction state needed to distinguish pointer highlighting from keyboard highlighting.

```mermaid
flowchart LR
    Composer["Chat Composer"] -->|"rows, query, highlighted index"| Suggestions["Chat Slash Command Suggestions"]
    Composer -->|"onSelect and onAction"| Suggestions
    Suggestions -->|"selection callbacks"| Composer
    Suggestions --> Rows["Arranged Slash Commands"]
    Suggestions --> MenuUI["Context Menu UI"]
    Suggestions --> Highlight["Match Highlight"]
    Suggestions --> Icons["Icon Resolver"]
    Suggestions --> Escape["Escape Layer"]
    Suggestions --> Hints["Key Hints"]
```

The module belongs to the frontend-core library rather than defining an application-specific command registry. This makes the same interaction contract available to OpenFrame hosts while allowing each host to provide its own command data and dispatch behavior.

## Core Components

### `SlashCommandSuggestions`

`SlashCommandSuggestions` is a client-side React component that renders the complete menu. It accepts an immutable list of `ArrangedSlashCommand<SlashCommandSummary>` rows. The arrangement determines both the drawing order and which heading owns each command row.

The component uses the following shared primitives:

- `ContextMenuHeading` renders section labels and their computed counts.
- `ContextMenuActiveRow` renders each selectable command row and its active state.
- `MatchHighlight` emphasizes the query in command labels and slash syntax.
- `Button` renders action controls such as Recent, Search, or Find.
- `EscapeLayer` provides the surrounding escape-to-close interaction layer.
- `KeyHints` renders the footer guidance for moving, choosing, and closing.
- `resolveIcon` maps a command icon name to the icon component used by the row.
- `cn` combines the default positioning and visual classes with the optional host class.

### `slashRowId`

`slashRowId(menuId, index)` returns a stable DOM id in the form `menuId-row-index`. The host editor can use these ids as `aria-activedescendant` targets when the highlighted suggestion changes.

```typescript
const rowId = slashRowId('chat-slash-menu', 2)
// chat-slash-menu-row-2
```

## Public Interface

The component accepts the following props:

| Prop | Type | Role |
| --- | --- | --- |
| `id` | `string` | Menu id. It is used by the rendered menu and as the prefix for row ids. |
| `rows` | `readonly ArrangedSlashCommand<SlashCommandSummary>[]` | Rows in their final display order, including section ownership metadata. |
| `query` | `string` | Text typed after the slash. Defaults to an empty string and controls match highlighting. |
| `highlightedIdx` | `number` | Zero-based index of the currently highlighted row. |
| `onHover` | `(idx: number) => void` | Synchronizes pointer movement with the host's highlighted index. |
| `onSelect` | `(cmd: SlashCommandSummary) => void` | Handles a row click or the host's Enter behavior. |
| `onAction` | `(cmd: SlashCommandSummary, actionId: SlashCommandActionId) => void` | Optional handler for actions shown on the active row. |
| `className` | `string` | Optional class override, commonly used to change placement. |

The component does not mutate `rows` or the highlighted index. State transitions remain controlled by the host, which makes the menu compatible with a composer keyboard controller and with externally supplied command dispatch.

## Rendering Model

### Empty State

When `rows` is empty, `SlashCommandSuggestions` returns `null`. The host can therefore keep the component mounted without creating an empty overlay or an unnecessary accessibility node.

### Menu Container

For a non-empty input, the component renders a menu with:

- The supplied `id`.
- `role="menu"`.
- The accessible label `Slash command suggestions`.
- A scrollable body with a maximum height.
- An optional `className` appended to the default absolute, above-composer placement.
- A footer containing the `↑↓`, `↵`, and `esc` key hints.

The menu listens for `mousedown` and prevents the default browser behavior. This keeps focus and the caret in the composer while still allowing the subsequent click handler to select the command.

### Section Headings

Each row can carry a heading and an `under` index identifying its section. The component computes the number of rows belonging to every heading from the complete `rows` array. A heading is rendered only where the arrangement places it, and the count is passed to `ContextMenuHeading`.

This means section counts reflect the visible, already-filtered rows rather than the total command registry. Empty sections are naturally absent because no heading row is supplied for them.

### Command Rows

Each command row contains:

- An icon resolved from `cmd.iconName`.
- A label using `cmd.label`, falling back to `cmd.id`.
- A description from `cmd.description`.
- The slash command text, formatted as `/<command-id>`.
- An optional argument hint appended to the syntax.
- A highlighted state derived from `idx === highlightedIdx`.

The query is passed to `MatchHighlight` for both the label and command syntax. The syntax matcher receives the slash-prefixed query so the displayed `/` participates in the same visual match behavior as the command text.

## Selection And Interaction Flow

```mermaid
flowchart TD
    Start["User types after slash"] --> HostFilter["Host filters and arranges commands"]
    HostFilter --> Render["Render ordered suggestion rows"]
    Render --> Input{{"Keyboard or pointer?"}}
    Input -->|"Arrow keys"| Keyboard["Host updates highlighted index"]
    Keyboard --> Scroll["Component scrolls active row into view"]
    Input -->|"Pointer moves"| Pointer["Component calls onHover"]
    Pointer --> Stable["Active row follows pointer without forced scroll"]
    Input -->|"Enter or row click"| Select["Component calls onSelect"]
    Select --> Complete["Host writes command prefix and continues input"]
    Input -->|"Action button"| Action["Component calls onAction"]
    Action --> CommandAction["Host performs command-specific action"]
    Input -->|"Escape"| Close["Escape layer closes the menu"]
```

### Keyboard Highlighting

The component observes `highlightedIdx` and `rows` in an effect. Unless the most recent highlight came from a pointer move, it locates the row with `aria-current="true"` and calls `scrollIntoView({ block: 'nearest' })`. This keeps keyboard navigation visible while avoiding unnecessary jumps.

The code checks that `scrollIntoView` exists before calling it. That accommodates renderers and test DOMs that do not implement browser scrolling.

### Pointer Highlighting

A `pointermove` on a row calls `onHover` only when that row is not already highlighted. Before doing so, the component records that the highlight originated from the pointer. The next highlight effect consumes this marker and skips scrolling.

This distinction prevents two undesirable behaviors:

1. A resting pointer does not cause the list to jump when rows move beneath it.
2. A pointer-selected row is not immediately scrolled as though it had been selected from the keyboard.

### Selection

Clicking a row invokes `onSelect(cmd)`. The component does not write to the editor itself; the host is responsible for inserting the command text, typically including a trailing space so the person can continue entering arguments.

### Row Actions

Actions are rendered only when all of the following are true:

- The row is highlighted.
- `onAction` was supplied.
- The command has one or more actions.

An action button stops propagation before calling `onAction(cmd, action.id)`. This prevents the button click from also selecting the entire row. Actions occupy the row's trailing area in place of the normal command syntax while keeping the row height stable.

## Accessibility Contract

The component models suggestions as a menu rather than a listbox. Each row is a menu item, and the highlighted row is marked with `aria-current="true"`. A row receives a section group id when it belongs to a heading, allowing the shared row primitive to associate the row with its section context.

The editor that owns the menu should coordinate with the component using the following contract:

1. Set the editor's `aria-controls` to the menu `id`.
2. Point `aria-activedescendant` to `slashRowId(id, highlightedIdx)` when a row is active.
3. Keep the host highlighted index aligned with the visual row order.
4. Use the same arranged rows for keyboard movement and rendering.

Interactive action buttons are supported inside a menu row. This is why the implementation intentionally does not model each command as an ARIA `option` in a listbox.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Editor as Chat Composer
    participant Host as Command Host
    participant Menu as Slash Command Suggestions
    participant UI as Shared Menu Primitives

    Editor->>Host: Read slash query
    Host->>Host: Filter and arrange command summaries
    Host->>Menu: Pass rows, query, highlighted index, callbacks
    Menu->>UI: Render headings, rows, icons, highlights, footer
    Editor->>Host: Arrow key or pointer movement
    Host->>Menu: Update highlighted index
    Menu->>Menu: Scroll active row when keyboard selected
    Editor->>Menu: Enter or click
    Menu->>Host: onSelect(command)
    Host->>Editor: Insert command text
    Editor->>Menu: Click row action
    Menu->>Host: onAction(command, action id)
```

## Layout And Styling

The default layout is an absolute panel above the composer:

- `bottom-full` places it above the input.
- `left-0 right-0` makes it match the host width.
- `z-50` places it above nearby content.
- `max-h-[26rem]` limits the menu height.
- The inner body provides vertical scrolling and overscroll containment.
- The card border, background, rounded corners, and shadow use OpenFrame design tokens.

A host can supply `className` to change positioning or sizing without replacing the component. The component's row-level layout remains delegated to `ContextMenuActiveRow`, so command suggestions share the visual behavior of the context picker.

## Integration Guidance

A typical host integration supplies controlled state and delegates command insertion and actions to its own chat command logic:

```tsx
<SlashCommandSuggestions
  id="chat-slash-menu"
  rows={arrangedRows}
  query={slashQuery}
  highlightedIdx={highlightedIdx}
  onHover={setHighlightedIdx}
  onSelect={command => insertSlashCommand(command.id)}
  onAction={(command, actionId) => runSlashCommandAction(command, actionId)}
/>
```

The host should ensure that:

- `rows` contains the exact order used by keyboard navigation.
- `highlightedIdx` is valid for the current rows whenever the menu is visible.
- The editor's active-descendant id is generated with `slashRowId`.
- Query filtering and section arrangement happen before rendering.
- The selection callback preserves the intended command syntax and caret position.
- Action callbacks do not depend on row selection, because action clicks are stopped from bubbling to the row.

## State And Lifecycle Details

The component has no persistent application state. Its local refs support DOM behavior only:

| Local value | Purpose |
| --- | --- |
| `headingId` | Generates a unique prefix for heading ids during the component instance. |
| `listRef` | Locates the scrollable list and active row. |
| `pointerMovedRef` | Records whether the latest highlight came from pointer movement. |

The scroll effect runs when either `highlightedIdx` or `rows` changes. This handles both navigation and changes to the filtered command set. If the list becomes empty, rendering stops before the menu is created.

## Failure Boundaries And Non-Responsibilities

Chat Slash Command Suggestions deliberately leaves several concerns to its host:

- It does not fetch or cache slash commands.
- It does not define command authorization or availability rules.
- It does not perform command execution.
- It does not own editor text or caret state.
- It does not decide how commands are grouped or sorted.
- It does not provide a custom empty-state message.
- It does not guarantee that an icon name resolves to a particular visual; that mapping belongs to `resolveIcon`.

These boundaries keep the module deterministic and make it suitable for a composer that may receive commands from different backends or runtime configurations.

## Testing Considerations

Tests and host-level checks should cover:

- `slashRowId` produces the expected id for representative menu ids and indexes.
- Empty rows render no menu.
- Labels fall back to command ids when labels are absent.
- Query text is passed to both label and slash syntax highlighting.
- Section counts include only rows assigned to each section.
- Only the highlighted row exposes actions.
- Action clicks call `onAction` without also calling `onSelect`.
- Pointer movement calls `onHover` and does not trigger active-row scrolling.
- Keyboard highlight changes scroll the active row into view when the DOM supports it.
- Mouse down preserves editor focus while click still selects the command.
- Menu and row accessibility attributes remain aligned with the host editor's active descendant.

## Summary

Chat Slash Command Suggestions is a controlled, accessible slash-command palette for the OpenFrame chat composer. Its core design is a clear separation of concerns: the host supplies arranged command data and owns command state, while the component supplies stable rendering, query highlighting, synchronized keyboard and pointer behavior, row actions, scrolling, and menu semantics. This keeps command completion predictable for users and reusable across OpenFrame chat surfaces.
