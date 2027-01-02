# Record Command Hooks

The Record Command Hooks module coordinates record selection for slash commands in the chat composer. It observes the draft, resolves the command named in that draft, determines whether the command accepts a record, and returns the information required to open or suppress a record picker.

The module is implemented by [`useRecordCommand`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-record-command.ts) in the OpenFrame Frontend Core library. OpenFrame OSS Frontend consumes that library through the `@flamingo-stack/openframe-frontend-core` package.

## Module Purpose

A slash command can request a record in two forms:

- A direct record command, such as `/release-email `, requests a record immediately after the command name.
- A group command, such as `/devices disk-scan `, first requests a playbook and then requests the record that the selected playbook operates on.

Record Command Hooks keeps these cases out of the composer UI. The hook exposes a small state machine:

- `open`: the current record-selection target, or `null` when no picker should be shown.
- `dismiss()`: keeps the current target closed while the user continues editing.
- `reopen()`: allows the current target to be shown again, normally after focus returns to the composer.

The hook does not select or persist a record. It identifies the command and query state that a record-picker component should consume.

## Architecture Overview

```mermaid
flowchart TD
    Draft["Composer Draft"] --> Parser["Playbook Command Parser"]
    SlashProps["Slash Command Provider"] --> Resolver["Command Resolver"]
    Listed["Commands Already Listed"] --> Resolver
    Parser --> Resolver
    Resolver --> Direct["Direct Record Command"]
    Resolver --> Group["Playbook Group Command"]
    Direct --> Arguments["Command Argument Reader"]
    Group --> Member["Group Member Lookup"]
    Member --> Search["Playbook Record Search"]
    Arguments --> Target["Record Command Target"]
    Search --> Target
    Target --> Links["Existing Record Link Check"]
    Links --> State["Open, Dismiss, or Reopen State"]
    State --> Picker["Record Picker"]
```

The hook is a boundary between draft parsing and picker presentation. Command metadata comes from the slash-command provider, while group-member metadata is obtained through the chat runtime's command search endpoint.

## Core Components

### `RecordCommand`

`RecordCommand` is the value returned when a command currently needs a record. It contains:

| Property | Type | Description |
| --- | --- | --- |
| `command` | `SlashCommandSummary` | The command metadata used to identify the record source and record type. |
| `typed` | `string` | The text entered for the record, excluding the command's own syntax. |
| `form` | `CommandArgument['form']` | The syntax used for the argument: words, a quoted find form, or a display form. |

For a group member, the hook creates a derived command summary. Its `id` is the combined command and member name, such as `devices disk-scan`, and its record metadata comes from the member lookup.

### `useRecordCommand`

```typescript
useRecordCommand(
  draft: string,
  slashCommands: SlashCommandsProp | undefined,
  listed?: ReadonlyMap<string, SlashCommandSummary>,
): {
  open: RecordCommand | null;
  dismiss: () => void;
  reopen: () => void;
}
```

#### Inputs

- `draft`: The current composer text.
- `slashCommands`: The command provider. Its `fetchCommands` function is used when the command is not already present in the visible command list.
- `listed`: An optional map of commands already displayed by slash-command autocomplete. A listed command takes precedence over a fetched command.

#### Outputs

- `open`: The active picker target. It is `null` when the draft does not contain a record-taking command, the command is unresolved, the group member is unresolved, the target was dismissed, or the draft already contains a record link.
- `dismiss`: Records the current target as dismissed. The typed text remains in the composer, but the picker is not reopened for that same target.
- `reopen`: Clears the dismissal state so the current target can be opened again.

## Command Resolution

The hook calls `readPlaybookCommand` whenever `draft` changes. The parser supplies the command name and the text after the command once the command syntax is complete. A space after the command name is significant: it is the point at which the hook considers record selection possible.

Command metadata is resolved in this order:

1. Read the command name from the parsed draft.
2. Use `listed.get(name)` when the command is already in the slash-command list.
3. Otherwise, call `slashCommands.fetchCommands(name, signal)` once for that command name.
4. Cache successful results in a `Map` held by `rowsRef` for the lifetime of the hook instance.
5. Ignore aborted requests and leave failed lookups uncached so a later attempt can retry.

