# Ui People Cell

The Ui People Cell module provides consistent person and people rendering for dense tables, list rows, and larger showcase cards. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by OpenFrame applications through that library artifact.

The module exposes two complementary renderers:

- `PersonCell` renders one person with an avatar, primary name, and optional secondary line.
- `PeopleCell` renders an empty, single-person, or multi-person value while preserving the same row rhythm.

Source implementation: [people-cell.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/people-cell.tsx).

## Module Scope

The module is a presentational UI boundary. It does not fetch people, resolve profile records, or own application navigation. Callers provide names, avatar URLs, optional secondary text, stable keys, and click behavior. The module then applies the shared avatar, typography, truncation, tooltip, button, loading, and accessibility conventions.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Person["PersonCell"]
    Core --> People["PeopleCell"]
    Person --> Avatar["SquareAvatar"]
    Person --> Text["TruncateText"]
    Person --> Tooltip["FloatingTooltip"]
    Person --> Button["Button, when clickable"]
    People --> Stack["AvatarStack, for multiple people"]
    People --> Tooltip
```

## Public Components And Types

### `PersonCell`

`PersonCell` is the single-person renderer. Its props are defined by `PersonCellProps`:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `name` | `string \| null` | — | Primary display name. An absent value uses `fallbackName`. |
| `avatarUrl` | `string \| null` | — | Avatar source. Missing or invalid image data is delegated to `SquareAvatar`. |
| `secondary` | `string \| null` | — | Optional title, email, department, or other supporting value. |
| `fallbackName` | `string` | `Unassigned` | Name shown when `name` is absent. |
| `onClick` | `() => void` | — | Turns the entire cell into a transparent, left-aligned button. |
| `actionTitle` | `string` | — | Tooltip title for a clickable cell. |
| `size` | `sm \| lg` | `sm` | Selects dense table scale or showcase scale. |
| `loading` | `boolean` | `false` | Replaces the content with a size-matched skeleton. |
| `lines` | `1 \| 2` | `2` | Shows the secondary line, or moves it into a tooltip when set to `1`. |

The component keeps the avatar and text in a minimum-width, horizontally aligned row. The text region is flexible and can shrink without forcing the surrounding table column wider.

### `PeopleCell`

`PeopleCell` renders a list using `PeopleCellProps`:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `people` | `PeopleCellPerson[]` | required | People to render. Empty and single-item arrays use the single-person path. |
| `fallbackName` | `string` | `Unassigned` | Fallback passed to `PersonCell` for an empty or nameless entry. |
| `lines` | `1 \| 2` | `2` | Controls the name text line clamp and single-person rendering. |

Each `PeopleCellPerson` may provide:

- `key`: a stable render key, preferably a profile identifier.
- `name`: the person's display name.
- `avatarUrl`: the person's avatar source.
- `secondary`: the single-person supporting line.

For multiple people, `secondary` is intentionally not rendered. The column is treated as a people-name column, while the tooltip provides the complete list of names.

## Rendering Architecture

`PeopleCell` is an orchestration component rather than an independent visual variant. It normalizes cardinality before selecting a presentation:

```mermaid
flowchart TD
    Input["PeopleCell input"] --> Loading{"Loading scope active?"}
    Loading -->|"Yes"| Skeleton["PersonCell skeleton"]
    Loading -->|"No"| Count{"Number of people"}
    Count -->|"Zero"| Single["PersonCell with fallback"]
    Count -->|"One"| Single
    Count -->|"More than one"| Multi["AvatarStack and first names"]
    Single --> Secondary{"Two lines?"}
    Secondary -->|"Yes"| Visible["Avatar, name, secondary line"]
    Secondary -->|"No"| Compact["Name line and optional tooltip"]
    Multi --> FullNames["Full-name tooltip"]
```

### Single-Person Layout

The `PersonCell` layout consists of:

1. A `SquareAvatar` using the selected size and the display name as accessible fallback text.
2. A flexible text column containing the primary name.
3. A secondary `TruncateText` line when `lines` is `2`.
4. An optional `FloatingTooltip` when `lines` is `1` and secondary text is available.

The name is rendered through `TruncateText`. When the cell is clickable, the name receives accent coloring and an underline on hover; the rest of the cell remains visually transparent.

### Multi-Person Layout

When more than one person is supplied, `PeopleCell`:

1. Builds a comma-separated full-name string for the tooltip.
2. Maps every entry into an `AvatarStack` item.
3. Reserves exactly two avatar positions through `PEOPLE_CELL_STACK_SLOTS`.
4. Displays first names joined with ` & ` beside the stack.
5. Applies a one- or two-line clamp to the visible name text.
6. Hides the decorative avatar stack from assistive technology because the adjacent text already names the people.
7. Provides the complete names through a visually hidden span and the tooltip.

The fixed two-position stack prevents the text start position from moving between rows with two people and rows with many people.

## Display And Loading States

The following state model describes the observable behavior:

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> Loading: loading prop or loading scope
    Loading --> Reading: loading completes
    Reading --> Empty: people list is empty
    Reading --> OnePerson: zero or one item normalized to PersonCell
    Reading --> MultiplePeople: more than one item
    Empty --> Fallback: fallback name displayed
    OnePerson --> OneLine: lines equals 1
    OnePerson --> TwoLines: lines equals 2
    MultiplePeople --> NameSummary: first names displayed
    NameSummary --> FullNameTooltip: pointer or focus reaches cell
    OneLine --> SecondaryTooltip: secondary value exists
```

### Loading Behavior

`PersonCell` is loading when either `loading` is true or `useLoadingScope()` reports an active loading scope. `PeopleCell` observes the loading scope and renders the same skeleton shape used by `PersonCell`.

