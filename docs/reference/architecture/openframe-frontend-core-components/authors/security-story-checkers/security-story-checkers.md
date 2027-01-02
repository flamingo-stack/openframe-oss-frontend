# Security Story Checkers

The Security Story Checkers module provides the editorial attribution UI for security stories. It exposes two client-side React components from the OpenFrame frontend core library:

- `SecurityStoryCheckers`, a compact checked-by mark for story cards and other summary surfaces.
- `SecurityStoryByline`, a full byline for a story detail page.

Both components consume `SecurityStoryEditor` records. They distinguish editors from fact checkers, show reviewer identities and avatars, expose accessible checked-by information, and handle loading and empty states consistently with the surrounding OpenFrame component system.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact used by this repository's web applications. The source file is [`security-story-checkers.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-checkers.tsx).

## Purpose And Scope

Security Story Checkers is a presentation module rather than a data-fetching or editorial-policy engine. It receives reviewer data from its caller and renders that data in two contexts:

1. **Card context**: a small success check icon and an avatar stack communicate that a story was reviewed without taking over the card layout.
2. **Detail context**: a textual byline identifies editors and fact checkers, includes the last checked date when available, and optionally links to the host's explanation of its checking process.

The module does not load reviewer data, determine whether a person is qualified, or validate the policy content. Loading is controlled by the loading scope and optional component props, while the policy URL is passed through `safeHref` before it becomes a link.

## Architecture Overview

The module sits in the shared security-story component family in `openframe-frontend-core`. It combines story-domain types, shared presentation primitives, navigation behavior, and security-story formatting helpers.

```mermaid
flowchart TD
    StoryData["Security Story Data"] --> Checkers["SecurityStoryCheckers"]
    StoryData --> Byline["SecurityStoryByline"]
    Checkers --> AvatarStack["Avatar Stack"]
    Checkers --> Tooltip["Floating Tooltip"]
    Checkers --> CheckIcon["Check Circle Icon"]
    Byline --> AvatarStack
    Byline --> PersonLink["Story Person Link"]
    Byline --> PolicyLink["How We Check Link"]
    Byline --> DateHelper["Story Date Helper"]
    Checkers --> LoadingScope["Loading Scope"]
    Byline --> LoadingScope
```

### Component Responsibilities

| Component | Primary Surface | Input | Output Behavior |
| --- | --- | --- | --- |
| `SecurityStoryCheckers` | Story cards and compact story footers | Optional editor list, loading flag, standalone flag, class name | Compact check mark, reviewer avatars, tooltip, or loading skeleton |
| `SecurityStoryByline` | Story detail pages | Optional story projection, policy URL, loading flag | Avatar row and editorial attribution, loading skeleton, or no output |
| `Names` | Internal byline helper | Reviewer list | Individual person links with natural comma-and-`and` grammar |
| `bylineGroups` | Internal grouping helper | Reviewer list | Non-empty edited and fact-checked groups |
| `facesOf` | Internal avatar mapping helper | Reviewer list | Name and avatar URL records for the avatar stack |

## Data Model

The components rely on the shared `SecurityStoryEditor` type and a small story projection:

- `SecurityStoryEditor.name` supplies visible identity text and tooltip content.
- `SecurityStoryEditor.avatarUrl` supplies the optional avatar image URL.
- `SecurityStoryEditor.jobTitle` adds a title to face tooltips and, for a single reviewer, to the detail byline.
- `SecurityStoryEditor.editor` classifies a person as an editor when truthy. People without that flag are treated as fact checkers.
- `SecurityStory.checkers` supplies the ordered reviewer list.
- `SecurityStory.checkedAt` supplies the timestamp passed to `storyDate` for display.

The implementation preserves the incoming order. It does not sort, deduplicate, or otherwise rewrite the reviewer list.

```mermaid
flowchart LR
    EditorRecord["SecurityStoryEditor"] --> Classification{{"Editor Flag?"}}
    Classification -->|"true"| EditedGroup["Edited By Group"]
    Classification -->|"false or absent"| FactGroup["Fact Checked By Group"]
    EditorRecord --> AvatarRecord["Avatar Name And URL"]
    EditedGroup --> BylineText["Detail Byline Text"]
    FactGroup --> BylineText
    AvatarRecord --> AvatarStack["Avatar Stack"]
```

## `SecurityStoryCheckers`

`SecurityStoryCheckers` is the compact representation of review status. It is designed to be placed at the end of a story card or another constrained story summary.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `checkers` | `readonly SecurityStoryEditor[]` | `undefined` | Reviewers represented by the mark and avatar stack. |
| `loading` | `boolean` | `false` | Explicitly keeps the component in its loading state. |
| `standalone` | `boolean` | `false` | Gives the mark its own keyboard focus stop when it is not inside a single-link card. |
| `className` | `string` | `undefined` | Additional classes applied to the outer wrapper. |

