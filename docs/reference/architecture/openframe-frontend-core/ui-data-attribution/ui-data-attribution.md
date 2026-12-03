# Ui Data Attribution

The Ui Data Attribution module provides shared attribution and synchronization status UI for pages that display data from another system. It exposes a compact `DataAttribution` line for a named source and a higher-level `DataSyncLine` that maps supported synchronization sources to brand marks, handles loading states, and optionally renders a page-provided action.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is verified in [data-attribution.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-attribution.tsx).

## Purpose and Scope

Ui Data Attribution standardizes how shared pages communicate two related facts:

- **Provenance:** which external or internal system supplied the displayed data.
- **Freshness:** when that data was last synchronized successfully, or that synchronization has never completed.

The module is presentation-only. It does not fetch data, perform synchronization, persist state, or decide whether a page should declare a synchronization source. The caller supplies the source, timestamp, optional icon, synchronization record, loading state, and action control.

## Architecture Overview

The module has two public presentation layers:

1. `DataAttribution` renders a single source-and-date line.
2. `DataSyncLine` adapts a `DataSync` record into `DataAttribution`, selects a standard source icon, and suppresses or preserves the line according to loading and declaration state.

```mermaid
flowchart TD
    Page["Shared Page"] --> SyncLine["DataSyncLine"]
    Page --> Attribution["DataAttribution"]
    SyncLine --> SyncRecord["DataSync record"]
    SyncLine --> SourceTypes["DataSync types and source labels"]
    SyncLine --> SourceIcons["Standard source brand marks"]
    SyncLine --> LoadingScope["Loading scope"]
    SyncLine --> Attribution
    Attribution --> DateFormat["UTC date formatting"]
    Attribution --> Skeletons["Loading skeleton primitives"]
    Attribution --> Action["Optional page action"]
```

## Component Inventory

| Component | Role | Main Inputs |
| --- | --- | --- |
| `DataAttribution` | Renders the literal attribution line for one source. | `icon`, `source`, `lastUpdated`, `action` |
| `DataAttributionProps` | Type contract for `DataAttribution`. | Source metadata and optional content |
| `DataAttributionSkeleton` | Internal layout-preserving loading representation. | Optional icon and action |
| `DataSyncIcon` | Resolves a supported `DataSyncSource` to its standard brand mark. | `source`, optional `size` |
| `DataSyncLine` | Conditionally renders a synchronization line from a `DataSync` record. | `sync`, `loading`, `stated`, `inline`, `action` |
| `DATA_SYNC_ICONS` | Internal source-to-icon registry. | Supported `DataSyncSource` keys |

`DataAttributionSkeleton` and `DATA_SYNC_ICONS` are implementation details and are not exported as public module components.

## Data Flow

A host page can use either the generic attribution component or the synchronization-aware wrapper. The synchronization-aware path first evaluates whether a line is declared and whether a supported synchronization record exists.

```mermaid
flowchart LR
    Input["Page inputs"] --> Declared{"Sync declared?"}
    Declared -->|"No"| Hidden["Render nothing"]
    Declared -->|"Yes"| Loading{"Loading?"}
    Loading -->|"Yes"| Skeleton["Render stable skeleton"]
    Loading -->|"No"| Record{"Supported sync record?"}
    Record -->|"No"| Hidden
    Record -->|"Yes"| Icon["Resolve source icon"]
    Icon --> Line["Render attribution line"]
    Skeleton --> Placement["Inline or right-aligned placement"]
    Line --> Placement
```

### Source Resolution

`DataSyncLine` uses the source key as a lookup into the internal icon registry. The supported keys are:

| Source key | Display label source | Brand mark |
| --- | --- | --- |
| `clickup` | `DATA_SYNC_SOURCES.clickup` | ClickUp |
| `hubspot` | `DATA_SYNC_SOURCES.hubspot` | HubSpot |
| `github` | `DATA_SYNC_SOURCES.github` | GitHub |
| `openframe` | `DATA_SYNC_SOURCES.openframe` | OpenFrame |
| `stripe` | `DATA_SYNC_SOURCES.stripe` | Stripe |
| `quickbooks` | `DATA_SYNC_SOURCES.quickbooks` | QuickBooks |

