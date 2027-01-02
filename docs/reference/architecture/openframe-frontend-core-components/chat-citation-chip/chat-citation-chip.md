# Chat Citation Chip

The Chat Citation Chip module renders the numbered citation marker that appears in an assistant answer, such as `[3]`. It resolves the citation number against the current message's source collection and, when navigation is available, turns the marker into a record-aware link to the cited source.

The module contains one component, `CitationChip`, from the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes that library through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Chat Citation Chip is deliberately narrow in scope:

- It renders a citation number in bracket notation.
- It obtains the source associated with that number from message citation context.
- It resolves a source into the runtime-specific record destination.
- It delegates navigation and anchor behavior to the shared record-navigation components.
- It preserves a readable, non-interactive marker when a source or navigation runtime is unavailable.

The component does not parse markdown, extract citations from response text, fetch source data, or own the citation list. A separate message-markdown path creates citation links in the render-only markdown copy, while Chat Citation Chip supplies the visual and navigation behavior for those links.

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Component | `CitationChip` |
| Consumed by | OpenFrame OSS Frontend applications |
| Library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/chat/citation-chip.tsx` |
| Source repository | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/citation-chip.tsx) |
| Client boundary | Client component, declared with `'use client'` |

## Architecture Overview

Chat Citation Chip sits at the boundary between rendered message content, citation state, chat runtime configuration, and record navigation. It consumes only the citation number as an explicit prop; the remaining inputs come from React context and citation utilities.

```mermaid
flowchart LR
    MessageMarkdown["Message Markdown"] -->|"citation link [n]"| CitationChip["CitationChip"]
    CitationChip -->|"useMessageSourceOfNumber"| MessageCitations["Message Citation Context"]
    CitationChip -->|"useChatRuntime"| ChatRuntime["Chat Runtime Context"]
    MessageCitations -->|"source"| SourceUtils["Cited Source Utilities"]
    SourceUtils -->|"source row input and title"| Destination["Record Destination Resolver"]
    ChatRuntime -->|"runtime"| Destination
    Destination -->|"record link target"| RecordAnchor["RecordAnchor"]
    RecordAnchor -->|"host-aware navigation"| RecordNavigation["Record Navigation"]
```

## Core Component

### `CitationChip`

`CitationChip` accepts one prop:

| Prop | Type | Description |
| --- | --- | --- |
| `number` | `number` | The citation number to display and use when looking up the message source. |

The rendered label is always formed as `[number]`. For example, a `number` value of `3` produces `[3]`.

The component follows this decision sequence:

1. Look up the source for the supplied number with `useMessageSourceOfNumber(number)`.
2. Read the current chat navigation runtime with `useChatRuntime()`.
3. If both the source and runtime exist, convert the source into a row input, resolve its destination, and derive a record link target.
4. If a valid target exists, render a `RecordAnchor` with the target and source title.
5. Otherwise, render a plain `span` containing the citation label.

## Rendering States

| Condition | Rendered element | Behavior |
| --- | --- | --- |
| No source exists for the number | `span` | Displays the bracketed number without navigation. |
| Source exists but no chat runtime exists | `span` | Displays the bracketed number without navigation. |
| Source exists but destination resolution produces no target | `span` | Displays the bracketed number without navigation. |
| Source and runtime resolve to a target | `RecordAnchor` | Displays the number as a record-aware link. |

This fallback behavior ensures that an incomplete citation or an embedded surface without routing support remains readable rather than producing a broken link.

## Citation Resolution Flow

```mermaid
flowchart TD
    Start["Citation number received"] --> Lookup["Look up source by number"]
    Lookup --> SourceFound{{"Source found?"}}
    SourceFound -->|"No"| Plain["Render plain [n] marker"]
    SourceFound -->|"Yes"| Runtime["Read chat runtime"]
    Runtime --> RuntimeFound{{"Runtime available?"}}
    RuntimeFound -->|"No"| Plain
    RuntimeFound -->|"Yes"| RowInput["Build cited source row input"]
    RowInput --> Resolve["Resolve record destination"]
    Resolve --> TargetFound{{"Link target found?"}}
    TargetFound -->|"No"| Plain
    TargetFound -->|"Yes"| Anchor["Render RecordAnchor"]
    Anchor --> End["Interactive citation marker"]
    Plain --> PlainEnd["Non-interactive citation marker"]
```

## Component Interaction

The component uses a small set of existing abstractions rather than implementing source-specific navigation itself.

| Dependency | Role in Chat Citation Chip |
| --- | --- |
| `useMessageSourceOfNumber` | Reads the source associated with the citation number from message citation state. |
| `useChatRuntime` | Provides the runtime required to route a source in the active chat host. |
| `sourceRowInputOf` | Converts the citation source into the row-shaped input expected by destination resolution. |
| `sourceTitleOf` | Supplies the link title used by the interactive citation anchor. |
| `resolveRecordDestination` | Resolves the source row into a record destination using the current runtime. |
| `recordLinkTargetOf` | Converts the resolved destination into the target consumed by `RecordAnchor`. |
| `RecordAnchor` | Renders the interactive record-aware anchor and delegates host navigation behavior. |

```mermaid
sequenceDiagram
    participant Markdown as Message Markdown
    participant Chip as CitationChip
    participant Citations as Message Citation Context
    participant Runtime as Chat Runtime Context
    participant Resolver as Destination Resolver
    participant Anchor as RecordAnchor

    Markdown->>Chip: Render citation number
    Chip->>Citations: Request source for number
    Citations-->>Chip: Source or no source
    Chip->>Runtime: Read active runtime
    Runtime-->>Chip: Runtime or no runtime
    alt Source and runtime are available
        Chip->>Resolver: Convert source and resolve destination
        Resolver-->>Chip: Record link target and source title
        Chip->>Anchor: Render target, title, and [n]
        Anchor-->>Markdown: Interactive citation
    else Resolution is unavailable
        Chip-->>Markdown: Plain [n] marker
    end