### Rendering Rules

The component derives its effective loading state from the nearest `useLoadingScope()` value or the explicit `loading` prop.

- If it is not loading and `checkers` is absent or empty, it returns `null`.
- During loading, it keeps the compact structure mounted and delegates loading visuals to `AvatarStack`.
- When reviewers exist, it renders a success-colored `CheckCircleIcon` followed by an extra-small avatar stack.
- The avatar stack shows at most three faces before its overflow indicator.
- The tooltip names every reviewer, even when only the first three faces are visible.
- If there is one reviewer, the accessible and tooltip label is `Checked by an OpenSec editor`.
- If there are multiple reviewers, the label is `Checked by OpenSec editors`.
- When `standalone` is true, the inner mark receives `tabIndex=0` unless loading. Otherwise, the mark can be presented as part of the containing card link.

The tooltip is configured with `mouseOnly` and `withFocusAround`. This allows a card-level focus state to expose the mark without introducing a second link-like navigation target inside a card that is already one link.

## `SecurityStoryByline`

`SecurityStoryByline` is the full editorial attribution shown below a story title. It is intentionally more descriptive than the card mark.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `story` | `Pick<SecurityStory, 'checkers' \| 'checkedAt'>` | `undefined` | Reviewer records and the last checked timestamp. |
| `policyHref` | `string` | `undefined` | Host-provided destination for the explanation of how stories are checked. |
| `loading` | `boolean` | `false` | Explicitly keeps the byline in its loading state. |

### Rendering Rules

The effective loading state is true when the loading scope is active, `loading` is true, or `story` is not supplied.

- While loading, the component renders a small avatar skeleton and a text-line skeleton.
- Once loaded, an absent or empty `story.checkers` list produces no output.
- A non-empty list renders an avatar stack with a small avatar size and a label describing whether the people edited, fact checked, or did both.
- Reviewers with `editor` set are grouped under `Edited by`.
- Reviewers without `editor` set are grouped under `Fact checked by`.
- Empty groups are omitted, so the byline never displays a heading without a person.
- Multiple non-empty groups are separated by a centered dot.
- Each person's name is rendered through `StoryPersonLink`, keeping person navigation consistent with other security-story surfaces.
- A single reviewer's `jobTitle` is appended after that person's name. Multiple reviewers do not receive an inline title in this component, although titles remain available in avatar tooltips through `facesOf` and `AvatarStack`.
- A formatted checked date is appended when `storyDate(story.checkedAt)` returns a value.
- The policy link is rendered only when `safeHref(policyHref)` returns a usable URL.

The policy link uses the shared `HOW_WE_CHECK` label and `INLINE_LINK_CLASS` styling. The URL sanitation step is an important boundary: callers may provide a policy destination, but the component does not place the raw value directly into `href`.

## Reviewer Grouping And Text Formatting

The grouping helper creates two logical groups in a stable order:

1. `Edited by`: people whose `editor` flag is truthy.
2. `Fact checked by`: people whose `editor` flag is false or absent.

The `Names` helper renders every name as its own `StoryPersonLink`. It inserts punctuation based on position:

- One name: `Ada`
- Two names: `Ada and Lin`
- Three or more names: `Ada, Lin and Sam`

This keeps identity links independently addressable while producing readable prose. The card mark does not render names as links; it places all names into one tooltip because its role is status communication, not detailed attribution.

## Data And Interaction Flow

The following flow describes the loaded detail-page path. Data retrieval and policy decisions occur outside this module.

```mermaid
sequenceDiagram
    participant Host as Story Host
    participant Byline as SecurityStoryByline
    participant Scope as Loading Scope
    participant Helpers as Story Helpers
    participant UI as Shared UI Primitives
    Host->>Byline: Provide story, policyHref, and loading
    Byline->>Scope: Read ambient loading state
    Scope-->>Byline: Return loading status
    alt Loading or story unavailable
        Byline->>UI: Render avatar and text skeletons
        UI-->>Host: Display loading byline
    else Story has no reviewers
        Byline-->>Host: Render no output
    else Story has reviewers
        Byline->>Helpers: Group reviewers and format checked date
        Helpers-->>Byline: Return groups and display date
        Byline->>UI: Render avatars, person links, and policy link
        UI-->>Host: Display editorial byline
    end
```

For the compact card path, the component follows a similar state transition but adds tooltip-specific behavior:

```mermaid
flowchart TD
    Start["Receive Checkers"] --> Load["Read Loading Scope And Prop"]
    Load --> Loading{{"Loading?"}}
    Loading -->|"Yes"| Skeleton["Render Avatar Stack Loading State"]
    Loading -->|"No"| HasPeople{{"Reviewers Present?"}}
    HasPeople -->|"No"| Empty["Render Nothing"]
    HasPeople -->|"Yes"| Prepare["Map Names And Avatar URLs"]
    Prepare --> Mark["Render Check Icon And Up To Three Faces"]
    Mark --> Tooltip["Expose All Names In One Tooltip"]
```

