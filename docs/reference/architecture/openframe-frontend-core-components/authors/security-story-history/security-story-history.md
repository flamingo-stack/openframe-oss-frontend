# Security Story History

## Overview

The Security Story History module renders the editorial and verification history for a security story. It combines dated story corrections with the people who edited or fact checked the story, then presents the resulting events through the shared timeline component.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented by the `StoryHistory` component in the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes that artifact rather than defining the component locally.

[View the `StoryHistory` source in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-history.tsx)

## Responsibilities

The Security Story History module has four focused responsibilities:

1. Display the story's `checkedBy` attribution when it is available.
2. Add an optional link to the host's explanation of its checking policy.
3. Convert story changes into dated timeline events ordered from newest to oldest.
4. Convert checkers and editors into timeline events associated with the story's publication date.

The component does not fetch data, mutate the story, or perform editorial decisions. It receives a narrow, read-only projection of a `SecurityStory` and delegates event presentation to `Timeline`.

## Architecture

```mermaid
flowchart TD
    StoryData["Security Story Data"] --> StoryHistory["StoryHistory"]
    PolicyInput["Optional Policy URL"] --> StoryHistory
    StoryHistory --> SafeHref["safeHref URL Validation"]
    StoryHistory --> ChangeEvents["Change Timeline Events"]
    StoryHistory --> CheckerEvents["Editor and Checker Events"]
    StoryHistory --> Attribution["checkedBy Attribution"]
    ChangeEvents --> Timeline["Shared Timeline"]
    CheckerEvents --> Timeline
    Attribution --> Typography["P Typography"]
    PolicyLink["How We Check Link"] --> Typography
    PersonLink["StoryPersonLink"] --> Timeline
```

The component sits at the presentation boundary of the security-story feature:

- The `SecurityStory` type supplies change records, checker records, the publication timestamp, and the optional `checkedBy` text.
- `safeHref` validates or normalizes the optional policy URL before it is passed to the link component.
- `StoryPersonLink` supplies the person-specific link used by timeline actors.
- `Timeline` renders the normalized event list.
- `P` supplies the secondary heading-style attribution text.
- `Link` comes from the frontend embed shims, allowing the host application to provide its navigation behavior.

## Component Contract

`StoryHistory` accepts a single props object with these fields:

| Property | Shape | Required | Purpose |
|---|---|---:|---|
| `story` | `Pick<SecurityStory, 'changes' \| 'checkedBy' \| 'checkers' \| 'publishedAt'>` | Yes | Supplies the story history data needed for rendering. |
| `policyHref` | `string` | No | Identifies the host page describing how stories are checked. |

The component deliberately uses `Pick<SecurityStory, ...>` rather than requiring a complete story. This keeps the component independent from unrelated story fields and makes its data dependency explicit.

### Story Fields Used

| Story field | Use in the module |
|---|---|
| `changes` | Each change becomes a timeline event with a date and note. |
| `checkedBy` | Rendered as an attribution line when truthy. |
| `checkers` | Each person becomes an editor or fact-checker timeline event. The field is optional at runtime. |
| `publishedAt` | Used as the event date for every checker or editor event. |

## Event Normalization

The component creates two event collections before passing them to the shared timeline.

### Story Changes

Each entry in `story.changes` is mapped to a `TimelineEvent` with:

- `id`: a string composed from the change date and note, joined with a hyphen.
- `at`: the original change date.
- `title`: the original change note.

Changes are copied before sorting, so the input array is not mutated. They are sorted by parsing each date and comparing the timestamps in descending order. In normal operation, the newest correction appears first in the change-event collection.

### Editors and Fact Checkers

Each entry in `story.checkers`, when present, is mapped to a `TimelineEvent` with:

- `id`: `checked-` followed by the entry index.
- `at`: `story.publishedAt`.
- `actor.name`: the person's name.
- `actor.avatarUrl`: the person's avatar URL.
- `actor.link`: a `StoryPersonLink` for the person.
- `title`: `edited this story` when `person.editor` is truthy; otherwise `fact checked this story`.

The checker array is not sorted or copied through a date-based ordering step. Its existing order is preserved, and all of its events use the publication date rather than an individual checking date.