The lookup uses an `AbortController`. When the command name changes or the component unmounts, the previous request is aborted. Non-abort failures are logged as command lookup warnings and do not open the picker.

```mermaid
flowchart TD
    Start["Draft Changes"] --> Read["Read Command Syntax"]
    Read --> HasName{{"Command Name Present?"}}
    HasName -->|"No"| None["No Target"]
    HasName -->|"Yes"| ListedCheck{{"Listed Command Available?"}}
    ListedCheck -->|"Yes"| UseListed["Use Listed Command"]
    ListedCheck -->|"No"| FetchCheck{{"Command Provider Available?"}}
    FetchCheck -->|"No"| None
    FetchCheck -->|"Yes"| CacheCheck{{"Successful Result Cached?"}}
    CacheCheck -->|"Yes"| UseCache["Use Cached Command"]
    CacheCheck -->|"No"| Fetch["Fetch Command With Abort Signal"]
    Fetch --> Found{{"Command Found?"}}
    Found -->|"Yes"| Cache["Cache Result"]
    Found -->|"No"| None
    UseListed --> Classify["Classify Direct or Group Command"]
    UseCache --> Classify
    Cache --> Classify
```

## Direct Record Commands

A command is a direct record command when its resolved `SlashCommandSummary` has a `recordSource`. The hook passes the text after the command to `readCommandArgument`.

`readCommandArgument` normalizes the query while retaining how the user wrote it:

- Plain words produce the `words` form.
- Quoted input produces the `find` form and removes the surrounding quote syntax from the query.
- Commands declaring the display action can produce the `display` form through their display-specific argument syntax.

The resulting `query` and `form` are returned in `RecordCommand`. The form matters because a picked record must preserve the command's argument style when the picker writes the selection back into the composer.

## Group Commands and Member Resolution

A command whose `recordSource` equals `PLAYBOOK_GROUP_SOURCE` is treated as a group command. The first token after the group name is interpreted as a member playbook name. The remaining text is interpreted as the future record query.

For example:

```text
/devices disk-scan laptop-12
```

The hook interprets this as:

| Value | Meaning |
| --- | --- |
| `devices` | Group command name. |
| `disk-scan` | Member playbook name. |
| `laptop-12` | Record text for the member playbook. |

The member lookup calls `searchPlaybookRecords` with the group command, the group source, and the member name as its query. The request is delayed by `RECORD_SEARCH_DEBOUNCE_MS`, then cancelled if the group or member changes before the search completes.

A successful page is inspected for an option whose `value` equals the member name. Its `takes` metadata determines whether the playbook accepts a record and, if so, which source and noun it uses. The result is cached by the combined key `${group} ${member}` for the lifetime of the hook instance. Failed and aborted lookups are not treated as successful answers, so an unresolved member can be requested again.

```mermaid
sequenceDiagram
    participant Composer
    participant Hook as RecordCommandHook
    participant Runtime as ChatRuntime
    participant Hub as CommandSearchEndpoint
    participant Picker as RecordPicker
    Composer->>Hook: Draft contains group and member
    Hook->>Hook: Wait for record search debounce
    Hook->>Runtime: Search group member metadata
    Runtime->>Hub: Request group options
    Hub-->>Runtime: Member option and takes metadata
    Runtime-->>Hook: Playbook record page
    Hook->>Hook: Build derived member command
    Hook->>Picker: Expose record target
    Picker-->>Composer: Insert selected record
```

If the member is not found or its `takes` metadata is empty, `open` remains `null`. This prevents the picker from opening before the hook knows what kind of record the member accepts.

## Picker Visibility Rules

The hook computes a target and then applies visibility guards. A picker opens only when all of the following are true:

1. The draft contains a parsed command name.
2. The command metadata is resolved.
3. The command matches the parsed command name.
4. A direct command has a `recordSource`, or a group member has resolved `takes` metadata.
5. The target has not been dismissed.
6. The typed text does not already contain a record link.

The record-link guard uses `extractRecordLinks`. Once a record has been picked, its link is present in the command argument, so there is no remaining selection work and `open` becomes `null`.

