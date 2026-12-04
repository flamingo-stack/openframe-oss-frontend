# Chat Slash Command Suggestions

The Chat Slash Command Suggestions module provides the autocomplete dropdown for slash commands in the OpenFrame chat composer. It renders a filtered set of `SlashCommandSummary` records, keeps keyboard and pointer highlighting synchronized, and delegates command selection and action dispatch to the host application.

The module is implemented by `SlashCommandSuggestions` in the shared OpenFrame frontend library. The consuming application supplies the command data and callbacks; the component owns presentation, icon selection, row interaction, and menu accessibility semantics.

## Purpose And Scope

The Chat Slash Command Suggestions module is a presentational and interaction boundary between the chat composer and the command registry. Its responsibilities are to:

- Return no UI when the filtered command collection is empty.
- Render each command as an onboarding-style card inside an autocomplete menu.
- Highlight the row identified by `highlightedIdx`.
- Report pointer movement through `onHover`.
- Report row-body selection through `onSelect`.
- Render server-declared action buttons only when `onAction` is supplied.
- Resolve command icons using the current icon registry, with a legacy source-based fallback.
- Preserve accessible menu semantics while allowing action buttons inside each row.

It does not own the input value, filtering algorithm, highlighted-index state, arrow-key navigation, command execution, or routing. Those behaviors remain with the chat composer or its host integration.

## Location And Ownership

The component is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The implementation source is [slash-command-suggestions.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/slash-command-suggestions.tsx).

The module has one documented core component:

- `SlashCommandSuggestions`

Its visual row is assembled from `MingoOnboardingCard`. Command records and source metadata come from the shared chat component types, while icon lookup uses the shared icon library.

## Architecture Overview

The component sits below the chat composer and above the shared card and icon primitives. The host remains the source of state and behavior.

```mermaid
flowchart TD
    Host["Chat Composer Host"] -->|"commands and callbacks"| Suggestions["SlashCommandSuggestions"]
    Suggestions -->|"one card per command"| Card["MingoOnboardingCard"]
    Suggestions -->|"iconName lookup"| Registry["Shared Icon Registry"]
    Suggestions -->|"legacy source fallback"| SourceResolver["Consumer Source Icon Resolver"]
    Suggestions -->|"selection and action events"| Host
    Card -->|"visual row and action buttons"| Menu["Accessible Menu"]
```

The component is intentionally stateless. A parent normally owns the following values:

- The filtered `commands` array.
- The current `highlightedIdx`.
- The input text and cursor position.
- The mapping from action identifiers to application behavior.
- Any source-specific icon resolver needed for legacy command records.

## Component Contract

### `SlashCommandSuggestions`

`SlashCommandSuggestions` accepts the following props:

| Prop | Shape | Required | Behavior |
| --- | --- | --- | --- |
| `commands` | `SlashCommandSummary[]` | Yes | Filtered commands to render. An empty array causes the component to return `null`. |
| `highlightedIdx` | `number` | Yes | Zero-based index used for the highlighted row and `aria-current`. |
| `onHover` | `(idx: number) => void` | Yes | Called when the pointer enters a row. |
| `onSelect` | `(cmd: SlashCommandSummary) => void` | Yes | Called by a row-body click or by Enter or Space on a row. |
| `resolveSourceIcon` | `(sourceId: string) => SlashCommandSourceMeta \| undefined` | No | Legacy icon and label fallback, used only when `iconName` is absent. |
| `onAction` | `(cmd: SlashCommandSummary, actionId: SlashCommandActionId) => void` | No | Receives explicit action-button events. If absent, action buttons are not rendered. |
| `className` | `string` | No | Additional positioning or styling classes, such as placing the menu above the composer. |

The component applies its own layout classes: it is absolutely positioned above the input by default, has a high stacking order, constrains vertical height, scrolls vertically, and uses a rounded bordered card surface. The optional `className` allows the host to adapt placement without replacing the base layout.

### Command Data

Each command is represented by `SlashCommandSummary`. The fields used directly by this module are:

| Field | Purpose In The Dropdown |
| --- | --- |
| `id` | Raw command identifier and final fallback title. It is also used as the React row key and in the slash-command label. |
| `description` | Secondary explanatory text displayed by the card. |
| `argumentHint` | Optional argument syntax appended after the command identifier. |
| `label` | Preferred human-readable row title. |
| `iconName` | Preferred icon-registry key. |
| `primarySourceId` | Legacy source identifier used for icon and label fallback. |
| `actions` | Ordered action definitions used to create inline buttons when `onAction` is available. |

Additional summary fields such as `category` and `displayOrder` belong to the shared command model but are not read by this component. Filtering and ordering must therefore happen before rendering.

## Rendering Behavior

### Empty State

When `commands.length` is zero, the component returns `null`. It does not render an empty menu, loading state, or placeholder. The host can use this behavior to hide the dropdown while the user has not entered a recognized slash-command prefix or while filtering produces no matches.

