# Chat Ai Assistant Info

The Chat Ai Assistant Info module provides a shared presentational shell for lifecycle and status receipts inside an OpenFrame chat thread. It renders an optional icon or custom leading visual, a title, an optional timestamp, and an optional explanatory body in a consistent bordered card.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. The source file is [ai-assistant-info.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/ai-assistant-info.tsx).

## Module Responsibilities

Chat Ai Assistant Info has a deliberately narrow responsibility:

- Establish the visual chrome for an in-thread assistant or system status card.
- Provide a standard 48-pixel framed icon area when no custom leading content is supplied.
- Keep the title on one line so a timestamp remains visible at narrow widths.
- Allow the body to wrap so lifecycle explanations remain readable on touch devices.
- Format a supplied `Date` value through the shared `formatTime` utility.
- Forward standard `HTMLAttributes<HTMLDivElement>` and a ref to the root element.

The component does not select event copy, decide which icon to display, fetch data, manage chat state, or perform navigation. Event-specific components own those decisions and pass the resulting presentation data into Chat Ai Assistant Info.

## Architecture Overview

```mermaid
flowchart LR
    EventComponent["Lifecycle Event Component"] -->|"title, body, icon"| AssistantInfo["Chat Ai Assistant Info"]
    AssistantInfo -->|"className composition"| ClassUtility["Shared cn Utility"]
    AssistantInfo -->|"timestamp formatting"| TimeUtility["Shared formatTime Utility"]
    AssistantInfo -->|"rendered card"| ChatThread["Chat Thread Surface"]
```

The module sits at the presentation boundary between chat lifecycle events and the thread surface. In the broader chat component family, event renderers such as ticket and escalation message components can delegate the shared layout here rather than duplicating spacing, typography, truncation, and timestamp behavior.

## Core Component

### Ai Assistant Info

`AiAssistantInfo` is a client-compatible React component created with `forwardRef`. Its public contract is `AiAssistantInfoProps`, which extends `HTMLAttributes<HTMLDivElement>`.

```tsx
import { AiAssistantInfo } from '@flamingo-stack/openframe-frontend-core'

<AiAssistantInfo
  title="Technician joined the conversation"
  body="A technician is now available to help with this request."
  timestamp={new Date()}
  icon={<TechnicianIcon />}
/>
```

The component sets `displayName` to `AiAssistantInfo`, which improves component identification in React debugging tools.

## Props

| Prop | Type | Required | Behavior |
|---|---|---:|---|
| `icon` | `ReactNode` | No | Content rendered inside the default 48-pixel framed icon box. |
| `leading` | `ReactNode` | No | Replaces the framed icon box entirely. It takes precedence over `icon`, including when both are provided. |
| `title` | `string` | Yes | Primary status text. It is rendered as a single-line, truncated title with the full value available through the native title affordance. |
| `body` | `ReactNode` | No | Secondary explanatory content. It is omitted when absent or equal to an empty string and wraps when it exceeds the available width. |
| `timestamp` | `Date` | No | Message-row time. When supplied, it is formatted with `formatTime` and aligned to the right of the title. |
| `className` | `string` | No | Additional classes merged with the component's base classes through `cn`. |
| Other div attributes | `HTMLAttributes<HTMLDivElement>` | No | Standard attributes such as `id`, `aria-*`, `data-*`, and event handlers are forwarded to the root div. |
| `ref` | `Ref<HTMLDivElement>` | No | Forwarded to the root card element. |

## Rendering Structure

The rendered hierarchy has three functional regions:

1. **Root card** — a flex row with gap, rounded corners, a border, background, and internal padding.
2. **Leading region** — either the caller-provided `leading` node or a generated 48-by-48 icon frame containing `icon`.
3. **Content region** — a minimum-width-safe column containing the title and optional body.