```

## Data and Navigation Model

The component separates citation identity from navigation identity:

1. **Citation identity** is the numeric marker supplied through `number`.
2. **Source identity** is retrieved from message citation state by that number.
3. **Row identity** is produced from the source by `sourceRowInputOf`.
4. **Destination identity** is resolved with the current chat runtime.
5. **Link identity** is produced by `recordLinkTargetOf` and passed to `RecordAnchor`.

This separation allows the same citation marker format to work across different host applications and record types. The component does not need to know the record route or source schema beyond the shared utility contracts.

## Styling and Accessibility

Interactive citations use the shared class string:

```text
text-ods-text-secondary no-underline text-h6 hover:text-ods-text-primary
```

The interactive anchor receives `sourceTitleOf(source)` as its `title`, giving the source a descriptive browser tooltip. Non-interactive citations use the secondary text color and the same heading-sized text treatment, but do not advertise a link because no destination is available.

The component renders the citation label as text rather than relying on an icon or image. This keeps the marker compact, preserves the familiar bracketed citation notation, and allows the fallback state to remain visually consistent with the linked state.

## Relationship to Message Rendering

Citation Chip is one part of the message-citation pipeline. The surrounding message rendering system is responsible for identifying citation references and creating render-only markdown links in the form `[3](#citation-3)`. The message's link override then uses Chat Citation Chip for the citation marker surface.

Consequently:

- Chat Citation Chip should not be used as a general-purpose source card.
- Chat Citation Chip should not be used to parse arbitrary markdown links.
- The citation number must correspond to the source numbering held by message citation state.
- Source cards and source strips should continue to use the shared record destination path rather than duplicating route logic.

## Runtime Behavior

### Interactive Path

The interactive path requires all of the following:

- A source is available for the requested number.
- The chat runtime is present.
- The source can be converted into a source row input.
- Destination resolution returns a usable record destination.
- The destination can be converted into a record link target.

When these conditions hold, `RecordAnchor` owns the actual anchor behavior. This keeps host routing, record navigation, and link semantics aligned with the source card and source-strip experiences.

### Fallback Path

The fallback path is intentionally safe and silent. If the source cannot be found or routing cannot be established, the component returns a `span` containing the same `[n]` label. It does not throw, emit a broken URL, or attempt to infer a destination from the citation number alone.

## Process Invariants

- The visible label is always bracketed and derived from the supplied number.
- A citation number is never treated as a route by itself.
- Navigation is available only after source and runtime resolution succeed.
- Destination resolution is centralized in the shared card-destination utilities.
- Interactive navigation is centralized in `RecordAnchor`.
- Missing data degrades to plain text rather than an invalid link.
- The citation marker does not fetch or mutate message state.

## Usage Guidance

Use `CitationChip` when a message renderer needs to display a numbered citation that is already represented in the current message's citation state.

```tsx
<CitationChip number={3} />
```

When integrating the component, ensure that the surrounding message surface provides the citation context expected by `useMessageSourceOfNumber` and, for interactive behavior, a chat runtime understood by the record-destination utilities.

Avoid passing a number that is not part of the message's source numbering unless a plain marker is the intended result. The component intentionally does not validate or renumber citations independently.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Expected behavior |
| --- | --- | --- |
| The marker appears as plain `[n]` text | The source is absent, runtime is absent, or destination resolution returned no target | This is the designed fallback. Inspect citation context and runtime setup. |
| The marker points to the wrong source | Citation numbering in rendered markdown does not match message citation state | Verify the producer of the render-only citation links and the message source ordering. |
| The marker is visible but cannot navigate in an embedded surface | The surface does not provide a compatible chat runtime | Provide the runtime through the host integration or accept the plain-marker behavior. |
| The link has no useful hover description | Source title data is missing or incomplete | Check the source data consumed by `sourceTitleOf`. |
| A source card and citation navigate differently | The integration bypassed shared destination or anchor utilities | Route both surfaces through the shared record-navigation path. |

## Testing Considerations

Tests for this module should focus on observable states and integration contracts:

1. A known source with a valid runtime renders an interactive record anchor.
2. An unknown citation number renders a plain marker.
3. A known source without a runtime renders a plain marker.
4. A source that cannot resolve to a destination renders a plain marker.
5. The interactive marker displays the expected `[n]` label.
6. The interactive marker receives the source title.
7. Destination resolution receives the source row input and active runtime.

The tests should avoid asserting implementation details that belong to the destination resolver or record anchor. Those abstractions own route construction and host-specific navigation semantics.

## Summary

Chat Citation Chip is the small, resilient presentation layer for numbered citations in chat answers. It connects a citation number to message source state, optionally resolves that source through the active chat runtime, and delegates navigation to shared record components. Its plain-text fallback keeps answers readable in incomplete or non-routable environments while preserving the same citation notation in every state.
