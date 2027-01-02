# Slash Suggestions Hooks

The Slash Suggestions Hooks module provides the draft-aware state and asynchronous loading behavior behind slash-command suggestions in the chat composer. It recognizes when a draft is exactly a slash followed by an optional playbook-name prefix, fetches matching commands after a short pause, arranges the results for display, and keeps keyboard selection aligned with the displayed rows.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this repository's web application:

- [Source: `use-slash-suggestions.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-slash-suggestions.ts)

## Module Scope

The module contains two public definitions:

| Definition | Responsibility |
| --- | --- |
| `SlashSuggestions` | Describes the state and controls exposed to the chat composer. |
| `useSlashSuggestions` | Derives the active slash prefix, fetches matching commands, maintains the known-command cache, and produces arranged suggestion rows. |

The module does not render a menu, interpret a selected command, or submit a chat turn. Those responsibilities remain with the consuming composer and its slash-command interaction logic.

## Architecture Overview

```mermaid
flowchart LR
    Draft["Chat draft"] --> Hook["useSlashSuggestions"]
    Hook --> Trigger["Slash input trigger"]
    Hook --> Fetch["SlashCommandsProp.fetchCommands"]
    Fetch --> Results["Slash command summaries"]
    Results --> Arrange["arrangeSlashCommands"]
    Arrange --> Rows["Arranged suggestion rows"]
    Hook --> State["Selection and listed-command state"]
    Rows --> Composer["Chat composer UI"]
    State --> Composer
```

The hook is an adapter between a live draft and the command provider supplied through `SlashCommandsProp`. The command provider owns retrieval; the hook owns timing, cancellation, state updates, and presentation ordering.

## Public Contract

### `SlashSuggestions`

`SlashSuggestions` is the result shape returned by `useSlashSuggestions`.

| Property | Type | Meaning |
| --- | --- | --- |
| `prefix` | `string \| null` | Text after the slash while the draft is a valid command prefix; `null` otherwise. An empty string represents `/` with no name typed yet. |
| `rows` | `ArrangedSlashCommand<SlashCommandSummary>[]` | The currently arranged rows intended for display and keyboard navigation. |
| `listed` | `ReadonlyMap<string, SlashCommandSummary>` | A cumulative map of commands that have appeared in completed fetch results, keyed by command `id`. |
| `highlightedIdx` | `number` | Index of the currently highlighted row. |
| `setHighlightedIdx` | `Dispatch<SetStateAction<number>>` | React state setter used by the consumer to move the highlight. |
| `clear` | `() => void` | Clears the current result list after a command has been taken or the consumer otherwise needs to reset suggestions. |

The contract intentionally exposes rows and selection together. The same arranged row collection drives both rendering and selection, preventing the displayed highlight and the command selected by Enter from being based on different orderings.

## Input Recognition

The hook uses `SLASH_INPUT_TRIGGER`, built from `PLAYBOOK_NAME_PATTERN`, to recognize only drafts matching this shape:

```text
/
/<optional playbook name prefix>
```

The match is anchored at both ends. Consequently, a draft stops being an active slash-suggestion query as soon as it contains text outside the slash and the allowed playbook-name prefix. When the draft is not active, `prefix` becomes `null` and the hook returns no rows.

`PLAYBOOK_NAME_PATTERN` is the shared naming rule imported from the chat protocol. This keeps slash suggestion recognition consistent with the protocol's playbook naming constraints rather than duplicating a second local pattern.

## Fetching and Cancellation

When `prefix` is non-null, the hook waits `150` milliseconds before requesting commands. This delay avoids issuing a request for every intermediate keystroke while preserving responsive suggestions during normal typing.

Each scheduled fetch has two cancellation guards:

1. A local `cancelled` flag prevents a completed request from mutating state after the effect has been cleaned up.
2. An `AbortController` passes an abort signal to `fetchCommands` and aborts the in-flight request during cleanup.

The effect is recreated when either the prefix or the command provider changes. Cleanup cancels the timer, marks the request stale, and aborts the controller.

```mermaid
sequenceDiagram
    participant Composer as Chat composer
    participant Hook as Slash suggestions hook
    participant Provider as Command provider
    Composer->>Hook: Update draft
    Hook->>Hook: Match slash prefix
    Hook->>Hook: Wait 150 milliseconds
    Hook->>Provider: fetchCommands(prefix, abort signal)
    Provider-->>Hook: Command summaries
    Hook->>Hook: Arrange rows and reset highlight
    Hook-->>Composer: rows, listed, highlightedIdx
    Composer->>Hook: Change highlightedIdx or call clear
```

## State Lifecycle

### Prefix State

The prefix is derived with `useMemo` from the current draft and the presence of a command provider. No provider means there is no active suggestion query, even if the draft begins with `/`.

### Found Commands

`found` contains the latest successful fetch result. It is replaced, rather than appended, when a new prefix request succeeds. If the draft is no longer a valid slash query, the hook clears `found` so a later slash starts with an empty result list.

### Listed Commands

`listed` is cumulative for the lifetime of the hook instance. Every successful response is merged into a new `Map` by command `id`; previously seen commands remain available to consumers without another lookup. The map is not cleared by `clear`, because `clear` only removes the currently drawn results.

### Highlighted Row

A successful fetch resets `highlightedIdx` to `0`. The consumer can subsequently update the index through `setHighlightedIdx`. Because `rows` is derived from the same `found` collection used by the hook, the consumer can use `rows[highlightedIdx]` for the selected item.

### Clear Operation

`clear` sets `found` to an empty array. Since `rows` is derived from `found`, clearing immediately removes visible rows while preserving the cumulative `listed` map.

```mermaid
stateDiagram-v2
    state "Inactive draft" as Inactive
    state "Waiting to fetch" as Waiting
    state "Fetching commands" as Fetching
    state "Displaying rows" as Displaying
    state "Command taken" as Taken

    Inactive --> Waiting: valid slash prefix
    Waiting --> Fetching: 150 millisecond delay expires
    Waiting --> Inactive: draft changes or effect cleanup
    Fetching --> Displaying: successful response
    Fetching --> Inactive: abort or non-command draft
    Displaying --> Waiting: prefix changes
    Displaying --> Taken: consumer calls clear
    Taken --> Inactive: rows become empty
```

## Data Flow

1. The chat composer passes its current `draft` and an optional `slashCommands` provider to `useSlashSuggestions`.
2. The hook tests the complete draft against the slash-input trigger.
3. A matching draft produces a `prefix`; a non-matching draft produces `null`.
4. For a non-null prefix, the hook schedules `fetchCommands(prefix, signal)` after the 150-millisecond delay.
5. A successful response replaces `found`, merges command summaries into `listed`, and resets the highlighted index.
6. `arrangeSlashCommands(found, prefix)` converts the fetched summaries into the rows used by the UI.
7. The consumer renders `rows`, changes `highlightedIdx` in response to keyboard input, and calls `clear` after a command is selected.

```mermaid
flowchart TD
    Draft["Live draft"] --> Match["Match slash input trigger"]
    Match -->|"No match"| Empty["prefix is null, rows are empty"]
    Match -->|"Match"| Prefix["Derive command prefix"]
    Prefix --> Delay["Schedule 150 millisecond fetch"]
    Delay --> Provider["Call fetchCommands"]
    Provider -->|"Success"| Store["Replace found and merge listed"]
    Provider -->|"Abort"| Ignore["Ignore stale result"]
    Provider -->|"Other failure"| Warn["Warn and retain prior state"]
    Store --> Arrange["Arrange commands by prefix"]
    Arrange --> Render["Return rows and selection state"]
    Render --> Take["Consumer selects or clears"]
    Take --> Empty
```

## Error Handling

The hook treats request failures as non-fatal to the chat composer:

- `AbortError` is ignored because it normally indicates effect cleanup or a superseded query.
- Other handled fetch failures are written to the console with the `[chat-input] slash-command fetch failed:` prefix.
- An unexpected rejection escaping the asynchronous timer wrapper is also logged with the `[chat-input] slash-command fetch threw unexpectedly:` prefix.
- Failed requests do not replace the last successful `found` result and do not update the cumulative `listed` map.

The hook does not expose an error field. Consumers should therefore treat an empty or previously retained result set as the visible fallback and use application-level logging or monitoring for diagnostics.

## Integration Guidance

### Supplying Commands

Pass a `SlashCommandsProp` implementation when the composer should support slash suggestions. Its `fetchCommands` method must accept the current prefix and an `AbortSignal`, and should resolve to `SlashCommandSummary` values. The hook does not prescribe whether those values come from a network API, local state, or another adapter.

### Rendering Suggestions

Render `rows` in their returned order. Keep keyboard navigation tied to `highlightedIdx` and use `setHighlightedIdx` for movement. The implementation arranges the fetched commands once per derived result, so consumers should not independently sort or regroup the rows before selecting an item.

### Taking a Command

When the composer commits the highlighted command, use the row at `rows[highlightedIdx]` and then call `clear`. The hook does not itself modify the draft or execute the command.

### Handling Draft Changes

Consumers should pass the live draft on every render. The hook automatically handles transitions between an inactive draft, a bare slash, and a progressively typed playbook prefix. Consumers do not need to manually reset the list when the draft stops matching.

## Dependency Relationships

The implementation depends on three protocol and type contracts:

| Dependency | Role |
| --- | --- |
| `PLAYBOOK_NAME_PATTERN` from the chat protocol | Defines the valid characters and structure of the typed playbook-name prefix. |
| `arrangeSlashCommands` and `ArrangedSlashCommand` | Produces the ordered rows used by both display and selection. |
| `SlashCommandSummary` and `SlashCommandsProp` | Define command result data and the provider interface used for fetching. |

The module is part of the chat hooks layer. It complements the neighboring slash-command hook, which is responsible for slash-command data and pinned-command behavior, while this module focuses on the live suggestion lifecycle for a draft.

## Performance and Consistency Considerations

- The 150-millisecond debounce-like delay limits fetch frequency during rapid typing.
- `AbortController` reduces wasted work for superseded requests when the provider honors the signal.
- The cancellation flag protects React state from late responses even when an underlying provider cannot fully stop its work.
- `useMemo` avoids recomputing the input match and arranged rows unless their inputs change.
- `useCallback` keeps the `clear` function stable across renders.
- The result list and keyboard selection share the same `rows` derivation, avoiding ordering drift between what is drawn and what Enter selects.

## Operational Boundaries

This module is intentionally presentation-adjacent rather than a complete slash-command system. It does not:

- Render suggestion components.
- Define the command provider's transport or endpoint.
- Execute commands or update the composer draft.
- Validate command authorization.
- Report fetch errors through the returned API.
- Persist the `listed` map beyond the hook instance.

Those concerns belong to the surrounding chat composer, command provider, protocol, and application integration layers.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library at [`use-slash-suggestions.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-slash-suggestions.ts). This repository consumes that library artifact rather than defining a separate local implementation of the hook.
