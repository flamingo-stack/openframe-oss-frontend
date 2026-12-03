# Users List

The Users List area models and renders the directory user table. It keeps display concerns separate from filtering concerns: row cells consume a normalized `UserRow`, while filter state is converted into the directory query's filter input.

## Core Components

- `UserRow` is the row contract. Optional fields support skeleton rows during Relay loading.
- `UserCell` and `UserGridCell` render provider marks, avatars, names, role tags, and email values.
- `CustomerCell` and `CustomerGridCell` show the first claiming customer and summarize additional claims with a count.
- `StatusCell` and `StatusGridCell` render status tags, optional tooltips, and last sign-in information.
- `UserSelections` stores customer, status, and license selections.
- `UserFilterOptions` is produced by `useUserFilters` from server facet counts.

## Row Presentation

A user may have several provider accounts, customers, devices, groups, or licenses. The table intentionally compresses repeated values: the first item is displayed and additional items appear as `+N`. Customer tooltips retain the claim text so the compact row does not lose attribution.

Provider marks identify where the account lives. A missing email is distinct from a loading email: `null` is rendered as the shared empty-value marker, while `undefined` leaves the field in its loading state.

```mermaid
flowchart LR
    DirectoryRecord["Directory record"] --> UserRow["UserRow"]
    UserRow --> UserCell["Responsive user cell"]
    UserRow --> CustomerCell["Customer summary"]
    UserRow --> StatusCell["Status and sign-in"]
    UserRow --> Grid["Grid layout cells"]
```

## Filter State

`UserSelections` has three URL-facing arrays: `customer`, `status`, and `license`. `toFilter` returns `null` when all arrays are empty. Otherwise it emits only active blocks:

- Customer values become `organizationIds`.
- Status values are restricted to known `OrgUserStatus` values.
- License values become `skuIds`; the `NO_LICENSE` sentinel additionally sets `noLicense`.

`useUserFilters` queries `directoryUserFilters` using the current narrowing. The server counts each facet while excluding that facet's own selection, allowing the user to continue refining a funnel. `withSelected` re-adds selected values that are absent from the response with a zero count.

## Loading And Responsive Behavior

Cells call `useLoadingScope` and render the same structure with loading placeholders. This prevents layout shifts and lets the table render records containing only an `id`. The grid variants provide one-line representations for narrower layouts, while the regular cells can show secondary lines such as email or last sign-in.

## Operational Considerations

Keep filter serialization stable because the selection shape is stored in the URL. Any new filter must be represented in `UserSelections`, converted by `toFilter`, returned by the facet query, and labeled in `useUserFilters`. Preserve the distinction among absent, empty, and null values when changing row fields.