### Container

For a non-empty command list, the component renders a `div` with:

- `role="menu"`.
- `aria-label="Slash command suggestions"`.
- A scrollable maximum-height region.
- A bordered, rounded card surface.
- Bottom spacing so it can sit above the composer.
- Any caller-provided `className` merged with the defaults.

### Command Rows

Each command is rendered as a `div` with:

- `role="menuitem"`.
- `tabIndex={-1}` because focus and arrow-key ownership remain with the parent input.
- `aria-current="true"` only for the highlighted row.
- A pointer-enter handler that reports its index through `onHover`.
- A click handler that calls `onSelect(cmd)`.
- A key handler that treats Enter and Space as row selection.

The row body is represented by `MingoOnboardingCard`, which gives the suggestions dropdown the same visual language as the Mingo onboarding cards. The highlighted row receives `bg-ods-bg-hover` in addition to the card transition classes.

### Labels And Slash Syntax

The visible title is resolved in this order:

1. `cmd.label`.
2. `legacyMeta.label`, if a legacy source resolver returns metadata.
3. `cmd.id`.

The right-side slash label is built as follows:

- With an argument hint: `/<id> <argumentHint>`.
- Without an argument hint: `/<id>`.

This keeps the command syntax visible while allowing the title to remain human-readable.

## Icon Resolution

Icon selection has an explicit compatibility order:

1. `cmd.iconName` is passed to `resolveIcon`, which uses the shared icon registry and falls back to `FileIcon` when no icon is found.
2. If `iconName` is missing, `primarySourceId` is passed to the optional `resolveSourceIcon` callback. A returned `SlashCommandSourceMeta.Icon` is rendered as the legacy icon.
3. If neither route produces a legacy icon, the registry result from step one remains the rendered icon.

The current registry is authoritative whenever `iconName` is present. The legacy resolver is deliberately not consulted in that case, preventing old source mappings from overriding newer command metadata.

```mermaid
flowchart TD
    Start["Command summary"] --> HasName{{"iconName present?"}}
    HasName -->|"yes"| Registry["resolveIcon(iconName)"]
    HasName -->|"no"| HasSource{{"primarySourceId and resolver available?"}}
    HasSource -->|"yes"| Legacy["resolveSourceIcon(primarySourceId)"]
    HasSource -->|"no"| RegistryDefault["resolveIcon(undefined)"]
    Legacy --> LegacyIcon{{"legacy icon returned?"}}
    LegacyIcon -->|"yes"| UseLegacy["Render legacy icon"]
    LegacyIcon -->|"no"| RegistryDefault
    Registry --> UseRegistry["Render registry icon"]
    RegistryDefault --> UseRegistry
```

The legacy metadata also participates in title fallback, but only when `cmd.label` is absent.

## Interaction Flow

The component exposes two distinct interaction paths. Row-body interaction selects the command, while an explicit action button dispatches a command action.

```mermaid
sequenceDiagram
    participant User as User
    participant Menu as Suggestions Menu
    participant Host as Chat Host
    participant Card as Onboarding Card

    User->>Menu: Move pointer over row
    Menu->>Host: onHover(index)
    Host-->>Menu: Render updated highlightedIdx
    User->>Card: Click row body
    Card->>Menu: Row click bubbles
    Menu->>Host: onSelect(command)
    Host-->>Host: Pre-fill or execute host behavior
    User->>Card: Click explicit action button
    Card->>Card: Stop propagation
    Card->>Host: onAction(command, actionId)
```

The action-button `stopPropagation` behavior is important: clicking an action does not also invoke the row's default `onSelect` behavior.

## Event Ownership And Keyboard Behavior

Arrow-key navigation is intentionally not implemented here. The component comment and implementation assign arrow-key ownership to the parent input, which updates `highlightedIdx` and causes the menu to re-render. This avoids competing focus and navigation models between the composer and the dropdown.

Supported row activation is:

- Pointer click on the row body: calls `onSelect`.
- Enter on the row: prevents the browser default and calls `onSelect`.
- Space on the row: prevents the browser default and calls `onSelect`.
- Pointer enter: calls `onHover`.
- Explicit action button click: stops propagation and calls `onAction` when supplied.

The rows are not made directly focusable. The host should keep the input focused if it owns keyboard navigation, or provide a separate focus strategy if its integration requires moving focus into the menu.

## Action Button Behavior

Action buttons are derived only when both conditions are true:

- `onAction` is defined.
- `cmd.actions` contains at least one action.

Each action is mapped to a card action containing its identifier, label, and a click callback. The callback forwards the command and action identifier to the host. If `onAction` is undefined, `actions` is passed as `undefined`, so the card renders no action buttons rather than inert controls.

The action array order is preserved. The component does not interpret action identifiers; the host owns the dispatch mapping for behaviors such as browse, search, or find.

