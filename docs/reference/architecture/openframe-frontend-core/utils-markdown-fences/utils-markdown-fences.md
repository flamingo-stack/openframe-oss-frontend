# Utils Markdown Fences

The Utils Markdown Fences module provides the shared, server-safe state machine used to recognize CommonMark fenced code blocks. It gives Markdown consumers one consistent definition of fence boundaries and blank lines, preserving source offsets and handling both LF and CRLF input.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its source is [markdown-fences.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/markdown-fences.ts).

## Purpose and Scope

Utils Markdown Fences isolates fence parsing from any particular renderer. It does not render Markdown, manipulate the DOM, or normalize the input document. Instead, it classifies each raw source line while maintaining whether a fenced block is open.

The module supports:

- Backtick and tilde fences.
- Fence runs of three or more marker characters.
- Up to three leading spaces before a fence.
- Closers that use the same marker, have at least the opener length, and contain only spaces, tabs, or carriage returns after the marker.
- CommonMark blank-line detection without broad Unicode whitespace rules.
- CRLF input without changing string length or source offsets.

## Architecture Overview

Utils Markdown Fences is a small utility layer shared by Markdown analysis and streaming behavior. The tracker owns mutable fence state; consumers only need to push raw lines and inspect the resulting role or current opener metadata.

```mermaid
flowchart LR
    Source["Raw Markdown Lines"] --> Tracker["Fence Tracker"]
    Tracker --> Scanner["Heading Scanner"]
    Tracker --> Streamer["Streaming Block Splitter"]
    Tracker --> Sanitizer["Sanitizer Fence Mask"]
    Blank["Blank Line Predicate"] --> Tracker
    Tracker --> Roles["Open, Close, Inside, Text"]
```

The implementation is deliberately independent of React and browser APIs. This allows it to run during server rendering, document scanning, sanitization, and client-side streaming without creating separate parsing behavior.

## Core Components

### `FenceTracker`

`FenceTracker` is the public interface for the mutable state machine. It exposes three operations:

- `push(line)` advances over one raw source line and returns a `FenceLineRole`.
- `openChar()` returns the active marker character, either backtick, tilde, or `null`.
- `openLength()` returns the active opener run length, or `0` when no fence is open.

The tracker must receive the original line, including leading spaces and a possible trailing carriage return. Calling `trimStart()` before `push` would incorrectly treat a four-space-indented code block as a Markdown fence.

### `createFenceTracker`

`createFenceTracker()` creates a fresh independent tracker. State is not shared between instances, so separate documents or parsing passes can be processed concurrently.

The factory starts with no active marker and an opener length of zero. Once an opener is found, the marker and run length remain active until a valid closer is received.

### `isBlankLine`

`isBlankLine(line)` returns `true` only when the line contains spaces, tabs, or a carriage return. This matches the blank-line rule required by the fence closer and other CommonMark-aware consumers.

It intentionally does not use JavaScript `trim()`. That method accepts additional Unicode whitespace, including non-breaking space, vertical tab, form feed, line separators, and BOM characters. Treating those characters as blank could close a fence too early and expose content to later Markdown or HTML processing.

## Fence State Machine

Each line is first tested against the shared fence pattern. The pattern accepts zero to three leading spaces, a run of at least three backticks or tildes, an optional info string, and an optional carriage return before the line ending.

```mermaid
stateDiagram-v2
    [*] --> Text
    Text --> Open: Valid opener
    Text --> Text: Non-fence line
    Open --> Inside: Any non-closing line
    Open --> Close: Valid matching closer
    Inside --> Inside: Content or invalid delimiter
    Inside --> Close: Valid matching closer
    Close --> Text: Fence state cleared
```

A would-be delimiter remains `inside` when it has the wrong marker, is shorter than the opener, or carries a non-blank info string while the tracker is already open. This prevents nested-looking or malformed delimiters from prematurely ending the active block.

## Line Roles

The tracker returns one of four roles:

| Role | Meaning |
| --- | --- |
| `open` | The line opened a new fenced block. |
| `close` | The line closed the currently open fenced block. |
| `inside` | The line belongs to an open fenced block, including an invalid closer candidate. |
| `text` | The line is ordinary Markdown outside a fenced block. |

Current consumers mainly distinguish fenced content from ordinary text by checking whether the role is `text`. The more precise four-role result remains part of the API so future fence-aware transformations do not need to reimplement the state machine.

## Opening Fence Rules

A line opens a fence when it matches all of the following conditions:

1. It begins with zero through three spaces.
2. It contains a consecutive run of at least three backticks or at least three tildes.
3. The tracker is not already inside a fence.

The run length is captured. For example, a five-character opener requires a closer of at least five matching characters. The opener's info string is retained only as part of the source line match; this utility does not parse or interpret the language label.

~~~text
```typescript
const answer = 42
```
~~~

The example above opens with backticks, classifies the middle line as `inside`, and closes with a matching three-character backtick run.

## Closing Fence Rules

When a fence is open, a candidate closer is accepted only if it:

- Uses the same marker character as the opener.
- Has a run length greater than or equal to the opener.
- Has no info string after the marker run.
- Has only spaces, tabs, or carriage returns in that trailing region.

This means a shorter run, a different marker, or a non-blank suffix is content rather than a close operation.

```text
~~~text
~~~
```

In this example, the inner three-backtick line is still content because the active opener uses tildes. The final tilde line closes the block.

## Blank Lines and Carriage Returns

The module is CRLF tolerant by construction. The fence expression accepts an optional `\r`, and `isBlankLine` accepts a trailing `\r`. This is important because consumers commonly split a document on `\n`, leaving carriage returns attached to each line.

The source is not normalized before classification. That preserves character positions used by length-preserving sanitizer masks and offset-based diagnostics. Removing carriage returns before scanning would shift every later index.

