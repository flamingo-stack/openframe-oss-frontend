# Webhook Event Types

The Webhook Event Types module provides the domain model and presentation helpers used to organize webhook event selections. It converts event names such as `ticket.created` into grouped options, preserves selected event names that are no longer present in the current catalogue, and produces compact summaries for webhook list views.

The module is located at `apps/web/src/app/(app)/settings/webhooks/utils/webhook-event-types.ts`. It is a small, pure TypeScript utility module: it does not perform network requests, mutate external state, render UI, or persist webhook configuration.

## Purpose And Responsibilities

The Webhook Event Types module has three responsibilities:

1. Convert an event name into a human-readable group label with `eventGroupLabel`.
2. Build ordered event groups with `groupEventTypes`.
3. Format a selected-event count and group list with `eventTypesSummary`.

The module also defines the two structural contracts consumed by surrounding webhook settings code:

- `EventTypeOption` describes one selectable event.
- `EventTypeGroup` describes one displayed group and its options.

The module imports `pluralize` from the application utility layer and `ALL_EVENT_TYPES` from the neighboring webhook-row utility. The latter is treated as a special selection that represents every event.

## Module Architecture

The implementation is intentionally layered around a small transformation pipeline. Catalogue data and selected names enter the grouping helper, while selected names alone enter the summary helper.

```mermaid
flowchart LR
    Catalogue["Event Catalogue"] --> Grouping["groupEventTypes"]
    Selected["Chosen Event Names"] --> Grouping
    Selected --> Summary["eventTypesSummary"]
    Grouping --> Groups["EventTypeGroup[]"]
    Summary --> RowSummary["Summary Text And Groups"]
    Grouping --> Label["eventGroupLabel"]
    Label --> Groups
    Pluralize["pluralize"] --> Summary
    AllEvents["ALL_EVENT_TYPES"] --> Grouping
    AllEvents --> Summary
```

### Source-Level Components

| Component | Kind | Responsibility |
| --- | --- | --- |
| `EventTypeOption` | Interface | Describes an event name and its optional description. |
| `EventTypeGroup` | Interface | Describes a display label and the options assigned to it. |
| `eventGroupLabel` | Function | Derives a title-like group label from the text before the first dot. |
| `groupEventTypes` | Function | Groups catalogue and selected-but-unknown event names while preserving order. |
| `eventTypesSummary` | Function | Formats a selected-event count and the distinct selected groups. |

## Data Contracts

### Event Type Option

`EventTypeOption` is the catalogue item shape:

```typescript
interface EventTypeOption {
  name: string;
  description?: string;
}
```

`name` is the event identifier used for selection and grouping. `description` is optional and is carried through unchanged by `groupEventTypes`; the helper does not interpret or transform it.

### Event Type Group

`EventTypeGroup` is the output shape of the grouping operation:

```typescript
interface EventTypeGroup {
  label: string;
  options: EventTypeOption[];
}
```

`label` is derived from each option name. `options` contains the catalogue options for that group, followed by any selected names that are absent from the catalogue.

## Group Label Derivation

`eventGroupLabel` derives the group from the prefix before the first period:

1. Split the event name at `.`.
2. Select the first segment.
3. Replace one or more underscores or hyphens with spaces.
4. Capitalize the first character.
5. Leave the remainder of the segment unchanged.

Examples:

| Event Name | Group Label |
| --- | --- |
| `ticket.created` | `Ticket` |
| `device_checked.in` | `Device checked` |
| `user-profile.updated` | `User profile` |
| `standalone` | `Standalone` |

The function only uses the first segment. Additional segments do not affect the group label.

```mermaid
flowchart TD
    Input["Event Name"] --> Split["Split At First Dot"]
    Split --> Prefix["Take Prefix"]
    Prefix --> Normalize["Replace Underscores And Hyphens"]
    Normalize --> Capitalize["Capitalize First Character"]
    Capitalize --> Output["Group Label"]
```

