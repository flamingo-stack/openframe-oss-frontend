# Command Record Utils

## Overview

The Command Record Utils module provides the boundary between chat playbook commands and the OpenFrame record that a command targets. It keeps record references usable in machine-oriented command text while presenting the same references with human-readable names when a page supplies them.

The module is implemented by the `command-record.ts` utility in the OpenFrame OSS Library and is consumed at runtime by applications in this repository through `@flamingo-stack/openframe-frontend-core`. Its source is [command-record.ts in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/command-record.ts).

The module also works alongside shared filter UI contracts from the same library. Those contracts are not command parsing logic, but they provide the selection and filtering primitives used by surrounding chat and record-oriented interfaces.

## Purpose and Responsibilities

Command Record Utils has four primary responsibilities:

- Remove a record address from a command when the record is already represented by the current page or message context.
- Replace a machine-readable record address with the current page name when the address identifies the page's record.
- Apply the same naming behavior to playbook answer values.
- Convert record references in a command into ordered chat context items, preserving an existing attached item when possible.

The utility is deliberately conservative. If a page is absent, unnamed, malformed, or does not identify the same record as the command, the original text is retained. This prevents a display-only naming concern from changing command semantics.

## Architecture Overview

```mermaid
flowchart LR
    CommandInput["Playbook command text"] --> CommandParse["Command and record parsing"]
    PageState["Current page record"] --> RecordMatch["Record identity comparison"]
    CommandParse --> RecordMatch
    RecordMatch --> CommandName["Name command record"]
    RecordMatch --> AnswerName["Name answer records"]
    CommandParse --> StripRecord["Remove record address"]
    CommandParse --> ContextBuild["Build ordered context items"]
    RecordProtocol["Record-link protocol"] --> CommandParse
    PlaybookProtocol["Playbook command protocol"] --> CommandParse
    ContextBuild --> ChatContext["Chat context items"]
    CommandName --> DisplayText["Human-readable chat text"]
    AnswerName --> AnswerValues["Named playbook answers"]
```

### Runtime Boundary

The command-record utility belongs to the chat utility layer of `@flamingo-stack/openframe-frontend-core`. It delegates protocol details rather than duplicating them:

- Playbook command recognition comes from `readPlaybookCommand`.
- Record address parsing and Markdown link generation come from the record-link protocol.
- Record type normalization comes from `openFrameRecordKindOf`.
- Context item shape comes from the chat context item types.
- Page identity and display naming come from `StatedPageRecord`.

This separation means the module can reason about command records without owning the wire format for playbooks, record links, or page state.

## Command Record Processing

A command can contain a record in either of two relevant forms:

1. A command followed by a bare record address, such as `/disk-cleanup record://device/<id>`.
2. A command containing an already formatted record link, such as `/disk-cleanup [ACME-LT-042](record://device/<id>)`.

The internal parser first recognizes the bare-address form only when the leading portion is a valid playbook command. For other forms, the module relies on record-link extraction and replacement supplied by the shared protocol.

```mermaid
flowchart TD
    Start["Receive command text"] --> BareAddress{{"Bare record address at command end?"}}
    BareAddress -->|"Yes"| ValidCommand{{"Leading text is a playbook command?"}}
    ValidCommand -->|"Yes"| Parsed["Parse command and record"]
    ValidCommand -->|"No"| LinkScan["Scan formatted record links"]
    BareAddress -->|"No"| LinkScan
    Parsed --> Identity["Compare record type and id when needed"]
    LinkScan --> Identity
    Identity --> Output["Return transformed text or context items"]
```

## Core API

### `commandWithoutRecord`

`commandWithoutRecord(command: string): string` returns the command portion without the record it addresses.

Behavior:

- For a valid command followed by a bare record address, it returns only the command portion.
- Otherwise, it removes record links from the input and trims the result.
- It does not remove unrelated command text.

