# Tool Call Helpers

The Tool Call Helpers module provides the shared presentation logic for tool calls in OpenFrame chat interfaces. It converts heterogeneous tool-call arguments and execution results into human-readable titles, command previews, inline values, or formatted code blocks. The module is consumed at runtime through the `@flamingo-stack/openframe-frontend-core` artifact by applications such as `apps/web`.

The implementation is owned by the OpenFrame OSS Library rather than this repository. The source file is [tool-call-helpers.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/tool-call-helpers.ts).

## Purpose And Scope

Tool calls can arrive in more than one shape. Approval cards expose `toolCallArguments`, `toolTitle`, and `toolName`, while execution cards commonly expose a parameter object, a function name, and a result string. The Tool Call Helpers module provides a common formatting layer so both views display commands and output consistently.

Its responsibilities are:

- Resolve a concise, human-readable title or command preview.
- Extract only the raw command, query, script, or code body when a card needs an expanded view.
- Render argument values according to their complexity and likely presentation context.
- Render execution results while removing one transport-level Markdown code fence.
- Preserve meaningful whitespace in scripts, commands, and multi-line output.
- Keep formatting decisions independent of a particular approval-card or execution-card component.

It does not execute tools, parse tool protocols, approve actions, sanitize Markdown, or decide whether a tool call is permitted.

## Module Position

The module is part of the chat utility layer in the OpenFrame Frontend Core library. It sits between chat data types and visual tool-call components. The frontend application supplies tool-call data, the helper selects a stable display representation, and a card component renders the resulting text or code block.

```mermaid
flowchart LR
    App["Frontend Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Types["Chat Tool-Call Types"]
    Types --> Helpers["Tool Call Helpers"]
    Helpers --> Approval["Approval Card Presentation"]
    Helpers --> Execution["Execution Card Presentation"]
    Approval --> User["Chat User"]
    Execution --> User
```

The repository consumes the library through the pinned preview package `@flamingo-stack/openframe-frontend-core@0.0.977`. The module therefore contributes behavior to this repository at runtime without being implemented in the local frontend source tree.

## Public API

### FormattedArgValue

`FormattedArgValue` is the common result shape for argument and result formatting:

- `kind: 'inline'` with `text` for short, single-line values.
- `kind: 'block'` with `text` and `language: 'json' | 'text'` for structured, long, or multi-line values.

Consumers can use `kind` to choose an inline label or a code-block-like presentation without reimplementing formatting heuristics.

### getToolCallTitle

`getToolCallTitle` accepts optional `args`, `title`, and `name` fields and returns the first usable display string according to this precedence order:

1. A non-empty string in the first matching command-body key.
2. `title`.
3. `name`.
4. The literal fallback `Tool call`.

The command-body keys are checked in this order:

1. `command`
2. `query`
3. `script`
4. `scriptContent`
5. `code`

The helper trims only for the emptiness check. When a usable candidate is found, it returns the candidate string itself, preserving its content.

### getCommandText

`getCommandText` is the approval-card adapter. It maps `PendingToolCallData` fields into `getToolCallTitle`:

- `toolCallArguments` becomes `args`.
- `toolTitle` becomes `title`.
- `toolName` becomes `name`.

This keeps approval-card-specific field names out of shared title-selection logic.

### getCommandBody

`getCommandBody` returns only the first non-empty command-body string. Unlike `getToolCallTitle`, it does not fall back to a title, tool name, or generic label. It is intended for an expanded body where the actual command or script must be distinguished from the collapsed human-readable explanation.

If the input is absent, not an object, or has no non-empty string under the recognized keys, the result is `undefined`.

### expandedJsonStringify

`expandedJsonStringify` produces a readable, two-space-indented representation of arbitrary values. It follows JSON-like formatting while expanding multi-line string values onto real lines instead of leaving literal escaped newline sequences in the display.

The output is optimized for human inspection and is not guaranteed to be valid JSON when a multi-line string is expanded. If formatting encounters an unsupported or cyclic value that causes an exception, the helper falls back to `String(value)`.

### formatToolArgValue

`formatToolArgValue` classifies one argument value:

| Input | Result |
| --- | --- |
| `null` or `undefined` | Empty inline value |
| Object or array | JSON block |
| String containing a JSON object or array | Parsed JSON block when parsing succeeds |
| Multi-line string | Text block with original whitespace |
| String longer than 80 characters | Text block |
| Short, single-line string | Inline value |
| Number, boolean, bigint, or other primitive | Inline value using `String(value)` |

