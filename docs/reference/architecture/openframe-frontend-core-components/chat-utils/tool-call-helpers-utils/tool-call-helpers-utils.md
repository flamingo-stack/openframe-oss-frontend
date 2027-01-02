# Tool Call Helpers Utils

## Overview

The Tool Call Helpers Utils module provides the presentation-layer logic used to describe, format, and visually identify chat tool calls. It is consumed at runtime from the `@flamingo-stack/openframe-frontend-core` artifact by this repository's web application.

The module has two responsibilities:

- **Tool-call text and value formatting:** derive operator-facing titles, command previews, expanded command bodies, formatted arguments, and formatted execution results.
- **Tool identity presentation:** resolve and render a tool-specific grey logo through the shared icon registry without maintaining a hard-coded list of tools.

The implementation is intentionally independent of a particular tool-call card shape. Title resolution accepts generic argument, title, and name fields, while the `PendingToolCallData` adapter supplies the approval-card fields. This allows approval and execution views to share the same command-preview behavior.

## Source And Runtime Ownership

The core helper functions are defined in `tool-call-helpers.ts` in the OpenFrame OSS Library. The icon component is defined in `tool-icon.tsx` in the same library.

- [Tool-call helper source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/tool-call-helpers.ts)
- [Tool icon source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tool-icon.tsx)

The frontend consumes these capabilities from the pinned frontend-core package version recorded in the repository ecosystem metadata. The module itself does not perform network requests, persist state, or execute tools. It transforms already-available tool-call data into display-ready values and React elements.

## Architecture Overview

```mermaid
flowchart LR
    ToolData["Tool Call Data"] --> TitleHelpers["Title And Command Helpers"]
    ToolData --> ValueHelpers["Argument And Result Formatters"]
    ToolData --> IconComponent["ToolIcon Component"]
    TitleHelpers --> ApprovalView["Approval View"]
    TitleHelpers --> ExecutionView["Execution View"]
    ValueHelpers --> ArgumentView["Argument View"]
    ValueHelpers --> ResultView["Result View"]
    IconComponent --> IconLibrary["Shared Icon Library"]
    ApprovalView --> OperatorUI["Operator-Facing Chat UI"]
    ExecutionView --> OperatorUI
    ArgumentView --> OperatorUI
    ResultView --> OperatorUI
    IconLibrary --> OperatorUI
```

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `FormattedArgValue` | Type | Describes whether display text is inline or block-formatted and, for blocks, whether it is JSON or plain text. |
| `getToolCallTitle` | Function | Selects a human-readable command or tool title using ordered argument keys and fallback metadata. |
| `toolCallLineOf` | Function | Produces the single summary line used in a tool-call row or folded activity view. |
| `getCommandText` | Function | Adapts `PendingToolCallData` to the shared title resolver. |
| `getCommandBody` | Function | Extracts only the raw command, query, script, or code body without title or tool-name fallbacks. |
| `expandedJsonStringify` | Function | Pretty-prints values while preserving multi-line string bodies as readable lines. |
| `formatToolArgValue` | Function | Chooses inline, JSON block, or text block presentation for one tool argument. |
| `formatToolResult` | Function | Normalizes and formats a tool execution result, including one surrounding Markdown fence. |
| `ToolIconProps` | Interface | Defines the tool type, size, and class-name inputs for the icon component. |
| `ToolIcon` | React component | Resolves and renders the grey logo associated with a tool type, or renders nothing when no logo exists. |

## Title And Command Resolution

### Command Body Priority

`getToolCallTitle` examines the supplied argument object in this exact order:

1. `command`
2. `query`
3. `script`
4. `scriptContent`
5. `code`
6. Explicit `title`
7. Tool `name`
8. The literal fallback `Tool call`

Only non-empty strings qualify as command-body candidates. The first matching key wins, so a call containing both `command` and `script` is represented by its `command` value.

```mermaid
flowchart TD
    Start["Receive Tool Call Metadata"] --> HasArgs{{"Arguments Available?"}}
    HasArgs -->|"Yes"| ScanKeys["Scan command, query, script, scriptContent, code"]
    HasArgs -->|"No"| CheckTitle["Check Explicit Title"]
    ScanKeys --> FoundBody{{"Non-Empty String Found?"}}
    FoundBody -->|"Yes"| ReturnBody["Return Command Body"]
    FoundBody -->|"No"| CheckTitle
    CheckTitle --> HasTitle{{"Title Available?"}}
    HasTitle -->|"Yes"| ReturnTitle["Return Title"]
    HasTitle -->|"No"| CheckName["Check Tool Name"]
    CheckName --> HasName{{"Name Available?"}}
    HasName -->|"Yes"| ReturnName["Return Tool Name"]
    HasName -->|"No"| ReturnFallback["Return Tool Call"]
```

