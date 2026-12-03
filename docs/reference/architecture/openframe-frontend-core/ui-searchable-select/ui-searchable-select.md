# Ui Searchable Select

The Ui Searchable Select module provides a reusable, select-style searchable dropdown for OpenFrame frontend applications. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and consumed at runtime by this repository's web application.

The component supports local filtering, server-backed search, list and grid presentations, custom triggers, custom option rendering, loading states, validation feedback, and responsive popover positioning.

## Module Role

Ui Searchable Select is a presentation and interaction component rather than a data-fetching component. Its host owns the option source and, when server search is enabled, the debounce and request lifecycle. The component owns the popover, search field, filtering or result presentation, selection state, loading presentation, and trigger synchronization.

The primary exported contract is `SearchableSelectProps`. The implementation also defines the option and layout types used by that contract:

- `SearchableSelectOption` describes an option's value, visible label, optional icon, and optional search keywords.
- `SearchableSelectLayout` is either `list` or `grid`.
- `SearchableSelectProps` configures the trigger, search behavior, rendering, loading state, validation, and selection callbacks.

## Source And Ownership

The implementation is supplied by the shared OpenFrame frontend library:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: [`searchable-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/searchable-select.tsx)
- Exported contract: `SearchableSelectProps`
- Runtime consumer in this repository: the web application

This repository consumes the library through the pinned package preview URL recorded in the repository ecosystem metadata. The component therefore follows the library's shared design-system primitives instead of defining application-specific popover, input, button, or loading behavior.

## Architecture Overview

The component is a controlled selection surface wrapped around a Radix popover. The host supplies options and receives the selected value through `onValueChange`. Internal state tracks only whether the popover is open and the current search text.

```mermaid
flowchart TD
    Host["Application host"] --> Props["SearchableSelectProps"]
    Props --> Select["SearchableSelect"]
    Select --> Trigger["Trigger button or custom trigger"]
    Select --> Popover["Radix popover"]
    Popover --> Search["Search input"]
    Popover --> Options["Option list or grid"]
    Popover --> Loading["Loading presentation"]
    Select --> Viewport["Viewport collision padding"]
    Select --> Portal["Portal container"]
    Options --> Change["onValueChange"]
    Change --> Host
```

### Internal Building Blocks

The implementation composes the following responsibilities:

- **Popover behavior:** Radix Popover controls opening, closing, alignment, portal rendering, and collision-aware placement.
- **Trigger presentation:** The shared `Button` component supplies the default field-like trigger. A caller can instead provide a complete custom trigger.
- **Field treatment:** `FieldWrapper` supplies the default label and validation message treatment.
- **Search input:** The shared `Input` component is rendered at the top of the popover and receives focus when the popover opens.
- **Option presentation:** Shared row buttons render options as list rows or grid tiles. `renderOption` can replace the default option contents.
- **Loading presentation:** `LoadingRegion`, `LoadingItems`, and `TextLineSkeleton` provide accessible status text and layout-matched loading rows or tiles.
- **Server-result stabilization:** `useSettledOptions` preserves a useful option list during a server request, while `useRememberedSelection` preserves the selected option's display data when it is absent from the current server response.
- **Responsive positioning:** `useViewportCollisionPadding` and `usePortalContainer` adapt the popover to viewport and application-shell constraints.

## Selection And Search Flow

The component has two distinct search modes. Without `onSearchChange`, search is local and is performed against the supplied option labels and keywords. With `onSearchChange`, the supplied options are treated as the server's current answer and are not filtered again in the component.

```mermaid
sequenceDiagram
    participant User
    participant Trigger as Searchable Select
    participant Host as Host component
    participant Server as Search endpoint

    User->>Trigger: Open dropdown
    Trigger->>Trigger: Focus search field
    User->>Trigger: Enter query
    alt Local search
        Trigger->>Trigger: Match label and keywords
        Trigger-->>User: Render filtered options
    else Server search
        Trigger->>Host: onSearchChange(query)
        Host->>Server: Debounced search request
        Server-->>Host: Matching options
        Host-->>Trigger: Updated options
        Trigger-->>User: Render server answer
    end
    User->>Trigger: Choose option
    Trigger->>Host: onValueChange(value)
    Trigger->>Trigger: Close and clear search text
```

## Local Search Behavior

Local search is enabled when `onSearchChange` is omitted.

1. The component trims and lowercases the query.
2. An empty query returns the original `options` array in its supplied order.
3. A non-empty query matches when the lowercased query occurs in `label`.
4. A query also matches any entry in `keywords`.
5. Matching is performed in the browser with no request or debounce behavior.

The `keywords` field is useful when the visible label differs from a stored identifier. For example, an option can display a human-readable label while also matching an internal key.

## Server Search Behavior

Server search is enabled by providing `onSearchChange`. In this mode:

- The component calls `onSearchChange` with the raw search field value on every change.
- Debouncing is intentionally the host's responsibility.
- The component treats `options` as the server's answer and does not apply local filtering.
- While loading, an existing result list remains visible when it is non-empty.
- If the answer is emptied during loading, the last settled list can remain visible through `useSettledOptions`.
- Loading rows are shown when there is no option list to display.
- Closing a non-empty search reports `''` to the host so the host can restore its unfiltered first page.
- The search text is cleared when the popover closes.
- The default trigger can continue showing the selected option's last observed label and icon when the current server page does not contain that option.

The component does not implement request cancellation, error handling, pagination, or debounce timing. Hosts should handle those concerns around `onSearchChange` and provide the resulting options and loading flag.

## Rendering Modes

### List Layout

`layout="list"` is the default. Each option is rendered as a full-width row containing, by default:

- The optional leading icon.
- A truncated label.
- A check icon for the selected option.

The list uses a listbox container and option roles so selection state is exposed through `aria-selected`.

### Grid Layout

`layout="grid"` presents options as tiles with an icon above a centered caption. The grid uses responsive columns based on a minimum tile width of seven rem. The popover width can be controlled with `contentClassName`; the implementation documentation specifically describes a width of 360 pixels as a useful size for three tiles.

Status messages span the full grid width. Loading tiles use a tile-shaped skeleton so the loading state does not shift the layout.

### Custom Option Rendering

`renderOption` receives the option and a boolean indicating whether it is selected. It replaces the default option contents while the component continues to provide the option button, selection role, click handling, and selected state.

Custom renderers should preserve a readable label and sufficient selected-state contrast because the component cannot infer accessibility details from arbitrary custom content.

## Trigger And Field Presentation

When `trigger` is omitted, the component renders a default field-like button with:

- The selected option's icon, when available.
- The selected option's label or `placeholder`.
- A chevron that rotates while the popover is open.
- Invalid styling when `error` is truthy.
- Disabled styling when `disabled` is true.

When `label` is provided, the default trigger is wrapped in `FieldWrapper`. The generated or caller-provided `id` is connected to the label through `htmlFor`. `labelVariant` can select the default or large label scale.

A custom `trigger` is rendered through Radix's `Popover.Trigger` with `asChild`. Custom triggers own their own label and selected-value presentation; the component does not add `FieldWrapper` around them.

The default trigger receives a generated identifier from `useId` when `id` is not supplied. Supplying `id` is appropriate when external form markup or test selectors need a stable identifier.

## Loading, Empty, And Validation States

### Loading

`isLoading` controls the loading state. The component uses eight default skeleton rows in list mode and twelve default skeleton tiles in grid mode. Hosts can override that count with `loadingRows`.

`loadingText` is passed to `LoadingRegion` for assistive technology. The visible skeleton items are marked as hidden loading content and do not act as selectable options.

### Empty Results

When loading rows are not shown and no options remain after local filtering or server result handling, the component renders `emptyText`. In grid mode, the status spans all columns.

### Validation

`error` supplies the visible validation message and causes the default trigger to render invalid styling. The implementation distinguishes between an omitted error prop and an explicitly provided one so `FieldWrapper` can reserve the error slot when needed.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Trigger activated
    Open --> Searching: Search text changes
    Searching --> Open: Options available
    Searching --> Loading: isLoading and no options
    Loading --> Open: Options settle
    Open --> Closed: Option selected
    Open --> Closed: Escape or outside click
    Closed --> Closed: Clear search text
```

The state model is intentionally small:

- `isOpen` controls the Radix popover.
- `search` controls the search input and local filtering.
- `value` is supplied by the host and is never internally committed as the source of truth.
- `options` and `isLoading` are supplied by the host.

Selecting an option calls `onValueChange` and then closes the popover. Closing also clears the internal query. A disabled component prevents the open-state callback from changing the popover state.

## Layout And Accessibility Details

The component uses several implementation details that are important when maintaining or extending it:

- The popover is non-modal, allowing the surrounding application shell to remain interactive according to Radix behavior.
- The search input receives `autoFocus` when the popover opens.
- The options container receives `role="listbox"` only when it contains actual options or an empty status. Loading content is presented through `LoadingRegion` instead of being misidentified as selectable options.
- Each option is a button with `role="option"` and an `aria-selected` value.
- The default label is associated with the default trigger through `htmlFor`.
- Long labels are truncated visually and retain the complete value through a title attribute in the default renderer.
- The popover uses `updatePositionStrategy="always"` and viewport collision padding so the option list can follow the input as a mobile keyboard changes the available viewport.
- Popover content is rendered through the configured portal container when one is available.

## Integration Guidance

A host should generally follow this ownership pattern:

1. Keep the selected value in host state.
2. Pass the selected value through `value`.
3. Persist changes received from `onValueChange`.
4. Pass stable option objects through `options`.
5. Use local search for small, already-loaded collections.
6. Use server search for large collections or data that should be queried remotely.
7. In server mode, debounce `onSearchChange`, set `isLoading`, and replace `options` with the response.
8. Provide `loadingRows` when the expected result shape is materially different from the defaults.
9. Use `contentClassName` when grid columns or a custom trigger require a known popover width.
10. Use `renderOption` only when the standard icon, label, and selected check presentation is insufficient.

A minimal local-search integration looks like this:

```tsx
<SearchableSelect
  options={options}
  value={selectedValue}
  onValueChange={setSelectedValue}
  placeholder="Choose a device"
  searchPlaceholder="Search devices..."
/>
```

A server-search host owns the asynchronous work around the component:

```tsx
<SearchableSelect
  options={searchResults}
  value={selectedValue}
  onValueChange={setSelectedValue}
  isLoading={isSearching}
  onSearchChange={handleSearchChange}
  placeholder="Choose a user"
  searchPlaceholder="Search users..."
/>
```

The examples show the component contract only. Request construction, debounce policy, response validation, and failure messaging remain application responsibilities.

## Dependency Relationships

Ui Searchable Select is a leaf-level UI module with shared infrastructure dependencies rather than a page-level feature dependency.

```mermaid
flowchart LR
    Select["Ui Searchable Select"] --> Radix["Radix popover"]
    Select --> Button["Shared button"]
    Select --> Input["Shared input"]
    Select --> Field["Field wrapper"]
    Select --> Loading["Loading primitives"]
    Select --> SearchState["Server search helpers"]
    Select --> Viewport["Viewport collision hook"]
    Select --> Portal["Portal container hook"]
    Select --> Icons["Generated icons"]
```

The component does not directly depend on domain modules such as customers, devices, tickets, or users. Those features can supply domain-specific option data and renderers without changing the selection control.

## Operational Considerations

- **Large option sets:** Prefer server search instead of passing a very large collection for local filtering.
- **Debounce:** Implement debounce in the host so request timing and cancellation match the host's data layer.
- **Stale selection display:** In server mode, retain stable identifiers and labels in host data where possible; the component's remembered-selection behavior is intended to bridge pages that omit the selected option.
- **Popover sizing:** Grid mode depends on the available content width. Set `contentClassName` when a predictable number of columns is required.
- **Mobile behavior:** Avoid overriding the popover positioning strategy or removing collision padding without testing virtual keyboards and narrow viewports.
- **Custom triggers:** A custom trigger must provide its own accessible name, selected-value display, and disabled semantics.

## Maintenance Boundaries

Changes to this module should preserve the separation between selection control and data source:

- Keep API and request orchestration outside the component.
- Preserve the controlled `value` and `onValueChange` contract.
- Keep server search from applying a second local filter.
- Preserve the close-time empty query notification for server search.
- Keep loading content out of the selectable listbox semantics.
- Preserve label-to-trigger association for the default trigger.
- Test both list and grid layouts when changing option markup or loading skeletons.
- Test custom triggers separately because they bypass the default field wrapper and default selection rendering.
