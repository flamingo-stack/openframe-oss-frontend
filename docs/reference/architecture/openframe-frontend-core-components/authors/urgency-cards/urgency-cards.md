# Urgency Cards

The Urgency Cards module is a reusable client-side presentation and filtering component for security stories. It renders one card for each supported security-story urgency, explains the meaning of each urgency, optionally displays story counts, and can expose the cards as an accessible single-selection toggle control.

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application. The source file is [`urgency-cards.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/urgency/urgency-cards.tsx).

## Purpose And Scope

Urgency Cards has two closely related presentation modes:

- **Explanatory mode:** When `onSelect` is omitted, the cards explain the urgency labels for an informational or About-style surface.
- **Filtering mode:** When `onSelect` is provided, each card behaves as a toggle button that can select one urgency or clear the current selection.

The component owns layout, visual states, count wording, button semantics, and disabled-state behavior. It does not fetch stories, calculate counts, own URL state, or perform navigation. The containing feature supplies those concerns through props and the `onSelect` callback.

## Architecture Overview

Urgency Cards is a thin composition layer over shared security-story metadata and UI primitives. The fixed urgency ordering comes from `SECURITY_STORY_URGENCIES`; the human-readable descriptions come from `SECURITY_STORY_URGENCY_MEANINGS`; and the visual label is delegated to `UrgencyBadge`.

```mermaid
flowchart LR
    Consumer["Security Story Consumer"] --> Cards["UrgencyCards"]
    Cards --> Order["SECURITY_STORY_URGENCIES"]
    Cards --> Meaning["SECURITY_STORY_URGENCY_MEANINGS"]
    Cards --> Badge["UrgencyBadge"]
    Cards --> Button["Button variant card"]
    Cards --> Count["countOf"]
    Cards --> Frame["Content Card Frame"]
```

The module belongs to the shared security-story component family. Related security-story cards and pages can consume the same urgency vocabulary, while this component remains independent of story retrieval and detail rendering.

## Component Interface

### Urgency Cards Props

`UrgencyCardsProps` defines the component's public contract:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `counts` | `Partial<Record<SecurityStoryUrgency, number>>` | `undefined` | Supplies the number of stories associated with each urgency. Omitting it hides counts entirely. |
| `selected` | `SecurityStoryUrgency \| null` | `null` | Identifies the currently selected urgency in filtering mode. |
| `onSelect` | `(urgency: SecurityStoryUrgency \| null) => void` | `undefined` | Enables filtering mode and receives the selected urgency, or `null` when the active card is clicked again. |
| `className` | `string` | `undefined` | Adds consumer-provided classes to the outer grid. |

`counts` is intentionally partial. A missing entry is treated as zero when counts are supplied, while the entire count row is omitted when `counts` itself is not supplied. This distinction supports both a count-aware list and a label-only explanatory surface.

## Rendering Model

The component maps the canonical `SECURITY_STORY_URGENCIES` collection into a three-column responsive grid at the `content-md` breakpoint. On narrower screens, cards stack in one column.

Each card contains:

1. An `UrgencyBadge` rendered with `staticText` so the badge presents the label without introducing an additional interaction.
2. An optional count rendered with secondary typography and pluralized through `countOf`.
3. The meaning associated with the urgency, rendered as left-aligned `h3` typography.

The same body content is reused in both modes. Only the interactive wrapper and state classes differ.

```mermaid
flowchart TD
    Start["Render UrgencyCards"] --> Iterate["Iterate over canonical urgency list"]
    Iterate --> Resolve["Resolve selected state and optional count"]
    Resolve --> Body["Build badge, count, and meaning"]
    Body --> Interactive{{"onSelect provided?"}}
    Interactive -->|"No"| Static["Render framed div"]
    Interactive -->|"Yes"| Toggle["Render card button"]
    Toggle --> Empty{{"Count is zero and card is not selected?"}}
    Empty -->|"Yes"| Disabled["Disable button"]
    Empty -->|"No"| Enabled["Keep button enabled"]
    Static --> Finish["Display card grid"]
    Disabled --> Finish
    Enabled --> Finish
```

## Interaction Behavior

Filtering mode uses a selected-or-cleared toggle model:

- When a card is not selected, clicking it calls `onSelect(urgency)`.
- When a card is selected, clicking it calls `onSelect(null)` and clears the filter.
- The selected card receives the `border-ods-accent` state and reports `aria-pressed={true}`.
- Non-selected cards report `aria-pressed={false}`.
- A card with a zero count is disabled unless it is the selected card. This preserves the ability to clear an active filter even if the underlying list has changed to zero results.

The component does not update `selected` internally. It is a controlled component: the parent must update its state in response to `onSelect` for the visual selection to change.

```mermaid
stateDiagram-v2
    [*] --> NoSelection
    NoSelection --> Selected: select urgency
    Selected --> NoSelection: select active urgency again
    Selected --> Selected: select another urgency
    Selected --> NoSelection: parent passes null
```

## Data And Event Flow

The expected integration flow is:

1. A parent feature obtains or derives story counts.
2. The parent passes a partial count map to `counts`.
3. The parent passes the current filter to `selected`.
4. The user activates a card.
5. Urgency Cards emits the next filter value through `onSelect`.
6. The parent applies that value to its query or local list state and renders updated counts and selection.

```mermaid
sequenceDiagram
    participant Parent as Parent Feature
    participant Cards as Urgency Cards
    participant List as Story List
    Parent->>Cards: Pass counts and selected urgency
    Cards-->>Parent: Render cards and states
    User->>Cards: Activate urgency card
    Cards-->>Parent: onSelect urgency or null
    Parent->>List: Apply urgency filter
    List-->>Parent: Return updated stories and counts
    Parent->>Cards: Re-render controlled selection
```

## Visual And Layout Contract

The outer element combines the shared card-frame and spacing conventions with a responsive grid:

- One column by default.
- Three columns at `content-md`.
- Shared system spacing between cards and within card content.
- Shared content-card framing for consistent borders and surface treatment.
- Accent border for the selected card and for interactive hover state.
- Reduced opacity for disabled cards.
- Disabled cards retain the normal border rather than showing an accent hover border.

The `className` prop is applied to the grid container, allowing a host surface to add layout-specific behavior without changing the component's internal card contract.

## Accessibility Behavior

Interactive mode uses the shared `Button` primitive with `variant="card"`, rather than making a non-semantic container clickable. Each card exposes its toggle state through `aria-pressed`, allowing assistive technologies to identify the active urgency.

The disabled rule also communicates unavailable zero-result urgencies through the native button disabled state. The selected zero-result card remains enabled so users can remove the filter. In explanatory mode, cards are non-interactive containers and do not imply that the labels can be selected.

Consumers should preserve the controlled state relationship and avoid wrapping interactive cards in another clickable control. The parent should also ensure that the surrounding heading or page context explains what the urgency filter affects.

## Dependency Responsibilities

| Dependency | Responsibility in Urgency Cards |
| --- | --- |
| `SecurityStoryUrgency` | Provides the type used by counts, selection, and callbacks. |
| `SECURITY_STORY_URGENCIES` | Defines which urgency cards exist and their rendering order. |
| `SECURITY_STORY_URGENCY_MEANINGS` | Maps each urgency to its explanatory copy. |
| `UrgencyBadge` | Presents the urgency label and its visual identity. |
| `countOf` | Produces singular or plural story-count text. |
| `cn` | Combines base, selected, hover, disabled, and consumer classes. |
| `CONTENT_CARD_FRAME_CLASS` | Supplies the shared content-card surface styling. |
| `Button` | Provides the semantic interactive card and disabled behavior. |
| `Span` | Applies shared typography and tone styles. |

These dependencies are imported from the OpenFrame OSS Library artifact. Urgency Cards does not introduce a separate data model or duplicate the urgency vocabulary.

## Integration Examples

### Informational Surface

Omit both `counts` and `onSelect` when the cards should only explain the available labels:

```tsx
<UrgencyCards />
```

This renders all canonical urgency cards without counts or interactive affordances.

### Controlled Story Filter

Provide counts, selected state, and a callback when the cards filter a story list:

```tsx
const [selectedUrgency, setSelectedUrgency] = useState<SecurityStoryUrgency | null>(null);

<UrgencyCards
  counts={storyCounts}
  selected={selectedUrgency}
  onSelect={setSelectedUrgency}
/>
```

In a production list, the callback may instead update query parameters or trigger a data request. The callback receives `null` when the selected card is activated again, which is the signal to remove the urgency filter.

## Edge Cases And Invariants

- The canonical urgency list, not the keys present in `counts`, controls which cards render.
- When `counts` is present but an urgency key is missing, that urgency displays a count of zero.
- When `counts` is omitted, no count is rendered, including an implicit zero.
- A zero-count card is disabled only in interactive mode and only when it is not selected.
- A selected card remains visually selected only while the parent continues to pass that urgency through `selected`.
- If `selected` contains an urgency not represented by the canonical list, no rendered card is marked selected; the component does not validate or repair that value.
- The component does not sort, aggregate, fetch, or mutate counts.
- The `onSelect` callback is the sole interaction output.

## Testing Considerations

Tests for a host application or library release should cover both rendering modes and the controlled interaction contract:

1. Render without props and verify that every canonical urgency is displayed without counts.
2. Render with a partial count map and verify that missing urgency entries display zero and use correct singular or plural wording.
3. Verify that `onSelect` is absent in explanatory mode and that cards are not rendered as buttons.
4. Verify that an unselected card calls `onSelect` with its urgency.
5. Verify that an active card calls `onSelect(null)`.
6. Verify `aria-pressed` for selected and unselected cards.
7. Verify that zero-count, unselected cards are disabled.
8. Verify that a selected zero-count card remains enabled.
9. Verify that `className` reaches the outer grid.
10. Verify the responsive grid and selected, hover, and disabled styling through the project's component-style testing strategy.

## Operational Boundaries

Urgency Cards is presentation-only. It does not define the security-story API, persistence, routing, authorization, or story-list filtering implementation. Those responsibilities remain with the consuming feature and its surrounding hooks or services. Changes to urgency names, order, or meanings should be made in the shared security-story type and copy definitions so all security-story surfaces remain consistent.

## Source And Ownership

The implementation documented here is maintained in the OpenFrame OSS Library and consumed through the pinned frontend-core package used by this repository. For exact implementation details, inspect the source file linked in the introduction. This document describes the exported `UrgencyCards` component and `UrgencyCardsProps` interface represented by that file.