This is useful when the record is supplied through page state or an already attached chat context item and should not be treated as an additional command argument.

### `nameCommandRecord`

`nameCommandRecord(text: string, page: StatedPageRecord | null): string` replaces a command's matching bare record address with a named record link.

Behavior:

- Returns the original text when the page is missing or has no name.
- Parses the page URI and command record address.
- Requires both records to have the same type and id.
- Uses the page name as the visible link text while retaining the record address as the link target.
- Leaves commands targeting another record unchanged.

The comparison uses record identity, not display text. A page rename therefore changes presentation without changing which record the command targets.

### `nameAnswerRecords`

`nameAnswerRecords(answers: Record<string, string>, page: StatedPageRecord | null): Record<string, string>` applies page naming to a collection of playbook answers.

Behavior:

- Returns the original answer object when the page has no usable name or URI.
- Trims each answer before attempting to parse it as a record address.
- Replaces only values that identify the page's record.
- Preserves answer keys and all non-matching values.
- Returns a new object when transformation is possible.

This supports a playbook form in which the current page's record is selected as an answer. The displayed answer can use the page name without changing the underlying record reference.

### `withCommandRecords`

`withCommandRecords(command: string | undefined, attached: ChatContextItem[] | undefined): ChatContextItem[] | undefined` builds the record context associated with a command.

Behavior:

- Returns the attached context unchanged when no command is provided.
- Prioritizes the record from a valid bare-address command.
- Otherwise extracts all record links embedded in the command.
- Converts protocol record types to OpenFrame context item kinds.
- De-duplicates command records by normalized type and id.
- Reuses a matching attached context item, retaining its label and metadata.
- Creates a minimal context item with the record id as its label when no matching item is attached.
- Places command-derived records before unrelated attached items.
- Returns the original attached value when no context items are produced.

The ordering is intentional: hosts that retain only the first context items still receive the record from which the playbook is being filled.

## Record Identity and Naming Rules

A record match requires both of the following:

- The record types are equal.
- The record ids are equal.

The module does not compare labels. A command record with id `device-42` can match an attached or page record with a different label as long as its normalized type and id are the same.

A record is named only when the current page supplies both:

- A non-empty `name`.
- A URI that parses into a usable record link.

If either value is unavailable, the machine-readable value remains unchanged. This fallback is important for loading states, pages without record identity, and hosts that do not expose a friendly name.

## Context Item Ordering and De-Duplication

The context-building algorithm can be summarized as follows:

```mermaid
flowchart TD
    Input["Command and attached context"] --> HasCommand{{"Command present?"}}
    HasCommand -->|"No"| ReturnAttached["Return attached context"]
    HasCommand -->|"Yes"| FindRecords["Find bare command record or embedded record links"]
    FindRecords --> Normalize["Normalize record type to context kind"]
    Normalize --> Deduplicate["Keep one item per kind and id"]
    Deduplicate --> Reuse{{"Matching attached item exists?"}}
    Reuse -->|"Yes"| KeepAttached["Reuse attached item"]
    Reuse -->|"No"| CreateItem["Create item labeled with record id"]
    KeepAttached --> Prepend["Put command records first"]
    CreateItem --> Prepend
    Prepend --> Append["Append unrelated attached items"]
    Append --> Empty{{"Any resulting items?"}}
    Empty -->|"Yes"| ReturnItems["Return ordered items"]
    Empty -->|"No"| ReturnOriginal["Return original attached value"]
```

The implementation preserves the first matching attached item rather than replacing it with a newly constructed item. This avoids losing labels or host-specific context metadata.

## Relationship to Filter UI Contracts

The module tree places Command Record Utils near shared filtering primitives from `@flamingo-stack/openframe-frontend-core`. These are supporting contracts rather than direct dependencies of the command-record functions:

- `FilterListProps<T>` describes a selectable list with item ids, titles, optional metadata, selected ids, and a change callback. It supports either multiple selection or single selection through the `multiple` flag.
- `FilterModalOption` describes an option shown in a filter group with an id, label, and optional count.
- `FilterModalProps` describes the modal-level filter contract, including current filters, apply and reset callbacks, optional sorting, tags, date filtering, loading, and empty-state text.
- `matchesFilterSearch(label, query)` implements shared prefix-per-word matching for filter option search. An empty or punctuation-only query matches all options; each query word must prefix at least one label word.

These contracts are useful when a command-driven view also exposes record filters. They should remain conceptually separate: filter selection changes the set of displayed records, while Command Record Utils identifies and labels the record attached to a particular playbook command.

## Filter Search Semantics

The shared filter search helper tokenizes labels and queries into lower-case runs of Unicode letters and digits. For example, a query such as `tic ed` matches `Ticket edited` because each query token prefixes a label token. A substring that begins in the middle of a word does not match.

```text
Query: tic ed
Label: Ticket edited
Result: match

Query: dited
Label: Ticket edited
Result: no match
```

When filter UI surrounds command-oriented record views, this predictable matching behavior allows a user to find record options without affecting the command record's identity or formatting.

## End-to-End Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host page"
    participant Command as "Command Record Utils"
    participant Protocol as "Record and playbook protocols"
    participant Chat as "Chat context"

    Host->>Command: Command text and page record
    Command->>Protocol: Parse playbook command and record links
    Protocol-->>Command: Command and record identities
    Command->>Command: Compare type and id
    Command-->>Host: Named command or named answers
    Host->>Command: Command and attached context
    Command->>Protocol: Normalize record kind
    Protocol-->>Command: OpenFrame context kind
    Command->>Command: Reuse, deduplicate, and order items
    Command-->>Chat: Command-first context items
```

## Edge Cases and Invariants

- **No command:** `withCommandRecords` returns the attached context as supplied, including `undefined`.
- **Unnamed page:** naming functions return their input unchanged.
- **Invalid page URI:** naming functions return their input unchanged.
- **Different record:** command text and answer values remain unchanged when the page identifies another record.
- **Whitespace in an answer:** the value is trimmed for parsing, but a non-matching value is returned in its original form.
- **Unknown record kind:** the record is not added as a context item when `openFrameRecordKindOf` cannot normalize its type.
- **Duplicate record links:** only the first normalized occurrence is retained in the command-derived portion.
- **Existing attached item:** the matching attached item is reused instead of reconstructed.
- **No extracted records:** the original attached context is returned rather than an empty replacement.

## Integration Guidance

Use Command Record Utils when a host needs to coordinate a playbook command with the record currently shown in the interface:

1. Keep the command's record address as the canonical machine-readable value.
2. Pass page state to `nameCommandRecord` only for presentation.
3. Pass playbook answer maps to `nameAnswerRecords` when answer values should use the page's friendly name.
4. Pass the command and existing context items to `withCommandRecords` before dispatching a command so the command's record is first in context.
5. Use `commandWithoutRecord` when a downstream operation already receives the record separately.
6. Treat filter UI contracts as independent view-state concerns and keep their selected ids separate from record-link identity.

## Dependency and Ownership Notes

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned in this repository to the package preview version recorded by the repository ecosystem metadata. The four command functions and the adjacent filter contracts therefore evolve with that library's protocol types and UI contracts.

The source file header identifies the library source and commit used for this documentation. Changes to record-link syntax, playbook command recognition, or OpenFrame record-kind normalization should be reviewed together with Command Record Utils because those protocols define its parsing and context behavior.

## Summary

Command Record Utils is a small coordination layer with a focused invariant: a command's target record remains machine-identifiable while becoming human-readable wherever page state provides a name. It supports display naming, answer normalization, and ordered chat context construction without changing unrelated text or attached context. Its neighboring filter contracts provide reusable selection and search behavior for interfaces that browse the same records, but they do not alter command-record semantics.
