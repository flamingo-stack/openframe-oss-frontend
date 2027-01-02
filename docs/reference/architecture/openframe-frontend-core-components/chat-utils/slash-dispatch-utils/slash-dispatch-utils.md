# Slash Dispatch Utils

## Overview

The Slash Dispatch Utils module is the portable client and library-side portion of OpenFrame's slash-command dispatch contract. It lives in the `@flamingo-stack/openframe-frontend-core` artifact and supplies the validation, normalization, formatting, and prompt-building helpers needed by chat surfaces and the chat route.

The module deliberately does **not** implement the complete server-side slash-command parser or dispatcher. Instead, it defines the safe wire subset that a chat client may send, preserves the shape of server-produced dispatch results, and provides deterministic helpers for singular lookups and Discuss actions.

The implementation is maintained in the upstream library source file [slash-dispatch-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/slash-dispatch-utils.ts). The companion action requirement helper is maintained in [action-requirement.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/action-requirement.ts).

## Module Responsibilities

Slash Dispatch Utils has five closely related responsibilities:

1. **Validate client-controlled command overrides** before they enter chat request processing.
2. **Represent dispatch state** shared between the server-built command result and chat context options.
3. **Normalize user-visible values**, especially titles and quoted slash-command arguments.
4. **Resolve exact-record lookup filters** without weakening table-specific privacy filtering.
5. **Compose trusted Discuss instructions** after the server has selected a record.

The module is intentionally small and dependency-light. The frontend library duplicates the wire-validation constants locally so that validation does not depend on the hub's server-only command configuration.

## Architecture Overview

The module sits between chat input, the wire request, server-side dispatch, retrieval, and presentation. The frontend can construct a safe command request, while the server remains responsible for command interpretation, authorization, retrieval scope, and trusted prompt composition.

```mermaid
flowchart LR
    ChatSurface["Chat Surface"] --> Format["Invocation Formatting"]
    ChatSurface --> Wire["Wire Command Override"]
    Wire --> Validate["Wire Validation"]
    Validate --> ChatRoute["Chat Route"]
    ChatRoute --> Dispatch["Server Dispatch"]
    Dispatch --> Retrieval["Retrieval Layer"]
    Dispatch --> Discuss["Discuss Addendum"]
    Discuss --> Prompt["Chat Prompt"]
    Retrieval --> Response["Chat Response"]
    Prompt --> Response
    Action["Action Requirement"] --> ChatSurface
```

### Boundary Between Library and Hub

The library-side module migrates only the portable contract and text helpers. The full hub-side implementation remains responsible for server-only concerns such as slash-command configuration, static command definitions, document-source configuration, administrative chat types, retrieval table configuration, and the authoritative parser or dispatcher.

This split is important because the browser must not be allowed to provide arbitrary prompt instructions. In particular, `systemPromptAddendum` is absent from the wire type and is never accepted by the wire validator.

## Core Data Contracts

### `WireCommandOverride`

`WireCommandOverride` is the client-accepted subset of a command override. It has two optional fields:

- `entityIdFilter`, containing a `tableId` and an exact record `id`.
- `retrievalQueryOverride`, containing a bounded retrieval query string.

The type excludes `systemPromptAddendum`. This prevents a client from injecting an arbitrary prompt addendum and bypassing the server's rule and privacy controls.

### `CommandOverride`

`CommandOverride` is the broader server-built dispatch result passed to `buildChatContext.opts.commandOverride`. It can contain:

- `retrievalScope`, a list of retrieval scopes.
- `systemPromptAddendum`, which is server-generated.
- `retrievalQueryOverride`, when dispatch changes the retrieval query.
- `entityLookup`, for a singular lookup using a table, value, and match fields.
- `entityIdFilter`, for an exact table-and-primary-key lookup.
- `browseScope`, for bare list commands that bypass full-text search.
- `presentation`, a display hint. The library keeps it as a string so it remains decoupled from the hub's narrower presentation union.

`entityIdFilter` takes precedence over other lookup inputs at the route level. The retrieval layer still applies the configured table search filter, so an exact identifier does not bypass privacy invariants.

## Wire Validation

### `parseWireCommandOverride`

