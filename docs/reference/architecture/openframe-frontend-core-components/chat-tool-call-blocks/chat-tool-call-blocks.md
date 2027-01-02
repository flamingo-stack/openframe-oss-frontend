# Chat Tool Call Blocks

The Chat Tool Call Blocks module provides reusable React presentation components for displaying tool-call arguments, raw commands, and tool results in chat messages. It belongs to the OpenFrame frontend component library and is consumed at runtime by the web application through the `@flamingo-stack/openframe-frontend-core` package.

The module contains three focused components:

- `ArgRow` formats one named tool argument and chooses between an inline value and a scrollable code block.
- `ResultBlock` formats a tool execution result and omits empty results.
- `CommandBlock` displays a raw command or script as an unlabeled code block.

The implementation is defined in the [OpenFrame frontend core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/tool-call-blocks.tsx).

## Purpose and Scope

Chat tool calls can contain short scalar values, structured JSON, long scripts, multiline text, or fenced output copied from a model response. Rendering every value with the same layout would either waste space for short values or make long values difficult to inspect. Chat Tool Call Blocks centralizes that presentation decision so approval and execution surfaces render tool data consistently.

The module is a presentation layer. It does not execute commands, parse network messages, manage chat state, or submit approvals. Formatting decisions are delegated to `formatToolArgValue` and `formatToolResult`, while `cn` combines the shared styles with optional caller-provided classes.

## Module Architecture

```mermaid
flowchart LR
    ConsumerA["Approval Batch Message"] --> ArgRow["ArgRow"]
    ConsumerB["Tool Execution Display"] --> ArgRow
    ConsumerB --> ResultBlock["ResultBlock"]
    ConsumerC["Expanded Fae Card"] --> CommandBlock["CommandBlock"]
    ArgRow --> ArgFormatter["formatToolArgValue"]
    ResultBlock --> ResultFormatter["formatToolResult"]
    ArgRow --> CodeStyles["Shared Code Block Styles"]
    ResultBlock --> CodeStyles
    CommandBlock --> CodeStyles
```

The three components share the `CODE_PRE_CLASS` style constant. `ArgRow` and `ResultBlock` additionally depend on the tool-call helper formatters. This separates content classification from rendering:

1. A caller supplies a value.
2. A helper classifies and normalizes the value.
3. The component selects an inline or block presentation.
4. The shared code-block styles constrain and format larger content.

## Component Responsibilities

### ArgRow

`ArgRow` accepts an argument key and an unknown value:

```typescript
ArgRow({ argKey: string, value: unknown })
```

It calls `formatToolArgValue` and renders one of two layouts:

- **Inline value**: a horizontal row containing the argument key, a colon, and the formatted value.
- **Block value**: a vertical layout containing the argument key followed by a scrollable code block.

The inline value uses `break-all`, allowing long unstructured tokens to wrap instead of expanding the chat surface. Block values preserve whitespace with `whitespace-pre` and are bounded by a maximum height.

`ArgRow` treats `null` and `undefined` as inline empty text because that is the classification returned by the helper. The component still renders the argument label, which preserves the argument's position and name even when its value is empty.

### ResultBlock

`ResultBlock` accepts a nullable result and an optional class name:

```typescript
ResultBlock({ result: string | undefined | null, className?: string })
```

Its behavior is intentionally different from `ArgRow` for empty content:

- A non-string, `undefined`, or `null` result becomes empty through `formatToolResult`.
- If the normalized result has no text, `ResultBlock` returns `null` and renders nothing.
- Short single-line output is rendered below a `Result:` label.
- Long, multiline, JSON, or code-like output is rendered in the shared scrollable code block.

The optional `className` is applied to the outer result container in both inline and block modes. The shared code block remains governed by `CODE_PRE_CLASS`.

### CommandBlock

`CommandBlock` accepts a command string and an optional class name:

```typescript
CommandBlock({ command: string, className?: string })
```