### `toolCallLineOf`

`toolCallLineOf` creates the concise line shown to an operator. Its precedence is:

1. A trimmed explicit `title`.
2. A trimmed `explanation`.
3. The first line of the result from `getToolCallTitle`.

The function trims the selected title or explanation. For a command-derived line, it splits on the first newline so a multi-line script does not make the collapsed row excessively large. A host-provided summary remains authoritative when available.

### Adapter Functions

`getCommandText` is a thin adapter for approval-card data. It maps:

- `toolCallArguments` to `args`
- `toolTitle` to `title`
- `toolName` to `name`

`getCommandBody` uses the same ordered command-body keys but deliberately omits title, name, and fallback behavior. It is intended for an expanded body where the UI needs the actual command or script rather than a human-readable summary.

## Argument And Result Formatting

### `FormattedArgValue`

The formatting functions return a discriminated union:

- `kind: 'inline'` with a single `text` value for compact display.
- `kind: 'block'` with `text` and `language: 'json' | 'text'` for multi-line or structured display.

Consumers can select an inline label or a code-like block without repeating type detection logic.

### `formatToolArgValue`

The formatter applies these rules:

| Input | Output |
| --- | --- |
| `null` or `undefined` | Empty inline value. |
| Object or array | JSON block rendered with `expandedJsonStringify`. |
| String containing a JSON object or array | Parsed and rendered as a JSON block when parsing succeeds. |
| Multi-line string | Preserved-whitespace text block. |
| String longer than 80 characters | Text block. |
| Short, non-JSON string | Inline value. |
| Number, boolean, bigint, or other primitive | Inline value converted with `String`. |

The JSON detection is intentionally conservative: only trimmed values that start and end with object or array delimiters are attempted as JSON. Invalid JSON falls through to normal string handling rather than throwing.

### `formatToolResult`

Execution results follow a similar policy, with one additional normalization step. If the complete result is wrapped in one surrounding Markdown code fence, the fence and optional language marker are removed before classification. The body is then:

1. Parsed as JSON when it looks like an object or array and parsing succeeds.
2. Rendered as a text block when it contains a newline or exceeds 80 characters.
3. Rendered inline otherwise.

A result that is not a string, including `null` and `undefined`, becomes an empty inline value. Only one outer fence is stripped; nested fences or fences that do not occupy the whole value are not specially processed.

## Readable JSON Expansion

### `expandedJsonStringify`

`expandedJsonStringify` is a human-oriented alternative to `JSON.stringify(value, null, 2)`. It retains two-space structural indentation but renders multi-line string values as real line breaks instead of escaped `\\n` sequences.

Examples of its behavior:

- `null`, numbers, booleans, and bigints become scalar text.
- Empty arrays and objects become `[]` and `{}`.
- Arrays and objects receive two-space indentation.
- Carriage-return/newline and carriage-return-only strings are normalized to line feeds.
- Leading and trailing blank lines in multi-line strings are removed.
- Single-line strings retain JSON quoting and escaping.
- Multi-line string values are optimized for reading, not for parsing back into JSON.

If formatting encounters an unexpected error, the public function falls back to `String(value)` rather than propagating the exception into the chat UI.

```mermaid
flowchart TD
    Input["Argument Or Result Value"] --> IsStructured{{"Object, Array, Or JSON-Like String?"}}
    IsStructured -->|"Yes"| Parse["Parse Or Format As JSON"]
    Parse --> ParseOK{{"Parsing Succeeds?"}}
    ParseOK -->|"Yes"| JsonBlock["JSON Block"]
    ParseOK -->|"No"| TextCheck["Check Length And Line Breaks"]
    IsStructured -->|"No"| TextCheck
    TextCheck --> NeedsBlock{{"Multi-Line Or Longer Than 80 Characters?"}}
    NeedsBlock -->|"Yes"| TextBlock["Plain-Text Block"]
    NeedsBlock -->|"No"| Inline["Inline Text"]
```

## Tool Identity Rendering

### Naming Convention