`parseWireCommandOverride(raw)` accepts an unknown request-body value and returns either a validated `WireCommandOverride` or `null`.

Validation is field-independent: if one field is malformed but another field is valid, the valid field is retained. The function returns `null` only when no accepted field survives validation.

The validator enforces these constraints:

| Field | Validation | Limit |
| --- | --- | --- |
| `entityIdFilter.tableId` | Lowercase initial letter, followed by lowercase letters, digits, or hyphens | 60 characters |
| `entityIdFilter.id` | Letters, digits, periods, underscores, colons, slashes, or hyphens | 200 characters |
| `retrievalQueryOverride` | Non-empty string | 2,000 characters |

The function rejects missing values, non-object inputs, empty strings, over-length values, and values containing characters outside the corresponding wire grammar.

```mermaid
flowchart TD
    Raw["Unknown Request Value"] --> ObjectCheck{"Object?"}
    ObjectCheck -->|"No"| NullResult["Return null"]
    ObjectCheck -->|"Yes"| Fields["Inspect Entity Filter and Query"]
    Fields --> EntityCheck["Validate Table ID and Record ID"]
    Fields --> QueryCheck["Validate Non-empty Query and Length"]
    EntityCheck --> Result["Keep Valid Fields"]
    QueryCheck --> Result
    Result --> AnyField{"Any Valid Field?"}
    AnyField -->|"No"| NullResult
    AnyField -->|"Yes"| Override["Return Wire Command Override"]
```

### Security Properties

The validator is a boundary check, not an authorization mechanism. It establishes shape and size constraints, while the server-side route and retrieval layer remain responsible for authorization, command policy, table configuration, and privacy filtering.

The most important security property is omission: `systemPromptAddendum` cannot be supplied through the wire contract. `buildDiscussAddendum` must be called only after the route has accepted an entity filter and resolved server-trusted record values.

## Title Normalization

### `sanitizeTitleForChat`

`sanitizeTitleForChat(value)` converts a nullable or undefined title into safe single-line chat text. It replaces one or more carriage returns, newlines, or tabs with a single space and trims leading and trailing whitespace.

This prevents imported titles from splitting a rendered prompt across lines or carrying tab and carriage-return artifacts into downstream search expressions. The function does not otherwise rewrite the title, so ordinary punctuation and meaningful spacing remain intact.

## Slash Invocation Formatting

### `formatSingularLookupInvocation`

`formatSingularLookupInvocation(cmdId, value)` produces the user-visible slash invocation used for a singular lookup:

- With a value: `/<cmd> "<value>"`
- Without a value: `/<cmd>`

The helper first sanitizes the value, then escapes backslashes, and finally escapes double quotes. The order matters. Escaping backslashes before quotes ensures that a trailing backslash cannot alter the closing quote when the slash parser later processes escape sequences.

The quoting convention is part of the parser contract:

- A quoted argument selects singular lookup behavior.
- An unquoted argument follows full-text search behavior.
- An empty argument browses according to the command's configured scope.

This function is the single source of truth for producing a pasteable and re-runnable singular lookup message.

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Formatter as "Invocation Formatter"
    participant Parser as "Slash Parser"
    Surface->>Formatter: Command ID and optional title
    Formatter->>Formatter: Collapse control characters
    Formatter->>Formatter: Escape backslashes
    Formatter->>Formatter: Escape double quotes
    Formatter-->>Surface: Quoted or bare slash invocation
    Surface->>Parser: Submit chat message
    Parser->>Parser: Select singular lookup, search, or browse