The skeleton preserves the content geometry:

- The avatar uses the same size as the eventual cell.
- The gap remains unchanged.
- The primary line uses the same typography scale.
- The secondary line appears only when `lines` is `2`.
- The skeleton is marked `aria-hidden` because it is a visual placeholder rather than content.

This avoids layout shifts as person data becomes available.

## Data Flow

The module only transforms caller-provided data. No network request or persistence operation occurs in this file.

```mermaid
sequenceDiagram
    participant Host as Host component
    participant Cell as PeopleCell
    participant Single as PersonCell
    participant Visual as Avatar and text primitives
    participant Tip as FloatingTooltip
    Host->>Cell: Provide people and display options
    Cell->>Cell: Check loading scope and list cardinality
    alt Zero or one person
        Cell->>Single: Pass normalized person data
        Single->>Visual: Render avatar, name, and optional secondary line
        opt One-line mode with secondary text
            Single->>Tip: Wrap cell with compact tooltip
        end
    else Multiple people
        Cell->>Visual: Render fixed two-slot avatar stack and first names
        Cell->>Tip: Attach complete-name tooltip
    end
    Visual-->>Host: Render aligned cell
```

## Interaction And Accessibility

### Clickable Single-Person Cells

`onClick` changes the outer element to a transparent `Button`. This preserves keyboard activation and keeps the entire cell target clickable. `actionTitle` is passed to the button as its title, so callers can describe the action, such as filtering by the displayed person.

The implementation deliberately applies `text-left`, removes default padding, and disables hover and focus backgrounds. Only the name receives the accent and hover underline treatment. `lines` does not remove click behavior: both one-line and two-line clickable cells retain the same button wrapper.

### Tooltip Semantics

- A one-line `PersonCell` uses the secondary value as tooltip content when that value is truthy.
- A multi-person `PeopleCell` uses a comma-separated full-name list as tooltip content.
- The visible multi-person first-name summary is marked `aria-hidden`, while a visually hidden full-name span exposes the complete names to assistive technology.
- The multi-person `AvatarStack` is decorative in this context and is marked `aria-hidden` to prevent duplicate announcements.

### Missing Values

The component distinguishes between omitted and explicitly missing secondary data:

- `secondary === undefined` renders a blank line, preserving the two-line row height.
- `secondary === null` or `secondary === ''` renders `·`, indicating that a value was expected but is unavailable.
- A missing name uses `fallbackName` for the primary display and avatar fallback.
- A missing name in a multi-person list is represented as `Unknown`.

## Sizing And Visual Rhythm

`PersonCell` supports two visual scales:

- `sm`: the default dense-table scale, with a small avatar, standard gap, and `h6` primary text.
- `lg`: showcase scale, with a large avatar, wider design-system gap, and `h3` primary text.

`PeopleCell` uses the compact multi-person arrangement and therefore follows the dense people-column rhythm. Its multi-person path does not expose a size prop.

The shared layout constants ensure that loading and loaded states use the same avatar box, gap, and text-line proportions.

## Dependency Responsibilities

The source file composes shared primitives from the OpenFrame Frontend Core library:

| Dependency | Responsibility in Ui People Cell |
| --- | --- |
| `cn` | Combines conditional class names for the multi-person name block. |
| `personFirstName` | Produces the short visible name used in a multi-person summary. |
| `TextLineSkeleton` | Draws typography-matched loading lines. |
| `AvatarStack` | Displays the fixed two-position multi-person avatar slot. |
| `Button` | Provides the accessible clickable-cell wrapper. |
| `FloatingTooltip` | Carries secondary or complete-name information outside the compact layout. |
| `useLoadingScope` | Connects the cell to page or region-level loading state. |
| `SquareAvatar` | Renders the person image, fallback, and avatar loading state. |
| `TruncateText` | Applies the shared text treatment to primary and secondary lines. |

These dependencies remain responsible for their own visual and interaction details. Ui People Cell supplies the composition rules specific to person columns.

## Integration Guidance

Use `PersonCell` when a row represents one known person and a title, email, or department adds useful context. Use `PeopleCell` when a table column may contain zero, one, or many people and should remain visually stable across all rows.

Recommended integration practices:

1. Pass a stable profile identifier as `PeopleCellPerson.key` whenever one exists.
2. Keep `name` as the user-facing display value and let the component handle missing-name fallbacks.
3. Use `lines={1}` only when the surrounding table establishes a one-line row rhythm.
4. Provide `actionTitle` whenever `onClick` performs a non-obvious action.
5. Use the loading scope for coordinated page loading; use `loading` on `PersonCell` for an isolated loading state.
6. Do not rely on multi-person secondary fields: the multi-person layout intentionally displays names only.
7. Avoid duplicating avatar and tooltip markup around the component, since that can produce duplicate announcements and inconsistent spacing.

## Runtime And Delivery Context

The OpenFrame OSS Frontend application consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The recorded dependency is the preview package at version `0.0.977`:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The Ui People Cell module is therefore delivered as shared library code rather than as an application-local data or service module. Changes to its source implementation should be reviewed for their effect on every consuming application surface that uses the shared library.

## Limitations And Non-Responsibilities

- The module does not load avatar images itself.
- It does not fetch people or resolve user identities.
- It does not provide a multi-person click handler.
- It does not render a secondary line for multiple people.
- It does not define profile routes or navigation targets.
- It does not guarantee that an avatar URL is accessible; image fallback behavior belongs to `SquareAvatar`.

## Source Reference

The complete implementation and inline design rationale are maintained in the OpenFrame OSS Library source file: [people-cell.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/people-cell.tsx).
