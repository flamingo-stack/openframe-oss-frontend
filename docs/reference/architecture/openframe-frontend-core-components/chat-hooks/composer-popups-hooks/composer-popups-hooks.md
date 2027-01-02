# Composer Popups Hooks

The Composer Popups Hooks module coordinates the transient popups displayed by the chat composer. It combines slash-command suggestions with record selection, keeps those surfaces aligned with editor focus, and translates a selected or dismissed record into the composer draft.

The module is implemented by `useComposerPopups` in the OpenFrame Frontend Core library. In this application, it runs through the `@flamingo-stack/openframe-frontend-core` dependency and is consumed by chat-composer hosts in the web application.

Source: [use-composer-popups.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-composer-popups.ts)

## Responsibilities

The hook provides one state-and-actions interface for two composer popup surfaces:

- The slash-command list, opened when slash suggestions are available and contain at least one row.
- The record picker, opened by the command identified in the current draft when that command accepts a record.

It also owns the interaction rules that are easy for individual popup components to get wrong:

- Focus moving between the editor and either popup remains inside the composer.
- Leaving the composer closes its focused state.
- Returning to the composer clears a prior slash-list dismissal and reopens the record picker when appropriate.
- Pressing Escape can dismiss the slash list for the current draft.
- Selecting or closing the record picker updates the draft and returns focus to the editor.

## Architecture Overview

`useComposerPopups` is an orchestration hook rather than a visual component. The host supplies draft and slash-suggestion state, while the hook derives popup visibility and exposes event handlers for the editor wrapper and picker controls.

```mermaid
flowchart LR
    Host["Chat Composer Host"] --> Hook["useComposerPopups"]
    Hook --> Slash["Slash Command Popup"]
    Hook --> Picker["Record Picker Popup"]
    Hook --> Editor["Composer Editor"]
    Hook --> Command["useRecordCommand"]
    Hook --> Capability["useCanPickRecords"]
    Command --> Draft["Draft and Listed Commands"]
    Capability --> Picker
    Slash --> Hook
    Picker --> Hook
    Hook --> Draft
```

The hook is part of the OpenFrame Frontend Core artifact rather than a local implementation in this repository. The application supplies the surrounding composer and popup renderers; the library supplies the interaction contract and draft-writing behavior.

## Public API

### Composer Popups Input

`ComposerPopupsInput` contains the state and callbacks needed to derive popup behavior:

| Field | Type | Purpose |
| --- | --- | --- |
| `draft` | `string` | Current editor value. It is used to identify the active record command and to remember the draft dismissed by Escape. |
| `slashCommands` | `SlashCommandsProp \| undefined` | Available slash commands and the optional record-selection callback. |
| `slashPrefix` | `string \| null` | Text currently typed after the slash. `null` means that slash suggestions are not active. |
| `slashCount` | `number` | Number of slash-suggestion rows currently available. |
| `listedCommands` | `ReadonlyMap<string, SlashCommandSummary>` | Commands displayed or resolved by the slash list. |
| `applyValue` | `(next: string) => void` | Writes a new value into the editor. |
| `focusEditor` | `() => void` | Restores focus to the composer editor after a picker operation. |

### Composer Popups Result

`useComposerPopups` returns `ComposerPopups`:

| Field | Type | Purpose |
| --- | --- | --- |
| `composerFocused` | `boolean` | Whether focus is currently inside the composer wrapper or one of its popups. |
| `onComposerFocus` | `() => void` | Focus handler for the wrapper around the editor and popup surfaces. |
| `onComposerBlur` | `(event: FocusEvent<HTMLDivElement>) => void` | Blur handler that ignores focus transitions to descendants of the wrapper. |
| `slashOpen` | `boolean` | Whether the slash-command list should be rendered open. |
| `dismissSlash` | `(draft: string) => void` | Records the draft for which the slash list was dismissed. |
| `recordCommand` | `RecordCommand \| null` | The parsed command that currently expects a record, or `null` when no such command is active. |
| `canPickRecord` | `boolean` | Whether the host can list records for the active command's record source. |
| `pickRecord` | `(record: PickedRecord) => void` | Applies a selected record and restores editor focus. |
| `closeRecordPicker` | `(query: string) => void` | Closes the picker while preserving the typed query in the draft and restores editor focus. |

The returned object deliberately keeps rendering concerns outside the hook. Popup components only need to bind the event handlers, inspect derived state, and invoke the actions when a user makes a choice.

## Popup Visibility Rules

### Slash List

The slash list is open only when all of the following conditions hold:

1. The composer is focused.
2. `slashPrefix` is not `null`, meaning slash-suggestion mode is active.
3. The current draft is different from the draft recorded by `dismissSlash`.
4. `slashCount` is greater than zero.

