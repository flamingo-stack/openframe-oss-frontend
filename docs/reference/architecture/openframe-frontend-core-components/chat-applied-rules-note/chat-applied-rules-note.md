# Chat Applied Rules Note

The Chat Applied Rules Note module explains which saved memory rules and chat-local notes contributed to a chat answer. It is a client-side React component from the OpenFrame Frontend Core library and is rendered by applications that consume the library artifact. The note is intentionally compact: it remains hidden when there is no applicable memory, presents a summary control when memory exists, and reveals the individual entries on demand.

Source implementation: [applied-rules-note.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/applied-rules-note.tsx).

## Purpose and Responsibilities

Chat Applied Rules Note has four primary responsibilities:

- Display a concise memory-use indicator beneath or alongside a chat answer.
- Render saved rules and session notes supplied in the message snapshot.
- Lazily load saved rules when the message contains no embedded rule snapshot.
- Delegate host-specific labels, actions, opening behavior, and loading to the chat host extension.

The component is presentational and interaction-oriented. It does not create, update, or delete rules. It also does not make a network request directly; any asynchronous retrieval is provided through the host extension.

## Position in the System

The module belongs to the `chat` component family in the OpenFrame Frontend Core library. The application consumes that library through the pinned `@flamingo-stack/openframe-frontend-core` preview package. The component receives chat-protocol data and uses shared chat UI primitives for the disclosure control and expandable rows.

```mermaid
flowchart LR
    Protocol["Chat protocol applied-rules data"] --> Note["AppliedRulesNote"]
    Host["Chat host extensions"] --> Note
    Note --> UI["Button, BrainIcon, ExpandChevron"]
    Note --> Answer["Memory usage disclosure"]
    Library["OpenFrame Frontend Core library"] --> Note
    App["OpenFrame application"] --> Library
```

## Public Component API

### AppliedRulesNote

`AppliedRulesNote` accepts `AppliedRulesNoteProps`:

| Property | Source | Purpose |
| --- | --- | --- |
| `messageId` | `ChatAppliedRulesPart['data']` | Identifies the answer whose saved rules may need to be loaded. It also prevents stale asynchronous results from being displayed for another message. |
| `rules` | `ChatAppliedRulesPart['data']` | Optional saved-rule snapshot embedded in the message. When present, it is used instead of host loading. |
| `sessionNotes` | `ChatAppliedRulesPart['data']` | Optional chat-local notes embedded in the message. These are shown with a chat-only scope. |

The props type is a `Pick` of the applied-rules part data, so the component exposes only the fields needed to render this disclosure rather than the entire protocol object.

### Host Extension Contract

`useChatHostExtensions()` supplies the optional `appliedRules` host adapter. The component uses these host callbacks when available:

| Host capability | Usage |
| --- | --- |
| `load(messageId)` | Retrieves saved rules for a message when no `rules` or `sessionNotes` snapshot is present. |
| `scopeLabel(rule)` | Produces an application-specific scope label for a saved rule. The rule scope kind is used as a fallback. |
| `renderRuleActions(rule)` | Adds actions associated with a saved rule. |
| `renderSessionNoteActions(note)` | Adds actions associated with a session note. |
| `onOpen(rule)` | Makes a saved rule label interactive and opens the rule in the host application. |

All host capabilities are optional. This allows the component to render safely in applications that provide data but do not provide navigation or row actions.

## Rendering States

The component has three externally visible states:

1. **Empty:** It returns `null` when there are no saved rules and no session notes.
2. **Collapsed:** It renders a compact button with a brain icon, summary text, and chevron when memory exists.
3. **Expanded:** It renders a list of saved rules and notes after the button is activated.

The disclosure button exposes `aria-expanded` and `aria-controls`. Its generated list identifier comes from React `useId`, keeping the control associated with the corresponding list without requiring an identifier prop.

```mermaid
stateDiagram-v2
    [*] --> ResolveData
    ResolveData --> Empty: No rules and no notes
    ResolveData --> Collapsed: Memory exists
    Collapsed --> Expanded: User activates disclosure
    Expanded --> Collapsed: User activates disclosure
    Empty --> [*]
    Collapsed --> [*]
    Expanded --> [*]
```

## Data Resolution and Loading

