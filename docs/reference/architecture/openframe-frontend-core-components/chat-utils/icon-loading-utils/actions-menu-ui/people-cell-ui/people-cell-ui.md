# People Cell Ui

The People Cell Ui module provides dense, consistent person and multi-person renderers for tables, lists, and compact cards. It belongs to the shared OpenFrame frontend component library and is consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The module exposes two complementary components:

- `PersonCell` renders one person with an avatar, primary name, and optional secondary line.
- `PeopleCell` renders an empty, single-person, or multi-person value while preserving the same row rhythm.

Source implementation: [`people-cell.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/people-cell.tsx) in the OpenFrame OSS Library.

## Purpose and Scope

People Cell Ui standardizes how people are represented in dense user interfaces. Its design addresses several recurring presentation requirements:

- Keep avatar, name, and secondary metadata aligned across table rows.
- Render missing identities with a meaningful fallback such as `Unassigned`.
- Support one-line and two-line layouts without changing the clickable behavior.
- Show a single person and multiple people through one stable API.
- Preserve a predictable two-position avatar slot for multi-person values.
- Truncate visible text while retaining complete information in tooltips.
- Match loading placeholders to the final avatar, spacing, and text dimensions.
- Provide accessible names for multi-person content without reading decorative avatars twice.

This module is presentational. It does not fetch people, resolve identities, manage selection state, or perform navigation. The parent application supplies names, avatar URLs, secondary content, and optional click handlers.

## Architecture Overview

People Cell Ui is implemented as a small composition layer over shared OpenFrame primitives. `PeopleCell` delegates empty and single-person cases to `PersonCell`; only the multi-person case uses an avatar stack and combined-name treatment.

```mermaid
flowchart TD
    Consumer["Table or Dense List Consumer"] --> PeopleCell["PeopleCell"]
    Consumer --> PersonCell["PersonCell"]
    PeopleCell -->|"Zero or One Person"| PersonCell
    PeopleCell -->|"Several People"| AvatarStack["AvatarStack"]
    PersonCell --> SquareAvatar["SquareAvatar"]
    PersonCell --> TruncateText["TruncateText"]
    PersonCell --> Button["Button"]
    PersonCell --> FloatingTooltip["FloatingTooltip"]
    PeopleCell --> FloatingTooltip
    PersonCell --> LoadingScope["useLoadingScope"]
    PeopleCell --> LoadingScope
    PersonCell --> Skeleton["PersonCellSkeleton"]
```

The implementation is supplied by the OpenFrame OSS Library rather than being defined locally in this repository. The frontend application obtains it through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

## Public Components and Types

### `PersonCell`

`PersonCell` is the single-person renderer. It accepts identity data, optional metadata, layout controls, and an optional action.

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `name` | `string \| null` | — | Visible primary name. If absent, `fallbackName` is used. |
| `avatarUrl` | `string \| null` | — | Avatar image source. Missing images are handled by `SquareAvatar`. |
| `secondary` | `ReactNode` | — | Job title, email, department, or another one-line value. |
| `fallbackName` | `string` | `Unassigned` | Name displayed when `name` is empty or missing. |
| `onClick` | `() => void` | — | Turns the whole cell into a transparent button. |
| `actionTitle` | `string` | — | Tooltip or title for the clickable cell. |
| `size` | `sm \| lg` | `sm` | Selects dense table scale or larger showcase scale. |
| `loading` | `boolean` | `false` | Forces the matching skeleton state. |
| `lines` | `1 \| 2` | `2` | Displays the name alone or the name plus secondary line. |

The `PersonCellProps.secondary` value has intentionally nuanced behavior:

- `undefined` produces an empty second line, preserving two-line row height.
- `null` or an empty string produces a `·` placeholder, signaling expected-but-missing metadata.
- A string is rendered through `TruncateText` with secondary tone.
- A non-string `ReactNode` is rendered on the secondary line without text truncation. This supports composed content such as a source mark followed by a label.

### `PeopleCell`

`PeopleCell` is the collection renderer. It accepts an array of `PeopleCellPerson` values and a line-count option.

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `people` | `PeopleCellPerson[]` | required | The people to display. |
| `fallbackName` | `string` | `Unassigned` | Passed to the single-person renderer when the array is empty or the person has no name. |
| `lines` | `1 \| 2` | `2` | Controls visible name line clamping and single-person layout. |

Each `PeopleCellPerson` supports:

| Field | Type | Purpose |
|---|---|---|
| `key` | `string \| number` | Stable render key for avatar-stack entries. |
| `name` | `string \| null` | Full display name. |
| `avatarUrl` | `string \| null` | Avatar image source. |
| `secondary` | `ReactNode` | Secondary content used when the collection has one person. |

## Rendering Decision Flow

The collection component deliberately has three paths. Empty and single-person arrays inherit all `PersonCell` behavior, preventing subtle differences between a person supplied directly and a person supplied through a collection.

```mermaid
flowchart TD
    Start["Receive PeopleCell Props"] --> Loading{{"Loading Scope Active?"}}
    Loading -->|"Yes"| CollectionSkeleton["Render PersonCellSkeleton"]
    Loading -->|"No"| Count{{"How Many People?"}}
    Count -->|"Zero"| EmptyPerson["Delegate to PersonCell"]
    Count -->|"One"| SinglePerson["Delegate to PersonCell"]
    Count -->|"More Than One"| BuildNames["Build Full Names and First Names"]
    BuildNames --> BuildStack["Render Two-Slot AvatarStack"]
    BuildNames --> VisibleNames["Render First Names Beside Stack"]
    BuildNames --> TooltipNames["Expose Full Names in Tooltip"]
```

### Empty Collection

When `people` is empty, `PeopleCell` passes an undefined person to `PersonCell`. The result uses `fallbackName`, defaults to `Unassigned`, and retains the normal avatar and text geometry.

### Single Person

When `people.length` is one, the component forwards that person’s name, avatar URL, secondary value, and the collection’s line setting to `PersonCell`. This means a one-person collection supports the same loading, truncation, fallback, and line-layout semantics as a directly rendered person.

### Multiple People

When more than one person is present, `PeopleCell`:

1. Builds a complete comma-separated name string for the tooltip.
2. Normalizes missing names to `Unknown`.
3. Renders a two-slot `AvatarStack` at small size.
4. Shows each person’s first name joined by ` & `.
5. Clamps the visible text to one or two lines according to `lines`.
6. Adds a screen-reader-only full-name string.
7. Marks the avatar stack as decorative because the adjacent text provides the accessible names.

The two-slot stack is intentional. It keeps the names at a fixed horizontal position regardless of whether the input contains two people or many people; the stack can represent the remaining people through its own overflow treatment.

## Single-Person Layout

`PersonCell` composes the row from a square avatar and a flexible text column. The text column has a minimum width of zero so truncation can work inside narrow table columns.

```mermaid
flowchart LR
    Cell["PersonCell"] --> Row["Flexible Person Row"]
    Row --> Avatar["SquareAvatar"]
    Row --> TextColumn["Flexible Text Column"]
    TextColumn --> Primary["Truncated Primary Name"]
    TextColumn --> Secondary["Secondary Line or Placeholder"]
    Primary -->|"Optional onClick"| Accent["Accent Name and Underline on Hover"]
```

### Size Variants

The `size` prop selects a shared scale configuration:

- `sm` uses a small avatar, `gap-3`, and the `h6` primary text step. This is the default dense table treatment.
- `lg` uses a large avatar, the system spacing gap, and the `h3` primary text step. It is intended for showcase-scale cards and quote-like presentation.

The skeleton uses the same scale configuration, ensuring that loading does not cause the row to shift when the person data arrives.

### Line Variants

With `lines: 2`, the component renders the primary name and a second line. With `lines: 1`, it renders only the primary name. If secondary content exists in one-line mode, the content is moved into a floating tooltip containing the person name and secondary value.

This allows a table to keep every row visually compact while retaining metadata for users who inspect the cell.

## Multi-Person Layout

The multi-person layout uses the same overall spacing as the single-person row but changes the content treatment:

- The avatar area is a non-announced, decorative two-slot stack.
- The text area contains first names joined with ` & `.
- The visible name paragraph uses `break-words` and either one- or two-line clamping.
- A screen-reader-only span contains the complete names in comma-separated form.
- A floating tooltip also contains the complete names for pointer and touch users.

The display intentionally emphasizes names rather than per-person secondary metadata. A title or email for each person would not fit the compact multi-person column, so the complete list is available through the tooltip instead.

## Loading Behavior

Both public components consult `useLoadingScope()` before normal rendering. If a loading scope is active, the component returns `PersonCellSkeleton` immediately. `PersonCell` also accepts an explicit `loading` prop, which forces the same skeleton even when no loading scope is active.

`PersonCellSkeleton` preserves the final layout by rendering:

- A loading `SquareAvatar` at the selected size.
- A primary `TextLineSkeleton` using the selected primary text step.
- A secondary `TextLineSkeleton` when `lines` is `2`.
- The same row alignment, gap, and flexible text-column behavior as the loaded state.

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> ScopedLoading: "Loading scope becomes active"
    Reading --> ExplicitLoading: "PersonCell loading is true"
    ScopedLoading --> Skeleton: "Render matching skeleton"
    ExplicitLoading --> Skeleton: "Render matching skeleton"
    Skeleton --> Reading: "Data is available"
```

`PeopleCell` does not expose its own `loading` prop. Its loading state is controlled through the shared loading scope, while direct single-person usage can additionally opt into explicit loading through `PersonCell`.

## Interaction and Accessibility

### Clickable Single-Person Cells

When `onClick` is provided, the entire row is wrapped in the shared `Button` component using a transparent presentation. The button remains full width, left-aligned, and free of hover background changes. Instead, the name receives accent styling and an underline on hover.

`actionTitle` is passed to the button as its title. The click behavior is not removed when `lines` is set to `1`; the cell remains a button in both layout modes.

`PeopleCell` does not expose a collection-level click handler. Multi-person values are informational and use tooltip disclosure rather than an action affordance.

### Accessible Name Strategy

For a single person, `SquareAvatar` receives the displayed name as both `alt` and fallback content. For multiple people:

- The avatar stack is `aria-hidden` because the adjacent text already identifies the people.
- The visible first-name text is `aria-hidden` to avoid partial or duplicated announcements.
- The full comma-separated name list is provided through a screen-reader-only span.
- The tooltip provides the same full list for sighted users.

This keeps the visual shorthand compact while preserving the full identity list for assistive technology.

### Missing Identity Data

Missing names are normalized at the presentation boundary:

- Single-person values use `fallbackName`, defaulting to `Unassigned`.
- Multi-person values use `Unknown` for a person with no name.
- Missing avatars are passed through to the shared avatar component, which displays its fallback treatment.

## Dependency Relationships

The module depends on shared primitives from the OpenFrame frontend component library. It also uses formatting and loading utilities from the same library.

```mermaid
flowchart TD
    PeopleCellModule["People Cell Ui"] --> Format["personFirstName and cn"]
    PeopleCellModule --> Loading["useLoadingScope"]
    PeopleCellModule --> AvatarPrimitives["SquareAvatar and AvatarStack"]
    PeopleCellModule --> TextPrimitives["TruncateText and TextLineSkeleton"]
    PeopleCellModule --> Interaction["Button and FloatingTooltip"]
    Format --> SharedLibrary["OpenFrame OSS Library"]
    Loading --> SharedLibrary
    AvatarPrimitives --> SharedLibrary
    TextPrimitives --> SharedLibrary
    Interaction --> SharedLibrary
```

The important dependency boundaries are:

- `personFirstName` supplies the first-name projection used only by multi-person visible text.
- `cn` combines conditional classes for the multi-person paragraph.
- `SquareAvatar` handles avatar presentation and avatar loading state.
- `AvatarStack` represents several people in a fixed two-slot visual area.
- `TruncateText` supplies consistent typography and text truncation for single-person content.
- `TextLineSkeleton` supplies size-aware loading lines.
- `Button` provides the accessible clickable-cell primitive.
- `FloatingTooltip` carries hidden secondary metadata and complete multi-person names.
- `useLoadingScope` connects the component to the host application’s loading lifecycle.

## Data and Presentation Flow

People Cell Ui does not transform server responses into people. The consuming feature maps its own domain records to `PeopleCellPerson` or `PersonCellProps` and supplies the resulting values.

```mermaid
sequenceDiagram
    participant Consumer as "Feature or Table"
    participant People as "PeopleCell"
    participant Person as "PersonCell"
    participant Primitives as "Shared UI Primitives"
    Consumer->>People: "Provide people and layout options"
    People->>People: "Check loading scope and collection size"
    alt "Zero or one person"
        People->>Person: "Forward normalized person props"
        Person->>Primitives: "Render avatar, text, tooltip, and optional button"
    else "Several people"
        People->>Primitives: "Render two-slot avatar stack"
        People->>Primitives: "Render first names and full-name tooltip"
    end
    Primitives-->>Consumer: "Return consistent cell layout"
```

## Usage Guidance

### Use `PersonCell` When

- The row represents one known person.
- A title, email, department, or source marker should appear beneath the name.
- The person should be filterable or otherwise clickable.
- The parent needs explicit control over the loading state.
- A large presentation variant is needed.

### Use `PeopleCell` When

- A field may contain zero, one, or many people.
- The same table column must handle all cardinalities.
- Multi-person content should show names rather than individual secondary metadata.
- The avatar area must remain stable across rows.

### Avoid Duplicating These Behaviors

Consumers should not independently implement fallback names, first-name extraction, multi-person tooltip text, or loading skeleton geometry around these components. Doing so can produce inconsistent accessibility and row alignment across the application.

## Edge Cases

| Input or State | Result |
|---|---|
| `PersonCell` with no `name` | Displays `fallbackName`, defaulting to `Unassigned`. |
| `PersonCell` with `secondary: undefined` and two lines | Keeps an empty second-line slot. |
| `PersonCell` with `secondary: null` or `''` | Displays a `·` placeholder on the second line. |
| `PersonCell` with a React element as `secondary` | Places the element on a fixed-height secondary line. |
| `PersonCell` with `lines: 1` and secondary content | Hides the second line and exposes it in the tooltip. |
| `PeopleCell` with an empty array | Delegates to `PersonCell` with the fallback name. |
| `PeopleCell` with one person | Delegates to `PersonCell`, including that person’s secondary content. |
| `PeopleCell` with several unnamed people | Uses `Unknown` for full and first-name representations. |
| Several people with duplicate names | Uses supplied `key` values for stack identity; visible names may still repeat. |
| Loading scope active | Renders the matching person-cell skeleton before normal content. |
| Explicit `loading` on `PersonCell` | Renders the matching person-cell skeleton regardless of data values. |

## Maintenance Considerations

When changing this module, preserve the following contracts:

1. Keep zero- and one-person `PeopleCell` behavior delegated to `PersonCell` unless the two APIs intentionally diverge.
2. Keep skeleton geometry synchronized with the selected avatar size, gap, text step, and line count.
3. Do not remove the full-name tooltip or screen-reader-only names from the multi-person layout.
4. Treat the avatar stack as decorative in the multi-person layout unless the accessible naming strategy changes as a whole.
5. Preserve the fixed two-slot stack so names remain horizontally aligned across rows.
6. Keep clickable cells as buttons in both one-line and two-line modes.
7. Continue passing missing avatar sources through the shared avatar primitive rather than inventing a second fallback implementation.
8. Validate changes against the OpenFrame OSS Library source because this module is assembled from that dependency at runtime.

## Summary

People Cell Ui is a focused presentation module for person identity in dense interfaces. `PersonCell` provides a consistent avatar-and-metadata row with loading, truncation, fallback, tooltip, and click support. `PeopleCell` extends that behavior to collections by delegating simple cases and using a fixed two-slot avatar stack with full-name disclosure for multi-person values. The result is a reusable, accessible, and layout-stable abstraction for people columns throughout OpenFrame applications.