A string is considered JSON-like only when its trimmed value starts and ends with matching object or array delimiters. Invalid JSON falls through to ordinary text handling.

### formatToolResult

`formatToolResult` applies similar classification to an execution result, with two result-specific behaviors:

1. A single surrounding Markdown fence is removed when it matches the expected full-string pattern. An optional language identifier is accepted.
2. The unwrapped body is then classified as JSON, multi-line text, long text, or inline text.

Non-string, `null`, and `undefined` results become empty inline values. The helper removes only one surrounding fence; it does not rewrite nested fences or interpret Markdown inside the result.

## Architecture And Responsibilities

The module has three logical layers:

1. **Identity selection** — `getToolCallTitle`, `getCommandText`, and `getCommandBody` select the most useful command or label from tool-call metadata.
2. **Value normalization** — `expandJson` and `expandedJsonStringify` turn nested values into readable text while preserving script-like line breaks.
3. **Presentation classification** — `formatToolArgValue` and `formatToolResult` select inline versus block output and identify JSON versus plain text.

```mermaid
flowchart TD
    Input["Tool Call Data"] --> Identity["Identity Selection"]
    Identity --> Title["Title Or Command Preview"]
    Identity --> Body["Raw Command Body"]
    Input --> ArgFormat["Argument Classification"]
    Input --> ResultFormat["Result Classification"]
    ArgFormat --> JsonCheck["JSON-Like Value Check"]
    ResultFormat --> Fence["Remove One Surrounding Fence"]
    Fence --> ResultJson["JSON-Like Result Check"]
    JsonCheck --> Render["Inline Or Block Value"]
    ResultJson --> Render
    Body --> Render
```

### Shared Title Resolution

`getToolCallTitle` is deliberately shape-agnostic. It accepts a generic argument record and separate title and name fields, allowing approval and execution representations to share the same precedence rules. This prevents a command from being shown as a generic tool name when the command body is available.

The `args` guard checks that the value is an object before reading keys. Only non-empty strings are eligible as command bodies, so objects, numbers, booleans, and whitespace-only strings do not override a supplied title or name.

### Command Body Versus Human Explanation

The module distinguishes between a display title and a raw command body:

- `getToolCallTitle` and `getCommandText` are suitable for a collapsed title or preview line.
- `getCommandBody` is suitable for an expanded command section.

This distinction supports cards whose collapsed line uses a human-readable explanation while the expanded section still exposes the underlying command or script.

### Readable Structured Formatting

`expandJson` recursively handles nulls, numbers, booleans, bigints, strings, arrays, and objects. Objects and arrays receive two-space indentation. Carriage-return variants are normalized to line feeds before multi-line strings are displayed.

For a multi-line string, leading and trailing blank lines are removed and each remaining line is indented according to its nesting level. Single-line strings retain normal JSON quoting and escaping. Empty arrays and objects use compact `[]` and `{}` forms.

### Presentation Classification

The classification boundary is intentionally small and predictable:

- Values that are naturally structured become JSON blocks.
- JSON-looking strings are parsed before being displayed.
- Long or multi-line strings become text blocks.
- Everything else remains inline.

The maximum length for an inline string is 80 characters. This threshold is shared by argument and result formatting.

## Data Flow

The following flow describes an approval card and an execution card using the same helper family.

```mermaid
sequenceDiagram
    participant Card as "Chat Card"
    participant Helper as "Tool Call Helpers"
    participant Data as "Tool Call Data"
    Card->>Data: Read arguments or result
    alt Approval preview
        Card->>Helper: getCommandText(call)
        Helper->>Helper: Select command body, title, or name
        Helper-->>Card: Display title text
    else Expanded command
        Card->>Helper: getCommandBody(args)
        Helper-->>Card: Raw command body or undefined
    else Argument value
        Card->>Helper: formatToolArgValue(value)
        Helper->>Helper: Detect JSON, length, and line breaks
        Helper-->>Card: Inline or block value
    else Execution result
        Card->>Helper: formatToolResult(result)
        Helper->>Helper: Unwrap one fence and classify body
        Helper-->>Card: Inline or block result
    end
```

## Processing Details

### Command Selection Flow