```

## Exact-Record Filter Extraction

### `extractEntityIdFilter`

`extractEntityIdFilter(override, expectedTableId)` narrows a broader `CommandOverride` to a validated `{ tableId, id }` pair.

It returns `null` when:

- No override or entity filter is present.
- Either field is not a string.
- Either field is empty.
- An optional expected table ID does not match.

It does not apply the wire regular expressions or length caps itself. Those checks belong to `parseWireCommandOverride`. Its purpose is to safely extract the exact-record filter from an already constructed command override and optionally ensure that the caller is handling the intended table.

## Discuss Prompt Construction

### `buildDiscussAddendum`

`buildDiscussAddendum({ tableId, id })` creates the server-only instructions used by the Discuss action for one exact record.

The function truncates only the display tag for long identifiers, limiting it to the first 24 characters followed by an ellipsis. The full identifier remains in the retrieval instruction. The generated addendum directs the assistant to:

1. Ask for the single record by table and ID.
2. Explain plainly when privacy filtering returns no rows.
3. Begin with the record's exact record link and an identifier tag.
4. Show the record as a card before writing the answer.
5. Surface every non-empty field present in the retrieved record.
6. Avoid inventing absent fields or values.
7. Use a compact framing sentence followed by a field list.

The function does not accept arbitrary prose or a client-supplied prompt. Its arguments are expected to come from server-trusted values after wire validation and record resolution.

```mermaid
flowchart TD
    Filter["Accepted Entity ID Filter"] --> Trusted["Server-trusted Table and ID"]
    Trusted --> Addendum["Build Discuss Addendum"]
    Addendum --> RecordLookup["Exact Record Retrieval"]
    RecordLookup --> Privacy["Apply Table Privacy Filter"]
    Privacy --> Found{"Record Found?"}
    Found -->|"No"| Explain["Explain No Visible Record"]
    Found -->|"Yes"| Card["Show Record Card"]
    Card --> Fields["List Present Non-empty Fields"]
```

## Action Requirement Integration

### `applyItemRequirement`

The adjacent `applyItemRequirement` helper is not part of slash parsing, but it supports the UI actions that can launch chat or Discuss flows. It applies the first unmet requirement from an item and its inherited group requirement.

When a requirement is unmet, the helper:

- Marks the item disabled.
- Replaces its description with the actionable reason.
- Recursively applies the same unmet requirement to submenu items.
- Disables a secondary `iconAction`, such as a split-button target.

When all requirements are met, it preserves the original item object unless a child submenu changed. This lets hosts attach requirements consistently while leaving eligible actions visually and behaviorally unchanged.

## End-to-End Data Flow

A typical singular lookup or Discuss interaction follows this path:

1. A chat surface formats a command with `formatSingularLookupInvocation`.
2. The chat request may include a restricted `commandOverride`.
3. `parseWireCommandOverride` validates the request-body subset.
4. The server route resolves the command and applies authorization and retrieval policy.
5. `extractEntityIdFilter` narrows an exact-record filter when needed.
6. The server builds a Discuss addendum with `buildDiscussAddendum` using trusted table and record values.
7. Retrieval applies table-level privacy filtering.
8. The assistant receives the resulting prompt and record data.
9. UI requirements determine whether the originating action remains enabled.

```mermaid
flowchart LR
    User["User Action"] --> Invocation["Formatted Invocation"]
    Invocation --> Request["Chat Request"]
    Request --> Validator["Wire Validator"]
    Validator --> Route["Server Route"]
    Route --> Policy["Authorization and Command Policy"]
    Policy --> Filter["Entity Filter Extraction"]
    Filter --> Retrieval["Privacy-aware Retrieval"]
    Policy --> Addendum["Trusted Discuss Addendum"]
    Retrieval --> Answer["Assistant Answer"]
    Addendum --> Answer
    Policy --> Requirement["Action Requirement"]
    Requirement --> User
```

## Operational Boundaries and Maintenance Notes

- Keep wire-validation constants synchronized with the authoritative hub implementation. They are duplicated intentionally so the library validator remains self-contained.
- Do not add `systemPromptAddendum` or other server-only fields to `WireCommandOverride` without reviewing the prompt-injection boundary.
- Preserve the escaping order in `formatSingularLookupInvocation`; changing it can make trailing backslashes alter quote parsing.
- Treat `parseWireCommandOverride` as structural validation only. Authorization and privacy decisions belong to the server and retrieval configuration.
- Keep `buildDiscussAddendum` server-only in behavior even though the helper is portable. Its inputs must be derived from trusted route state rather than arbitrary client prose.
- Preserve the distinction between exact-record lookup, singular text lookup, and browse behavior because each maps to a different retrieval mode.

## Artifact Context

This module is supplied by the pinned `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The frontend application uses the library's portable chat utilities; the upstream library source remains the canonical implementation location for these definitions.
