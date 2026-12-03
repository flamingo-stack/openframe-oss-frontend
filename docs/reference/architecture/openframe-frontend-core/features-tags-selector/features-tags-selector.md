# Features Tags Selector

The Features Tags Selector module provides a reusable client-side control for selecting, searching, removing, and optionally creating tags. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is designed for content-management workflows such as blog posts, case studies, and product releases.

The module contains one core component:

- `TagsSelector` — renders selected tags as removable chips, filters available tags by name, enforces a selection limit, and can create a new tag through an asynchronous callback.

## Module Context

Features Tags Selector is a presentation and interaction component. It does not own a server-side tag store. The consuming application supplies the available tags, selected identifiers, and callbacks for updating or creating tags.

```mermaid
flowchart LR
    App["Consuming application"] --> Selector["TagsSelector"]
    App --> Available["Available tag data"]
    Selector --> Change["onTagsChange callback"]
    Selector --> Create["onCreateTag callback"]
    Create --> Server["Application tag API"]
    Change --> Form["Parent form or editor state"]
```

The component is executed by this repository's web application through the upstream OpenFrame frontend core library. The implementation source is in the [OpenFrame frontend core repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/tags-selector.tsx).

## Responsibilities

The Features Tags Selector module is responsible for:

- Displaying selected tags inside the search control.
- Searching available tags by case-insensitive name matching.
- Excluding already selected tags from autocomplete results.
- Adding an existing tag when its option is selected.
- Removing an individual selected tag.
- Enforcing a configurable maximum number of selected tags.
- Offering creation of a new tag when creation is enabled and the entered name is not already present.
- Managing temporary interaction state for the search text, dropdown visibility, and creation progress.
- Providing accessible labels for removing tags and clearing the search field.

It is not responsible for:

- Fetching tags from an API.
- Persisting selected identifiers.
- Deduplicating tags supplied by the parent beyond preventing duplicate selection by identifier.
- Translating a newly created tag into the parent's available-tag list.
- Displaying a server-side validation error to the user.

## Architecture Overview

`TagsSelector` follows a controlled-component design for selection state and an internal-state design for transient UI state.

```mermaid
flowchart TD
    Props["TagsSelector props"] --> Data["Available tags and selected IDs"]
    Data --> Derived["Filtered and selected tag views"]
    Query["Search query state"] --> Derived
    Derived --> Surface["Chips, input, and dropdown"]
    Surface --> Existing["Existing tag selection"]
    Surface --> Removal["Tag removal"]
    Surface --> Creation["New tag creation"]
    Existing --> Change["onTagsChange"]
    Removal --> Change
    Creation --> Create["onCreateTag"]
    Create --> Change
```

### External Inputs

The component accepts the following inputs:

| Input | Role |
| --- | --- |
| `availableTags` | Full list of selectable tags. Each tag has a numeric `id`, display `name`, and `slug`. |
| `selectedTagIds` | Controlled list of selected numeric tag identifiers. |
| `onTagsChange` | Required callback invoked with the next selected identifier list. |
| `onCreateTag` | Optional asynchronous callback that receives a trimmed name and resolves to a tag or `null`. |
| `maxTags` | Maximum number of selected tags; defaults to `10`. |
| `placeholder` | Empty-selection input placeholder; defaults to `Search tags...`. |
| `className` | Optional class name applied to the outer container. |
| `disabled` | Disables interaction and hides removal controls when `true`. |
| `allowCreate` | Enables creation UI when `true`; defaults to `true`. |

The `Tag` and `TagsSelectorProps` definitions are local to the component file. The component does not export those types in the supplied implementation.

### Internal State

Three pieces of transient state are maintained with React state:

- `searchQuery` stores the current input text.
- `showDropdown` controls whether the autocomplete panel is visible.
- `isCreating` prevents duplicate create requests and drives the loading icon during creation.

Selection itself remains controlled by `selectedTagIds`. After an add, remove, or successful create operation, the component calls `onTagsChange`; the parent must provide the updated identifiers on the next render.

## Component Interaction

The following sequence describes a typical existing-tag selection.

```mermaid
sequenceDiagram
    participant User
    participant Selector as TagsSelector
    participant Parent as Parent form
    User->>Selector: Focus or type in search field
    Selector->>Selector: Set search query and open dropdown
    Selector->>Selector: Filter unselected tags by name
    User->>Selector: Choose an existing tag
    Selector->>Parent: Call onTagsChange with appended ID
    Parent-->>Selector: Render updated selectedTagIds
    Selector->>Selector: Clear search query
```

The component uses a delayed close on blur. This gives a user time to click an option before the dropdown is hidden.

## Search and Autocomplete Flow

Autocomplete behavior is derived from the current props and search state:

1. The user types into the input.
2. The component updates `searchQuery` and opens the dropdown.
3. `availableTags` is filtered to tags whose identifiers are not in `selectedTagIds`.
4. The remaining tags are matched using `tag.name.toLowerCase().includes(searchQuery.toLowerCase())`.
5. Matching tags are rendered as outline buttons.
6. Selecting a result appends its identifier and clears the query.

Focusing the input opens the dropdown when the maximum has not been reached. The dropdown therefore presents all currently available tags when the query is empty.

```mermaid
flowchart TD
    Focus["Input focused"] --> Limit{"Maximum reached?"}
    Limit -->|"Yes"| Closed["Keep dropdown closed"]
    Limit -->|"No"| Open["Open dropdown"]
    Type["Query changed"] --> Open
    Open --> Exclude["Exclude selected IDs"]
    Exclude --> Match["Case-insensitive name match"]
    Match --> Results["Render existing tag options"]
    Results --> Add["Append selected ID"]
    Add --> Reset["Clear search query"]
```

## Tag Creation Flow