In logical form:

```text
slashOpen = composerFocused && slashPrefix !== null && slashDismissed !== draft && slashCount > 0
```

The dismissal is draft-specific. If the draft changes after Escape, the old dismissal no longer suppresses the list. If focus leaves and later returns, the dismissal marker is cleared as part of `onComposerFocus`.

### Record Picker

The hook delegates command parsing and picker lifecycle to `useRecordCommand`. Its result is exposed as `recordCommand`, and its record source is passed to `useCanPickRecords` to derive `canPickRecord`.

The hook does not independently decide which command accepts a record. That responsibility remains with the command-resolution helper, keeping command parsing separate from focus and popup coordination.

## Focus Management

Focus is tracked in both React state and a ref:

- `composerFocused` is returned to the render tree and drives visibility.
- `composerFocusedRef` prevents repeated focus work when focus events bubble or are delivered more than once.

When the wrapper receives focus for the first time, the hook:

1. Marks the composer as focused.
2. Clears the slash-list dismissal marker.
3. Calls `reopenRecordPicker` so a picker closed by an earlier interaction can be available again.

When the wrapper blurs, the hook checks `event.relatedTarget`. If the next focused node is still contained by the wrapper, the transition is between the editor and a popup and the composer remains focused. Otherwise, it marks the composer as unfocused.

```mermaid
stateDiagram-v2
    [*] --> Outside
    Outside --> Inside : focus enters wrapper
    Inside --> Inside : focus moves to editor or popup
    Inside --> Outside : focus leaves wrapper
    Outside --> Inside : focus returns
    Inside --> SlashDismissed : Escape dismisses slash list
    SlashDismissed --> Inside : draft changes
    SlashDismissed --> Inside : focus leaves and returns
```

This containment check is important for combobox behavior: moving from the editor to a popup must not close the popup merely because the editor itself lost focus.

## Record Selection And Draft Writing

`pickRecord` first verifies that a record command is still active. If no command exists, the action is a no-op.

For an active command, the flow is:

1. Dismiss the record picker through `dismissRecordPicker`.
2. Give `slashCommands.onPickRecord`, when provided, the command and selected record.
3. If the callback does not handle the selection, serialize the record into the command form with `writeCommandArgument`.
4. Add a trailing space when the selected command belongs to `PLAYBOOK_GROUP_SOURCE`; this permits the next record argument to be entered for a playbook.
5. Apply the resulting value to the editor.
6. Restore editor focus on the next animation frame.

The callback is an extension point for hosts that need custom selection handling. The fallback path preserves the generic command-argument format supplied by the chat protocol.

```mermaid
sequenceDiagram
    participant User
    participant Picker
    participant Hook
    participant Host
    participant Editor
    User->>Picker: Select record
    Picker->>Hook: pickRecord(record)
    Hook->>Hook: Dismiss record picker
    Hook->>Host: onPickRecord(command, record)
    alt Host handles selection
        Host-->>Hook: Selection handled
    else Default serialization
        Hook->>Hook: writeCommandArgument(form, command id, record value)
        Hook->>Hook: Append space for playbook group
        Hook->>Host: applyValue(next draft)
    end
    Hook->>Editor: Focus on next animation frame
```

## Closing The Record Picker

`closeRecordPicker(query)` supports closing without selecting a record. The searched text is retained rather than discarded:

1. If no record command is active, return without changing the draft.
2. Dismiss the picker.
3. Compare `query` with the command's original `typed` value.
4. If the query changed, serialize it into the command form with `writeCommandArgument` and apply it.
5. Restore focus to the editor on the next animation frame.

This allows a user to close the picker while keeping the words they searched for as the command argument that is submitted or edited later.

```mermaid
flowchart TD
    Start["Close record picker"] --> Active{{"Active record command?"}}
    Active -->|"No"| Stop["Leave draft unchanged"]
    Active -->|"Yes"| Dismiss["Dismiss picker"]
    Dismiss --> Compare["Compare query with typed text"]
    Compare --> Changed{{"Query changed?"}}
    Changed -->|"No"| Focus["Restore editor focus"]
    Changed -->|"Yes"| Write["Serialize query as command argument"]
    Write --> Apply["Apply updated draft"]
    Apply --> Focus
```

## Component Interaction

The primary interaction boundary is the composer wrapper. The host should attach the focus and blur handlers to an element that contains both the editor and its popup elements. Attaching the handlers only to the editor would make a transition into a popup look like a complete composer blur.