The component distinguishes between a message snapshot and a retrievable message:

- `hasSnapshots` is true when either `rules` or `sessionNotes` is defined. In that case, the component uses the provided snapshot and does not call `host.load`.
- When neither field is defined, the component assigns `host.load` to `load` and starts an effect for the current `messageId`.
- The effect stores the result only while its request is current. Cleanup marks the request as inactive, preventing a late result from updating the component after the message changes or the component unmounts.
- A rejected load is ignored. The answer remains valid even when its explanatory rule list cannot be retrieved.
- Loaded rules are used only when the stored result has the same `messageId` as the current props.
- `sessionNotes` defaults to an empty list when it is absent. Saved rules likewise default to an empty list when no snapshot or loaded result is available.

```mermaid
flowchart TD
    Start["Receive messageId, rules, and sessionNotes"] --> Snapshot{{"Snapshot provided?"}}
    Snapshot -->|"Yes"| UseSnapshot["Use supplied rules and session notes"]
    Snapshot -->|"No"| HostLoad{{"Host loader available?"}}
    HostLoad -->|"Yes"| Load["Load rules for messageId"]
    HostLoad -->|"No"| EmptyLoad["Use empty loaded-rule list"]
    Load --> Result{{"Load succeeds?"}}
    Result -->|"Yes"| Match{{"Result belongs to current message?"}}
    Result -->|"No"| EmptyLoad
    Match -->|"Yes"| UseLoaded["Use loaded rules"]
    Match -->|"No"| EmptyLoad
    UseSnapshot --> Render["Resolve visible entries"]
    UseLoaded --> Render
    EmptyLoad --> Render
    Render --> Visible{{"Any rules or notes?"}}
    Visible -->|"No"| Hide["Render nothing"]
    Visible -->|"Yes"| Summary["Render collapsed summary"]
```

## User Interaction Flow

A user first sees a summary rather than the full rule text. The summary wording is determined by `memorySummary`:

- If at least one session note exists, the label is `Memory used in this answer`.
- Otherwise, the label is `Followed 1 saved rule` for one rule.
- For multiple saved rules, the label is `Followed N saved rules`.

Activating the button toggles the local `expanded` state. The expanded list renders saved rules first and session notes second. Each list item uses a stable key composed of its `id` and `revisionId`.

```mermaid
sequenceDiagram
    participant User
    participant AppliedNote as AppliedRulesNote
    participant Host as Chat host adapter
    participant UI as Chat UI primitives

    User->>AppliedNote: Render answer with applied-rules data
    AppliedNote->>Host: Load rules when no snapshot exists
    Host-->>AppliedNote: Rules or load failure
    AppliedNote->>UI: Render summary button
    User->>UI: Activate summary
    UI->>AppliedNote: Toggle expanded state
    AppliedNote->>UI: Render rules and session notes
    User->>UI: Select a saved rule
    AppliedNote->>Host: Invoke onOpen(rule), when provided
    Host-->>User: Open host-specific rule view
```

## Component Structure

The implementation is deliberately small and divides rendering into two layers:

### AppliedRulesNote

The top-level component owns:

- Host adapter lookup.
- Loaded-rule state.
- Disclosure state.
- The generated list identifier.
- Snapshot-versus-load selection.
- Empty-state suppression.
- Summary control and entry ordering.

### MemoryUsageRow

`MemoryUsageRow` is an internal layout helper. It renders the entry content and scope in a flexible column, then places optional actions at the end of the row. It accepts React nodes for the content, scope, and actions, so saved rules and session notes can share the same layout while retaining different behavior.

```mermaid
classDiagram
    class AppliedRulesNote {
        +messageId: string
        +rules: ChatAppliedRule[]
        +sessionNotes: SessionNote[]
        +expanded: boolean
        +render()
    }
    class ChatHostExtensions {
        +load(messageId)
        +scopeLabel(rule)
        +renderRuleActions(rule)
        +renderSessionNoteActions(note)
        +onOpen(rule)
    }
    class MemoryUsageRow {
        +children: ReactNode
        +scope: ReactNode
        +actions: ReactNode
        +render()
    }
    AppliedRulesNote --> ChatHostExtensions : reads optional adapter
    AppliedRulesNote --> MemoryUsageRow : renders entries
```