## Accessibility Model

The outer element uses `role="menu"` rather than `role="listbox"`. This is a deliberate choice because the rows can contain interactive action buttons, while ARIA 1.2 does not allow interactive descendants inside a conventional `role="option"` pattern.

Accessibility characteristics include:

- A stable accessible label: `Slash command suggestions`.
- Menu-item semantics for each row.
- `aria-current="true"` for the visually highlighted row.
- Keyboard activation for Enter and Space.
- Non-focusable rows so the parent input can own arrow-key navigation.
- Native button semantics for explicit card actions supplied by `MingoOnboardingCard`.

The host is responsible for synchronizing its highlighted index with the current input state and for ensuring that the menu is shown and hidden at appropriate times.

## Data And Control Flow

```mermaid
flowchart LR
    Input["Composer input"] --> Filter["Host filtering"]
    Filter --> Data["SlashCommandSummary[]"]
    Data --> Render["SlashCommandSuggestions"]
    Cursor["Host highlightedIdx"] --> Render
    Render --> Hover["onHover"]
    Hover --> Cursor
    Render --> Select["onSelect"]
    Render --> Action["onAction"]
    Select --> Prefill["Host pre-fill or command handling"]
    Action --> Dispatch["Host action mapping"]
```

No network request or persistence operation occurs in this component. If command summaries originate from a server registry, loading, caching, filtering, and refresh behavior belong to the surrounding chat or command infrastructure.

## Integration Guidance

A typical host integration should:

1. Build or receive the filtered `SlashCommandSummary[]` list.
2. Keep `highlightedIdx` within the rendered array bounds.
3. Pass an `onHover` callback that updates the highlighted index.
4. Pass an `onSelect` callback that applies the host's default command behavior, commonly pre-filling `/<id> ` and placing the cursor at the end.
5. Pass `onAction` when command action buttons should be available.
6. Handle arrow keys on the composer input rather than expecting this component to navigate.
7. Supply `resolveSourceIcon` only for legacy summaries that do not yet provide `iconName`.
8. Use `className` only for host-specific placement or additional styling.

The component does not validate command identifiers, action identifiers, labels, or descriptions. The host or command registry should provide normalized, safe display data.

## Process Flow

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Visible: commands become non-empty
    Visible --> Visible: pointer enters row
    Visible --> Visible: highlightedIdx changes
    Visible --> HostSelection: row body activated
    Visible --> HostAction: action button activated
    HostSelection --> Hidden: host closes or replaces suggestions
    HostAction --> Visible: host keeps menu open
    Visible --> Hidden: commands become empty
    HostSelection --> [*]
    HostAction --> [*]
    Hidden --> [*]
```

The transition after an action is host-defined. An action may leave the menu open for refinement or close it after navigation or execution.

## Edge Cases And Failure Modes

- **Empty commands:** No DOM is produced, so the host should not rely on a menu element being present when there are no matches.
- **Out-of-range highlighted index:** No row receives `aria-current` or the highlighted background if the index does not match a rendered row. The host should clamp or reset the index when filtering changes.
- **Missing `iconName`:** The component attempts the legacy source resolver, then still renders the registry's default icon.
- **Missing legacy source metadata:** The row remains usable and falls back to the command identifier for its title when no label is available.
- **Missing `onAction`:** Action buttons are omitted even if the command contains action definitions.
- **Empty action array:** No action buttons are generated for that row.
- **Clicking an action:** Propagation is stopped, preventing an accidental second call to `onSelect`.
- **Duplicate command identifiers:** The implementation uses `cmd.id` as the React key, so command registries should provide unique identifiers in the filtered list.
- **Long descriptions or labels:** The card applies its own typography and title truncation behavior; the host should still provide concise display strings for predictable dropdown sizing.

## Testing Considerations

Tests for an integration should verify both the component contract and the host behavior around it:

- Empty commands render nothing.
- Each command renders its preferred label, description, and slash syntax.
- Argument hints appear after the command identifier.
- `iconName` takes precedence over the legacy resolver.
- Legacy icon and label fallbacks work when `iconName` is absent.
- The highlighted row receives the hover styling and `aria-current`.
- Pointer entry reports the correct index.
- Row click, Enter, and Space call `onSelect` once.
- Action buttons call `onAction` with the expected command and identifier.
- Action-button clicks do not call `onSelect`.
- The absence of `onAction` produces no action controls.
- Parent-owned arrow-key navigation updates the rendered highlight without requiring row focus.

## Summary

Chat Slash Command Suggestions is a reusable, stateless autocomplete surface for slash commands. It combines shared command metadata, centralized icon resolution, and the Mingo onboarding card design while leaving filtering, state, navigation, and command execution to the host. Its most important integration guarantees are the icon precedence rules, the separation between row selection and action dispatch, and the menu semantics required for rows that contain interactive buttons.