```mermaid
flowchart TD
    Target["Candidate Record Target"] --> Resolved{{"Command Resolved?"}}
    Resolved -->|"No"| Closed["Picker Closed"]
    Resolved -->|"Yes"| Source{{"Record Source Known?"}}
    Source -->|"No"| Closed
    Source -->|"Yes"| Dismissed{{"Target Dismissed?"}}
    Dismissed -->|"Yes"| Closed
    Dismissed -->|"No"| Link{{"Record Link Already Present?"}}
    Link -->|"Yes"| Closed
    Link -->|"No"| Open["Open Record Picker"]
```

## Dismissal and Reopening

Dismissal is keyed by the target command ID, not by the complete draft text. This means that once a picker is dismissed, continued typing for the same command does not immediately reopen it. When the command changes, the new target has a different ID and can open independently.

The dismissal state is reset when the draft no longer contains a command name. `reopen()` explicitly clears the dismissal state and is intended for focus-return behavior, such as a picker closing and returning control to the composer.

The state transition is intentionally local to the hook:

```mermaid
stateDiagram-v2
    [*] --> NoTarget
    NoTarget --> Candidate: command name and metadata appear
    Candidate --> Open: target passes visibility guards
    Open --> Dismissed: dismiss()
    Dismissed --> Open: reopen()
    Open --> NoTarget: record link inserted
    Candidate --> NoTarget: command or member unresolved
    Dismissed --> NoTarget: command syntax removed
```

## Data Flow and Caching

There are two independent lookup paths:

| Lookup | Source | Cache | Cancellation | Retry behavior |
| --- | --- | --- | --- | --- |
| Command summary | `slashCommands.fetchCommands` | `rowsRef`, keyed by command name | Abort on dependency change or unmount | Successful results are reused; failures remain retryable. |
| Group member metadata | `searchPlaybookRecords` through `useChatRuntime` | React state map, keyed by group and member | Abort after debounce or dependency change | Successful answers are reused; failed answers are not stored. |

Neither cache is shared globally. Both live only as long as the hook instance, which avoids stale command metadata crossing composer sessions while still preventing repeated requests during one session.

## Integration Contract

A composer integrating the hook should:

1. Pass the current draft on every render.
2. Pass the slash-command provider used by autocomplete.
3. Pass the visible command map when autocomplete has already resolved a command.
4. Render a record picker when `open` is non-null.
5. Use `open.typed` as the search seed and `open.form` when writing the selected record back.
6. Call `dismiss()` when the user closes or rejects the picker without selecting a record.
7. Call `reopen()` when focus returns and the picker should be offered again.
8. Avoid opening a second picker when `open` is `null` because the typed argument already contains a record link.

The hook assumes the host composer owns text mutation and picker rendering. It only supplies command interpretation and visibility state.

## Error and Cancellation Behavior

- Aborted command and member requests are silently ignored.
- Non-abort command lookup failures are logged with a `[chat] command lookup failed:` warning.
- Non-abort playbook lookup failures are logged with a `[chat] playbook lookup failed:` warning.
- `searchPlaybookRecords` converts ordinary search failures into a `null` result, while preserving abort errors for the hook's cancellation path.
- An unresolved command or member does not throw through the render path and does not open the picker.

This fail-closed behavior keeps an incomplete or temporarily unavailable command registry from presenting a picker with an unknown record type.

## Performance Characteristics

- Draft parsing is memoized by `draft`.
- Command lookups are cached by command name.
- Group-member lookups are debounced and cached by group-member pair.
- In-flight work is cancelled when its inputs become obsolete.
- Existing record links bypass further picker presentation.

The result is responsive for normal typing while avoiding requests for every intermediate character in a group-member name.

## Operational Considerations

When extending this module:

- Keep command identity and picker identity aligned. The dismissal key is the command ID, so changing derived IDs changes reopening behavior.
- Preserve the argument form returned by `readCommandArgument`; otherwise a selected record may be written in a syntax different from the user's input.
- Treat `takes` metadata as authoritative for group members. Do not infer a record type from the member name.
- Maintain abort handling for both asynchronous paths to avoid applying stale command or member results.
- Keep failed lookups retryable by caching only successful resolutions.
- Preserve the record-link guard so selecting a record is terminal for the current command argument.

## Source and Ownership

The implementation belongs to the OpenFrame Frontend Core library and is consumed by OpenFrame OSS Frontend chat surfaces:

- [Record Command Hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-record-command.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)
