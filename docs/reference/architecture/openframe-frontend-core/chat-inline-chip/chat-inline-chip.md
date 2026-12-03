# Chat Inline Chip

The Chat Inline Chip module provides the inline visual treatment for clickable names and destinations rendered inside chat text. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this application through the package version recorded in the repository ecosystem metadata.

An inline chip keeps the typography and wrapping behavior of the surrounding sentence while adding a subtle surface tint, hover feedback, and optional trailing action. It is intended for record links, application navigation links, mentions, and similar inline references—not for standalone filters or tags.

## Purpose and Scope

Chat Inline Chip solves a presentation problem in rich chat output: an ordinary link can visually disappear into the sentence around it, while a conventional badge can disrupt reading and truncate important names. The module therefore provides a small, text-like inline box that:

- Preserves the surrounding font, size, casing, and text flow.
- Displays the complete label without an ellipsis or fixed width.
- Reflows long, unbroken names at narrow widths.
- Repeats its background and border radius on each wrapped line.
- Supports a link around the label and an optional action after the label.
- Keeps the trailing action quiet until the chip is hovered or receives keyboard focus.
- Provides a loading presentation through the shared `Tag` component.

The module does not fetch records, resolve destinations, manage chat state, or define navigation behavior. Those responsibilities belong to the caller and to the surrounding chat and record-link infrastructure.

## Architecture Overview

Chat Inline Chip is a leaf-level presentation component. The host supplies the label and, when required, supplies a render function that turns the label into the appropriate anchor. The component owns layout, wrapping, tint, and loading behavior.

```mermaid
flowchart LR
    ChatRenderer["Chat renderer or record-link host"] --> InlineChip["InlineChip"]
    InlineChip --> Label["Label content"]
    InlineChip --> LinkRender["Optional link render function"]
    InlineChip --> Trailing["Optional trailing action"]
    InlineChip --> Tag["Shared Tag loading state"]
    InlineChip --> ClassNames["Shared cn class utility"]
```

### Package and Source Ownership

The implementation is defined in the OpenFrame frontend core library rather than in application-specific page code. The source file is:

[Inline Chip source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/inline-chip.tsx)

The application consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded for this repository. Consequently, visual or behavioral changes to the component normally belong in the library source and then flow to the application through its dependency update.

## Public API

### `InlineChip`

`InlineChip` renders one inline chip and accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `React.ReactNode` | Required | Text or renderable content displayed inside the chip. When it is a string and `trailing` is present, the component applies special end-splitting logic for wrapping. |
| `className` | `string` | Not set | Additional classes merged with the component's base classes. |
| `loading` | `boolean` | `false` | Replaces the normal chip with the shared `Tag` loading skeleton. |
| `link` | `(content: React.ReactNode, anchor: InlineChipAnchor) => React.ReactNode` | Not set | Optional renderer for the label. The caller decides whether the result is an application link, record link, or another anchor-like element. |
| `trailing` | `React.ReactNode` | Not set | Optional action rendered after the label in the same chip, such as a menu or new-tab control. |

The component returns a `span` with `data-testid="inline-chip"` in its normal state. This stable test hook is also present on the loading `Tag` output.

### `InlineChipAnchor`

The link renderer receives an `InlineChipAnchor` descriptor along with each content fragment:

| Field | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | The complete accessible label when the name is rendered as one link or as the first fragment of a split name. |
| `hidden` | `boolean` | Marks a continuation fragment as hidden from the link's accessible naming logic when the label is split around a trailing action. |

The component itself does not assign `href`, click handlers, accessible roles, or navigation targets. The host's `link` function must provide those semantics.

## Rendering States

The rendering path is selected in this order:

1. **Loading** — When `loading` is true, the component returns a badge-style `Tag` skeleton with an aligned layout and the `inline-chip` test identifier. The normal label, link, and trailing action are not rendered.
2. **String label with trailing action** — The final grapheme-aware portion of the name is kept together with the action so the action does not begin a line by itself.
3. **All other content** — The label is rendered normally, optionally through `link`, followed by the trailing action when present.

