# Features Conversation Card

The Features Conversation Card module provides a reusable React presentation component for showing a compact conversation: a requester asks for something, a responder describes the result, and an optional footer explains the reader's remaining effort. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is used by applications in the OpenFrame frontend.

The module combines conversation identity, responsive text sizing, optional context, agent-based visual tinting, selection behavior, and a layout-preserving loading state in one card component.

## Module Purpose

The Features Conversation Card module is designed for feature narratives and other compact summaries where the relationship between a request and its outcome matters. A card can present:

- The person or agent who made the request.
- The request text, rendered as a quoted, two-line summary.
- An optional context or status-quo section, such as a current situation label and description.
- The person or agent who completed the work.
- The completed outcome, with a success check indicator.
- An optional outcome-side element, such as an approval or attribution control.
- An optional footer describing the reader's part, including an attention state.
- An optional whole-card selection interaction.

The component does not fetch data, persist state, or perform navigation. Its host owns those concerns and passes display data and event callbacks through `ConversationCardProps`.

## Package And Source

The implementation is part of the OpenFrame frontend core library:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: [`conversation-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/conversation-card.tsx)
- Consumed by: applications in the OpenFrame frontend, including this repository's web application

Because the implementation belongs to the shared library, application code should treat the component and its exported types as a package API rather than copying the card implementation locally.

## Architecture Overview

The module is a small presentation layer. `ConversationCard` selects between the loaded and loading representations, while the shared row and toggle helpers keep the two representations structurally aligned.

```mermaid
flowchart TD
    Host["Feature or page host"] --> Props["ConversationCardProps"]
    Props --> Card["ConversationCard"]
    Card --> Tint["useAgentTint"]
    Card --> Loaded["Loaded card layout"]
    Card --> Skeleton["ConversationCardSkeleton"]
    Loaded --> Requester["Requester ChatTurn"]
    Loaded --> Context["Optional context block"]
    Loaded --> Responder["Responder ChatTurn"]
    Loaded --> Footer["Optional footer and Tag"]
    Skeleton --> Loading["LoadingRegion"]
    Skeleton --> SkeletonTurns["ChatTurn loading forms"]
    Skeleton --> SkeletonText["TextLineSkeleton"]
    Loaded --> Toggle["SelectionToggle"]
    Skeleton --> Toggle
```

### Component Responsibilities

| Component or type | Responsibility |
| --- | --- |
| `ConversationCard` | Coordinates loaded rendering, loading rendering, agent tinting, selection behavior, and the card's overall frame. |
| `ConversationCardProps` | Defines the data, optional sections, layout controls, and callbacks supplied by the host. |
| `ConversationCardSpeaker` | Describes a speaker's avatar, name, optional metadata, and optional time. |
| `ConversationCardLines` | Sets minimum context and outcome line counts for narrow and wide layouts. |
| `ConversationCardPartLines` | Stores the `phone` and `wide` minimum line counts for one text part. |
| `ConversationCardSkeleton` | Mirrors the loaded card while content is unavailable and reserves the same major layout areas. |
| `RequesterRow` | Keeps the requester's turn and selection control in a shared row when selection is enabled. |
| `SelectionToggle` | Renders the accessible button that changes between add and selected states. |

## Card Composition

The loaded card is arranged vertically. The requester appears first, the optional context follows, the responder's outcome is shown in a bordered answer block, and the footer is pushed to the bottom when present.

```mermaid
flowchart TD
    Frame["Card frame"] --> Request["Requester turn and quoted request"]
    Request --> Context["Optional context or status quo"]
    Context --> Answer["Responder answer block"]
    Answer --> Outcome["Outcome text and success check"]
    Outcome --> Footer["Optional reader-part footer"]
    Request --> Selection["Optional selection toggle"]
```

### Request Section

The requester is rendered with `ChatTurn`. The request text is:

- Wrapped in typographic quotation marks.
- Identified by a generated `useId` value.
- Limited to two lines with `line-clamp-2`.
- Given a `title` containing the full request so truncated text remains inspectable.

When selection is enabled, the requester turn is placed in `RequesterRow`. The turn takes the flexible space and the selection toggle occupies its own non-shrinking column, preventing the toggle from covering the speaker name or request.

### Context Section

The optional `context` prop contains a `label` and `text`. The label is rendered as actual content in the loaded and loading forms. The text receives responsive minimum-height constraints through CSS custom properties:

- `--cc-lines` applies below the `content-md` breakpoint.
- `--cc-lines-wide` applies from `content-md` upward.

The context is not truncated. If its content needs more space than the configured minimum, the card grows naturally.

### Outcome Section

The responder is rendered with a second `ChatTurn` inside the answer block. The outcome row contains:

1. The outcome text in the flexible column.
2. The optional `outcomeAside` content.
3. A success check rendered by `CheckCircleIcon`.

The check is given a one-line height so it aligns with the first line of the outcome rather than consuming a separate text line.

### Footer Section

The footer is rendered only when both `footerLabel` and a truthy `footerValue` are supplied. The value is displayed with `Tag`:

- `footerTone="default"` uses the badge variant.
- `footerTone="attention"` uses the warning variant.

The footer uses `mt-auto`, which keeps it at the bottom of cards with different content heights when the surrounding layout gives cards equal height.

## Selection Behavior

A card becomes pickable when `selection` is supplied. The selection object contains the current `pressed` state and an `onToggle` callback.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Card as "ConversationCard"
    participant Guard as "isOwnClick"
    participant Host as "Host state"
    User->>Card: "Click card or selection button"
    Card->>Guard: "Check primary own click"
    Guard-->>Card: "Allow or reject"
    Card->>Host: "Invoke onToggle"
    Host-->>Card: "Provide updated pressed state"
    Card-->>User: "Render accent state and icon"
```

The interaction has two paths:

- **Card click:** The card handles a primary-button click only when there is no active text selection and `isOwnClick` confirms that the target is not an embedded control, link, or portal-owned element.
- **Toggle click:** The button stops propagation and calls `onToggle` directly. This is the keyboard and assistive-technology control.

The `SelectionToggle` button exposes `aria-pressed` and uses the generated request ID through `aria-labelledby`. It displays `PlusIcon` when not pressed and `CheckIcon` when pressed. A pressed card receives an accent border and ring.

This design separates pointer convenience from the semantic button interaction and avoids hijacking clicks on links or controls contained inside the card.

## Agent Tinting

The optional `agent` prop is an agent slug or `null`. `ConversationCard` passes it to `useAgentTint`, then applies the returned style to the card frame. The visual treatment is therefore derived from agent identity rather than from an arbitrary color prop.

The card still displays the agent through the speaker's supplied avatar and name. Tinting is an additional identity cue, not a replacement for accessible textual identity.

## Responsive Line Management

`ConversationCardLines` allows a host that renders a curated row or carousel to coordinate card heights:

```typescript
interface ConversationCardLines {
  context?: {
    phone: number;
    wide: number;
  };
  outcome?: {
    phone: number;
    wide: number;
  };
}
```

The defaults are four lines on a narrow card and three lines on a wide card for both context and outcome text. These are minimums, not hard limits. Longer text expands the card instead of being cut.

The implementation writes the counts as CSS custom properties rather than creating dynamic utility-class names. This allows the static class to express the responsive minimum height while the prop controls the actual count.

## Loading State

Loading is active when either the surrounding `useLoadingScope()` is active or the `loading` prop is true. In that state, `ConversationCard` returns `ConversationCardSkeleton` instead of the loaded markup.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loaded: "Loading scope and prop are false"
    Loaded --> Loading: "Loading scope or prop becomes true"
    Loading --> Loading: "Keep card geometry reserved"
```

The skeleton preserves the card's major geometry and uses the same frame classes as the loaded card. It also mirrors host-known copy and structure where possible:

- The context label is rendered when the host supplies one.
- The footer label is rendered when known; otherwise a one-line skeleton is used.
- Requester and responder metadata and times are reserved according to the speaker inputs.
- The request body reserves two lines.
- Context and outcome bodies use the configured phone and wide line counts.
- The selection state is visible but wrapped in `InertWhileLoading`, so it cannot be activated while loading.
- `LoadingRegion` provides loading semantics and announcement behavior.

The skeleton uses `CONVERSATION_CARD_AVATAR_PX`, exported as `32`, for the speaker avatar placeholder. The `announce` option on the internal skeleton allows a parent loading region to own the announcement when several cards are rendered together.

## Public API

### `ConversationCard`

`ConversationCard` is the primary exported component. Its required props are:

| Prop | Type | Description |
| --- | --- | --- |
| `requester` | `ConversationCardSpeaker` | Speaker and display metadata for the request. |
| `request` | `string` | Text of the request. |
| `responder` | `ConversationCardSpeaker` | Speaker and display metadata for the outcome. |
| `outcome` | `string` | Text describing what was done. |

Optional props include:

| Prop | Type | Description |
| --- | --- | --- |
| `outcomeAside` | `ReactNode` | Content beside the outcome, before the success check. |
| `context` | `{ label: string; text: string }` | Status-quo or contextual content between request and outcome. |
| `footerLabel` | `string` | Footer question or label. |
| `footerValue` | `string` | Footer answer or value. |
| `footerTone` | `'default' \| 'attention'` | Controls the footer tag appearance. |
| `agent` | `string \| null` | Agent identity used to derive the card tint. |
| `selection` | `{ pressed: boolean; onToggle: () => void }` | Enables card selection and supplies its state transition. |
| `lines` | `ConversationCardLines` | Sets minimum context and outcome line counts. |
| `className` | `string` | Adds host-supplied classes to the card frame. |
| `loading` | `boolean` | Forces the loading representation outside a loading scope. |

### `ConversationCardSpeaker`

```typescript
interface ConversationCardSpeaker {
  avatar: ReactNode;
  name: string;
  meta?: string;
  time?: string;
}
```

`avatar` is rendered as supplied, which allows a host to provide a user avatar, agent mark, or another identity element. `meta` is a quieter secondary phrase, and `time` is the displayed speaking time.

### `CONVERSATION_CARD_AVATAR_PX`

The module exports `CONVERSATION_CARD_AVATAR_PX` with the value `32`. Hosts or related loading compositions can use it when they need to match the card's skeleton avatar size.

## Data And Control Flow

The component is intentionally controlled by its host. The host supplies immutable display values and receives selection intent through `onToggle`; the card does not maintain a selected state internally.

```mermaid
flowchart LR
    HostState["Host data and selection state"] --> Inputs["Speaker, text, and optional sections"]
    Inputs --> Render["ConversationCard render"]
    Render --> Visual["Loaded or loading presentation"]
    Visual --> ToggleEvent["Selection intent"]
    ToggleEvent --> HostState
```

There are no network, storage, GraphQL, or NATS operations in this module. Any data retrieval, localization, selection persistence, or navigation associated with a conversation belongs to the consuming feature.

## Accessibility And Interaction Notes

The implementation includes several accessibility-oriented behaviors:

- The selection control is a real `Button`, not a decorative overlay.
- `aria-pressed` exposes the selection state.
- `aria-labelledby` associates the selection control with the request text.
- The full request remains available through the request paragraph's `title` when visual clamping occurs.
- Loading content is announced through `LoadingRegion` unless an outer region owns the announcement.
- The loading selection control is inert while content is unavailable.
- The card-level click handler rejects non-primary clicks and active text-selection gestures.
- Embedded controls and links are protected by `isOwnClick`.
- Decorative success and selection icons are not used as the sole source of meaning; the surrounding text and button state carry the semantic information.

## Layout And Styling Contracts

The module relies on OpenFrame design tokens and shared components rather than hard-coded page-specific styling. Important layout contracts include:

- The outer frame is a full-height flex column with a rounded border, background, padding, and overflow clipping.
- The answer block has its own border and card background to distinguish the completed outcome.
- The context uses a one-column grid for its label and body.
- The outcome text is flexible and can shrink beside `outcomeAside` and the check.
- The footer uses `mt-auto` to align it across equal-height cards.
- Selection adds hover feedback and an accent border or ring.
- Text minimum heights use `lh` units so line counts follow the component's typography.

Hosts should avoid overriding these contracts in ways that place interactive controls over text, remove the selection button's accessible name, or make the loading card's geometry differ materially from the loaded card.

## Extension Guidance

When adding behavior to the module:

1. Keep data ownership in the host and expose new behavior through explicit props.
2. Preserve parity between loaded and skeleton markup for any new visible section.
3. If a new text section participates in row alignment, add responsive line-count handling rather than hard-coding a height.
4. Keep pointer convenience separate from keyboard and screen-reader controls.
5. Use shared OpenFrame components and design tokens for identity, loading, buttons, tags, and speaker turns.
6. Do not infer agent identity from color; retain a visible name or avatar.
7. Keep external effects such as fetching, persistence, analytics, and navigation outside this presentational component.

## Summary

The Features Conversation Card module is a controlled, responsive UI primitive for presenting request-and-outcome narratives. Its key design contribution is the alignment of a rich loaded card with an equivalent loading form: both reserve predictable text space, retain known page copy, and preserve selection geometry. The shared component can therefore be used in feature rows, carousels, and selectable collections without requiring each consuming page to reimplement conversation layout, loading behavior, or interaction safeguards.