`ToolIcon` resolves an icon by convention rather than by maintaining a tool registry. For a tool type such as `OPENFRAME_CHAT`, it lowercases and splits the name into words, then tries the longest prefix first:

1. `openframe-chat-logo-grey`
2. `openframe-logo-grey`

The resolver continues toward shorter prefixes until it finds a matching icon. This supports product families where a specific tool can use either a dedicated mark or its parent product's mark.

### Cache And Rendering Behavior

Resolved icons are stored in a module-level `Map`. Each tool type is looked up once per module instance, including negative results. The component then uses React `createElement` to render the resolved icon with the requested `size` and `className`.

When no matching icon exists, `ToolIcon` returns `null`. This is expected for tool types without a logo, such as the documented `SYSTEM` example, and avoids introducing a placeholder mark that could misidentify the tool.

The icon resolver supplies the icon's grey, `currentColor`-based logo. Consequently, the surrounding text color controls the visual treatment and keeps tool rows consistent.

```mermaid
flowchart LR
    ToolType["Tool Type"] --> Normalize["Lowercase And Split On Underscores"]
    Normalize --> Prefixes["Try Longest Prefix First"]
    Prefixes --> Registry["Shared Icon Resolver"]
    Registry --> Found{{"Logo Found?"}}
    Found -->|"Yes"| Render["Render Grey Tool Logo"]
    Found -->|"No"| Empty["Render Nothing"]
```

## Typical Display Flow

A chat tool-call surface generally combines the utilities as follows:

1. Receive pending-call or execution data from the chat state.
2. Use `getCommandText` or `getToolCallTitle` for an approval title or command preview.
3. Use `toolCallLineOf` for a compact activity-row label.
4. Use `getCommandBody` when the expanded client-facing view needs only the executable body.
5. Pass each argument through `formatToolArgValue` before rendering argument values.
6. Pass the execution output through `formatToolResult` before rendering the result.
7. Render `ToolIcon` with the tool type beside the title or activity row.

```mermaid
sequenceDiagram
    participant State as "Chat State"
    participant Helpers as "Tool Call Helpers"
    participant Icon as "ToolIcon"
    participant View as "Chat Tool View"

    State->>Helpers: Provide pending call or execution data
    Helpers->>Helpers: Resolve title and command line
    Helpers->>Helpers: Format arguments and result
    State->>Icon: Provide tool type
    Icon->>Icon: Resolve conventional logo name
    Helpers-->>View: Return display-ready text
    Icon-->>View: Return icon element or null
    View->>View: Render approval, execution, or activity content
```

## Design Constraints And Edge Cases

- **First-match semantics:** command-body key order is part of the behavior and should not be changed casually.
- **Whitespace-sensitive candidates:** a string containing only whitespace is ignored for title and command-body selection.
- **Collapsed-row safety:** `toolCallLineOf` uses only the first command line, while expanded views can use `getCommandBody`.
- **Human-readable rather than lossless JSON:** expanded multi-line strings are deliberately not guaranteed to be valid JSON after rendering.
- **Graceful invalid input:** malformed JSON, unsupported values, absent results, and unknown icons degrade to readable text or no icon instead of throwing.
- **Fence handling is narrow:** `formatToolResult` removes only one complete surrounding Markdown fence.
- **Icon discovery is convention-based:** adding a tool logo to the shared icon set can make it available without editing a central tool list.
- **No execution side effects:** these helpers do not invoke commands or interpret their results beyond display classification.

## Integration Guidance

Use the shared title functions instead of duplicating command-key precedence in approval and execution components. Use `getCommandBody` only when the UI explicitly needs the raw body, because it intentionally has no fallback to a title or tool name.

Treat `FormattedArgValue.kind` as the rendering contract. Inline values can remain in normal text flow, while block values should preserve whitespace and use the returned language to select JSON or plain-text presentation.

Keep `ToolIcon` optional in layouts. A missing icon is a valid result and should not be replaced with a guessed logo. Tool names should follow the existing underscore-separated convention when they are expected to resolve product or tool-family marks.

## Relationship To The Frontend

The module sits below chat approval, execution, activity-row, and tool-part display surfaces. Those surfaces own interaction state and layout; Tool Call Helpers Utils owns reusable display decisions. The module also depends on shared chat types and icon infrastructure supplied by OpenFrame OSS Library, but it does not own those contracts.

For deployment, application wiring, and chat transport behavior, refer to the relevant platform documentation rather than treating this presentation utility as a service boundary.