```mermaid
flowchart TD
    Start["Render InlineChip"] --> LoadingCheck{"loading is true?"}
    LoadingCheck -->|"yes"| Skeleton["Render Tag loading skeleton"]
    LoadingCheck -->|"no"| SplitCheck{"trailing exists and label is a string?"}
    SplitCheck -->|"yes"| SplitName["Split name end and keep action with final characters"]
    SplitCheck -->|"no"| NormalName["Render label and optional action"]
    SplitName --> Output["Render inline chip span"]
    NormalName --> Output
```

## Layout and Styling Behavior

The base class composition establishes the component's visual and text behavior:

- `inline` keeps the chip in the sentence's inline formatting context.
- A rounded surface and primary text color distinguish the chip without changing the sentence's typography.
- `font: inherit` prevents the chip from switching to a badge-like font, uppercase treatment, or monospace styling.
- Small horizontal padding and a minimal vertical inset make the chip read as part of the line.
- `whitespace-normal` allows the label to wrap naturally.
- `overflow-wrap:anywhere` allows identifiers, host names, and other unbroken strings to break inside a narrow column.
- `box-decoration-break: clone` repeats the chip's fill and rounded decoration on every visual line when the label wraps.
- A color transition provides the hover and focus-related visual change without changing layout.

When `link` is supplied, the outer chip receives a linked hover class. The class deepens the surface tint on hover; the component does not impose a particular anchor implementation.

## Link Composition

The `link` prop is deliberately a render callback rather than a URL prop. This allows different chat integrations to supply their own navigation primitives while preserving one visual treatment.

For a simple label, the complete label is passed to `link` with an empty anchor descriptor. For a label split around a trailing action:

- The head of the name is rendered through the link with `label` set to the complete original string.
- The final portion is rendered through a second link invocation.
- The final continuation receives `hidden: true` when there is a head, allowing the host anchor to avoid duplicating the accessible name.
- The trailing action remains inside the same visual chip but outside the label's link content.

This means the host can keep the entire name as one accessible link even though the browser receives separate inline fragments for wrapping and action placement.

```mermaid
sequenceDiagram
    participant Host as "Chat or record-link host"
    participant Chip as "InlineChip"
    participant LinkRenderer as "Host link renderer"
    participant Browser as "Browser layout"
    Host->>Chip: "Provide label, link, and optional trailing action"
    Chip->>Chip: "Choose loading, split, or normal path"
    Chip->>LinkRenderer: "Render label content with anchor metadata"
    LinkRenderer-->>Chip: "Return host-owned anchor element"
    Chip->>Browser: "Render inline chip and optional action"
    Browser-->>Host: "Wrap text while keeping the action attached"
```

## Trailing Action Handling

A trailing action is placed after the name inside the chip. It is intended for controls such as a record menu or a new-tab link. The action wrapper uses `whitespace-nowrap`, and the action itself uses reduced opacity by default.

The action becomes fully visible when either of these conditions is true:

- The pointer is over the chip.
- Keyboard focus is somewhere inside the chip.

The action is not removed from the document or made unreachable when visually faint. The focus-within rule makes keyboard interaction discoverable without causing the sentence to shift when the action becomes visible.

### Why the Name Is Split

Browsers may break before an inline button even when nearby whitespace settings suggest otherwise. If the name and action are rendered as independent inline content, the action can be stranded at the beginning of the next line. To avoid that result, the component keeps only the final few reader-visible characters of the name in the same no-wrap box as the action.

The implementation intentionally does not keep the entire last word in that box. A long host name or identifier could otherwise be wider than the available column and overflow the chat scroller. The rest of the name remains freely wrappable.

## Grapheme-Safe End Splitting

`splitNameEnd` is used only when the label is a JavaScript string and a trailing action exists. It trims trailing whitespace and finds a split point using `NAME_END`.

