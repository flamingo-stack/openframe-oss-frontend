# Data Attribution Ui

The Data Attribution Ui module provides consistent attribution for data that originates in another system or is synchronized from an external mirror. It exposes a general-purpose `DataAttribution` line, source-specific branding through `DataSyncIcon`, and a conditional `DataSyncLine` wrapper that coordinates source metadata, loading states, responsive layout, and optional actions.

The implementation is supplied by the OpenFrame Frontend Core artifact and is consumed by this repository's web application. The verified source file is [`data-attribution.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-attribution.tsx).

## Purpose And Scope

Data Attribution Ui solves two related presentation problems:

- `DataAttribution` renders a stable, human-readable statement such as “Data from a source” followed by the last successful update time.
- `DataSyncLine` adapts synchronization metadata into that statement, selecting the correct brand mark and suppressing the line when no supported synchronization record is available.
- Loading behavior preserves the eventual layout by rendering skeleton text and a placeholder mark instead of removing the line while data is being read.
- An optional action can be placed at the end of either attribution form, for example a control that downloads the represented data.

The module is presentational. It does not fetch data, perform synchronization, or initiate the supplied action. Hosts provide synchronization metadata and decide whether an attribution line should be stated for a page.

## Module Architecture

The module has three public components and one internal loading representation:

```mermaid
flowchart TD
    Host["Page or feature host"] --> SyncLine["DataSyncLine"]
    Host --> Attribution["DataAttribution"]
    SyncLine --> SyncIcon["DataSyncIcon"]
    SyncLine --> Attribution
    Attribution --> Skeleton["DataAttributionSkeleton"]
    SyncLine --> LoadingScope["Loading scope"]
    Attribution --> LoadingScope
    SyncIcon --> BrandMarks["Supported brand marks"]
```

### Public Components

| Component | Role | Primary inputs |
| --- | --- | --- |
| `DataAttribution` | Renders a source name, update status, and optional action. | `icon`, `source`, `lastUpdated`, `action` |
| `DataSyncIcon` | Resolves a supported synchronization source to its standard brand mark. | `source`, optional `size` |
| `DataSyncLine` | Converts optional synchronization metadata into an attribution line and controls visibility, loading, and placement. | `sync`, `loading`, `stated`, `inline`, `action` |

`DataAttributionSkeleton` is intentionally not exported. It is used by both exported line components so loaded and loading states share the same structural layout.

## Data And Type Contracts

### `DataAttributionProps`

`DataAttribution` accepts the following contract:

- `icon?: ReactNode` — an optional source mark. The caller controls the mark's size.
- `source: string` — the display name of the system from which data is read.
- `lastUpdated: string | null` — an ISO instant representing the last successful synchronization, or `null` when synchronization has never completed.
- `action?: ReactNode` — an optional trailing control supplied by the host.

When `lastUpdated` is present, the component formats it through the shared `formatDate` utility. When it is absent, the visible value is `Never`.

### `DataSyncLine` Inputs

`DataSyncLine` accepts an optional `DataSync` value and the following presentation controls:

- `sync?: DataSync | null` — synchronization metadata. The implementation reads `sync.source` and `sync.syncedAt`.
- `loading?: boolean` — an explicit loading signal, defaulting to `false`.
- `stated?: boolean` — indicates that the host expects a synchronization line for the page, defaulting to `true`.
- `inline?: boolean` — keeps the generated line in the caller's row when `true`; otherwise, places it in a full-width right-aligned wrapper.
- `action?: ReactNode` — an optional trailing control passed to the attribution or skeleton line.

The source label is not supplied directly to `DataSyncLine`. It is derived from the shared `DATA_SYNC_SOURCES` mapping, while the icon is derived from the module's supported source registry.

### Supported Synchronization Sources

The source registry includes the following keys and brand components:

| Source key | Display mark |
| --- | --- |
| `clickup` | ClickUp |
| `hubspot` | HubSpot |
| `github` | GitHub Classic |
| `openframe` | OpenFrame |
| `stripe` | Stripe |
| `quickbooks` | QuickBooks |

A synchronization record whose source is not in this registry is treated as unsupported by `DataSyncLine` and does not render a line.

## Rendering And Layout

`DataAttribution` renders a responsive line with three conceptual regions:

