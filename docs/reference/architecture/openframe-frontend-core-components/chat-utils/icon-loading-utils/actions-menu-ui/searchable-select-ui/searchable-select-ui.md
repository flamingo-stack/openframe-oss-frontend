# Searchable Select Ui

The Searchable Select Ui module provides a reusable, searchable option picker for OpenFrame frontend applications. It is implemented by the `SearchableSelect` React component in the OpenFrame frontend core library and consumed by applications through the pinned `@flamingo-stack/openframe-frontend-core` package.

The component combines a select-like trigger, a Radix popover, an auto-focused search field, list or grid option presentation, loading states, validation feedback, and optional server-side search. It is suitable for entity pickers such as users, devices, assignees, and icon selectors.

**Implementation source:** [searchable-select.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/searchable-select.tsx)

## Module Context

Searchable Select Ui is a child of the OpenFrame frontend component library's UI collection. The current frontend repository consumes the library artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

At runtime, the component is assembled from shared frontend-core primitives rather than owning its own data-fetching or persistence layer.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core"]
    Core --> Select["Searchable Select Ui"]
    Select --> Popover["Radix popover"]
    Select --> Primitives["Button, Input, FieldWrapper"]
    Select --> Loading["Loading and skeleton primitives"]
    Select --> Server["Server-search option helpers"]
```

## Responsibilities

Searchable Select Ui is responsible for:

- Presenting the current selection or a placeholder in a select-like trigger.
- Opening and closing a non-modal popover.
- Rendering a search input as the first element of the dropdown.
- Filtering local options by label and optional keywords.
- Delegating query changes to a caller for server-side search.
- Preserving a stable option list while server results are loading.
- Remembering the last seen representation of a selected server-side option.
- Rendering options as full-width rows or icon-oriented tiles.
- Communicating selection through `onValueChange`.
- Exposing disabled, validation, empty, and loading states.
- Supporting custom triggers and custom option renderers.
- Handling viewport collision padding and portal placement for mobile and constrained layouts.

It does not fetch data, debounce queries, mutate the option collection, or decide how selected values are persisted. Those behaviors remain with the host application.

## Architecture Overview

The component follows a controlled-value pattern. The host supplies `options` and `value`, while the component owns transient popover and search-input state.

```mermaid
flowchart TD
    Host["Host application"] --> Props["Searchable Select Props"]
    Props --> State["Open state and search state"]
    State --> Mode{{"Local or server search?"}}
    Mode -->|"Local"| Local["Filter label and keywords"]
    Mode -->|"Server"| Query["Call onSearchChange"]
    Query --> Settled["Use settled options"]
    Local --> Display["Display options"]
    Settled --> Display
    Display --> Choice["User selects an option"]
    Choice --> Change["Call onValueChange"]
    Change --> Host
```

### Runtime Building Blocks

| Building block | Role |
|---|---|
| `PopoverPrimitive.Root` | Controls the open state and receives close notifications. |
| `PopoverPrimitive.Trigger` | Wraps either the caller's trigger or the generated default button. |
| `PopoverPrimitive.Portal` | Renders the popover in the resolved portal container. |
| `PopoverPrimitive.Content` | Provides alignment, collision handling, animation, and the dropdown surface. |
| `Button` | Supplies the default trigger and option-row interaction styling. |
| `Input` | Provides the auto-focused search field. |
| `FieldWrapper` | Adds the default trigger's label and validation message. |
| `useSettledOptions` | Keeps server-search results stable during loading. |
| `useRememberedSelection` | Retains a selected option's last known label and icon when it falls out of the current server result. |
| `useViewportCollisionPadding` | Accounts for viewport and keyboard constraints when positioning the popover. |
| `usePortalContainer` | Selects the portal host used by the popover. |
| `LoadingRegion`, `LoadingItems`, `TextLineSkeleton` | Expose accessible loading status and row or tile placeholders. |

## Public API

The component's public contract is represented by `SearchableSelectProps` and the option shape used by it.

```typescript
interface SearchableSelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  keywords?: string[];
}