It is the simplest component in the module. An empty command returns `null`; otherwise, the command is rendered without a label in a scrollable code block. This is intended for an expanded client-side Fae card, where a collapsed card can expose a human-readable tool explanation and the expanded body can show the actual command.

Unlike `ArgRow` and `ResultBlock`, `CommandBlock` does not classify or transform the command. The supplied command is displayed as-is inside the code block.

## Value Classification

The formatting helpers determine whether content should be inline or displayed as a block. The resulting decision flow is:

```mermaid
flowchart TD
    Input["Tool Argument or Result"] --> TypeCheck{{"Value Is Structured or Text"}}
    TypeCheck -->|"Object"| JsonBlock["Expanded JSON Block"]
    TypeCheck -->|"String"| StringCheck{{"String Looks Like JSON"}}
    TypeCheck -->|"Other Scalar"| ScalarInline["Inline Scalar"]
    StringCheck -->|"Valid JSON"| JsonBlock
    StringCheck -->|"Multiline or Long"| TextBlock["Text Block"]
    StringCheck -->|"Short Single Line"| TextInline["Inline Text"]
    JsonBlock --> RenderBlock["Scrollable Code Block"]
    TextBlock --> RenderBlock
    ScalarInline --> RenderInline["Inline Row"]
    TextInline --> RenderInline
```

### Argument Formatting

`formatToolArgValue` applies these rules:

1. `null` and `undefined` become an empty inline value.
2. Objects become formatted JSON blocks.
3. Strings that look like JSON objects or arrays are parsed and expanded when valid.
4. Strings containing a newline or exceeding the helper's inline-length threshold become text blocks.
5. Other strings and scalar values remain inline.

The helper also reports a language classification such as JSON or text, although the current components use the returned kind and text to select the visual layout. Syntax highlighting is not enabled by these components; the content is presented as preserved monospace text.

### Result Formatting

`formatToolResult` accepts only a string result. Before classification, it removes an optional outer fenced-code wrapper. It then:

1. Trims the value for JSON detection.
2. Expands valid JSON objects and arrays into readable JSON blocks.
3. Keeps multiline or long output as a text block.
4. Keeps short single-line output inline.

The displayed body for non-JSON block output is based on the unfenced body, so an outer Markdown fence is not repeated in the chat UI.

## Rendering and Styling

The shared `CODE_PRE_CLASS` establishes the visual and layout contract for block content:

- ODS background and border tokens distinguish code content from surrounding chat content.
- A medium rounded corner and system spacing provide a consistent container.
- The block uses the ODS `text-code` composite token and the primary text token.
- `w-full` makes the block use the available message width.
- `max-h-64` limits vertical growth.
- `overflow-auto` enables inspection of larger output.
- `overscroll-contain` prevents scrolling the code block from unexpectedly propagating to the surrounding surface.
- `whitespace-pre` preserves newlines and spacing.

Inline values use the primary text color, while argument and result labels use the secondary text color. `ArgRow` uses a horizontal layout for inline values and a vertical layout for block values. `ResultBlock` always uses a vertical layout because the `Result:` label is placed above the output.

## Data Flow During Rendering

```mermaid
sequenceDiagram
    participant Surface as "Chat Surface"
    participant Block as "Tool Call Block"
    participant Helper as "Formatting Helper"
    participant DOM as "Rendered Chat Content"
    Surface->>Block: Provide argument, result, or command
    alt argument or result
        Block->>Helper: Classify and normalize value
        Helper-->>Block: Inline or block text
    else raw command
        Block->>Block: Keep command unchanged
    end
    Block->>DOM: Render label or code body
    DOM-->>Surface: Display bounded chat content
```

## Integration With Chat Surfaces

The source comments identify two primary shared consumers:

- `ArgRow` is shared by `ApprovalBatchMessage` and `ToolExecutionDisplay`, allowing approval and execution views to present long script bodies and JSON with the same formatting behavior.
- `ResultBlock` supports tool execution output in the tool execution display.
- `CommandBlock` supports the expanded client-side Fae card presentation.

