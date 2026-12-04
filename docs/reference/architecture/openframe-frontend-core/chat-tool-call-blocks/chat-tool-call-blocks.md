# Chat Tool Call Blocks

The Chat Tool Call Blocks module provides the shared presentation primitives used to display tool-call arguments, tool results, and raw command bodies in chat. It belongs to the `openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend and is implemented in the shared library rather than in the application repository.

The module exposes three small React components:

- `ArgRow` renders one named tool argument.
- `ResultBlock` renders tool execution output.
- `CommandBlock` renders an expanded command or script body.

All three components use the same formatting helpers and the same ODS code-block styling, so approval and execution surfaces present long values consistently.

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Display name | Chat Tool Call Blocks |
| Shared artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/chat/tool-call-blocks.tsx` |
| Owning source repository | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/tool-call-blocks.tsx) |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Runtime role | Client-side chat presentation |

The source file is marked as a client module, so these components are intended for rendering in the browser and may be composed by interactive chat surfaces.

## Purpose and Responsibilities

The module solves a focused presentation problem: tool calls can contain values that are appropriate for a one-line label, structured JSON, generated scripts, or arbitrary multiline output. Rather than making each chat surface decide how to display those values, the module centralizes the choice between inline text and a scrollable code block.

Its responsibilities are:

1. Preserve argument names and result labels.
2. Choose a compact inline presentation for short values.
3. Choose a bounded, scrollable code presentation for long, multiline, structured, or code-like values.
4. Normalize structured values into readable JSON where possible.
5. Keep command and result blocks visually consistent through a shared style constant.
6. Omit empty command and result content instead of producing empty visual containers.

It does not execute commands, parse tool protocols, submit approvals, fetch results, or own chat state. Those behaviors remain in the surrounding chat and tool-execution layers.

## Architecture Overview

The module is a leaf-level presentation layer. Inputs arrive from chat approval or tool-execution surfaces, formatting is delegated to `tool-call-helpers`, and the selected output is rendered with standard React elements and shared class-name composition.

```mermaid
flowchart TD
    Surface["Chat approval or execution surface"] --> Arg["ArgRow"]
    Surface --> Result["ResultBlock"]
    Surface --> Command["CommandBlock"]
    Arg --> ArgFormat["formatToolArgValue"]
    Result --> ResultFormat["formatToolResult"]
    ArgFormat --> ArgView["Inline text or code block"]
    ResultFormat --> ResultView["Inline text or code block"]
    Command --> CommandView["Raw code block"]
    ArgView --> Ods["Shared ODS code styling"]
    ResultView --> Ods
    CommandView --> Ods
```

### Component Boundaries

| Component | Input | Output behavior | Empty-value behavior |
| --- | --- | --- | --- |
| `ArgRow` | `argKey: string`, `value: unknown` | Labeled inline row or labeled code block | The key remains visible; nullish values format as empty inline text |
| `ResultBlock` | `result: string \| undefined \| null`, optional `className` | Labeled inline result or labeled code block | Returns no rendered content when the formatted result is empty |
| `CommandBlock` | `command: string`, optional `className` | Unlabeled raw command code block | Returns no rendered content when the command is empty |

## Formatting Model

The formatting helpers return a formatted value with at least a presentation kind and text. The components use the kind to select markup; they do not duplicate the parsing rules.

```mermaid
flowchart TD
    Input["Tool argument or result"] --> TypeCheck["Inspect value type"]
    TypeCheck --> Structured["Object or valid JSON-looking string"]
    TypeCheck --> Plain["Primitive or plain string"]
    Structured --> JsonBlock["Pretty JSON block"]
    Plain --> SizeCheck["Check line count and length"]
    SizeCheck --> Inline["Short single-line inline text"]
    SizeCheck --> TextBlock["Long or multiline text block"]
    JsonBlock --> Render["Render selected presentation"]
    Inline --> Render
    TextBlock --> Render
```

### Argument Formatting

`ArgRow` passes its value to `formatToolArgValue`.

- `null` and `undefined` become an empty inline value.
- Objects become formatted JSON blocks.
- Strings that look like JSON objects or arrays are parsed and expanded when valid.
- Invalid JSON-looking strings fall back to ordinary string handling.
- Strings containing a newline or exceeding the helper's inline-size threshold become text blocks.
- Short strings and primitive values remain inline.

The argument key is always shown before the value. Inline values use a flexible content region with word breaking. Block values place the key on its own line and render the formatted text inside a bounded code region.

### Result Formatting

`ResultBlock` passes its result to `formatToolResult`.

- Non-string, missing, and null results format to empty text.
- A result wrapped in a single fenced code block is unwrapped before display.
- Valid JSON objects and arrays are expanded into readable JSON.
- Multiline or long output is rendered as a text code block.
- Short single-line output is rendered inline beneath the `Result:` label.

The component checks the formatted text before rendering. This prevents empty result containers from appearing in a conversation.

### Command Formatting

`CommandBlock` intentionally does not call a formatter. It displays the supplied command exactly as received inside the shared code-block container. This is appropriate for expanded client-side cards where the collapsed state already supplies a human-readable explanation and the expanded state should expose the actual command or script body.

## Rendering and Styling

`CODE_PRE_CLASS` is shared by `ArgRow`, `ResultBlock`, and `CommandBlock`. It establishes the visual and interaction contract for block content:

- ODS background and border tokens provide a consistent surface.
- A rounded border and system spacing create the code-block frame.
- The `text-code` composite token supplies the monospace presentation.
- A full width layout supports long command and JSON bodies.
- A maximum height prevents a single tool call from dominating the chat.
- Overflow scrolling keeps large content available without expanding the message indefinitely.
- Preserved whitespace keeps scripts, JSON indentation, and multiline output readable.
- `overscroll-contain` limits scroll chaining from the code block into surrounding chat content.

`ResultBlock` and `CommandBlock` accept an optional `className`, merged with the component's layout classes by `cn`. `ArgRow` has no class-name override because its layout is defined directly by the argument-row contract.

## Component Interaction Flow

A typical tool execution display composes the primitives as follows: each argument becomes an `ArgRow`, the execution output becomes a `ResultBlock`, and an expanded client card may additionally show the original command through `CommandBlock`.

```mermaid
sequenceDiagram
    participant Chat as Chat surface
    participant Arg as ArgRow
    participant Helper as Tool call helpers
    participant Result as ResultBlock
    participant Command as CommandBlock
    participant User as User
    Chat->>Arg: Pass argument key and value
    Arg->>Helper: Format argument value
    Helper-->>Arg: Inline or block representation
    Arg-->>User: Render labeled argument
    Chat->>Result: Pass execution result
    Result->>Helper: Format result text
    Helper-->>Result: Inline or block representation
    Result-->>User: Render labeled result
    Chat->>Command: Pass expanded command
    Command-->>User: Render raw command block
```

## Process Flows

### Rendering an Argument

1. The parent chat surface supplies an argument name and an unknown value.
2. `ArgRow` calls `formatToolArgValue`.
3. The helper classifies the value as inline or block content.
4. `ArgRow` renders the argument name and either a breakable text span or a code block.
5. Structured values and long bodies remain bounded by the shared code-block styles.

### Rendering a Result

1. The parent surface supplies the tool result, which may be absent.
2. `ResultBlock` calls `formatToolResult`.
3. The helper removes one outer fenced-code wrapper when present.
4. The helper attempts to expand valid JSON and otherwise checks length and line count.
5. An empty formatted result produces no output.
6. Non-empty content is rendered either as inline text or as a scrollable code block.

### Rendering an Expanded Command

1. The client card enters its expanded state.
2. The parent supplies the raw command string.
3. `CommandBlock` checks whether the string is empty.
4. If content exists, the component renders it without relabeling or reformatting.
5. The shared code-block styles provide scrolling, preserved whitespace, and consistent typography.

## Integration Guidance

Use `ArgRow` when a tool argument must retain its name and may contain either a scalar or structured value. Use `ResultBlock` for output that should be explicitly identified as a result. Use `CommandBlock` when the command itself is the primary content and a separate label would add noise.

Keep protocol and business logic outside these components. In particular, callers should continue to own:

- tool-call lifecycle and status transitions;
- approval decisions and approval submission;
- command execution and cancellation;
- transport, streaming, and retry behavior;
- message persistence and hydration;
- tool-specific labels and explanations.

The components are presentation primitives, so they should receive already selected content rather than reaching into transport or chat state themselves.

## Accessibility and Interaction Considerations

The implementation uses semantic text containers and native `pre` and `code` elements for preserved content. The bounded block layout is important for keyboard and pointer users because long output remains available through scrolling without forcing the entire conversation to expand.

When integrating the module:

- keep argument keys and result labels visible;
- avoid replacing the native code structure with a visual-only rendering;
- preserve the scrollable region when applying additional classes;
- ensure any surrounding collapsible card exposes an accessible expanded state;
- avoid placing interactive controls inside the code content itself unless the parent surface supplies a separate, labeled control.

## Error and Edge-Case Behavior

| Input condition | Observed behavior |
| --- | --- |
| Nullish argument | Renders the argument key with an empty inline value |
| Object argument | Renders expanded JSON in a code block |
| Valid JSON string argument | Renders expanded JSON in a code block |
| Invalid JSON-looking argument | Falls back to ordinary string classification |
| Long or multiline argument | Renders a text code block |
| Missing result | Renders nothing |
| Fenced result | Removes the outer fence before classification |
| Valid JSON result | Renders expanded JSON in a code block |
| Long or multiline result | Renders a text code block |
| Empty command | Renders nothing |
| Non-empty command | Renders the command unchanged in a code block |

The helper behavior deliberately favors display resilience. A failed JSON parse does not throw from the presentation component; the original text continues through the ordinary text path.

## Maintenance Notes

Changes to the formatting helpers can affect both approval and execution displays because `ArgRow` and `ResultBlock` share those helpers. Changes to `CODE_PRE_CLASS` affect all three components and should be evaluated against long scripts, deeply nested JSON, narrow chat layouts, and keyboard scrolling.

When adding a new presentation mode, prefer extending the formatter contract rather than introducing component-specific parsing. This keeps classification consistent across argument and result surfaces and prevents the same tool output from being presented differently in different parts of chat.

## Summary

Chat Tool Call Blocks is a small shared rendering layer for tool-call content. `ArgRow` handles named inputs, `ResultBlock` handles execution output, and `CommandBlock` handles raw expanded commands. Formatting decisions are centralized in the tool-call helpers, while the components provide consistent labels, semantic code markup, bounded scrolling, and ODS-aligned styling for the OpenFrame chat experience.