type SearchableSelectLayout = 'list' | 'grid';

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value?: string | null;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  loadingText?: string;
  isLoading?: boolean;
  loadingRows?: number;
  disabled?: boolean;
  trigger?: ReactNode;
  id?: string;
  label?: string;
  labelVariant?: 'default' | 'large';
  error?: string;
  layout?: SearchableSelectLayout;
  renderOption?: (option: SearchableSelectOption, isSelected: boolean) => ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
  contentClassName?: string;
  onSearchChange?: (query: string) => void;
}
```

### Option Values

- `value` is the stable value returned to `onValueChange`.
- `label` is displayed in the trigger and default option renderer.
- `icon` is optional content displayed before the label in list layout or above the label in grid layout. The default trigger also displays the selected option's icon.
- `keywords` adds searchable terms for local filtering. These terms are ignored in server-search mode because the server owns filtering.

### Trigger Behavior

When `trigger` is omitted, the component creates a select-like button. It includes:

- The selected icon, when available.
- The selected label or `placeholder`.
- A chevron that rotates while the popover is open.
- Invalid styling when `error` is truthy.
- A generated identifier for label association when `id` is not supplied.

A custom `trigger` is rendered through Radix's `asChild` trigger path. Custom triggers own their own selection display and label treatment; `label`, `labelVariant`, and `error` are applied to the generated default trigger only.

## Search Modes

### Local Search

Local search is active when `onSearchChange` is absent. The component trims and lowercases the query, then retains options whose labels or keywords contain the query. An empty query returns the supplied `options` unchanged.

```mermaid
flowchart TD
    Input["Search input changes"] --> Normalize["Trim and lowercase query"]
    Normalize --> Empty{{"Query empty?"}}
    Empty -->|"Yes"| All["Use all options"]
    Empty -->|"No"| Match["Match label or keywords"]
    Match --> Results["Render filtered options"]
    All --> Results
```

Local filtering is synchronous and entirely client-side. The component does not debounce the input because there is no external request to coordinate.

### Server Search

Server search is active when `onSearchChange` is provided. In this mode:

1. Every search-field change updates local input state and calls `onSearchChange` with the raw query.
2. The supplied `options` are treated as the server's current answer, not as a complete local collection.
3. The component does not apply local label or keyword filtering.
4. `useSettledOptions` keeps the most recently settled list visible while a new answer is loading.
5. Loading rows are displayed only when there is no list to show.
6. Closing the popover with a non-empty query calls `onSearchChange('')` so the host can restore its unfiltered first page.
7. `useRememberedSelection` allows the default trigger to continue showing the last known label and icon when the selected value is absent from the current result page.

Debouncing, pagination, request cancellation, error handling, and result ownership belong to the caller.

```mermaid
sequenceDiagram
    participant User as User
    participant Select as Searchable Select Ui
    participant Host as Host search handler
    participant Data as Server or query layer
    User->>Select: Type a query
    Select->>Host: onSearchChange(raw query)
    Host->>Data: Fetch matching options
    Data-->>Host: Return options
    Host-->>Select: Update options and isLoading
    Select-->>User: Keep settled rows or show new results
    User->>Select: Pick option or close popover
    Select->>Host: onSearchChange(empty query)
```

## Rendering and Interaction Flow

The popover contains two regions:

1. A fixed search-field region with a search icon and auto-focused input.
2. A scrollable option region with a listbox role when it contains options or an empty status.

```mermaid
flowchart TD
    Trigger["Trigger clicked"] --> Open["Open non-modal popover"]
    Open --> Focus["Focus search input"]
    Focus --> Query["User enters query"]
    Query --> Render["Render local or server options"]
    Render --> Empty{{"Any options?"}}
    Empty -->|"No"| EmptyState["Render emptyText"]
    Empty -->|"Yes"| Options["Render rows or tiles"]
    Options --> Select["Click option"]
    Select --> Notify["Call onValueChange"]
    Notify --> Close["Close and clear query"]
    EmptyState --> Close