1. A source region containing the optional icon and the text `Data from {source}`.
2. A responsive middle separator represented by a centered dot. The separator is hidden below the `content-sm` breakpoint.
3. An update region containing `Last updated: {date}` or `Last updated: Never`.
4. An optional action region after the update region.

Below the `content-sm` breakpoint, the source and update regions stack vertically. At the breakpoint and above, they align horizontally. `DataSyncLine` adds a full-width, right-aligned wrapper by default, allowing the line to occupy its own row without requiring every host to recreate that layout.

```mermaid
flowchart LR
    Source["Source mark and source name"] --> Separator["Responsive dot separator"]
    Separator --> Updated["Last updated value"]
    Updated --> Action["Optional action"]
    Source --> SmallScreen["Stacked below content-sm"]
    Source --> LargeScreen["Inline at content-sm and above"]
```

The component uses shared design tokens and utility classes for text colors, spacing, typography, and tool marks. The module therefore centralizes the semantic wording while allowing the application design system to control its visual treatment.

## Data Flow

The loaded data path is deliberately small:

```mermaid
sequenceDiagram
    participant Host as Host page
    participant Line as DataSyncLine
    participant Registry as Source registries
    participant Attribution as DataAttribution
    participant Formatter as Date formatter
    Host->>Line: Provide sync metadata and presentation flags
    Line->>Registry: Resolve source label and brand icon
    Registry-->>Line: Return supported source presentation
    Line->>Attribution: Pass icon, source, syncedAt, and action
    Attribution->>Formatter: Format syncedAt when present
    Formatter-->>Attribution: Return display date
    Attribution-->>Host: Render attribution line
```

The important boundary is that `DataSyncLine` owns source resolution and visibility, while `DataAttribution` owns generic wording and date presentation. A host that already has a source name can use `DataAttribution` directly and does not need to construct a `DataSync` object.

## Loading Behavior

Loading behavior is coordinated through `useLoadingScope` and the explicit `loading` prop:

- `DataAttribution` checks the loading scope first. If the scope is active, it renders the internal skeleton instead of loaded content.
- `DataSyncLine` considers itself loading when either its `loading` prop or the shared loading scope is active, but only when `stated` is `true`.
- A stated line remains visible during loading even when no synchronization object is available yet.
- An unstated line remains hidden during loading and after loading.
- The skeleton keeps the source and update regions in the same structural positions as the loaded line.
- A caller-provided icon remains visible while loading. If no icon is supplied, a placeholder uses the standard tool-mark dimensions.
- A caller-provided action is rendered in the skeleton but marked inert, so the page's layout remains representative without exposing an active control during loading.

```mermaid
flowchart TD
    Start["DataSyncLine receives props"] --> Scope["Is loading scope active?"]
    Scope -->|"No"| Explicit["Is loading prop true?"]
    Scope -->|"Yes"| Stated["Is stated true?"]
    Explicit -->|"No"| Supported["Is sync present with a supported source?"]
    Explicit -->|"Yes"| Stated
    Stated -->|"No"| Hidden["Render nothing"]
    Stated -->|"Yes"| Skeleton["Render attribution skeleton"]
    Supported -->|"No"| Hidden
    Supported -->|"Yes"| Loaded["Render loaded attribution"]
```

This approach prevents a page from shifting when synchronization metadata arrives and allows a host to distinguish between “this page has a sync line, but it is still loading” and “this page has no sync line.”

## Component Interaction Details

### `DataAttribution`

`DataAttribution` is the generic presentation primitive. It does not inspect source keys and accepts any source string. Its behavior is therefore useful for systems that are not represented in the `DataSyncLine` registry, provided the host supplies an appropriate icon or omits one.

The component uses UTC-safe shared date formatting as described by its implementation comment. This keeps server-rendered and hydrated output consistent for the same ISO instant.

### `DataSyncIcon`

`DataSyncIcon` is a lookup adapter. It maps a `DataSyncSource` key to one of the standard generated brand icons and defaults the icon size to `16`. The `openframe` mark is specifically configured to read in the surrounding text color, allowing it to work across themes.

The function assumes the caller supplies a valid `DataSyncSource`. Runtime visibility filtering for optional synchronization records happens in `DataSyncLine`, before this resolver is used.

