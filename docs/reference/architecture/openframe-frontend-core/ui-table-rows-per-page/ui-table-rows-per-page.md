# Ui Table Rows Per Page

The Ui Table Rows Per Page module provides the page-size selector used by paged tables. It renders the current row count as a compact link-style dropdown, exposes a radio-style choice for each supported page size, and reports the selected value to its host through a callback.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/table-rows-per-page.tsx).

## Purpose And Scope

Ui Table Rows Per Page isolates one concern in table pagination: allowing a user to choose how many rows a paged table displays at once. It does not fetch data, calculate page counts, move between pages, or own the selected page size. Those responsibilities remain with the host pagination state and the callback supplied through `onChange`.

The component has four inputs:

- `pageSize`: the currently selected number of rows per page.
- `options`: the available row-count choices.
- `onChange`: the callback invoked with the selected row count.
- `disabled`: whether the selector should be unavailable while the page is being read.

## Architecture Overview

The module is a thin presentation component layered over the shared `DropdownButton` primitive. The host owns pagination state; Ui Table Rows Per Page translates that state into dropdown items and sends user selections back to the host.

```mermaid
flowchart LR
    Host["Paged table host"] -->|"pageSize, options, onChange, disabled"| Rows["TableRowsPerPage"]
    Rows -->|"radio menu items"| Dropdown["DropdownButton"]
    Dropdown -->|"selected option"| Rows
    Rows -->|"onChange(selected page size)"| Host
```

### Runtime Dependencies

| Dependency | Role | Ownership |
| --- | --- | --- |
| `DropdownButton` | Renders the link-style trigger and the selectable menu. | Imported from the same UI component library. |
| `useMemo` | Memoizes the derived dropdown item list until its inputs change. | React. |
| Host pagination state | Supplies the current value and consumes changes. | The embedding table or pagination controller. |

The component does not directly depend on a network client, router, store, or data-fetching hook.

## Component Inventory

### `TableRowsPerPage`

`TableRowsPerPage` is the exported React client component. It derives one dropdown item per entry in `options`, marks the item matching `pageSize` as checked, and renders the resulting items through `DropdownButton`.

The trigger is configured with the following presentation and accessibility values:

- `variant="link"` and `size="wrap"` provide a quiet, compact control.
- `label` displays the current value as `"{pageSize} per page"`.
- `ariaLabel` identifies the control as `"Rows per page: {pageSize}"`.
- `align="end"` aligns the menu to the end of the trigger.
- A fixed height and spacing class keep the control consistent with table pagination layouts.
- `disabled` is passed through so the host can prevent interaction during a read or refresh.

### `TableRowsPerPageProps`

`TableRowsPerPageProps` defines the public contract:

| Property | Type | Meaning |
| --- | --- | --- |
| `pageSize` | `number` | Current page size shown in the trigger and used to mark the selected item. |
| `options` | `readonly number[]` | Page sizes offered by the menu. |
| `onChange` | `(pageSize: number) => void` | Notification sent after a menu option is selected. |
| `disabled` | `boolean` | Prevents selection while the host is reading or updating table data. |

The type intentionally accepts a read-only array, allowing callers to provide literal or otherwise immutable option lists without copying them first.

## Data Flow

The component uses a controlled-value pattern. `pageSize` is not changed locally when an option is clicked. Instead, the click handler calls `onChange(option)`, and the host must provide the new `pageSize` on a subsequent render.

```mermaid
flowchart TD
    State["Host page-size state"] --> Props["TableRowsPerPage props"]
    Props --> Build["Build one item per option"]
    Build --> Mark["Mark option equal to pageSize as checked"]
    Mark --> Menu["Render DropdownButton menu"]
    Menu --> Choice["User chooses a row count"]
    Choice --> Callback["Call onChange(option)"]
    Callback --> State
```

This flow keeps the selector synchronized with the table's authoritative pagination state. If the host rejects or delays an update, the trigger continues to display the last supplied `pageSize`.

## Item Construction

On each render, the component memoizes this derived structure with `useMemo`:

1. Iterate over `options`.
2. Convert each numeric option to a string identifier.
3. Format the visible label as `"{option} per page"`.
4. Set `type` to `radio`.
5. Set `checked` when the option equals the current `pageSize`.
6. Create an `onClick` handler that passes the option to the public `onChange` callback.