These relationships place Chat Tool Call Blocks between chat message data and the message-specific UI. The surrounding chat message-part system is responsible for deciding which message part to render; this module is responsible only for rendering the tool-call content once selected.

```mermaid
flowchart TD
    MessageData["Tool Call Message Data"] --> MessageSurface{{"Which Tool Content Is Needed"}}
    MessageSurface --> ApprovalSurface["Approval Batch Surface"]
    MessageSurface --> ExecutionSurface["Tool Execution Surface"]
    MessageSurface --> FaeSurface["Expanded Fae Card"]
    ApprovalSurface --> ArgRow["ArgRow"]
    ExecutionSurface --> ArgRow
    ExecutionSurface --> ResultBlock["ResultBlock"]
    FaeSurface --> CommandBlock["CommandBlock"]
    ArgRow --> VisibleContent["Visible Tool Content"]
    ResultBlock --> VisibleContent
    CommandBlock --> VisibleContent
```

## API Reference

### `ArgRow`

| Property | Type | Description |
|---|---|---|
| `argKey` | `string` | Name displayed before the argument value. |
| `value` | `unknown` | Scalar, string, object, array, or empty argument value to format. |

### `ResultBlock`

| Property | Type | Description |
|---|---|---|
| `result` | `string \| undefined \| null` | Tool output. Empty or unsupported values produce no visible block. |
| `className` | `string \| undefined` | Optional classes applied to the outer result container. |

### `CommandBlock`

| Property | Type | Description |
|---|---|---|
| `command` | `string` | Raw command or script to display. An empty string produces no output. |
| `className` | `string \| undefined` | Optional classes merged onto the code block. |

## Operational Behavior and Edge Cases

### Empty Values

`ResultBlock` and `CommandBlock` intentionally render nothing for empty content. `ArgRow` keeps its label visible for empty arguments, which helps preserve the shape of an argument list.

### Long Values

Long strings are placed in a bounded, scrollable block. Inline values use `break-all` as an additional safeguard for long identifiers and unbroken tokens.

### Structured Values

Objects and valid JSON-looking strings are expanded into readable JSON. Invalid JSON-looking strings fall through to normal string handling rather than causing rendering errors.

### Fenced Results

A result wrapped in a single outer Markdown code fence is displayed without that wrapper. The helper recognizes an optional alphanumeric, underscore, or hyphen language marker. Nested or otherwise non-matching fence content is treated as ordinary text.

### Safety and Side Effects

The components render supplied values as text inside code-oriented elements. They do not evaluate commands, invoke tools, mutate chat state, perform network requests, or interpret the displayed command as executable input. Any authorization, approval, execution, and transport behavior belongs to the surrounding chat modules.

## Dependency Context

Within this repository, Chat Tool Call Blocks is supplied by the pinned `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The package is consumed as an npm dependency at the version recorded for this application. The module also uses the library's local `cn` utility and tool-call formatting helpers.

At runtime, the broader chat experience also includes message-part rendering, chat types, streaming, and approval surfaces. Those modules provide the data and lifecycle around tool calls; Chat Tool Call Blocks provides the final compact presentation for arguments, results, and commands.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between inline and block rendering so short values remain compact.
2. Keep JSON and multiline output bounded and scrollable.
3. Update the helper behavior and its consumers together if the classification contract changes.
4. Retain text rendering rather than introducing command execution or HTML interpretation.
5. Verify both approval and execution surfaces when changing shared argument presentation.
6. Keep ODS tokens and the shared code-block style consistent across all three components.

## Summary

Chat Tool Call Blocks is a small, shared rendering boundary for tool-call content. `ArgRow` presents named inputs, `ResultBlock` presents non-empty outputs, and `CommandBlock` presents raw scripts. Together they normalize the visual treatment of scalar values, JSON, multiline text, and commands while leaving chat orchestration and tool execution to the surrounding OpenFrame chat system.