## Loading, Empty, And Overflow States

### Loading

Both components participate in the shared loading-scope convention. This lets a parent loading boundary control the visual state without repeating a prop at every call site. Explicit `loading` props remain available for local control.

`SecurityStoryCheckers` delegates its loading appearance to `AvatarStack`. `SecurityStoryByline` renders a fixed horizontal skeleton consisting of an avatar placeholder and a `TextLineSkeleton` with a width of `w-72`.

### Empty Data

Empty data is intentionally silent after loading completes:

- The compact mark returns `null` when no reviewers are present.
- The detail byline returns `null` when `story.checkers` is empty.

This prevents a checked-by affordance from implying editorial review when the host has not supplied reviewers.

### More Than Three Reviewers

The compact component limits visible faces to `CHECKER_FACES = 3`. The tooltip still uses the complete reviewer list, so the visual limit does not hide attribution from assistive or interactive inspection. The detail avatar stack also uses the same maximum, while its text names all reviewers in their appropriate groups.

## Accessibility And Navigation

The module uses several mechanisms to preserve accessible meaning:

- The check icon is marked `aria-hidden` because the tooltip and avatar stack carry the semantic checked-by description.
- `AvatarStack` receives a label describing the checking role.
- The compact tooltip combines the role label and every reviewer name in its content.
- `withFocusAround` allows the tooltip to be discovered when the surrounding card is focused.
- `standalone` adds a keyboard focus target only when the compact mark is not already inside a card-level link.
- Detail-page names are individual `StoryPersonLink` elements, allowing users to navigate to each person's page.
- Policy navigation is rendered as a normal link only after `safeHref` accepts the destination.

The component does not create nested navigation links for the compact mark. This is deliberate: the compact mark is often rendered inside a story card whose whole surface is already a link.

## Styling And Layout Contracts

The implementation uses shared styling primitives rather than owning a separate visual system:

- `cn` combines the optional caller class with the module's layout classes.
- The compact mark uses a non-shrinking flex wrapper and a rounded focus treatment from `NAV_FOCUS_CLASS`.
- The detail byline uses a minimum-width flex layout so long names can wrap instead of forcing horizontal overflow.
- `BYLINE_TEXT_CLASS` adjusts link underline offset for the compact 12-pixel typography and 16-pixel line height used by the byline.
- `P` supplies the shared secondary-tone `h6` text treatment.
- `AvatarStack`, `FloatingTooltip`, `TextLineSkeleton`, and `CheckCircleIcon` provide common interaction, loading, and icon behavior.

Callers should preserve enough horizontal space for the detail byline to wrap on narrow screens. They should also avoid adding a second card-level link around a standalone compact mark unless the intended focus model is explicitly understood.

## Dependencies And Integration Boundaries

The module's direct dependencies fall into four groups:

| Dependency | Role In Security Story Checkers |
| --- | --- |
| Security-story types | Defines reviewer and story data contracts. |
| Security-story helpers | Supplies person links and checked-date formatting. |
| Shared UI primitives | Provides avatars, tooltips, typography, skeletons, and icons. |
| Shared utilities | Provides class composition, safe URL handling, and copy constants. |

The module is part of the broader security-story component family, which includes cards, detail pages, facts, evidence, fix flows, and story navigation. Those neighboring components are responsible for composing the complete story experience. Security Story Checkers should remain focused on attribution and review status instead of duplicating story content, evidence rendering, or fix-action behavior.

At runtime, this frontend module also relies on the host application to provide the surrounding routing and data lifecycle. It has no direct NATS, API, persistence, or mutation behavior.

## Extension Guidance

When extending the module:

1. Preserve the distinction between editor and fact checker by keeping grouping logic centralized in `bylineGroups`.
2. Keep the compact mark quiet when reviewer data is absent; do not show a checked status based only on loading completion.
3. Keep the full reviewer list in accessible tooltip content even if the visible avatar count is capped.
4. Route new external destinations through the same safe URL boundary used by `policyHref`.
5. Preserve the card-link focus model. A compact mark inside a single-link card should not become an accidental nested navigation stop.
6. Reuse shared primitives so loading, focus, typography, and avatar behavior remain consistent across OpenFrame surfaces.
7. If the `SecurityStoryEditor` contract changes, update both the avatar mapping and the textual byline behavior together.

## Operational Summary

Security Story Checkers is a small but semantically important presentation boundary. It converts trusted story-review metadata into two responsive interfaces: a compact checked-by signal for cards and a complete editorial byline for detail pages. Its key guarantees are stable reviewer grouping, explicit empty-state suppression, shared loading behavior, capped visual avatars with complete names available to users, safe policy-link handling, and navigation-aware focus behavior.
