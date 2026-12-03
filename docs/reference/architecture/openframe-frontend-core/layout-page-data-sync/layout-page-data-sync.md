# Layout Page Data Sync

The Layout Page Data Sync module provides the page-level coordination layer for displaying where a page's records are mirrored from and when the mirror was last read. It separates page layout from list data fetching: a page renders one shared sync row, while the list that owns the endpoint response reports its current `DataSync` value through a hook.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by this application's frontend at runtime. Its implementation is in [`page-data-sync.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-data-sync.tsx).

## Purpose and Scope

The module solves four related layout problems:

- It gives a page one consistent location for data-attribution content, normally the first row beneath the page title and aligned to the right.
- It lets a list report data-source and synchronization metadata without requiring the page shell to know how the list fetched its records.
- It prevents layout shift by showing a temporary skeleton when a mirrored list has not reported on its first paint.
- It supports lists rendered independently, such as embedded list views, by allowing them to detect whether a page-level provider exists.

The module does not fetch data, determine synchronization status, or define the available source labels and icons. Those responsibilities belong to the page's list and the shared data-attribution components.

## Module Components

| Component | Role |
| --- | --- |
| `PageDataSyncProvider` | Owns page-level state and exposes the reporting function through React context. |
| `PageDataSyncRow` | Renders the page-level `DataSyncLine`, including its loading and inline behavior. |
| `usePageDataSync` | Reports a list's `DataSync` result and loading state to the nearest provider. |
| `DataSync` | Describes the source system and the last successful mirror read. |
| `DataSyncLine` | Shared presentation component that renders a skeleton or source attribution line. |

## Architectural Role

A page that owns mirrored records typically composes the provider around its layout children. The row is rendered near the title, while the list below calls the reporting hook. React context carries the list's result upward without coupling the layout component to a particular list implementation.

```mermaid
flowchart TD
    Page["Page Layout"] --> Provider["PageDataSyncProvider"]
    Provider --> Row["PageDataSyncRow"]
    Provider --> List["Data-Bearing List"]
    List --> Hook["usePageDataSync"]
    Hook --> Provider
    Row --> Line["DataSyncLine"]
    Line --> Attribution["Source And Last-Read Display"]
```

The implementation is intentionally small: the provider is the state boundary, the row is the presentation boundary, and the hook is the reporting boundary.

## Data Model

`DataSync` contains the metadata needed to present a mirror status:

| Field | Type | Meaning |
| --- | --- | --- |
| `source` | `DataSyncSource` | The system from which the page's records are mirrored. The shared presentation layer maps this value to a label and icon. |
| `syncedAt` | `string \| null` | An ISO instant representing the mirror's last successful read, or `null` if the mirror has never completed a read. |

The reporting hook also accepts a separate `loading` boolean. This distinction is important: `sync` describes the known result, while `loading` describes whether the list is still obtaining or resolving that result.

## Provider State Machine

The provider uses two initial states depending on whether the page says its records are mirrored:

- A stated page begins in `NOT_REPORTED`, with `sync: null` and `loading: true`.
- A non-stated page begins in `EMPTY`, with `sync: null` and `loading: false`.

A list report replaces the initial state. If no list reports during the initial commit, a zero-delay timer changes `NOT_REPORTED` to `EMPTY`, preventing a skeleton from remaining indefinitely on pages whose list does not expose synchronization metadata.

```mermaid
stateDiagram-v2
    [*] --> NotReported: "stated=true"
    [*] --> Empty: "stated=false"
    NotReported --> Reported: "List reports sync or no sync"
    NotReported --> Empty: "No report after commit"
    Reported --> Reported: "List updates sync or loading"
    Reported --> Empty: "List unmounts"
    Empty --> Reported: "List reports sync or no sync"
```

The provider's `stated` value remains separate from the state object. This allows the row to distinguish “this page does not claim to have mirrored data” from “the mirrored data has not been reported yet.”

## Render And Reporting Flow

The normal mirrored-page flow is:

1. The page mounts `PageDataSyncProvider` with its default `stated` value of `true`.
2. The provider initializes its state to `NOT_REPORTED`.
3. `PageDataSyncRow` renders a loading line through `DataSyncLine`, reserving the row beneath the title.
4. The list calls `usePageDataSync(sync, loading)`.
5. The hook reports a normalized state containing the source, timestamp, and loading flag.
6. The provider updates its context value.
7. The row rerenders as either a source attribution line or nothing when the list reports no source.

```mermaid
sequenceDiagram
    participant Page as "Page"
    participant Provider as "PageDataSyncProvider"
    participant Row as "PageDataSyncRow"
    participant List as "Data-Bearing List"
    participant Line as "DataSyncLine"
    Page->>Provider: "Mount provider"
    Provider->>Row: "Expose loading state"
    Row->>Line: "Render skeleton"
    List->>Provider: "Report DataSync and loading"
    Provider->>Row: "Publish updated state"
    Row->>Line: "Render attribution or no line"
```

## `PageDataSyncProvider`

`PageDataSyncProvider` accepts two props:

| Prop | Default | Description |
| --- | --- | --- |
| `stated` | `true` | Indicates that the page's records are mirrored and that the page should reserve a sync row while the list reports its state. |
| `children` | Required | Page layout content that needs access to the provider. |

### State Initialization

When `stated` is `true`, the provider starts with:

```typescript
const NOT_REPORTED = { sync: null, loading: true };
```

When `stated` is `false`, it starts with:

```typescript
const EMPTY = { sync: null, loading: false };
```

The provider exposes the current state, the original `stated` flag, and a `report` function through a memoized context value. Memoization keeps the context value stable when its meaningful inputs have not changed.

### Initial Commit Fallback

The provider schedules a zero-delay task in an effect. If the state is still exactly `NOT_REPORTED` when that task runs, it changes the state to `EMPTY`. This handles pages where:

- the list is not mounted;
- the list is not a sync-aware consumer; or
- the page uses the provider for a layout pattern but has no source to report.

The timer is cleaned up when the provider unmounts.

### Report Replacement

The provider's `report` function is the state setter returned by `useState`. It accepts either a complete `PageDataSyncState` object or a functional state update. The hook uses the object form for normal reports and the row cleanup uses the functional form indirectly through the provider's state setter behavior.

## `PageDataSyncRow`

`PageDataSyncRow` reads the nearest `PageDataSyncContext`. If no provider exists, it returns `null` and does not render a fallback line.

It passes the following values to `DataSyncLine`:

- `sync`: the latest reported synchronization metadata;
- `loading`: the provider's current loading flag;
- `stated`: whether the page claims to contain mirrored records; and
- `inline`: whether the row is being placed in a heading action slot.

### Standard Placement

With `inline={false}`, the shared line is rendered in its normal full-width, right-aligned presentation. This is the usual placement immediately below the page title.

### Inline Placement

With `inline={true}`, `PageDataSyncRow` passes the inline mode to `DataSyncLine`. This is intended for a heading action slot where the surrounding heading component controls placement.

### Non-Stated Pages

When `stated={false}`, the row still calls `DataSyncLine`, but wraps it in a `contents` container with the `data-loading-optional` attribute. This communicates that any line explicitly provided by the host is optional while loading. A non-stated page does not reserve a loading row solely because the provider exists.

## `usePageDataSync`

The hook signature is:

```typescript
usePageDataSync(sync: DataSync | null | undefined, loading: boolean): boolean
```

It performs three tasks:

1. It finds the nearest page provider.
2. It reports a normalized state whenever the source, timestamp, or loading flag changes.
3. It returns whether a provider was found.

### Normalization

The hook extracts the source and timestamp before reporting:

```typescript
const source = sync?.source ?? null;
const syncedAt = sync?.syncedAt ?? null;
```

If `source` is present, the hook reports `{ source, syncedAt }`. If no source is present, it reports `sync: null`. This means `undefined` and `null` are treated consistently as “no synchronization source.”

### Cleanup

The hook registers a cleanup effect that reports `EMPTY` when the consuming list unmounts or when its provider association changes. This prevents stale source information from remaining in the page row after the list is removed.

### Standalone Lists

When a list is rendered outside a provider, the hook returns `false` and performs no reporting. The list can use that return value to render its own `DataSyncLine`, which is useful for an embedded list that does not have a page title or page-level row.

```typescript
const hasPageSyncRow = usePageDataSync(sync, loading);

if (!hasPageSyncRow) {
  // Render a list-local data attribution line.
}
```

The hook does not itself render a line in standalone mode; the list remains responsible for choosing its fallback presentation.

## Rendering Rules

The effective display behavior can be summarized as follows:

| Page state | List report | Row behavior |
| --- | --- | --- |
| `stated=true` | Still loading or not yet reported | Show the sync skeleton. |
| `stated=true` | Reports a source | Show source and last-read attribution. |
| `stated=true` | Reports no source | `DataSyncLine` receives no sync and may render nothing. |
| `stated=false` | Still loading | Do not reserve a required loading row. |
| `stated=false` | Explicitly reports a source | Show the optional attribution line. |
| No provider | Any | Page row returns `null`; a list-local fallback may be used. |

`DataSyncLine` additionally decides whether the source has a known icon and presentation mapping. The page-data-sync module forwards state; it does not duplicate that mapping.

## Integration Patterns

### Mirrored Page With Separate List

Use a provider when the title block and the data list are separate components:

```tsx
<PageDataSyncProvider>
  <PageLayout>
    <PageHeading>Records</PageHeading>
    <PageDataSyncRow />
    <RecordsList />
  </PageLayout>
</PageDataSyncProvider>
```

The list should call the hook at the point where its endpoint result and loading state are available:

```tsx
function RecordsList() {
  const { data, isLoading } = useRecords();
  usePageDataSync(data?.sync, isLoading);

  return <RecordsTable records={data?.records ?? []} />;
}
```

### Non-Mirrored Page

Use `stated={false}` when the page authors its records rather than mirroring them:

```tsx
<PageDataSyncProvider stated={false}>
  <PageLayout>
    <PageHeading>Local Records</PageHeading>
    <PageDataSyncRow />
    <LocalRecordsList />
  </PageLayout>
</PageDataSyncProvider>
```

The provider does not create a loading placeholder for this page. A host may still report a source explicitly, but the resulting line is optional.

### Standalone List Embed

A list that can be embedded independently can use the hook's boolean return value to select page-level or list-level presentation:

```tsx
function EmbeddableRecordsList() {
  const { data, isLoading } = useRecords();
  const hasPageRow = usePageDataSync(data?.sync, isLoading);

  return (
    <>
      {!hasPageRow && <DataSyncLine sync={data?.sync} loading={isLoading} />}
      <RecordsTable records={data?.records ?? []} />
    </>
  );
}
```

In a page composition, the shared row owns the attribution. In an isolated composition, the list owns it.

## Dependency Relationships

The module's direct runtime and type relationships are narrow:

```mermaid
flowchart LR
    SyncType["DataSync Type"] --> Hook["usePageDataSync"]
    Hook --> Context["Page Data Sync Context"]
    Context --> Provider["PageDataSyncProvider"]
    Context --> Row["PageDataSyncRow"]
    Row --> Line["DataSyncLine"]
    Line --> Presentation["Data Attribution Presentation"]
```

- `DataSync` supplies the source and timestamp contract.
- React context transports state between the list and the page row.
- `DataSyncLine` supplies the visible skeleton and attribution presentation.
- The page's data-fetching implementation supplies the actual `sync` and `loading` values.

## Lifecycle And Edge Cases

### No Report During Initial Mount

A stated provider initially shows a skeleton, but only until the post-commit fallback task runs. This avoids holding the page layout forever when no consumer reports.

### List Unmounts

The hook cleanup reports `EMPTY`. The page row therefore stops displaying the old list's source after navigation, conditional rendering, or list replacement.

### Source Changes

When the source or `syncedAt` value changes, the reporting effect runs again and the page row reflects the new metadata. Consumers should provide stable, semantically current values rather than mutating an object without changing its fields.

### Loading Changes

A transition from loading to loaded, or back to loading during a refresh, is reported independently of the `DataSync` object. The row can therefore retain the known source while accurately reflecting the current fetch state according to `DataSyncLine` behavior.

### Missing Provider

`PageDataSyncRow` safely renders nothing outside a provider. `usePageDataSync` safely returns `false` outside a provider. This makes the components usable in both full-page and embedded compositions without throwing a context error.

### Multiple Reporting Lists

The provider exposes one page-level state and does not aggregate several lists. If multiple descendants call the hook, the most recent report wins and an unmounting consumer reports `EMPTY`. A page should therefore designate one list as the owner of the page-level synchronization status.

## Maintenance Guidance

When changing this module:

- Preserve the distinction between `NOT_REPORTED` and `EMPTY`; it is what prevents both layout shift and permanent loading placeholders.
- Keep source normalization in the hook so `null` and `undefined` produce the same page state.
- Keep cleanup behavior in the hook so stale attribution cannot survive list removal.
- Avoid moving data-fetching logic into the provider. The provider is a layout coordination primitive, not a query or cache layer.
- Keep presentation concerns in `DataSyncLine` and its data-attribution dependencies.
- Treat `stated` as a page contract. It controls whether the page reserves a required row, not whether a particular endpoint request is currently running.

## Testing Considerations

Tests for this module should cover the observable contract rather than React implementation details:

- A stated provider shows a loading row before the list reports.
- A list report displays the reported source and timestamp through the page row.
- A report with no source produces no required attribution line.
- A non-stated provider does not hold a required skeleton.
- A list rendered without a provider receives `false` from `usePageDataSync`.
- Unmounting a reporting list clears the page state.
- A provider with no reporting list eventually clears its initial loading state.
- Changes to `source`, `syncedAt`, and `loading` are propagated independently.

## Source Reference

The implementation and its authoritative comments are maintained in the OpenFrame OSS Library:

- [`page-data-sync.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-data-sync.tsx)