The implementation does not trim whitespace, normalize the remaining characters, or validate that an event name contains a period. Consequently, callers should provide canonical event names from the webhook catalogue or selection state.

## Grouping Catalogue Events

`groupEventTypes(catalogue, chosen)` returns groups in the order in which their first option appears in the combined input sequence.

The algorithm is:

1. Build a set of known catalogue names.
2. Find selected names that are not in the catalogue.
3. Exclude the `ALL_EVENT_TYPES` sentinel from the missing-name list.
4. Convert each remaining missing name into an option containing only `name`.
5. Iterate over the catalogue followed by the missing options.
6. Assign each option to the group returned by `eventGroupLabel`.
7. Return the map entries as an array of `{ label, options }` objects.

```mermaid
flowchart TD
    Start["Catalogue And Chosen Names"] --> Known["Build Known Name Set"]
    Known --> Missing["Find Chosen Names Missing From Catalogue"]
    Missing --> Sentinel["Exclude ALL_EVENT_TYPES"]
    Sentinel --> Synthetic["Create Name-Only Options"]
    Synthetic --> Combine["Catalogue Then Missing Options"]
    Combine --> Iterate["Derive Group For Each Option"]
    Iterate --> Append["Append Option To Existing Group"]
    Append --> Result["Return Ordered EventTypeGroup Array"]
```

### Ordering Guarantees

The function preserves two useful ordering properties:

- Groups appear in first-seen order.
- Options within each group retain their order from the catalogue, with missing selected names appended after all catalogue entries.

The grouping map is recreated for every call, so the function does not retain state between invocations.

### Preserving Unknown Selections

A selected event that is not currently present in the catalogue is represented as `{ name }` and remains visible in the result. This prevents a form round trip from silently dropping a previously selected event when the catalogue is incomplete, temporarily outdated, or from a newer server version.

The `ALL_EVENT_TYPES` sentinel is different: it is intentionally not materialized as an unknown option. It is handled as a special selection by the summary helper and by the surrounding webhook settings flow.

### Example

```typescript
const catalogue: EventTypeOption[] = [
  { name: 'ticket.created', description: 'A ticket was created.' },
  { name: 'ticket.updated', description: 'A ticket was updated.' },
  { name: 'device.online' },
];

const chosen = ['ticket.updated', 'legacy.event'];

const groups = groupEventTypes(catalogue, chosen);
```

The result has this logical shape:

```typescript
[
  {
    label: 'Ticket',
    options: [
      { name: 'ticket.created', description: 'A ticket was created.' },
      { name: 'ticket.updated', description: 'A ticket was updated.' },
    ],
  },
  {
    label: 'Device',
    options: [{ name: 'device.online' }],
  },
  {
    label: 'Legacy',
    options: [{ name: 'legacy.event' }],
  },
]
```

The example demonstrates that grouping is catalogue-first, not chosen-first. The selected `ticket.updated` event remains selected by its name, but its position follows the catalogue ordering.

## Event Summary Formatting

`eventTypesSummary(eventTypes)` creates the compact representation used for an events cell or similar list presentation.

Its behavior is:

- If the selection includes `ALL_EVENT_TYPES`, return `{ text: 'All events' }` and omit `groups`.
- Otherwise, pluralize the number of selected names using `pluralize` with the singular noun `event`.
- Derive a group label for every selected name.
- Remove duplicate group labels while preserving their first-seen order.
- Join the distinct labels with `, `.
- Return the joined labels as `groups`, unless the resulting string is empty.

```mermaid
flowchart TD
    Selected["Selected Event Names"] --> CheckAll{{"Includes ALL_EVENT_TYPES?"}}
    CheckAll -->|"Yes"| All["Return All events"]
    CheckAll -->|"No"| Count["Pluralize Event Count"]
    Count --> Labels["Map Names To Group Labels"]
    Labels --> Unique["Remove Duplicate Labels"]
    Unique --> Join["Join Labels With Commas"]
    Join --> Summary["Return Text And Optional Groups"]
```