```mermaid
flowchart TD
    RootCard["Root bordered card"] --> LeadingChoice{{"Custom leading supplied?"}}
    LeadingChoice -->|"Yes"| CustomLeading["Render leading unchanged"]
    LeadingChoice -->|"No"| IconFrame["Render 48px icon frame"]
    IconFrame --> IconContent["Render icon inside frame"]
    RootCard --> ContentColumn["Flexible content column"]
    ContentColumn --> TitleRow["Title row"]
    TitleRow --> TitleText["Truncated title"]
    TitleRow --> OptionalTime{{"Timestamp supplied?"}}
    OptionalTime -->|"Yes"| FormattedTime["Formatted timestamp"]
    OptionalTime -->|"No"| NoTime["No timestamp"]
    ContentColumn --> OptionalBody{{"Body is non-empty?"}}
    OptionalBody -->|"Yes"| WrappedBody["Wrapping secondary body"]
    OptionalBody -->|"No"| NoBody["No body paragraph"]
```

## Layout and Styling Behavior

The base root classes establish the following behavior:

- `flex items-center` aligns the leading region and content column vertically.
- `gap-[var(--spacing-system-s)]` and `p-[var(--spacing-system-s)]` use the design-system spacing token.
- `rounded-md border border-ods-border bg-ods-bg` creates the standard card surface.
- The default leading frame uses `size-12 shrink-0`, making it 48 by 48 pixels and preventing it from shrinking.
- The content column uses `min-w-0 flex-1`, allowing the title's truncation rules to work inside a flex layout.
- The title uses `truncate`, `text-h4`, and primary text color. Its `title` attribute preserves access to the complete title when visual truncation occurs.
- The timestamp uses `shrink-0`, right alignment, secondary text color, and `text-h6`, so it retains its space beside the title.
- The body uses `break-words`, `text-h4`, and secondary text color, allowing long explanatory text to wrap rather than disappear.

The `className` value is merged with the base class list. Consumers can add presentation classes while retaining the component's standard layout unless their additional classes intentionally override it.

## Leading Content Precedence

`leading` is selected with the nullish-coalescing operator. Therefore, any non-null and non-undefined `leading` value replaces the generated icon frame, including an intentionally rendered empty React fragment. When `leading` is absent, the component creates the frame and places `icon` inside it.

```mermaid
flowchart TD
    Start["Receive icon and leading props"] --> HasLeading{{"leading is non-null?"}}
    HasLeading -->|"Yes"| UseLeading["Use leading as the complete visual"]
    HasLeading -->|"No"| CreateFrame["Create standard 48px frame"]
    CreateFrame --> UseIcon["Place icon inside frame"]
```

This supports two common presentation modes:

- **Icon mode:** pass `icon` and receive the standard framed treatment.
- **Avatar or custom visual mode:** pass `leading` when the visual needs its own shape or dimensions, such as a round direct-chat avatar.

## Text and Timestamp Rules

### Title

`title` is required and is always rendered. The title region is a flex item with `min-w-0` and `flex-1`, so it yields width to the timestamp. `truncate` keeps it to one line, and the HTML `title` attribute exposes the complete string on hover-capable interfaces.

### Body

The body is rendered only when it is not `null`, `undefined`, or the empty string. Other React nodes, including numeric values or structured content, are rendered. The body intentionally wraps because lifecycle messages may contain a full sentence whose meaning would be lost if clipped.

### Timestamp

When `timestamp` is provided, `formatTime(timestamp)` produces the displayed value. The timestamp is placed in the same row as the title and is not rendered at all when the prop is absent. It is kept as a non-shrinking item so a long title cannot push it out of the card.

```mermaid
sequenceDiagram
    participant Event as "Event Renderer"
    participant Info as "Ai Assistant Info"
    participant Time as "formatTime Utility"
    participant Surface as "Chat Thread Surface"
    Event->>Info: "Provide title, body, visual, timestamp"
    Info->>Time: "Format timestamp when present"
    Time-->>Info: "Displayable time text"
    Info-->>Surface: "Render lifecycle status card"
```