### Combined Events

The final event list is created by concatenating the sorted change events followed by the checker events. The module does not perform a second sort after concatenation.

```mermaid
flowchart TD
    Changes["story.changes"] --> Copy["Copy Input Array"]
    Copy --> Sort["Sort by Parsed Date Descending"]
    Sort --> MapChanges["Map to Change Events"]
    Checkers["story.checkers or Empty List"] --> MapCheckers["Map to Actor Events"]
    PublishedAt["story.publishedAt"] --> MapCheckers
    MapChanges --> Combine["Concatenate Changes and Checkers"]
    MapCheckers --> Combine
    Combine --> Timeline["Timeline"]
```

## Rendering Flow

The rendered output is a vertical flex container with a spacing token applied between its children. Its children are conditional:

1. If `story.checkedBy` is truthy, render a secondary `P` element.
2. If `policyHref` produces a safe URL, append a link labeled with the shared `HOW_WE_CHECK` copy.
3. If at least one normalized event exists, render `Timeline` with the combined event list.

This means the component can render an empty visual state: when there is no `checkedBy` attribution and no event, the outer container still renders but has no content children.

```mermaid
flowchart TD
    Start["Render StoryHistory"] --> Policy["Normalize policyHref with safeHref"]
    Policy --> CheckedBy{{"checkedBy available?"}}
    CheckedBy -->|"Yes"| Attribution["Render Attribution Text"]
    CheckedBy -->|"No"| Events["Build Event Collections"]
    Attribution --> PolicyLink{{"Safe Policy URL available?"}}
    PolicyLink -->|"Yes"| AddLink["Append How We Check Link"]
    PolicyLink -->|"No"| Events
    AddLink --> Events
    Events --> HasEvents{{"Events exist?"}}
    HasEvents -->|"Yes"| RenderTimeline["Render Timeline"]
    HasEvents -->|"No"| Finish["Finish with Attribution Only or Empty Container"]
    RenderTimeline --> Finish
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant History as StoryHistory
    participant Safe as safeHref
    participant Person as StoryPersonLink
    participant Timeline as Timeline
    Host->>History: Provide story projection and optional policyHref
    History->>Safe: Normalize policyHref
    History->>Person: Create person links for checker events
    History->>Timeline: Provide normalized TimelineEvent list
    Timeline-->>Host: Render history events
```

The sequence is synchronous from the component's perspective. There is no network request, asynchronous operation, state store, or effect in the implementation shown.

## Policy Attribution

The `checkedBy` value is rendered as secondary, heading-sized text above the timeline. If a safe policy URL is available, the component appends the shared `HOW_WE_CHECK` label as an inline link.

This design separates the attribution text from the policy destination:

- `checkedBy` describes who or what checked the story according to the supplied story data.
- `policyHref` points to the host's policy page.
- `HOW_WE_CHECK` provides the user-facing link label from shared security-story copy.
- `INLINE_LINK_CLASS` applies the shared inline-link styling.
- `safeHref` prevents the raw optional URL from being used directly.

If `policyHref` is missing or rejected by `safeHref`, the attribution remains visible without a policy link.

## Timeline Event Model

The module relies on the shared `TimelineEvent` type and passes event data rather than controlling timeline layout. The event forms produced by the module are summarized below.

| Event kind | Identifier | Date | Title | Actor |
|---|---|---|---|---|
| Change | `${date}-${note}` | Change date | Change note | None |
| Editor | `checked-${index}` | Publication date | `edited this story` | Person name, avatar, and profile link |
| Fact checker | `checked-${index}` | Publication date | `fact checked this story` | Person name, avatar, and profile link |

The change identifier uses content from the source record. Therefore, callers should provide stable and sufficiently distinguishing date and note values. Checker identifiers are index-based and are stable only while the checker array order remains stable.

## Data Flow And Ordering

```mermaid
flowchart LR
    Input["SecurityStory Projection"] --> ChangesField["changes"]
    Input --> CheckersField["checkers"]
    Input --> PublishedField["publishedAt"]
    Input --> CheckedField["checkedBy"]
    ChangesField --> ChangeTransform["Date Sort and Mapping"]
    CheckersField --> CheckerTransform["Actor Mapping"]
    PublishedField --> CheckerTransform
    CheckedField --> Header["Attribution Header"]
    ChangeTransform --> Events["Combined Events"]
    CheckerTransform --> Events
    Events --> Output["Timeline Output"]
    Header --> Output
```