The visible source label is deliberately taken from `DATA_SYNC_SOURCES`, rather than being hard-coded in `DataSyncLine`. This keeps source identity and display naming centralized in the data-sync types module.

### Timestamp Handling

`DataAttribution` accepts an ISO instant or `null` through `lastUpdated`:

- A non-null timestamp is passed to `formatDate`.
- A `null` timestamp is displayed as `Never`.
- The component delegates date formatting to the shared formatting utility so server-rendered and hydrated output use the same UTC-oriented representation described by the implementation.

The component does not validate, normalize, or calculate synchronization age.

## Rendering Behavior

### `DataAttribution`

The normal output contains three conceptual regions:

1. An optional source icon followed by `Data from <source>`.
2. A responsive separator rendered as a middle dot on larger content widths.
3. `Last updated: <formatted date>` or `Last updated: Never`.

When `action` is present, it is appended as the final control region. The action remains owned by the calling page, allowing the same attribution line to accompany a download or other data-removal control without embedding that control's behavior in this module.

### `DataSyncLine`

`DataSyncLine` follows this decision process:

1. Read the ambient loading state with `useLoadingScope`.
2. Combine the explicit `loading` prop with the ambient loading state.
3. Require `stated` before showing a loading skeleton. This prevents a page that has declared no mirror from displaying an unexplained placeholder.
4. If the line is not loading, require a non-null `sync` record whose source is present in the supported icon registry.
5. Build either a skeleton or a populated `DataAttribution` line.
6. Render the line directly when `inline` is true; otherwise wrap it in a full-width container that right-aligns the line.

```mermaid
sequenceDiagram
    participant Page as Shared Page
    participant Line as DataSyncLine
    participant Scope as Loading Scope
    participant Registry as Source Registry
    participant Attribution as DataAttribution
    Page->>Line: Provide sync, loading, stated, inline, action
    Line->>Scope: Read ambient loading state
    Scope-->>Line: Loading status
    alt Declared source is loading
        Line->>Attribution: Render skeleton with action
        Attribution-->>Page: Stable placeholder line
    else Supported sync is available
        Line->>Registry: Resolve source icon
        Registry-->>Line: Brand mark
        Line->>Attribution: Render source and timestamp
        Attribution-->>Page: Populated attribution line
    else No declared or supported source
        Line-->>Page: Render nothing
    end
```

## Loading and Layout Stability

The loading path is designed to preserve the final line's geometry:

- `DataAttributionSkeleton` keeps the same responsive flex structure as the populated line.
- The source icon is preserved when supplied. If it is absent, `UnifiedSkeleton` uses the standard tool-mark class and rounded styling.
- `TextLineSkeleton` draws bars in place of the source name and date.
- The optional action is rendered in its real layout but marked `inert`, so its presence does not shift the line while it is loading and cannot be activated prematurely.
- The middle-dot separator remains hidden on narrow content widths and becomes visible at the `content-sm` breakpoint, matching the populated layout.

The ambient loading state comes from `useLoadingScope`. A caller can also force the loading presentation with the `loading` prop on `DataSyncLine`.

## Responsive Presentation

The styling constants define a compact responsive layout:

- `LINE_CLASS` creates a non-shrinking column on narrow content areas and switches to a row with centered items at `content-sm`.
- `ITEM_CLASS` groups the source mark and source text.
- `ACTION_CLASS` adds spacing before the action on larger content areas.
- `UPDATED_CLASS` applies secondary text styling to the freshness value.
- The default `DataSyncLine` wrapper uses `w-full justify-end`, placing a non-inline line at the end of its containing row.

The component uses design-system CSS variables and classes rather than exposing styling options through its public props. Consumers control placement through `inline` and provide their own action content when needed.

## Public API Reference

### `DataAttributionProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `ReactNode` | No | Source mark. The caller controls its size. |
| `source` | `string` | Yes | Human-readable system name. |
| `lastUpdated` | `string \| null` | Yes | ISO instant of the last successful sync, or `null` when no sync has completed. |
| `action` | `ReactNode` | No | One trailing page-provided control, such as a download action. |

### `DataSyncIcon`

