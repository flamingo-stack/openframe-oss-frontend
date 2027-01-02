# Markdown Fences

The Markdown Fences module provides the shared, server-safe state machine used to recognize CommonMark fenced-code regions. It centralizes delimiter parsing and blank-line semantics so Markdown consumers can consistently distinguish ordinary text from fence openers, fence contents, and valid closers.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by the web application. Its source is [`markdown-fences.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-fences.ts).

## Purpose And Scope

Markdown Fences answers one narrow but security- and rendering-sensitive question: whether each raw source line is outside or inside a fenced code block. It is intentionally independent of React and the DOM, which allows it to run during server rendering, streaming Markdown processing, heading analysis, and sanitization-related preprocessing.

The module owns three public symbols:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `FenceTracker` | Interface and type contract | Defines the mutable line-by-line tracker API and the four possible line roles. |
| `createFenceTracker` | Factory function | Creates a fresh tracker with no open fence. |
| `isBlankLine` | Predicate function | Applies CommonMark-compatible blank-line rules to a string. |

The module also keeps the delimiter regular expression and the blank-line regular expression private. This prevents consumers from implementing subtly different fence rules.

## Architectural Position

Markdown Fences is a low-level utility in the OpenFrame Frontend Core library. It has two explicitly documented consumers: the heading scanner and the streaming block splitter. The heading scanner keeps fenced headings out of generated heading IDs, while the streaming splitter avoids treating partial code content as ordinary Markdown blocks. Sanitization and HTML-block range processing also rely on the same blank-line and fence semantics through the shared utility surface.

```mermaid
flowchart LR
    Source["Raw Markdown Lines"] --> Tracker["Markdown Fences Tracker"]
    Tracker --> Heading["Heading Scanner"]
    Tracker --> Streaming["Streaming Block Splitter"]
    Tracker --> Sanitizing["Sanitization And HTML-Block Processing"]
    Heading --> HeadingIds["Stable Heading IDs"]
    Streaming --> RenderedBlocks["Rendered Markdown Blocks"]
    Sanitizing --> SafeOutput["Escaped Or Preserved Output"]
```

The module is published as part of `@flamingo-stack/openframe-frontend-core`. In this application, the dependency is pinned to the package preview version recorded for the frontend-core artifact. The fence implementation itself is therefore library code, not application-local code.

## Core Data Model

### Fence Line Roles

`FenceLineRole` is a discriminated string union with four values:

- `open`: the line opens a new fenced region.
- `close`: the line closes the currently open region.
- `inside`: the line is part of an open fenced region. This includes delimiter-looking lines that do not satisfy the closer rules.
- `text`: the line is ordinary Markdown outside a fenced region.

Current consumers primarily use the distinction between `text` and non-`text`. The more precise four-way result remains valuable for future fence-aware processing and avoids forcing each consumer to reconstruct the state transition.

### Tracker State

A tracker maintains two pieces of private mutable state:

- `fenceChar`: the active marker character, either a backtick or a tilde, or `null` when no fence is open.
- `fenceLength`: the number of marker characters in the opener. A closer must be at least this long.

The state is advanced only through `push(line)`. The accessor methods expose the active marker and length without allowing callers to mutate them directly.

```mermaid
stateDiagram-v2
    [*] --> Outside
    Outside --> Inside: valid opener
    Inside --> Inside: ordinary content or invalid closer candidate
    Inside --> Outside: matching valid closer
    Outside --> Outside: ordinary text
    Inside --> Inside: different marker, short run, or info tail
```

## Delimiter Recognition

The private fence pattern accepts a CommonMark-style delimiter line with these constraints:

1. The line may begin with zero through three spaces.
2. The marker run contains at least three identical backticks or tildes.
3. The remainder of the line may contain an info string when opening a fence.
4. An optional carriage return is accepted before the line ending.
5. Matching is performed against the raw line, not a `trimStart()` result.

The raw-line requirement is important. Four or more leading spaces indicate an indented code block under CommonMark rules; treating those backticks as a fence would incorrectly change parser state.

### Opening A Fence

When no fence is open, any line matching the delimiter pattern opens a fence. The tracker records the first marker character and the complete run length, then returns `open`.

For example, a line beginning with three backticks opens a backtick fence, while a line beginning with four tildes opens a tilde fence of length four. The opening line can carry an info string such as a language name.

### Closing A Fence

When a fence is open, a delimiter-looking line closes it only if all of the following are true:

- The candidate uses the same marker character as the opener.
- Its marker run is at least as long as the opener's run.
- Its tail is a CommonMark blank line, meaning spaces, tabs, and an optional carriage return only.

A candidate that fails any condition is classified as `inside`, not `text`. This fail-closed behavior keeps fence content protected from downstream Markdown or HTML interpretation.

```mermaid
flowchart TD
    Line["Read Raw Source Line"] --> Match["Matches Fence Pattern?"]
    Match -->|"No"| State["Is A Fence Open?"]
    State -->|"No"| Text["Return text"]
    State -->|"Yes"| Inside["Return inside"]
    Match -->|"Yes"| OpenState["Is A Fence Open?"]
    OpenState -->|"No"| Open["Record Marker And Length, Return open"]
    OpenState -->|"Yes"| Validate["Check Marker, Length, And Blank Tail"]
    Validate -->|"All Valid"| Close["Clear State, Return close"]
    Validate -->|"Any Invalid"| Content["Return inside"]
```

## Blank-Line Semantics

`isBlankLine(line)` returns `true` only when the complete line consists of spaces, tabs, or carriage returns. It deliberately does not call JavaScript `trim()`.

This narrow definition matches the blank-line behavior needed by CommonMark and prevents Unicode whitespace from terminating constructs prematurely. In particular, non-breaking space, vertical tab, form feed, line separator, paragraph separator, and byte-order mark are not treated as blank-line content by this helper.

Carriage return is accepted because callers commonly split CRLF input on `\n`, leaving `\r` at the end of each line. The implementation preserves that character rather than normalizing the source, which is important when another consumer maintains string-offset alignment.

## Public API

### `createFenceTracker`

```typescript
function createFenceTracker(): FenceTracker
```

Creates an independent tracker whose initial state is outside any fenced region. Each invocation returns a separate state machine and is safe to use for one Markdown stream or scan.

### `FenceTracker.push`

```typescript
push(line: string): FenceLineRole
```

Consumes one raw source line, mutates the tracker's state, and returns the role assigned to that line. Lines must be passed in source order. The function does not normalize indentation, remove carriage returns, or inspect later lines.

### `FenceTracker.openChar`

```typescript
openChar(): string | null
```

Returns the active marker character, `` ` `` or `~`, while a fence is open. Returns `null` outside a fenced region.

### `FenceTracker.openLength`

```typescript
openLength(): number
```

Returns the marker run length captured from the active opener. It returns zero when no fence is open.

### `isBlankLine`

```typescript
function isBlankLine(line: string): boolean
```

Tests whether a line contains only CommonMark blank-line characters. It is useful independently of fence tracking wherever a parser or sanitizer must decide whether a construct remains open.

## Processing Examples

The following examples describe classifications in source order. The tracker is stateful, so each sequence should use a fresh tracker.

| Input sequence | Resulting roles | Explanation |
| --- | --- | --- |
| Three backticks, content, three backticks, prose | `open`, `inside`, `close`, `text` | A matching three-character closer ends the region. |
| Three backticks, four backticks, prose | `open`, `close`, `text` | A longer matching run is a valid closer. |
| Four backticks, three backticks, four backticks | `open`, `inside`, `close` | A shorter run cannot close a four-character opener. |
| Three backticks, three tildes, three backticks | `open`, `inside`, `close` | A different marker character is content while the backtick fence is open. |
| Three backticks with an info tail while open | `open`, `inside` | A closer cannot carry an info string. |
| Four leading spaces followed by backticks | `text` | The raw-line match does not reinterpret an indented code block as a fence. |
| CRLF opener, content, CRLF closer | `open`, `inside`, `close` | The optional carriage return keeps CRLF documents fence-aware. |
| A closer tail containing a non-breaking space | `inside` | Unicode whitespace is not a CommonMark blank line. |

A conceptual consumer loop looks like this:

```typescript
const tracker = createFenceTracker()

for (const line of source.split("\\n")) {
  const role = tracker.push(line)

  if (role !== "text") {
    continue
  }

  processAsOrdinaryMarkdown(line)
}
```

The tracker does not render code, parse language identifiers, or sanitize HTML. It only provides the shared structural fact required by those higher-level operations.

## Streaming And Incremental Processing

The tracker is suitable for streaming because it consumes one line at a time and retains only the active marker and length. A streaming block splitter can carry one tracker across chunks as long as it preserves raw line boundaries and feeds complete lines in order.

A chunk boundary must not cause the consumer to:

- reset the tracker,
- trim leading spaces before calling `push`,
- remove carriage returns before classification, or
- treat an incomplete delimiter as a complete line.

The tracker itself does not buffer partial lines. Buffering and line assembly belong to the streaming caller.

## Integration Contracts

### Heading Scanning

The heading scanner can call `push` for every source line and ignore heading syntax whenever the result is not `text`. This prevents Markdown headings inside fenced examples from producing document navigation anchors or duplicate heading IDs.

### Streaming Block Splitting

The streaming renderer can use the same `text` versus non-`text` boundary while assembling blocks. Because tilde fences, longer closers, and CRLF lines are handled centrally, the streaming path does not need a second delimiter implementation.

### Sanitization And HTML-Block Handling

Sanitization-related code can use fence and blank-line state to identify protected code content and to determine where HTML-block ranges end. Keeping invalid closer candidates as `inside` prevents code samples containing HTML-looking text from being interpreted as live markup.

## Invariants And Failure Modes

The implementation maintains these invariants:

- A tracker has at most one active fence.
- The active closer must use the opener's marker character.
- The active closer cannot be shorter than the opener.
- A delimiter-looking line that is not a valid closer remains inside the fence.
- Four-space indentation never opens a fence through this tracker.
- CRLF input remains aligned with the original source text.
- Unicode whitespace does not silently count as a blank line.
- A fresh tracker starts with `openChar() === null` and `openLength() === 0`.

The most damaging integration mistakes are normalization errors rather than algorithm errors. Trimming lines, normalizing line endings, or duplicating only part of the delimiter logic can make downstream code disagree about whether HTML or heading syntax is active.

## Complexity And Runtime Characteristics

Each call to `push` performs a constant-size regular-expression match and a bounded set of state checks. Its time complexity is O(n) in the length of the current line, with O(1) tracker memory. The tracker does not retain source lines or accumulate document-sized buffers, making it appropriate for large documents and incremental rendering.

`isBlankLine` has the same O(n) per-line behavior and O(1) additional memory.

## Testing Considerations

Tests for consumers of Markdown Fences should cover both state transitions and parser edge cases:

- backtick and tilde openers,
- opener lengths of three and greater,
- matching and mismatching closer characters,
- shorter and longer closer runs,
- closer tails containing language-like text,
- spaces, tabs, carriage returns, and Unicode whitespace,
- zero through three leading spaces,
- four-space indentation,
- LF and CRLF documents,
- fence-looking content that must remain `inside`, and
- independent trackers processing independent documents.

For integration tests, verify observable output rather than only role sequences. In particular, heading IDs must not be generated from fenced headings, and HTML-looking code samples must remain inert in sanitized output.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library:

- [`markdown-fences.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-fences.ts)

The application consumes this functionality through the `@flamingo-stack/openframe-frontend-core` artifact. This document describes the provided module and does not duplicate the implementation of the heading scanner, streaming renderer, or sanitization pipeline.