```mermaid
flowchart TD
    Wrapper["Composer Wrapper"] --> EditorNode["Editor"]
    Wrapper --> SlashNode["Slash List"]
    Wrapper --> RecordNode["Record Picker"]
    EditorNode -->|"focus and blur events"| FocusHandlers["onComposerFocus and onComposerBlur"]
    SlashNode -->|"Escape"| DismissAction["dismissSlash"]
    RecordNode -->|"selection"| PickAction["pickRecord"]
    RecordNode -->|"close"| CloseAction["closeRecordPicker"]
    FocusHandlers --> HookState["Composer Popup State"]
    DismissAction --> HookState
    PickAction --> HookState
    CloseAction --> HookState
```

## End-To-End Data Flow

The hook receives two kinds of information: editor-derived state and command-list state. It emits presentation state and mutations back to the host.

```mermaid
flowchart LR
    DraftInput["Editor Draft"] --> Resolver["useRecordCommand"]
    SlashInput["Slash Prefix and Count"] --> SlashState["slashOpen Derivation"]
    Listed["Listed Commands"] --> Resolver
    Resolver --> RecordState["recordCommand"]
    RecordState --> CapabilityCheck["useCanPickRecords"]
    CapabilityCheck --> CanPick["canPickRecord"]
    FocusEvents["Wrapper Focus Events"] --> FocusState["composerFocused"]
    FocusState --> SlashState
    SlashState --> SlashPopup["Slash Popup Visibility"]
    RecordState --> RecordPopup["Record Popup State"]
    RecordPopup --> Selection["pickRecord or closeRecordPicker"]
    Selection --> Apply["applyValue"]
    Selection --> Refocus["focusEditor"]
```

## Integration Guidance

A composer host integrating this hook should:

1. Keep the editor draft as the source of truth and pass its setter as `applyValue`.
2. Pass the slash prefix, row count, and listed command map from the slash-suggestion layer.
3. Place `onComposerFocus` and `onComposerBlur` on a wrapper containing the editor and both popup surfaces.
4. Render the slash list only when `slashOpen` is true.
5. Render or enable record selection according to `recordCommand` and `canPickRecord`.
6. Call `dismissSlash` with the current draft when the slash list handles Escape.
7. Call `pickRecord` for a selected `PickedRecord`.
8. Call `closeRecordPicker` with the picker query when the picker closes without a selection.
9. Ensure the supplied `focusEditor` targets the actual editable element.

A minimal host wiring shape is:

```typescript
const popups = useComposerPopups({
  draft,
  slashCommands,
  slashPrefix,
  slashCount,
  listedCommands,
  applyValue: setDraft,
  focusEditor,
});

return (
  <div
    onFocus={popups.onComposerFocus}
    onBlur={popups.onComposerBlur}
  >
    {/* Render the editor and popup surfaces inside this wrapper. */}
  </div>
);
```

The example shows the required ownership boundary; actual popup and editor components remain the responsibility of the host.

## Edge Cases And Invariants

- **No active record command:** `pickRecord` and `closeRecordPicker` return without changing the draft.
- **Custom record handling:** When `onPickRecord` handles a selection, the generic fallback draft-writing path is skipped.
- **Playbook group selection:** A successful fallback selection from `PLAYBOOK_GROUP_SOURCE` receives a trailing space so another argument can follow.
- **Unchanged close query:** Closing with the same query avoids an unnecessary draft write.
- **Popup-to-popup focus movement:** A related target contained by the wrapper does not clear `composerFocused`.
- **Repeated focus events:** The ref guard avoids repeating reopen and reset work while the composer is already focused.
- **Draft-specific slash dismissal:** The slash list remains dismissed only for the draft passed to `dismissSlash`.
- **Delayed refocus:** Selection and close operations use `requestAnimationFrame` so the picker can finish its state transition before the editor is focused.

## Dependency Boundary

The module is supplied by the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend. The repository ecosystem records the frontend-core package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The implementation source is therefore maintained in the library repository, while application chat-composer hosts provide the runtime inputs and render the resulting popup state.

The hook also relies on adjacent chat-core contracts for slash commands, picked records, command argument serialization, record-command resolution, and record-source capability checks. Those contracts are intentionally represented as typed inputs and outputs so popup coordination does not duplicate command parsing or record data loading.

## Maintenance Notes

When changing this module, preserve the following behavioral contract:

- Do not treat a blur into a descendant popup as leaving the composer.
- Keep slash dismissal tied to the draft value rather than to a timer.
- Keep record selection extensible through `slashCommands.onPickRecord`.
- Preserve the playbook-group trailing-space behavior.
- Return focus after picker operations without synchronously racing the picker close.
- Keep popup visibility derived from current composer focus and current suggestion state rather than from independent duplicated open flags.