```mermaid
flowchart TD
    Start["Receive Arguments"] --> ObjectCheck{{"Arguments Object?"}}
    ObjectCheck -->|"No"| TitleCheck["Check Title"]
    ObjectCheck -->|"Yes"| Keys["Check command, query, script, scriptContent, code"]
    Keys --> Candidate{{"Non-Empty String Found?"}}
    Candidate -->|"Yes"| ReturnCandidate["Return Candidate"]
    Candidate -->|"No"| TitleCheck
    TitleCheck --> NameCheck{{"Title Present?"}}
    NameCheck -->|"Yes"| ReturnTitle["Return Title"]
    NameCheck -->|"No"| NameFallback["Check Name"]
    NameFallback --> Generic["Return Name Or Tool call"]
```

### Argument Formatting Flow

`formatToolArgValue` first handles nullish values, then separates objects from primitives. Objects and arrays are always formatted as JSON blocks. Strings that look like JSON are parsed and passed through `expandedJsonStringify`; malformed JSON is treated as an ordinary string.

A valid non-JSON string becomes a text block when it contains a line break or exceeds 80 characters. Otherwise it remains inline. The original string is retained for text blocks, so indentation and whitespace are not normalized accidentally.

### Result Formatting Flow

`formatToolResult` starts with a string guard. It recognizes a full result enclosed by a single Markdown fence with an optional alphanumeric, underscore, or hyphenated language label. After removing that wrapper, it checks for JSON and then applies the same line-break and length rules as argument formatting.

A short result remains inline even if it was originally fenced. A long or multi-line result is returned as a text block without the outer fence, allowing the consuming component to choose its own code presentation.

## Edge Cases And Guarantees

- Command-body precedence is deterministic; the first matching key wins.
- Empty or whitespace-only command strings do not hide a valid title or name.
- `getCommandBody` returns `undefined` rather than a generic label when no body exists.
- `null` and `undefined` display as empty inline text rather than the strings `null` or `undefined` in the classification helpers.
- Invalid JSON-looking strings remain text and are not rejected.
- Carriage-return and carriage-return-plus-line-feed sequences are normalized when recursively expanding structured values.
- Multi-line script bodies are displayed on separate lines instead of as escaped newline sequences.
- Only one complete surrounding result fence is removed.
- Formatting failures in recursive JSON expansion fall back to `String(value)` rather than throwing through the UI formatting boundary.
- The expanded JSON representation is for display and may not be parseable JSON when it contains expanded multi-line strings.

## Integration Guidance

Use the helper that matches the UI responsibility:

- Use `getCommandText` when the input is a `PendingToolCallData` approval call.
- Use `getToolCallTitle` when adapting another tool-call shape or execution metadata.
- Use `getCommandBody` when rendering the raw command in an expanded section.
- Use `formatToolArgValue` for individual argument fields.
- Use `formatToolResult` for a returned execution result.
- Use `expandedJsonStringify` when a caller needs the module's readable recursive representation directly.

Consumers should branch on `FormattedArgValue.kind` and use the returned `language` for block rendering. They should not infer JSON from the text after formatting, because expanded multi-line strings are intentionally optimized for display rather than reparsing.

## Testing Considerations

Tests for this module should cover both precedence and presentation boundaries:

- Each command-body key, including collisions where an earlier key must win.
- Empty, whitespace-only, missing, and non-string command-body values.
- Title, name, and generic fallback behavior.
- Approval adapter mapping through `getCommandText`.
- `getCommandBody` returning no fallback label.
- Nested arrays and objects, empty containers, and multi-line strings.
- Strings of exactly 80 characters and strings just above the threshold.
- Single-line versus multi-line values.
- Valid and invalid JSON-looking strings.
- Fenced results with and without language identifiers.
- Results that contain additional internal fence-like text.
- Nullish and non-string result values.
- Values whose recursive formatting throws, ensuring the fallback is returned.

## Relationship To The Surrounding Chat System

The Tool Call Helpers module is a low-level utility for chat tool-call presentation. It complements, rather than replaces, the surrounding chat tool-part and message components:

- Tool-call data types define the input shapes.
- Approval and execution card components decide layout, interaction, and user actions.
- Tool-part display logic decides which tool state or approval state should be shown.
- The Tool Call Helpers module supplies stable text and formatting decisions for those views.

Because the helper is part of the shared OpenFrame Frontend Core artifact, applications should consume its exported functions instead of duplicating command-key precedence, JSON formatting, or fence removal in individual cards.

## Source And Ownership

- **Runtime artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consuming application context:** this repository's `apps/web`
- **Source repository:** [flamingo-stack/openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [tool-call-helpers.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/tool-call-helpers.ts)
- **Local repository role:** OpenFrame OSS Frontend is an application that consumes the library; this module is not a locally owned implementation.