## Data Flow

Chat Ai Assistant Info receives already-decided presentation data. A typical flow is:

1. A chat or lifecycle event is interpreted by an event-specific renderer.
2. That renderer selects copy, an icon or avatar, and an optional message time.
3. The renderer invokes Chat Ai Assistant Info with those values.
4. Chat Ai Assistant Info combines design-system classes with any caller `className`.
5. The component formats the time and conditionally renders the body.
6. React places the resulting card in the chat thread.

No network, storage, NATS, GraphQL, or chat-stream operation occurs inside this component. Those concerns belong to the surrounding chat engine, message-part, and event modules.

## Interaction With the Chat Component Family

Chat Ai Assistant Info is a leaf-level visual primitive within the larger chat component system. The module tree places it near components responsible for activity rows, applied-rule notes, escalation messages, ticket events, message layouts, and chat turns. Its role is narrower than those modules:

- **Event message components** determine the meaning of a lifecycle event and supply event-specific copy and iconography.
- **Message and turn components** determine where a status card appears in a conversation.
- **Chat engine and stream components** manage dialog state and incoming updates outside this module.
- **Chat type modules** define message and event contracts outside this module.
- **Chat Ai Assistant Info** standardizes the visual receipt once those decisions have been made.

This separation keeps lifecycle semantics independent from the reusable card layout.

## Accessibility and Responsive Behavior

- The title is exposed as visible text and repeated in the native `title` attribute when truncation occurs.
- The timestamp remains visible because it is non-shrinking and occupies its own inline region.
- The body wraps at word boundaries to preserve explanatory content on narrow screens.
- The default icon frame is decorative structure supplied by the caller's `icon`; the component does not assign an accessibility label to the icon. Callers should provide appropriate semantics when the visual communicates information not also present in the title or body.
- Standard div attributes are forwarded, allowing consumers to add `aria-*`, `data-*`, and test attributes at the integration point.
- The forwarded ref enables focus, measurement, scrolling, or integration with a parent interaction system when required.

## Usage Patterns

### Standard Icon Receipt

Use `icon` when the component should provide the standard framed presentation.

```tsx
<AiAssistantInfo
  title="Ticket resolved"
  body="The requested change has been completed."
  icon={<CheckIcon aria-hidden="true" />}
  timestamp={resolvedAt}
/>
```

### Custom Avatar Receipt

Use `leading` when the visual already includes its own frame or shape. The default icon box is not added in this mode.

```tsx
<AiAssistantInfo
  title="Direct chat started"
  body="You are now connected with a technician."
  leading={<TechnicianAvatar />}
  timestamp={startedAt}
/>
```

### Title-Only Receipt

Omit `body` when no secondary explanation is needed.

```tsx
<AiAssistantInfo
  title="Conversation reopened"
  icon={<RefreshIcon aria-hidden="true" />}
/>
```

## Maintenance Guidance

When changing this module:

- Preserve `leading` precedence over `icon`; callers rely on it to replace the full framed region.
- Keep `min-w-0` on the content path and `shrink-0` on the timestamp so narrow layouts remain usable.
- Do not replace body wrapping with truncation without verifying that lifecycle explanations remain recoverable on touch devices.
- Keep timestamp formatting delegated to `formatTime` so display conventions remain centralized.
- Preserve the standard div attribute and ref behavior because host components may use them for accessibility, testing, measurement, or scrolling.
- Keep event-specific copy and icon selection in the calling event components rather than embedding lifecycle semantics in this visual shell.

## Summary

Chat Ai Assistant Info is a small but foundational chat presentation component. It provides one consistent, responsive status-card layout for assistant and lifecycle receipts while leaving event meaning, data acquisition, and chat orchestration to surrounding modules. Its key design guarantees are custom-leading precedence, a stable icon frame fallback, title truncation with timestamp protection, and wrapping explanatory body text.