```typescript
DataSyncIcon({
  source,
  size,
}: {
  source: DataSyncSource;
  size?: number;
}): ReactNode
```

`size` defaults to `16`. The function selects the icon associated with the supplied supported source.

### `DataSyncLine`

```typescript
DataSyncLine({
  sync,
  loading,
  stated,
  inline,
  action,
}: {
  sync?: DataSync | null;
  loading?: boolean;
  stated?: boolean;
  inline?: boolean;
  action?: ReactNode;
}): ReactNode
```

| Property | Default | Description |
| --- | --- | --- |
| `sync` | `undefined` | Synchronization record returned by the host page's endpoint. |
| `loading` | `false` | Explicitly requests the loading representation. |
| `stated` | `true` | Indicates that the host page expects a synchronization line. Set to `false` when the page has no declared mirror. |
| `inline` | `false` | Leaves the line in the caller's row instead of applying the default right-aligned wrapper. |
| `action` | `undefined` | Optional page-owned control rendered at the end of the line. |

## Integration Guidance

Use `DataAttribution` when the page already owns the source presentation or when the source is not represented by the standard synchronization registry. Use `DataSyncLine` when a page receives a `DataSync` record and should use the shared source marks and visibility rules.

A typical integration should:

1. Obtain the synchronization record from the page's existing data endpoint.
2. Set `stated` according to whether that page is expected to show mirror provenance.
3. Pass the endpoint's loading state through `loading` when it is not already represented by the ambient loading scope.
4. Pass the `DataSync` record through `sync` after the endpoint responds.
5. Provide an action only when the page has a meaningful, page-specific operation.
6. Choose `inline` based on the surrounding layout rather than duplicating the attribution markup.

The module should not be used as a synchronization client. It does not make network requests, retry failed syncs, or infer a source from arbitrary strings.

## Dependency Relationships

The implementation depends on the following library facilities:

```mermaid
flowchart TD
    DataSyncLine["DataSyncLine"] --> DataSyncTypes["types/data-sync"]
    DataSyncLine --> BrandIcons["Generated brand icons"]
    DataSyncLine --> LoadingScope["ui/loading-scope"]
    DataAttribution["DataAttribution"] --> FormatUtils["utils/format"]
    DataAttribution --> LoadingPrimitives["loading/unified-skeleton"]
    DataAttribution --> ClassNames["utils/cn"]
    DataAttribution --> ToolMark["platform/tool-badge-mark"]
```

- `types/data-sync` supplies `DATA_SYNC_SOURCES`, `DataSync`, and `DataSyncSource`.
- `utils/format` supplies `formatDate`.
- `utils/cn` combines conditional class names for the fallback icon skeleton.
- `loading/unified-skeleton` supplies `UnifiedSkeleton` and `TextLineSkeleton`.
- `ui/loading-scope` supplies the ambient loading-state hook.
- The generated brand icon modules supply the standard source marks.
- `platform/tool-badge-mark` supplies the fallback mark sizing class.

These dependencies are part of the upstream `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend. The repository ecosystem records that artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Accessibility and Interaction Notes

- The skeleton container uses `aria-hidden="true"` because it is a visual placeholder, not content to announce.
- The separator is also `aria-hidden="true"`; the adjacent text already communicates the relationship.
- The loading action is inert, preventing interaction while the attribution line is being read.
- The populated component does not add interactive behavior to the source or timestamp. Any interaction belongs to the optional action supplied by the caller.

## Testing Considerations

Tests for consumers of Ui Data Attribution should cover the decision boundaries rather than implementation styling details:

- A populated supported `sync` renders the expected source label, icon, and formatted timestamp.
- A `null` `syncedAt` renders `Never`.
- An unsupported source does not render a line when the component is not loading.
- `stated={false}` suppresses the loading skeleton as well as the populated line when no valid record is available.
- Explicit loading and ambient loading both produce the skeleton.
- `inline` changes placement without changing attribution content.
- An optional action is present in the populated state and inert in the skeleton state.
- Narrow and larger content widths preserve the intended column-to-row transition.

## Source Reference

The authoritative implementation for this module is the upstream file [openframe-frontend-core/src/components/ui/data-attribution.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/data-attribution.tsx).