Important ordering and fallback behavior:

- `changes` is assumed to be an array and is always copied and sorted.
- `checkers` is optional; a missing value behaves like an empty array.
- Changes are placed before checker events in the combined array.
- A checker marked with `editor` is labeled as an editor; all other checker records are labeled as fact checkers.
- Every checker event uses `publishedAt`, because the checker records shown to this component do not provide a separate event date.
- The `Timeline` is omitted when the combined event list is empty.

## Integration With Related Security Story Parts

The component belongs to the shared security-story component family in the OpenFrame OSS Library. It is intended to be used alongside other security-story presentation components, including the story detail, body, facts, sources, and person-link components.

Within the implementation provided here, the direct integration points are:

- `SecurityStory`: the shared domain type from the frontend core types.
- `security-story-copy`: shared copy and inline-link styling constants.
- `security-story-person-link`: profile-link presentation for editors and fact checkers.
- `Timeline`: generic timeline UI from the shared component library.
- `safeHref`: shared URL safety behavior used before rendering the policy link.

The module does not duplicate the rendering rules for person profiles, timeline layout, typography, or URL safety. Those concerns remain in their respective shared components and utilities.

## Operational Considerations

### Date Parsing

Change ordering uses `Date.parse`. The quality of the ordering depends on the date strings being parseable by the JavaScript runtime. Invalid or ambiguous date strings can produce an unreliable comparison result, so producers of `SecurityStory.changes` should use consistent, parseable timestamps.

### Duplicate Event Identifiers

Change IDs are derived from date and note. Two changes with identical values produce the same ID. Checker IDs are based on array position. Consumers should preserve the expected uniqueness of change records and checker ordering when providing story data.

### URL Safety

The policy URL is always passed through `safeHref` before it reaches the navigation link. The component does not directly render the raw `policyHref` value. Person links are delegated to `StoryPersonLink`, so profile-link URL handling remains centralized there.

### Empty And Partial Data

The component supports partial history data:

- No `checkedBy`: no attribution line is shown.
- No `policyHref`: the attribution has no policy link.
- No `checkers`: no editor or fact-checker events are produced.
- Empty `changes` and `checkers`: no timeline is rendered.

## Testing Guidance

Tests for this module should focus on observable transformations and conditional rendering:

1. A change list is rendered in descending date order.
2. The source `changes` array is not reordered in place.
3. Change notes become timeline titles.
4. Editors receive the `edited this story` title.
5. Other checker records receive the `fact checked this story` title.
6. Checker events use `publishedAt`.
7. Person names, avatars, and person links are passed to timeline actors.
8. `checkedBy` is hidden when absent.
9. The `HOW_WE_CHECK` link appears only when `policyHref` produces a safe URL.
10. The timeline is omitted when there are no events.
11. The component remains renderable with an omitted `checkers` field.

A suitable test strategy can mock `Timeline`, `StoryPersonLink`, `safeHref`, and the link shim to assert the normalized props without coupling tests to the timeline's visual implementation.

## Maintenance Notes

When changing this module, preserve the boundary between story-history preparation and shared presentation:

- Keep security-story copy in the shared copy utility rather than introducing duplicate labels.
- Keep person navigation in `StoryPersonLink` rather than constructing profile links locally.
- Keep URL validation before link rendering.
- Keep timeline layout concerns in `Timeline`.
- Update the narrow `SecurityStory` projection if the component begins to require another story field.

The component is part of the OpenFrame OSS Library artifact consumed by OpenFrame OSS Frontend. Changes to its public props or event semantics should therefore be reviewed as library API changes and checked against all host applications that render security-story pages.

## Source And Ownership

- **Component:** `StoryHistory`
- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source repository:** [flamingo-stack/openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** `openframe-frontend-core/src/components/shared/security-story/security-story-history.tsx`
- **Consuming application context:** OpenFrame OSS Frontend applications, including `apps/web`