`NAME_END` accounts for common extended grapheme patterns, including:

- Regional-indicator pairs used by flags.
- Base characters with combining marks.
- Emoji modifiers such as skin tones.
- Emoji sequences joined with the zero-width joiner.

The result is a `{ head, end }` pair. The `end` portion contains at most the final three reader-counted characters or grapheme-like units, while `head` retains the preceding text, including a separating space when one exists. This reduces the chance of cutting a visible character, mark, emoji sequence, or flag while preserving the action's line-placement guarantee.

## Data Flow

The module has no network or persistence flow. Its data flow is entirely local to the render tree:

```mermaid
flowchart TD
    Input["Caller supplies label and optional renderers"] --> State["InlineChip evaluates loading and trailing props"]
    State --> Classes["Compose base, link, and caller classes"]
    State --> Grapheme["Optionally compute head and end"]
    Grapheme --> LabelParts["Render label fragments through host link"]
    Classes --> LabelParts
    LabelParts --> Action["Render optional trailing action"]
    Action --> Span["Return inline chip output"]
```

## Accessibility Considerations

Chat Inline Chip contributes layout and visual affordance, while the host remains responsible for the semantics of the supplied link and action.

Implementers should ensure that:

- The `link` callback returns a real, keyboard-reachable link or an equivalent navigation control.
- The trailing action has an accessible name and an appropriate button or link role.
- The `label` descriptor is used to avoid repeating the accessible name when a string is split into fragments.
- Loading content is treated as a loading state rather than as an interactive destination.
- Long labels remain readable at narrow widths; do not add truncation or a fixed width through `className` unless the use case explicitly changes from inline text to a standalone chip.

The implementation's use of inherited typography and reflow-friendly wrapping is specifically aligned with reading inline mentions inside a responsive chat column.

## Integration Guidance

Use Chat Inline Chip when the content is part of a sentence and the complete name should remain readable. Typical inputs include:

- A record name linked to a record destination.
- An application screen name linked to a route.
- A mention-like reference embedded in an assistant response.
- A name followed by a menu or external-open action.

Keep destination resolution and event behavior outside the component. The caller should construct the appropriate `link` renderer and `trailing` control, then pass them to `InlineChip`.

Avoid using this component as a replacement for standalone tags, filters, or compact table badges. Those controls have different width, truncation, and interaction requirements.

## Testing and Maintenance Notes

The `data-testid="inline-chip"` attribute provides a stable selector for tests covering both the normal and loading paths. Useful behavior-focused tests should verify:

- The loading path renders the skeleton and does not render normal label content.
- A linked chip receives the linked hover treatment.
- A label without a trailing action is rendered without unnecessary splitting.
- A long string with a trailing action keeps the action attached to the final name fragment.
- Combining marks, emoji sequences, and regional-indicator pairs are not split in the middle.
- Keyboard focus reveals a faint trailing action.
- Long unbroken labels can reflow instead of being truncated or hidden.

Changes to the splitting regular expression should be tested across scripts and emoji sequences, especially because the split point affects both visual wrapping and accessible link composition.

## Dependencies and Boundaries

The module directly imports two shared library utilities:

| Dependency | Role |
| --- | --- |
| `cn` from the shared utility layer | Merges conditional and caller-provided CSS classes. |
| `Tag` from the shared UI layer | Supplies the loading skeleton presentation. |

The module does not directly depend on chat transport, NATS, GraphQL, record data, route configuration, or application state. Its boundary is a pure presentational API: props enter, markup and classes leave.

## Summary

Chat Inline Chip is a focused rendering primitive for inline chat references. Its most important design decisions are inherited typography, unlimited natural wrapping, decoration cloning across wrapped lines, and a grapheme-aware end segment that keeps a trailing action attached to the name. Navigation, record resolution, accessibility semantics for host-owned controls, and data loading remain outside the module so the same visual treatment can be reused throughout chat experiences.
