# Ui Incident Feed

The Ui Incident Feed module provides a reusable React presentation component for showing incidents discovered and handled by an agent. It presents the newest incident as an expanded card, compresses earlier incidents into summary rows, and keeps incidents that need human attention expanded until they are resolved.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by the `apps/web` application in OpenFrame OSS Frontend. Its implementation is maintained in the [incident-feed.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/incident-feed.tsx).

## Purpose And Scope

Ui Incident Feed is a display-only feed. It does not fetch incidents, mutate incident state, decide status labels, or create navigation targets. A caller supplies ordered incident data and the human-readable status copy. The component then determines which items are expanded, selects the visual status tone, and renders the feed layout.

The component is suited to agent activity surfaces where:

- incidents arrive in chronological order, oldest first;
- the latest incident should receive the most visual detail;
- incidents requiring a person remain prominent even when newer incidents arrive; and
- the same status presentation should be shared across expanded and collapsed items.

## Module Architecture

The module has one public feed component, one public status-line component, and two public TypeScript contracts. The feed also composes the library's `AnalyzingState` and `StatusLine` components internally.

```mermaid
flowchart TD
    Caller["Feature caller"] --> Feed["IncidentFeed"]
    Feed --> Item["Expanded or collapsed incident item"]
    Feed --> Analyze["AnalyzingState for an empty feed"]
    Item --> Status["IncidentStatusLine"]
    Status --> Base["StatusLine"]
    Feed --> Layout["Top or bottom anchored feed layout"]
```

### Public Components And Contracts

| Symbol | Role |
|---|---|
| `IncidentFeed` | Renders the complete feed and chooses expanded or collapsed presentation for each item. |
| `IncidentStatusLine` | Converts an incident status into the corresponding shared status-line tone. |
| `IncidentFeedItem` | Describes one incident, including identity, source, title, detail, status, time, and optional avatar. |
| `IncidentFeedProps` | Defines feed input data, status labels, empty-state copy, anchoring, and custom classes. |
| `IncidentStatusLineProps` | Defines a status and caller-owned label for one status line. |

## Data Model

### Incident Status

`IncidentStatus` is a four-value union:

| Status | Meaning | Visual tone |
|---|---|---|
| `working` | Work is in progress. | `working`, represented by the shared working treatment. |
| `waiting` | A person needs to take action. | `waiting`, represented by the shared warning treatment. |
| `fixed` | The incident has been resolved. | `success`. |
| `approved` | The incident has completed after approval. | `success`. |

The status-to-tone mapping is centralized in `IncidentStatusLine`. This keeps `fixed` and `approved` visually consistent while preserving their distinct domain values for labels and feed behavior.

### Incident Feed Item

Each item has the following fields:

| Field | Type | Required | Description |
|---|---|---:|---|
| `id` | `string` | Yes | React key and item identity. Values should be unique within the supplied feed. |
| `source` | `string` | No | Source tag displayed above the title, such as `Patch logs`. |
| `title` | `string` | Yes | Primary incident title. |
| `detail` | `string` | No | One supporting line shown only for expanded items. |
| `status` | `IncidentStatus` | Yes | Current incident state. |
| `time` | `string` | No | Caller-formatted clock label for the metadata row. |
| `avatar` | `ReactNode` | No | Person or entity content rendered before the title. |

The component treats `source` and `time` as presentation-ready strings. Date formatting, localization, and source naming remain the caller's responsibility.

### Feed Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `items` | `readonly IncidentFeedItem[]` | None | Ordered incidents, oldest first. |
| `statusLabels` | `Record<IncidentStatus, string>` | None | Caller-owned label for every supported status. |
| `emptyLabel` | `string` | None | Text shown with the analyzing state when there are no items. |
| `anchor` | `'top' \| 'bottom'` | `'top'` | Controls vertical placement and the bottom-feed fade treatment. |
| `className` | `string` | None | Additional class names merged onto the feed frame. |

`statusLabels` is deliberately externalized so the same component can use product-specific wording or localization without changing status rendering logic.

## Rendering Behavior

The feed renders items in the order received. It calculates the last item index and applies the following rule to every item:

```mermaid
flowchart TD
    Start["Read next incident"] --> Latest{"Is it the newest item?"}
    Latest -->|"Yes"| Open["Render expanded item"]
    Latest -->|"No"| Waiting{"Is its status waiting?"}
    Waiting -->|"Yes"| Open
    Waiting -->|"No"| Compact["Render collapsed row"]
    Open --> Next["Continue through the feed"]
    Compact --> Next
```

### Expanded Items

An expanded item contains, in order:

1. An optional metadata row containing the source tag and time.
2. An optional avatar followed by the title.
3. An optional detail paragraph.
4. An `IncidentStatusLine` using the label selected from `statusLabels`.

The newest item is expanded even when its status is `working`, `fixed`, or `approved`. Any item with `waiting` status is also expanded, regardless of its position. Consequently, multiple expanded items can appear when an older incident still needs a person while a newer incident has arrived.

Expanded items use a fade-in animation. The detail paragraph is keyed by status, causing the detail line to re-enter when the incident status changes. The animation is disabled for users who request reduced motion.

### Collapsed Items

Earlier items that are not waiting render as compact rows. A collapsed row contains:

- the optional source and time metadata row;
- a truncated title; and
- the status line aligned opposite the title.