The memoized value is recalculated when `options`, `pageSize`, or `onChange` changes. A stable `options` reference and stable callback can therefore avoid rebuilding the menu items when unrelated parent state changes.

## Interaction States

### Normal State

The trigger displays the current page size and opens the available row-count choices. The matching option is represented as checked in the radio menu.

### Disabled State

When `disabled` is `true`, the value remains visible, but the disabled state is forwarded to `DropdownButton`. The module does not introduce a separate loading indicator or alter the supplied page size.

### Selection State

Selecting an option invokes `onChange` with the numeric value from `options`. The component does not validate, sort, deduplicate, or clamp the options. Those policies belong to the caller that constructs the option list.

### Empty Options

The implementation maps the supplied array directly. If `options` is empty, the dropdown receives an empty item list; no fallback page sizes are added by this module.

### Current Value Not Offered

The checked flag is computed with strict numeric equality. If `pageSize` does not match any entry in `options`, no item is marked checked, while the trigger still displays the supplied `pageSize`.

## Accessibility And Semantics

Ui Table Rows Per Page delegates menu semantics and keyboard behavior to `DropdownButton`, while supplying component-specific labeling and selection metadata:

- The trigger's accessible label includes the current page size.
- Each option is represented as a radio item, making the single selected page size explicit.
- The visible label and accessible label both expose the current value.
- Disabled behavior is communicated through the shared dropdown primitive rather than simulated in a click handler.

Consumers should provide meaningful numeric options and should avoid presenting a `pageSize` that cannot be selected unless that state is intentional.

## Integration Pattern

A host typically keeps the page size in its own state and passes a handler that updates the query, request parameters, or table model. The following example illustrates the contract without prescribing a particular state-management library:

```tsx
<TableRowsPerPage
  pageSize={pageSize}
  options={[10, 20, 50, 100]}
  disabled={isLoading}
  onChange={nextPageSize => {
    setPageSize(nextPageSize);
    setPage(1);
  }}
/>
```

The reset to page one in this example is host behavior. Ui Table Rows Per Page only emits the selected number.

## Process Flow

The complete interaction between the host, selector, and dropdown is:

```mermaid
sequenceDiagram
    participant Host as Paged table host
    participant Rows as TableRowsPerPage
    participant Menu as DropdownButton
    Host->>Rows: Provide current pageSize and options
    Rows->>Rows: Derive radio items with useMemo
    Rows->>Menu: Render label, aria label, and items
    Menu-->>Rows: User selects an option
    Rows->>Host: Call onChange(selected page size)
    Host->>Host: Update pagination state and data request
    Host->>Rows: Render the updated pageSize
```

## Design Considerations

- **Controlled state:** The host remains the source of truth, which prevents the control from diverging from the table's actual page size.
- **Small API surface:** The module only handles page-size presentation and selection, so it can be reused with client-side or server-side pagination.
- **Stable derived items:** `useMemo` avoids recreating the item array unless the relevant inputs change.
- **Numeric contract:** Options and callback values remain numbers, while only dropdown identifiers and labels use strings.
- **Delegated behavior:** Menu layout, interaction, and disabled semantics are provided by `DropdownButton`, keeping this module focused.

## Testing And Maintenance Guidance

When changing this module, verify at least the following behavior:

1. The trigger displays the supplied page size in its visible label.
2. The trigger's accessible label includes the same page size.
3. Every option becomes a radio item with the expected numeric label.
4. Only an option strictly equal to `pageSize` is checked.
5. Selecting an option calls `onChange` with a number, not its string identifier.
6. The disabled property reaches the dropdown control.
7. Changing `options`, `pageSize`, or `onChange` rebuilds the derived item list.
8. Empty options and a page size absent from the options list do not cause the component to invent fallback values.

Changes to the imported `DropdownButton` contract should be reviewed alongside this module because its rendering and interaction behavior are delegated to that primitive.

## Source And Ownership

The documented implementation belongs to the OpenFrame OSS Library rather than this application repository. OpenFrame OSS Frontend consumes the library artifact and runs this component in its web application. Consult the [verified source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/table-rows-per-page.tsx) when diagnosing behavior that is not visible from the integration contract above.
