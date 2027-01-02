# Table Rows Per Page Ui

The Table Rows Per Page Ui module provides the compact page-size selector used by paged tables. It renders the current row count as a quiet link-style dropdown, presents the configured page-size options as a radio menu, and reports a selection through a callback.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. In this repository, it is consumed as part of the frontend component library rather than implemented locally.

## Purpose And Responsibilities

Table Rows Per Page Ui has one focused responsibility: let a user choose how many rows a paged table should display on each page.

It is responsible for:

- Displaying the current value in the format `N per page`.
- Providing the accessible label `Rows per page: N` to the dropdown trigger.
- Converting numeric options into radio-style dropdown items.
- Marking the option matching `pageSize` as checked.
- Calling `onChange` with the selected numeric page size.
- Preventing interaction while `disabled` is true.
- Keeping the menu aligned to the end of the trigger and applying the compact pagination styling.

It does not own pagination state, load table data, calculate page boundaries, or persist the selected page size. The host component owns those concerns and supplies the current value and callback.

## Source And Ownership

The module is defined in the OpenFrame OSS Library source file [`table-rows-per-page.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/table-rows-per-page.tsx).

| Item | Value |
| --- | --- |
| Exported component | `TableRowsPerPage` |
| Exported contract | `TableRowsPerPageProps` |
| Artifact | `@flamingo-stack/openframe-frontend-core` |
| Implementation language | TypeScript with React JSX |
| Rendering mode | Client component |
| Direct UI dependency | `DropdownButton` from the same UI package |

## Architecture Overview

The module is a controlled presentation component. A paged-table container provides the page size, available options, disabled state, and change handler. Table Rows Per Page Ui transforms those inputs into menu items and delegates visual rendering and menu behavior to `DropdownButton`.

```mermaid
flowchart LR
    Host["Paged Table Host"] -->|"pageSize, options, disabled"| Rows["Table Rows Per Page Ui"]
    Host -->|"onChange callback"| Rows
    Rows -->|"radio menu items"| Dropdown["Dropdown Button"]
    Dropdown -->|"selected option"| Rows
    Rows -->|"onChange selected size"| Host
```

The component does not fetch data or directly update a table. Selecting an option only invokes the callback supplied by the host. The host can then update its pagination state and request or render the appropriate page.

## Component Contract

`TableRowsPerPageProps` defines the complete public API:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `pageSize` | `number` | Yes | Current number of rows per page. It appears in the trigger label and determines the checked item. |
| `options` | `readonly number[]` | Yes | Numeric row counts offered by the menu. The component preserves the array order when creating menu items. |
| `onChange` | `(pageSize: number) => void` | Yes | Callback invoked with the selected numeric option. |
| `disabled` | `boolean` | Yes | Disables the dropdown while the page is being read or otherwise cannot be changed. |

The contract intentionally does not expose a custom label, icon, alignment, or menu-item renderer. Those choices are part of the component's pagination-specific presentation.

## Rendering Behavior

The rendered trigger uses the following fixed presentation properties:

- `variant="link"`, producing a quiet text-oriented control.
- `size="wrap"`, allowing the trigger to fit its content.
- `align="end"`, positioning the menu against the end of the trigger.
- A compact height, spacing, horizontal padding, and `text-h6` class through the component's class name.
- The visible label `${pageSize} per page`.
- The accessible trigger label `Rows per page: ${pageSize}`.
- The supplied `disabled` value.

Each entry in `options` becomes a radio menu item with:

- An identifier equal to the option converted to a string.
- A label in the form `N per page`.
- `type: 'radio'`.
- `checked: true` only when the option equals `pageSize`.
- An `onClick` handler that calls `onChange(option)`.

```mermaid
flowchart TD
    Inputs["Component Props"] --> Map["Map Numeric Options"]
    Map --> Item["Create Radio Menu Item"]
    Item --> Match{{"Option Equals Current Page Size?"}}
    Match -->|"Yes"| Checked["Set Checked True"]
    Match -->|"No"| Unchecked["Set Checked False"]
    Checked --> Menu["Dropdown Button Menu"]
    Unchecked --> Menu
    Menu -->|"User Selects Option"| Callback["Call onChange With Number"]
```

## State And Data Flow

Table Rows Per Page Ui has no internal React state. Its displayed value is derived from `pageSize`, and its menu contents are derived from `options` and `pageSize`.

The data flow is:

1. The host renders the component with the current page size.
2. The component maps the available numeric options into dropdown item objects.
3. The option equal to the current page size is marked as checked.
4. The dropdown displays the label and menu.
5. The user selects a menu item.
6. The item handler calls the host's `onChange` callback with the selected number.
7. The host updates its own pagination state and re-renders the component with the new `pageSize`.

```mermaid
sequenceDiagram
    participant Host as Paged Table Host
    participant Rows as Table Rows Per Page Ui
    participant Menu as Dropdown Button
    Host->>Rows: Provide current page size and options
    Rows->>Rows: Build memoized radio items
    Rows->>Menu: Render label and menu items
    Menu-->>Rows: User selects a page size
    Rows-->>Host: Call onChange with selected number
    Host->>Host: Update pagination state or data request
    Host->>Rows: Render with the new page size
```

## Memoization And Reconciliation

The menu-item array is created with React `useMemo`. It is recalculated when any of these dependencies changes:

- `options`
- `pageSize`
- `onChange`

When none of those references or values change, the component reuses the previously created item array. This keeps the menu description stable during unrelated parent renders. The optimization does not change the controlled behavior: a changed `pageSize` still produces a new checked state, and a changed `options` reference produces a new menu.

The callback captured by each item is the `onChange` function and its corresponding numeric option. The callback is not invoked during render; it runs only after the dropdown reports a user click.

## Interaction And Accessibility

The component delegates menu interaction to `DropdownButton`, while supplying the semantics needed for a page-size control:

- The trigger has an accessible name that includes the current page size.
- Options use radio item semantics, allowing the menu to communicate that exactly one current page-size choice is selected.
- The checked state is derived from the controlled `pageSize` prop.
- Disabled state is passed to the trigger so users cannot change the page size while the host is reading the page.
- Numeric values are retained in the change callback even though item identifiers and labels are strings.

A host should keep `pageSize` synchronized with the value accepted by `onChange`. If the host does not update the prop after a selection, the menu can continue to show the previous value as selected because this component does not maintain a local fallback state.

## Process Flow For A Page-Size Change

```mermaid
flowchart TD
    Start["User Opens Page Size Menu"] --> Read["Read Current Page Size"]
    Read --> Choose["Choose Numeric Option"]
    Choose --> Emit["Invoke onChange"]
    Emit --> Host["Host Updates Pagination State"]
    Host --> Reload["Host Re-reads or Re-renders Table Data"]
    Reload --> Refresh["Component Receives New pageSize"]
    Refresh --> End["Trigger Shows New Rows Per Page"]
```

The module itself ends at the callback boundary. Data reloading and page-index decisions belong to the consuming pagination flow. For example, a host may choose to preserve the current page when possible or reset to the first page when a smaller page size is selected; the component does not impose either policy.

## Integration Guidance

A host should provide a stable set of positive page-size choices and a `pageSize` value that corresponds to one of those choices. The simplest integration pattern is:

```tsx
<TableRowsPerPage
  pageSize={pageSize}
  options={[10, 20, 50, 100]}
  onChange={setPageSize}
  disabled={isLoading}
/>
```

The example assumes the host's state setter accepts a number and that the host uses `isLoading` to prevent overlapping page-size changes. In an application with server-side pagination, `onChange` commonly updates query parameters and starts a new request. In an application with client-side pagination, it commonly updates the page-size state used by the table's slicing logic.

## Edge Conditions And Invariants

The component relies on the host to provide coherent inputs:

- If `options` is empty, the dropdown receives an empty menu.
- If `pageSize` is not present in `options`, no radio item is checked, although the trigger still displays the supplied page size.
- Duplicate values in `options` create duplicate identifiers and duplicate labels, so options should normally contain unique values.
- The component does not validate that values are positive integers.
- `disabled` blocks interaction but does not alter the displayed value or generated menu items.
- The component does not clamp, sort, or otherwise normalize the options.

These behaviors keep the component predictable and leave pagination policy and validation with the consuming table implementation.

## Relationship To Pagination Controls

Table Rows Per Page Ui is the page-size portion of a larger pagination experience. It can appear beside page-navigation arrows in a pagination container, but it does not implement those arrows, page-index calculations, cursor handling, or result-count text. The host pagination component coordinates those concerns and uses this module when changing the number of rows per page is supported.

This separation allows the same control to work with different table implementations while keeping the page-size interaction consistent across the frontend.

## Testing Considerations

Tests for consumers or the component should verify the observable contract rather than internal memoization details:

1. The current page size is visible as `N per page`.
2. The accessible trigger name includes the current page size.
3. Every supplied option appears with the expected label.
4. Only the option equal to `pageSize` is checked when the inputs are coherent.
5. Selecting an option calls `onChange` once with a number, not a string identifier.
6. A disabled control does not allow a page-size selection.
7. Updating `pageSize` changes the visible label and checked item.
8. Updating `options` replaces the available choices.

## Summary

Table Rows Per Page Ui is a small, controlled adapter between pagination state and the shared dropdown primitive. It transforms numeric page-size options into an accessible radio menu, exposes the current selection, and delegates state changes to its host. Its lack of internal state makes the ownership boundary explicit: the table or pagination container decides what a page-size change means, while this module provides the consistent user interface for making that choice.