```

### Option Selection

Each default option is a button with `role="option"` and `aria-selected` matching the controlled `value`. Selecting an option:

1. Calls `onValueChange` with the option's `value`.
2. Closes the popover.
3. Clears the local search query during the close render.
4. Notifies the server-search callback with an empty query when a non-empty query was active.

The component does not optimistically change `value`; the host must update the controlled prop for the trigger and selected state to reflect the new choice.

### Custom Option Rendering

`renderOption` receives the option and a boolean indicating whether its value is selected. It replaces the default option content but not the surrounding option button, selection event, key, or ARIA state. This permits avatars, badges, secondary metadata, and domain-specific layouts while retaining the component's interaction model.

## Layout Modes

### List Layout

List layout is the default. Each option is a full-width row with optional icon, truncated label, and an accent check icon for the selected item. Loading uses eight skeleton rows by default.

### Grid Layout

Grid layout is intended for icon or visual pickers. Each option is a tile with the icon above a centered caption. Columns use an auto-fill grid with a minimum tile width of seven rem. Loading uses twelve skeleton tiles by default. The content width should generally be controlled through `contentClassName` so the desired column count can be achieved.

The empty state spans all grid columns, ensuring that status text is not constrained to one tile.

## State and Data Flow

| State or input | Owner | Effect |
|---|---|---|
| `value` | Host | Determines selected option and trigger text. |
| `options` | Host | Supplies local options or the latest server answer. |
| `isOpen` | Component | Controls popover visibility. |
| `search` | Component | Controls the search input and local filtering query. |
| `isLoading` | Host | Selects loading behavior and server-result stabilization. |
| `onValueChange` | Host callback | Receives the selected option value. |
| `onSearchChange` | Host callback | Enables server search and receives query lifecycle events. |
| `disabled` | Host | Prevents trigger interaction and popover opening. |
| `error` | Host | Adds invalid trigger styling and, with `errorSlot`, renders validation text. |

The component intentionally separates transient UI state from application state. This makes it reusable in forms and pickers where the selected value must be validated, serialized, or submitted by a parent component.

## Loading, Empty, and Validation States

### Loading

When loading rows are shown, the option region does not use a listbox role because it contains status content and hidden loading placeholders rather than selectable options. `LoadingRegion` supplies the accessible `loadingText` announcement, while each skeleton is marked as hidden from assistive technology.

In local-search mode, loading replaces the option display whenever `isLoading` is true. In server-search mode, existing settled options remain visible while a new response is pending; skeletons appear only when there are no options to display.

### Empty Results

When loading rows are not shown and no options remain, the component renders `emptyText`. In grid layout, the message spans the complete grid width.

### Validation

The default trigger uses `error` to set invalid styling. If the caller supplied the `error` property, including an explicitly undefined value, `FieldWrapper` is configured to reserve the error slot. This keeps aligned form fields consistent while allowing a custom trigger to manage its own label and validation presentation.

## Accessibility and Responsive Behavior

The implementation includes several accessibility-oriented behaviors:

- The default label is associated with the trigger through `htmlFor` and the generated or supplied `id`.
- The search input is auto-focused when the popover opens.
- Options expose `role="option"` and `aria-selected`.
- Loading uses an explicit status label rather than presenting skeleton rows as choices.
- Disabled state is passed to the default button and prevents Radix open-state handling.
- Labels and option names use truncation for constrained widths while retaining the full option label in a `title` attribute.

The popover uses viewport collision padding and an always-updating position strategy. These settings account for mobile virtual keyboards and scrolling while the search field is focused. The portal container is resolved through the shared `usePortalContainer` hook, which lets the host control overlay placement where necessary.

## Integration Guidance

Use local search when the option collection is already available in memory and is small enough to filter in the browser. Supply `keywords` for alternate names, stored identifiers, or icon keys that should match the visible label.

Use server search when the option collection is large, paginated, tenant-scoped, or expensive to load. The host should:

- Debounce `onSearchChange` before making requests.
- Treat an empty query as the request for the default or first page.
- Keep `options` and `isLoading` synchronized with the latest request.
- Preserve the controlled `value` even when the selected option is not in the current result page.
- Provide request cancellation or stale-response protection when queries can complete out of order.
- Supply `loadingRows` when the expected result size differs from the default list or grid count.

For a visual picker, select `layout="grid"`, provide option icons, and size the popover with `contentClassName`. For a compact toolbar or icon button, provide a custom `trigger` and render the selected state in that trigger.

## Operational Constraints

- The component requires a client-capable React environment because it uses state, generated identifiers, and browser interaction.
- The component depends on the frontend-core design system classes and primitives; replacing those primitives may change visual, loading, or accessibility behavior.
- The caller controls query timing and remote data lifecycle.
- The caller must update `value` after `onValueChange`; the component does not own selection persistence.
- `keywords` are useful only for local search.
- The default trigger can remember a selected server option only after that option has been observed in a supplied result set.
- The popover content has a bounded scroll region and may require an explicit width for grid layouts.

## Summary

Searchable Select Ui is a controlled, accessible selection primitive with two complementary search strategies. Its local mode provides immediate label and keyword filtering, while its server mode delegates query ownership to the host and protects the user experience during asynchronous result changes. Shared popover, field, loading, portal, and viewport utilities keep the component consistent with the broader OpenFrame frontend core system without coupling it to a particular entity or data source.