A create option is shown only when all of the following conditions are true:

- `allowCreate` is enabled.
- `onCreateTag` is provided.
- The trimmed search query is non-empty.
- No available tag has the same name, ignoring case.

Creation can be triggered by clicking the create button or pressing Enter while the create option is available. The component sets `isCreating` before awaiting `onCreateTag`, disables the create button, and shows a loading icon.

If the callback resolves to a tag, the new identifier is appended to the controlled selection, the query is cleared, and the dropdown closes. If it resolves to `null`, no selection changes are made. Errors are caught and logged, and the creation state is cleared in `finally`.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> ReadyToCreate: "Unique non-empty query"
    ReadyToCreate --> Creating: "Click create or press Enter"
    Creating --> Selected: "Callback returns a tag"
    Creating --> Idle: "Callback returns null"
    Creating --> Idle: "Callback throws"
    Selected --> Idle: "Selection callback completed"
```

The component checks for an existing name against `availableTags`, but it does not itself insert the returned tag into `availableTags`. Consumers should update their available-tag data if later renders need to search for the newly created tag.

## Selection and Removal Rules

### Adding Existing Tags

`handleTagAdd` appends an identifier only when:

- The identifier is not already selected.
- The current selection count is below `maxTags`.

The component clears the query after a successful add. Because the input is disabled once the limit is reached, the user must remove a selected tag before adding another one.

### Removing Tags

`handleTagRemove` creates a new identifier array without the removed identifier and passes it to `onTagsChange`. The remove button is omitted when the component is disabled. Its click handler prevents the default action and stops propagation so removing a chip does not accidentally activate the surrounding input behavior.

### Maximum Selection

The default limit is ten tags. When the limit is reached:

- The input placeholder becomes `Maximum tags reached`.
- The input is disabled.
- Focus does not open the dropdown.
- The counter displays the maximum count.
- A `(Maximum reached)` message is shown using the error text style.

The limit is enforced when adding existing tags. The create path relies on the same intended maximum through the disabled input state, so consumers should also ensure that asynchronous creation cannot be triggered from a stale interaction after the limit changes.

## Rendering and Accessibility

The rendered structure has four functional regions:

1. An outer spacing container.
2. A relative search area with a search icon, selected chips, and text input.
3. A positioned autocomplete dropdown containing create and existing-tag actions.
4. A selection counter and maximum-reached status.

The component uses the shared `Button` component from the frontend core UI exports and the shared `cn` class-name utility. Styling uses OpenFrame design tokens such as `ods-border`, `ods-bg`, `ods-accent`, and `ods-text-secondary`.

Accessibility-related details include:

- The remove action has an `aria-label` containing the tag name.
- The clear-search action has the label `Clear search`.
- Buttons use `type="button"` to avoid accidental form submission.
- Disabled state is reflected on the input and creation action.
- The text input remains the keyboard entry point for search and Enter-based creation.

The supplied implementation does not expose explicit listbox or option roles, keyboard arrow navigation, or an `aria-expanded` attribute. Consumers needing those semantics should account for this when integrating the component into highly regulated or screen-reader-intensive workflows.

## Data Flow and Integration Contract

The parent owns the durable data flow:

```mermaid
flowchart LR
    Repository["Tag repository or API"] --> Parent["Parent editor state"]
    Parent -->|"availableTags"| Selector["TagsSelector"]
    Parent -->|"selectedTagIds"| Selector
    Selector -->|"onTagsChange"| Parent
    Selector -->|"onCreateTag"| Parent
    Parent --> Repository
```

A typical integration supplies a stable available-tag list and updates selected identifiers in response to `onTagsChange`. The creation callback should return the canonical tag object, including its numeric identifier. Returning `null` is the component's supported way to indicate that no tag should be selected.

Because the component derives selected chips from `availableTags`, a selected identifier that is absent from that list is not rendered as a chip. The parent should keep the two inputs synchronized, particularly after creating or deleting tags.

## Operational Considerations

### Loading and Failure Behavior

Creation is the only asynchronous operation managed by the component. While it is pending, the create action is disabled and displays a spinner. If creation fails, the component logs the error to the console and returns to its idle state. No error callback or inline error message is exposed, so applications that need user-visible failure handling should handle reporting inside `onCreateTag` or wrap that callback with application-level error state.

### Focus and Blur Timing

On blur, the dropdown closes after a 200-millisecond timeout. This supports pointer selection but means that consumers should avoid assuming the dropdown closes synchronously after focus leaves the input.

### Identity and Matching

Tag selection is identifier-based, while duplicate-name detection is case-insensitive and name-based. Two distinct tags with different identifiers but the same name are both considered the same for creation purposes, although existing options can still be supplied by the parent.

### Styling and Theming

The component is coupled to the OpenFrame design-token classes and expects the shared UI `Button` implementation. It can receive additional outer classes through `className`, but internal layout, control states, and chip styling are defined by the component.

## Testing Guidance

Tests for consumers or maintainers should cover:

- Rendering with no selected tags and the default placeholder.
- Opening the dropdown on focus when capacity remains.
- Filtering by partial, mixed-case names.
- Excluding selected tags from autocomplete results.
- Appending an existing tag identifier only once.
- Removing a selected tag.
- Disabling input and creation at the maximum count.
- Showing the create action only for a unique, non-empty query.
- Clearing the query after an existing-tag add or successful create.
- Handling a `null` create result without changing selection.
- Handling rejected creation promises and resetting the loading state.
- Preventing remove and clear controls from submitting a surrounding form.
- Keeping newly created tags visible by updating `availableTags` in the parent.

## Source and Ownership

The implementation is owned by the upstream OpenFrame frontend core library and consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` package. The source file and commit documented for this module are available at the [Tags Selector source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/tags-selector.tsx).