## Entry Presentation

### Saved Rules

For each saved rule, the component:

- Uses the rule's `id` and `revisionId` as the React key.
- Computes the scope with `host.scopeLabel(rule)` when available.
- Falls back to `rule.scope.kind` when no host labeler is supplied.
- Renders host-provided rule actions when available.
- Renders the rule text as a button when `host.onOpen` exists.
- Renders the rule text as non-interactive text when no open handler exists.

The interactive rule button is configured for compact, left-aligned, wrapping text so long rule content remains readable.

### Session Notes

For each session note, the component:

- Uses the note's `id` and `revisionId` as the React key.
- Displays the literal scope label `This chat only · Note`.
- Renders host-provided session-note actions when available.
- Displays the note text as non-interactive content.

Session notes therefore remain clearly distinct from saved rules, even though both use `MemoryUsageRow`.

## Failure and Edge-Case Behavior

- **No memory entries:** The component returns `null`, avoiding an empty disclosure affordance.
- **Partial snapshot:** If only `rules` or only `sessionNotes` is defined, the component treats the message as snapshot-backed and does not load missing data from the host. The absent collection becomes empty.
- **No host adapter:** Snapshot-backed content still renders. Without a host adapter, saved rules use their scope kind and cannot be opened or decorated with host actions.
- **Loader rejection:** The rejection handler intentionally does nothing. A failed explanation lookup does not remove or invalidate the answer.
- **Message changes during loading:** Cleanup and the message ID check prevent a previous message's rules from appearing under the new message.
- **Duplicate-looking entries:** Rule and note keys include both identifier and revision identifier, allowing revisions to be represented distinctly.
- **Long text:** Rule buttons allow wrapping, while the row content uses a minimum-width constraint to avoid forcing horizontal overflow.

## Accessibility and Styling

The disclosure uses a semantic button and list structure:

- `aria-expanded` communicates whether the list is open.
- `aria-controls` references the generated list ID.
- The expanded entries are contained in an unordered list with list items for each memory entry.
- The brain icon is decorative in context and is paired with visible summary text.
- Compact button variants and spacing tokens keep the note visually subordinate to the answer while preserving a keyboard-operable control.
- Saved rule text becomes a button only when the host can perform a meaningful open action.

Styling is expressed through the shared UI token system, including spacing variables and text color classes. The module does not define global CSS or maintain its own visual theme.

## Integration Guidance

Applications embedding Chat Applied Rules Note should:

1. Pass the applied-rules part data without transforming rule text or identifiers.
2. Prefer embedding `rules` and `sessionNotes` in the message when the protocol already contains a consistent snapshot.
3. Provide `appliedRules.load` when rules must be retrieved after message rendering.
4. Make `load` resolve to the rules for the requested `messageId` only.
5. Provide `scopeLabel` when raw protocol scope kinds are not suitable for the product UI.
6. Provide `onOpen` only when the application has a valid destination or editor for a saved rule.
7. Keep rule and note action renderers side-effect free during render; actions should perform work from their event handlers.
8. Preserve stable `id` and `revisionId` values so React reconciliation and revision display remain predictable.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation details:

- No output for empty rules and notes.
- Correct singular and plural saved-rule summaries.
- The session-note summary when notes are present.
- Snapshot rendering without calling `load`.
- Loading behavior when no snapshot is supplied.
- Ignoring rejected loads.
- Ignoring a late load result after the message ID changes.
- Expanded and collapsed accessibility attributes.
- Saved-rule fallback scope and host-provided scope labels.
- Presence or absence of the rule-open button based on `onOpen`.
- Rendering of separate rule and session-note actions.
- Stable rendering of entries with distinct revisions.

## Operational Boundaries

Chat Applied Rules Note is not the memory store, policy engine, or chat transport. It is a read-only disclosure surface over already-resolved applied-memory information. Rule persistence, authorization, retrieval, navigation, and action semantics remain responsibilities of the host application and the upstream chat protocol and extension contracts.

Because the component is shipped from OpenFrame Frontend Core, changes to its props or host extension expectations should be coordinated with consumers of the library artifact. The implementation source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), while this repository runs the consuming application integration.