### Summary Examples

| Input | Result |
| --- | --- |
| `[]` | `{ text: '0 events', groups: undefined }` according to the result shape |
| `['ticket.created']` | `{ text: '1 event', groups: 'Ticket' }` |
| `['ticket.created', 'ticket.updated']` | `{ text: '2 events', groups: 'Ticket' }` |
| `['ticket.created', 'device.online']` | `{ text: '2 events', groups: 'Ticket, Device' }` |
| `[ALL_EVENT_TYPES]` | `{ text: 'All events' }` |

The empty-selection case still passes an empty group string through the optional-field rule, so `groups` is omitted rather than returned as an empty string. The exact singular and plural wording is delegated to `pluralize`.

## Component Interaction

The two main helpers serve different stages of a webhook settings experience. Grouping prepares selectable data for a form, while summary formatting prepares a concise read-only representation.

```mermaid
sequenceDiagram
    participant Catalogue as Webhook Catalogue
    participant Form as Webhook Form
    participant Types as Webhook Event Types
    participant Row as Webhook Row
    Catalogue->>Form: Provide event options
    Form->>Types: groupEventTypes(catalogue, chosen)
    Types-->>Form: Ordered EventTypeGroup[]
    Form->>Form: Render grouped selections
    Form->>Row: Store selected event names
    Row->>Types: eventTypesSummary(eventTypes)
    Types-->>Row: Text and optional group labels
```

This module does not define selection controls, webhook persistence, delivery behavior, or event dispatch. Those concerns remain outside the utility boundary.

## Processing Characteristics

Let `c` be the number of catalogue options and `s` be the number of chosen event names:

- `groupEventTypes` builds a set in `O(c)`, scans the chosen names in `O(s)`, then groups `c + s` options. With normal hash-based `Set` and `Map` operations, total work is `O(c + s)`.
- `eventTypesSummary` scans the selected names and uses a set for distinct group labels, requiring `O(s)` work.
- Grouping storage is `O(c + s)` in the returned structure, while summary storage is `O(s)` in the worst case.

The functions return new arrays and objects. They do not mutate the supplied catalogue, chosen-name array, or event-name array.

## Edge Cases And Compatibility Behavior

### Unknown Selected Event

Unknown selected names are retained as name-only options. Their descriptions are unavailable because the current catalogue does not provide them.

### All Events Sentinel

`ALL_EVENT_TYPES` is excluded from synthetic grouped options and takes precedence in `eventTypesSummary`. If the sentinel appears alongside specific event names, the summary still reports `All events`.

### Duplicate Selections

`groupEventTypes` does not deduplicate selected names that are already in the catalogue or repeated in `chosen`. It deduplicates only catalogue membership when identifying missing names. `eventTypesSummary` counts the supplied array length, while it deduplicates only the displayed group labels.

### Empty Inputs

An empty catalogue produces no catalogue groups, but selected non-sentinel names still produce synthetic groups. An empty selection produces an empty event count and no `groups` value.

### Naming Variations

Hyphens and underscores in the group prefix become spaces. Only the first character is uppercased, so the helper is a lightweight label formatter rather than a full title-case converter.

## Maintenance Guidance

When extending this module:

- Keep event names as the source of truth for selection identity.
- Preserve unknown chosen names unless the surrounding product explicitly introduces a migration policy.
- Treat `ALL_EVENT_TYPES` as a sentinel rather than a normal catalogue option.
- Preserve catalogue and first-seen group ordering because callers can rely on stable presentation.
- Keep the helpers pure and avoid embedding persistence or UI concerns in this utility layer.
- If the event-name grammar changes, update both grouping and summary expectations together because both use `eventGroupLabel`.

The module's behavior is determined entirely by its arguments and the imported `ALL_EVENT_TYPES` and `pluralize` contracts. Changes to either imported contract can alter output without requiring changes in this file.