The detail text and avatar are intentionally omitted from collapsed rows so the feed remains scannable as its history grows.

### Empty State

When `items` is empty and `emptyLabel` is supplied, the feed renders `AnalyzingState` with the supplied label and centers it within the feed. If `items` is empty without an `emptyLabel`, the feed frame renders without an empty-state message.

This behavior allows a caller to distinguish between an actively analyzing feed and a feed that should remain visually quiet.

## Layout And Anchoring

The feed frame is a flexible, vertically oriented container with constrained overflow, internal padding, and a gap between items. The `anchor` property changes how the content is positioned:

- `top` keeps the default downward-growing layout for wider surfaces.
- `bottom` applies bottom justification and a top mask gradient so older rows fade toward the top of a short card.

```mermaid
flowchart LR
    Top["anchor = top"] --> Down["Items grow downward"]
    Bottom["anchor = bottom"] --> Justify["Newest content sits at the bottom"]
    Justify --> Fade["Older content fades at the top"]
```

The component does not implement pagination, virtualization, scrolling controls, or item retention. The parent is responsible for deciding how many items to pass and how new items enter the array.

## Status Presentation

`IncidentStatusLine` is a thin adapter around the shared `StatusLine` component:

```mermaid
flowchart TD
    StatusInput["IncidentStatus"] --> Mapping["INCIDENT_TONE mapping"]
    Mapping --> Working["working -> working tone"]
    Mapping --> Waiting["waiting -> waiting tone"]
    Mapping --> Fixed["fixed -> success tone"]
    Mapping --> Approved["approved -> success tone"]
    Working --> Shared["StatusLine"]
    Waiting --> Shared
    Fixed --> Shared
    Approved --> Shared
```

The status label is never generated by the module. `IncidentStatusLine` receives a `label` prop and passes it to `StatusLine`, which means callers control wording, capitalization, and localization.

## Component Interaction Flow

The normal rendering path is:

```mermaid
sequenceDiagram
    participant Caller
    participant Feed as IncidentFeed
    participant Item as Incident item
    participant Line as IncidentStatusLine
    participant Shared as StatusLine
    Caller->>Feed: Provide ordered items and statusLabels
    Feed->>Feed: Select newest or waiting items as open
    Feed->>Item: Render metadata, title, detail, and status
    Item->>Line: Pass status and matching label
    Line->>Shared: Pass mapped tone and label
    Shared-->>Caller: Display consistent status treatment
```

For an empty feed with `emptyLabel`, the feed instead delegates the message to `AnalyzingState`; no item-level status line is created.

## Styling And Motion Characteristics

The implementation uses the shared OpenFrame design-token classes for borders, backgrounds, primary text, secondary text, and typography. It also applies the following presentation characteristics:

- source values are rendered as compact bordered tags;
- times remain visually secondary and do not shrink;
- expanded titles can be accompanied by arbitrary React content through `avatar`;
- collapsed titles truncate rather than expanding the row horizontally;
- expanded items fade in over 300 milliseconds; and
- reduced-motion preferences disable the feed and detail animations.

`className` is merged with the feed's base classes through the shared `cn` utility. Consumers can add layout or surface-specific classes without replacing the component's default structure.

## Integration Guidance

### Supplying Items

Build the item list in chronological order, with the oldest incident first and the newest incident last. Keep incident identity stable across updates so React can preserve the intended row identity.

Provide display-ready values for `source`, `time`, and `detail`. The feed does not transform these values, resolve translations, or derive a source from another field.

### Supplying Status Labels

Provide all four status keys even if a particular view is not expected to use every status immediately. A complete record keeps the rendering contract explicit and prevents an undefined label from reaching the shared status-line component.

### Choosing An Anchoring Mode

Use the default top anchor for a larger activity surface where the feed should read from the top downward. Use the bottom anchor when the feed is placed in a compact card and the newest incident should remain visually close to the bottom edge.

### Handling Human Attention

Use `waiting` only when a person must act. The feed gives this state special treatment by keeping the item expanded after newer incidents arrive. Do not use `waiting` merely as a synonym for an in-progress operation; use `working` for work that is still executing without human intervention.

## Behavioral Invariants

The following invariants are useful when extending or reviewing the module:

1. The newest item is always expanded.
2. Every item with `waiting` status is expanded.
3. Only expanded items render `detail` and `avatar` content.
4. Status tone selection is centralized in `IncidentStatusLine`.
5. Status copy comes from the caller through `statusLabels`.
6. An empty feed displays `AnalyzingState` only when `emptyLabel` is present.
7. The feed does not own data fetching, persistence, mutation, or navigation.

## Extension Considerations

When adding a new incident status, update the `IncidentStatus` union, the `INCIDENT_TONE` mapping, and the `statusLabels` contract together. Also review whether the new status should keep an item expanded or use the existing newest-item rule.

When adding item content, preserve the distinction between expanded and collapsed presentations. Details that are useful for investigation belong in the expanded card; compact rows should remain suitable for scanning.

When changing motion or layout, preserve the reduced-motion behavior and verify both `top` and `bottom` anchoring modes. The bottom mode depends on the fade mask and bottom justification working together.

## Source And Ownership

The implementation described here belongs to the `openframe-oss-lib` repository and is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. The frontend application supplies the incident data and copy; the library owns the reusable visual behavior and public TypeScript contracts.
