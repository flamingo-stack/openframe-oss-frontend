# Ui Autocomplete

The Ui Autocomplete module provides a reusable, client-side React autocomplete control for selecting one or more typed values from a list of options. It is implemented by the OpenFrame Frontend Core artifact and consumed by this repository's web application.

The control combines a text input, a Radix Popover dropdown, keyboard navigation, optional client-side or server-side search, loading states, creation of new values, deletion of existing options, and responsive rendering of selected tags.

**Implementation:** [`autocomplete.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/autocomplete.tsx) in `@flamingo-stack/openframe-frontend-core`.

## Purpose and Scope

Ui Autocomplete standardizes entity and value selection across OpenFrame interfaces. It supports both simple scalar values and richer option presentation without requiring each caller to reimplement filtering, selection state, accessibility roles, responsive tag layout, or popover positioning.

The module is a presentation and interaction component. It does not fetch data itself and does not persist created or deleted options. Hosts provide the option list and use callbacks such as `onChange`, `onInputChange`, `onSearchChange`, `onCreateOption`, and `onDeleteOption` to connect the control to application state or a backend.

## Architecture Overview

Ui Autocomplete is a generic React component with a discriminated single-select or multi-select public API. Its internal pipeline normalizes the selected value, resolves display metadata, derives the visible option list, and renders either a field skeleton or the interactive popover.

```mermaid
flowchart TD
    Host["Host application"] --> Props["Autocomplete props"]
    Props --> Normalize["Normalize value and input state"]
    Normalize --> Resolve["Resolve selected option metadata"]
    Resolve --> Search["Client or server option resolution"]
    Search --> Render["Render field and option list"]
    Render --> Events["Selection and input callbacks"]
    Events --> Host
    Search --> Loading["Loading and settled-option state"]
    Loading --> Render
    Render --> Layout["Responsive tags and popover layout"]
```

### Runtime Dependencies

The implementation assembles the following library and shared UI capabilities:

- **React:** state, memoization, effects, forwarded refs, and event handling.
- **Radix Popover:** trigger anchoring, open state, collision-aware positioning, and outside-interaction handling.
- **Radix Scroll Area:** bounded scrolling for long option lists.
- **OpenFrame Frontend Core:** field wrappers, buttons, tags, loading regions, skeletons, hidden-tag presentation, truncation, server-search helpers, viewport collision padding, icons, and shared class-name utilities.
- **Lucide React:** the loading spinner shown while options are loading.

## Component Model

The exported `Autocomplete` component uses overloaded TypeScript signatures so callers receive a narrowed API based on the `multiple` property.

```mermaid
classDiagram
    class AutocompleteOption~T~ {
        +string label
        +T value
        +ReactNode icon
        +ReactNode description
    }
    class AutocompleteBaseProps~T~ {
        +AutocompleteOption~T~[] options
        +string placeholder
        +boolean disabled
        +boolean freeSolo
        +boolean loading
        +boolean fieldLoading
        +string inputValue
        +onInputChange callback
        +onSearchChange callback
    }
    class AutocompleteSingleProps~T~ {
        +false multiple
        +T value
        +onChange callback
    }
    class AutocompleteMultipleProps~T~ {
        +true multiple
        +T[] value
        +onChange callback
        +number maxItems
        +number|string limitTags
        +boolean wrapTags
    }
    AutocompleteBaseProps <|-- AutocompleteSingleProps
    AutocompleteBaseProps <|-- AutocompleteMultipleProps
    AutocompleteSingleProps --> AutocompleteOption
    AutocompleteMultipleProps --> AutocompleteOption
```

### Option Shape

`AutocompleteOption<T>` contains:

| Property | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Primary display text and default filter text. |
| `value` | `T` | Stable value returned through selection callbacks. |
| `icon` | `ReactNode` | Optional leading flag, logo, avatar, crest, or other glyph. The selected single option can provide the input adornment automatically. |
| `description` | `ReactNode` | Optional secondary information. Strings are truncated with secondary styling; nodes are rendered as supplied. |

The generic value type defaults to `string`, but callers can use identifiers, objects represented by stable values, or other application-specific scalar types supported by their equality semantics.

## Selection Modes

### Single Selection

Single selection is the default. The host supplies `value: T | null` and receives `T | null` from `onChange`.

When closed, the field displays the selected option label. Selecting an option closes the popover. By default, opening clears the input so the user can search from an empty query. Set `clearOnOpen` to `false` to open with the selected label in the input.

```typescript
<Autocomplete
  options={customerOptions}
  value={customerId}
  onChange={setCustomerId}
  label="Customer"
  placeholder="Select a customer"
/>
```

### Multiple Selection

Multiple selection is enabled with `multiple: true`. The host supplies `value: T[]` and receives the complete array from `onChange`.

Selected options render as removable tags. Selecting an already selected option toggles it off. `maxItems` prevents additions after the configured limit. `limitTags` controls how many tags are shown, while `wrapTags` keeps every tag visible and allows the field to grow vertically. With automatic limits, the shared `useAutoLimitTags` hook measures the available width and calculates the visible count.

```typescript
<Autocomplete
  multiple
  options={teamOptions}
  value={teamIds}
  onChange={setTeamIds}
  limitTags="auto"
  label="Teams"
/>
```

When tags are hidden, the control renders an overflow chip such as `+3`. Activating the chip opens a `HiddenTagsPopup`, where hidden selections can be removed. Clicking outside the chip or popup closes that secondary list.

## Option Resolution and Search

Ui Autocomplete supports three option-resolution strategies.

### Default Client Filtering

Without a custom filter, a non-empty input query is compared case-insensitively against each option's `label`. An empty query displays all supplied options.

`filterOptions` replaces this default behavior. `disableClientFilter` skips built-in filtering and displays the supplied `options` unchanged. This is useful when a host has already filtered a local collection.

### Server Search

Supplying `onSearchChange` enables server-search mode. In this mode, `options` is treated as the server's current answer rather than as a collection to filter locally.

The callback receives the raw query on input changes and receives an empty string when the field resets after selection, closing, Escape, or clearing. Repeated queries are suppressed. Debouncing is intentionally the caller's responsibility.

Server-search mode also uses shared settled and remembered-option helpers:

- `useSettledOptions` keeps the last settled option list visible while a new request is loading.
- `useRememberedSelection` preserves the last known label and icon for a selected value that is absent from the current server page.
- `selectedOptions` supplies display metadata for preselected values that are not present in the current `options` array. These fallback options are used for rendering only and are never added to the dropdown list.

```mermaid
sequenceDiagram
    participant User
    participant Field
    participant Host
    participant Server
    User->>Field: Type query
    Field->>Host: onSearchChange(query)
    Host->>Server: Debounced search request
    Server-->>Host: Option page
    Host-->>Field: Update options and loading
    Field->>Field: Keep settled rows until answer lands
    Field-->>User: Render current option page
    User->>Field: Select option
    Field->>Host: onChange(value)
    Field->>Host: onSearchChange("")
```

## Input and Interaction State

The component maintains or consumes the following state:

- **Input value:** Internal by default, or controlled through `inputValue`. `onInputChange` fires in both modes with a reason of `input`, `reset`, or `clear`.
- **Open state:** Controls the Radix Popover and is opened by focus, typing, clicking the field, or Arrow Down.
- **Highlighted index:** Tracks the keyboard-highlighted filtered option and resets when the option count changes.
- **Selected values:** Derived from the controlled `value` prop and never owned internally.
- **Hidden-tag popup state:** Separate from the main dropdown so users can inspect and remove overflow selections without losing the field context.

The forwarded ref targets the outer autocomplete container, allowing a parent to reference the field region.

## Keyboard and Pointer Behavior

| Input | Behavior |
| --- | --- |
| Focus or field click | Focuses the text input and opens the dropdown unless disabled. |
| Arrow Down | Opens the dropdown when closed and advances the highlight, wrapping to the first option. |
| Arrow Up | Moves the highlight upward, wrapping to the last option. |
| Enter | Creates a creatable value, selects the highlighted option, or selects the typed value in `freeSolo` mode. |
| Escape | Closes the dropdown, clears or restores the selected label according to `clearOnOpen`, and removes the highlight. |
| Clear button | Clears the selected value or values, clears the query, closes the dropdown, and reports a `clear` input reason. |
| Option click | Selects or toggles the option. |
| Option pointer hover | Moves the keyboard highlight to the hovered option. |
| Tag close | Removes one selected value in multiple mode. |
| Overflow chip | Opens the hidden-tag popup and closes the main dropdown. |

The clear button is shown only when enabled, the field has a value or query, and the dropdown is open. The chevron can be hidden with `showChevron`; while loading, it is replaced by an animated spinner.

## Loading and Empty States

Ui Autocomplete distinguishes between loading the option list and loading the field itself.

### Option Loading

`loading` indicates that an option request is in progress. The control displays a `LoadingRegion` containing the configured number of skeleton rows, with `loadingRows` defaulting to five. `loadingText` supplies the status label.

In server-search mode, existing settled options remain visible while the request is in flight. Loading rows appear only when there are no options to display.

### Field Loading

`fieldLoading` indicates that the field's initial value and options have not arrived. The control renders `AutocompleteSkeleton`, preserving the field label and label scale while replacing the interactive control with a unified skeleton.

The same skeleton is rendered when the component is inside the shared loading scope. This keeps the field from exposing an incomplete value while its surrounding data scope is loading.

### Empty and Creation States

When no options remain after resolution, the component displays `noOptionsText`. If `freeSolo` is enabled and text is present, it instead tells the user to press Enter to add the typed value.

`creatable` adds a `+ Create` option when text is non-empty and no option matches. `maxCreateLength` blocks creation and displays a maximum-length message when exceeded. The host is notified through `onCreateOption` after the new value is sent through `onChange`.

## Customization and Extensibility

The control exposes customization at several levels:

- `renderOption` replaces the default option row while receiving the option and its selected state.
- `renderTag` customizes the content displayed inside a selected tag.
- `startAdornment` overrides the selected option's icon in single-select mode.
- `dropdownClassName` and `className` extend the dropdown and field container styling.
- `noOptionsText`, `loadingText`, and `getLimitTagsText` customize user-facing copy.
- `onDeleteOption` adds a delete action to unselected rows. `isDeletingOption` disables those actions while deletion is in progress.
- `showClearAll`, `showChevron`, and `clearOnOpen` adjust interaction details without replacing the component.
- `labelVariant`, `error`, and `invalid` integrate the control with shared field presentation and validation styling.

When `renderOption` is supplied, the caller owns the row's internal visual content, but option selection remains handled by the surrounding row and `handleSelect` flow.

## Rendering and Layout

The field is rendered as a bordered anchor with a fixed minimum control height that increases at the medium breakpoint. The dropdown width follows the trigger width and is bounded by the available viewport height.

Popover placement uses viewport collision padding from `useViewportCollisionPadding` and an always-updated position strategy. This is particularly important on mobile, where the virtual keyboard can move the anchor while the list is open.

The option viewport is capped at 240 pixels and uses a Radix scroll area. Option rows use a minimum height rather than a fixed height so descriptions and custom content can expand without being clipped.

```mermaid
flowchart LR
    Anchor["Autocomplete field"] -->|"Trigger width"| Popover["Popover content"]
    Popover --> Collision["Viewport collision padding"]
    Popover --> Viewport["Scrollable option viewport"]
    Viewport --> Rows["Option rows or loading rows"]
    Anchor --> Tags["Visible tags"]
    Tags --> Overflow["Hidden-tag popup"]
```

## Validation and Accessibility Semantics

The field wrapper receives `error` and label information, while the anchor exposes `data-invalid` when `invalid` is true or an error message exists. This lets form-level behavior identify the invalid field and apply consistent styling.

The option list uses `role="listbox"` when it is displaying options. Each option uses `role="option"` and reports its selected state through `aria-selected`. Loading content is deliberately rendered as a loading region rather than as a listbox, preventing skeleton rows from being announced as selectable options.

The clear button and per-option delete buttons have explicit accessible labels. The hidden-tag overflow button reports its expanded state through `aria-expanded`.

The implementation prevents the popover from stealing focus when it opens and returns focus to the input. Clicking inside the field anchor is treated as an internal interaction rather than an outside click.

## Data Flow for Common Operations

```mermaid
flowchart TD
    Query["User input"] --> InputState["Input state"]
    InputState -->|"Client mode"| Filter["Filter options"]
    InputState -->|"Server mode"| SearchCallback["onSearchChange"]
    SearchCallback --> HostRequest["Host request lifecycle"]
    HostRequest --> ServerOptions["Updated options"]
    Filter --> OptionRows["Option rows"]
    ServerOptions --> OptionRows
    OptionRows --> Select["Selection handler"]
    Select --> ValueCallback["onChange"]
    Select --> Reset["Reset query"]
    Reset --> InputState
```

## Integration Guidance

Hosts should:

1. Keep `value` controlled and stable across renders.
2. Provide stable option values so selection toggling and remembered server selections behave predictably.
3. Debounce `onSearchChange` when it is connected to a remote endpoint.
4. Use `selectedOptions` for initial selections that are not guaranteed to appear in the first server response.
5. Use `fieldLoading` for initial field hydration and `loading` for subsequent option searches.
6. Use `renderOption` only when the default icon, label, and description layout is insufficient.
7. Supply `onDeleteOption` only when the user is authorized to remove an option, and use `isDeletingOption` to prevent duplicate actions.
8. Avoid combining server search with a caller-side expectation that `filterOptions` will run; server-search mode intentionally treats the supplied options as the already-filtered answer.

## Behavioral Edge Cases

- A selected value that is absent from `options` is still rendered using `selectedOptions`, remembered metadata, or a stringified fallback value.
- Clearing a selection reports both the selection change and the input reset through their respective callbacks.
- In multiple mode, reaching `maxItems` prevents additions and removes the input because no more values can be added.
- In single mode with `clearOnOpen: false`, the selected label is restored after Escape or close so the next open does not flash an unfiltered state.
- Creating a value respects trimming, empty-input checks, `maxCreateLength`, and `maxItems` before invoking the host callbacks.
- Option highlighting is reset synchronously when the option count changes, avoiding a stale highlighted index selecting a different row after results update.
- Disabled fields do not open, focus, clear, remove tags, or create values, and use disabled visual tokens across the control.

## Maintenance Notes

The module is implemented in the upstream `openframe-oss-lib` repository and consumed here through the pinned `@flamingo-stack/openframe-frontend-core` dependency. Changes to option resolution, loading behavior, shared tag measurement, or viewport positioning should therefore be evaluated as library behavior changes rather than as app-local behavior.

When modifying this module, preserve the distinction between:

- **Field loading** and **option loading**.
- **Client filtering** and **server-search answers**.
- **Selected display metadata** and **listed options**.
- **The main popover** and **the hidden-tag popup**.
- **Controlled input state** and **internal input state**.

These distinctions are central to predictable behavior for remote option lists, preselected values, mobile layouts, and form validation.