The same offset-preserving principle explains why Unicode whitespace is not treated as blank. A line containing a non-breaking space is content for CommonMark purposes, not a delimiter-ending blank line.

## Consumer Interaction

The utility has two direct parsing consumers and also supports sanitizer behavior:

```mermaid
sequenceDiagram
    participant Input as "Markdown Input"
    participant Tracker as "Fence Tracker"
    participant Consumer as "Markdown Consumer"
    Input->>Consumer: Split source on newline
    Consumer->>Tracker: Create fresh tracker
    loop For each raw line
        Consumer->>Tracker: push(line)
        Tracker-->>Consumer: Fence line role
        Consumer->>Consumer: Preserve or process line by role
    end
    Consumer->>Tracker: Read openChar and openLength when needed
```

### Heading Scanning

The heading identifier utility uses fence roles to avoid interpreting Markdown headings inside code examples. A line that begins with heading syntax while the tracker reports `inside` is treated as code content rather than a document heading.

### Streaming Block Splitting

The streaming Markdown utility uses the same tracker while assembling incomplete blocks. Both backtick and tilde fences follow the same rules, preventing streaming output from drifting from the behavior used by static document analysis.

### Sanitizer Support

Sanitization can build a length-preserving mask around fenced regions. The mask can distinguish opener and closer lines while leaving the original indexes stable. A CRLF fenced example therefore receives the same protection as its LF equivalent, including when the example contains text that resembles active HTML.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive Raw Line"] --> Match["Match Fence Pattern"]
    Match -->|"No match"| StateCheck{{"Fence Open?"}}
    StateCheck -->|"No"| Text["Return text"]
    StateCheck -->|"Yes"| Inside["Return inside"]
    Match -->|"Match"| OpenCheck{{"Fence Open?"}}
    OpenCheck -->|"No"| Record["Record Marker and Length"]
    Record --> Open["Return open"]
    OpenCheck -->|"Yes"| CloseCheck{{"Matching Marker, Length, and Blank Tail?"}}
    CloseCheck -->|"Yes"| Clear["Clear Fence State"]
    Clear --> Close["Return close"]
    CloseCheck -->|"No"| Invalid["Treat as Fence Content"]
    Invalid --> Inside
```

## Usage Pattern

A consumer should create one tracker per independent scan and pass each raw line in source order.

```typescript
import { createFenceTracker } from '@flamingo-stack/openframe-frontend-core/utils/markdown-fences'

const tracker = createFenceTracker()

for (const line of markdown.split('\n')) {
  const role = tracker.push(line)

  if (role !== 'text') {
    continue
  }

  // Process ordinary Markdown outside fenced code.
}
```

The exact package export path can vary by application bundling configuration. The important contract is that callers use the shared factory rather than copying fence detection into a renderer or scanner.

## Invariants and Design Decisions

### Raw-Line Classification

Classification operates on the raw line. Leading whitespace is semantically significant because four or more spaces can represent an indented code block rather than a fence.

### Single Fence Definition

The fence regular expression and state machine live in one module. This avoids the earlier failure mode in which streaming and heading-related consumers carried duplicated implementations that could diverge, especially around tilde fences and CRLF input.

### No Nested Fence State

A matching delimiter closes the active fence; another apparent opener does not create a nested tracker state. Non-matching delimiter candidates are preserved as `inside` content.

### No Language Interpretation

The tracker recognizes the optional text after an opener but does not convert it into a language, syntax-highlighting mode, or renderer configuration. Those concerns belong to the consuming Markdown pipeline.

### Server Safety

The module has no React, DOM, browser storage, or layout dependency. It is suitable for server-side rendering, tests, static scanning, and browser execution.

## Operational Guidance

- Use `createFenceTracker()` for every document or independent pass.
- Pass lines without trimming or Unicode normalization.
- Keep the original carriage returns when source offsets matter.
- Treat every role other than `text` as fenced content unless a consumer specifically needs opener and closer distinctions.
- Do not use `trim()` to decide whether a closer has an empty suffix; use `isBlankLine`.
- Do not duplicate the fence regular expression in another Markdown component.

## Failure Modes Prevented

| Failure mode | Protection provided by Utils Markdown Fences |
| --- | --- |
| Four-space-indented backticks toggle fence state | The pattern allows at most three leading spaces and receives raw lines. |
| Tilde fences are ignored | The opener pattern accepts both backticks and tildes. |
| A short closer ends a longer fence | The opener run length is retained and compared. |
| A different marker closes the fence | The active marker character must match. |
| A closer with an info suffix closes unexpectedly | The suffix must satisfy `isBlankLine`. |
| CRLF documents become fence-blind | The pattern and blank-line predicate accept `\r`. |
| Unicode whitespace ends a construct too early | Blank-line detection is limited to CommonMark whitespace. |
| Sanitizer indexes shift during normalization | The source remains length-preserving. |

## Testing Considerations

Tests for consumers should cover both line endings and both marker types. The most valuable cases include:

- Three-character and longer backtick openers.
- Three-character and longer tilde openers.
- Four leading spaces before a delimiter candidate.
- Short, mismatched, and suffixed closer candidates.
- Blank closer tails containing spaces, tabs, and carriage returns.
- Non-breaking space and other Unicode whitespace that must remain content.
- LF and CRLF documents with identical semantic structure.
- Fence-like lines inside an already open fence.

## Summary

Utils Markdown Fences is the canonical CommonMark fence machine for the frontend Markdown stack. `createFenceTracker` provides isolated mutable state, `FenceTracker` exposes the classification contract, and `isBlankLine` centralizes the exact blank-line semantics required by closers and related Markdown processing. Together they keep heading detection, streaming block handling, and sanitizer protection consistent across the application.