### `DataSyncLine`

`DataSyncLine` is the policy boundary for synchronization attribution:

1. Determine whether loading is active from the explicit prop or loading scope.
2. Apply `stated` to decide whether a loading placeholder should exist.
3. If not loading, require a synchronization record with a supported source.
4. Resolve the source display name and icon.
5. Render either a skeleton or a loaded `DataAttribution`.
6. Keep the line inline or wrap it in a full-width right-aligned container according to `inline`.

```mermaid
classDiagram
    class DataAttribution {
        +icon: ReactNode
        +source: string
        +lastUpdated: string|null
        +action: ReactNode
    }
    class DataSyncIcon {
        +source: DataSyncSource
        +size: number
    }
    class DataSyncLine {
        +sync: DataSync|null
        +loading: boolean
        +stated: boolean
        +inline: boolean
        +action: ReactNode
    }
    DataSyncLine --> DataSyncIcon : resolves mark
    DataSyncLine --> DataAttribution : renders line
    DataAttribution --> DataSyncIcon : accepts icon
```

## Integration Example

The following example shows the two supported integration styles. It uses only the props and source keys defined by the module.

```tsx
import { DataAttribution, DataSyncLine } from '@flamingo-stack/openframe-frontend-core';

export function ImportedRecordsMeta({ sync }: { sync: DataSync | null }) {
  return (
    <>
      <DataSyncLine sync={sync} stated inline />
      <DataAttribution
        source="Internal export"
        lastUpdated={null}
      />
    </>
  );
}
```

In an application, import the `DataSync` type from the package's data-sync types module when constructing the complete example. The `DataSyncLine` call should receive metadata from the host's existing synchronization or API state rather than attempting to fetch it itself.

## Accessibility And Interaction

- The loading skeleton is marked `aria-hidden="true"` because it conveys visual progress rather than usable content.
- The separator dot is also hidden from assistive technology with `aria-hidden="true"`; it is decorative punctuation.
- The optional action remains the host's responsibility. `DataAttribution` only places it, and `DataSyncLine` makes it inert while the attribution line is loading.
- Source and update text are rendered as ordinary text, preserving a straightforward reading order for assistive technologies.

## Dependency Boundaries

The module is part of `@flamingo-stack/openframe-frontend-core`, which this repository consumes at the pinned package preview version recorded in the repository ecosystem metadata. The component itself depends on shared package facilities for:

- Data synchronization source names and the `DataSync` contract.
- Class-name composition through `cn`.
- ISO date formatting through `formatDate`.
- Generated brand marks for supported systems.
- Unified loading skeletons and tool-mark sizing.
- Loading-scope state through `useLoadingScope`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["OpenFrame Frontend Core"]
    Package --> Attribution["Data Attribution Ui"]
    Attribution --> SyncTypes["Data sync types"]
    Attribution --> Format["Date formatting"]
    Attribution --> Brands["Generated brand marks"]
    Attribution --> Loading["Loading scope and skeletons"]
    Attribution --> Styles["Shared design tokens"]
```

The repository also consumes `async_nats` and `openframe_common`, but neither is referenced by the provided Data Attribution Ui source file. They are runtime dependencies of the wider application rather than direct dependencies of this presentation module.

## Operational Considerations

- Use `DataSyncLine` when a page's data is explicitly mirrored from one of the supported systems and the page wants consistent source labeling.
- Set `stated={false}` when a host's page variant does not have a synchronization line. This prevents a loading scope from introducing a placeholder that will never resolve.
- Use `inline={true}` when the surrounding layout already controls the row. Leave it false when the attribution should occupy its own right-aligned row.
- Pass `lastUpdated={null}` to `DataAttribution` when the source has never successfully synchronized; do not substitute a fabricated date.
- Supply actions that are safe to render in an inert loading state, because the same action node is included in the skeleton layout.
- Add a new source only when its `DataSyncSource`, `DATA_SYNC_SOURCES` label, and brand icon are available in the shared package contract. Otherwise, `DataSyncLine` will intentionally omit it.

## Source Reference

The implementation and inline behavior documentation are maintained in the OpenFrame OSS Library source file:

- [`data-attribution.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-attribution.tsx)
