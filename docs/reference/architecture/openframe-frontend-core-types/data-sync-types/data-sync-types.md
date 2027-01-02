# Data Sync Types

The Data Sync Types module defines the shared contracts used to describe where page records originate, when an external mirror was last refreshed, how sources are presented, and which channels can expose page data. It is supplied by the OpenFrame OSS Library frontend-core artifact and consumed by this repository's web application through the shared type package.

The module is intentionally runtime-light: it exports one source registry, one type guard, one display constant, and four TypeScript interfaces. The contracts are suitable for both server-safe response handling and frontend presentation.

## Module Location and Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in the application repository:

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/types/data-sync.ts`
- **Pinned dependency in this repository:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Verified source:** [Data Sync Types source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/data-sync.ts)

The source file documents these contracts as shared definitions for mirrored records, source rows, and data channels. No child module is listed for Data Sync Types in the supplied module tree.

## Responsibilities

Data Sync Types has four related responsibilities:

1. **Identify supported synchronization systems.** `DATA_SYNC_SOURCES` maps stable source keys to the names shown in the user interface.
2. **Validate source keys at runtime.** `isDataSyncSource` narrows unknown input to the `DataSyncSource` union when the value is a recognized key.
3. **Describe synchronization metadata.** `DataSync` pairs a source with the ISO timestamp of its last successful read.
4. **Describe source and export presentation.** `PicturedSource`, `DataLiveSources`, and `DataChannel` carry source imagery, aggregate source lists, and links to data access methods.

## Architecture Overview

The module sits at the boundary between external-system metadata, shared page responses, and UI presentation. The source registry is the canonical vocabulary; the remaining contracts reference or present that vocabulary without performing synchronization themselves.

```mermaid
flowchart LR
    Registry["DATA_SYNC_SOURCES registry"] --> Guard["isDataSyncSource runtime guard"]
    Registry --> Sync["DataSync metadata"]
    Sync --> SharedPage["Shared page response"]
    SharedPage --> SyncLine["Synchronization status line"]
    Sources["DataLiveSources aggregate"] --> SourcesRow["Sources row"]
    Pictured["PicturedSource presentation item"] --> Sources
    Channel["DataChannel access link"] --> SharedPage
```

The module does not connect to ClickUp, HubSpot, GitHub, OpenFrame, Stripe, or QuickBooks. It supplies the stable names and data shapes that an integration or host uses when reporting those systems.

## Supported Data Sources

`DATA_SYNC_SOURCES` is declared with `as const`, so both its keys and values retain literal types. The keys form the `DataSyncSource` union:

| Source key | Display name | Typical role in this module |
| --- | --- | --- |
| `clickup` | ClickUp | Identifies records mirrored from ClickUp |
| `hubspot` | HubSpot | Identifies records mirrored from HubSpot |
| `github` | GitHub | Identifies records mirrored from GitHub |
| `openframe` | OpenFrame | Identifies records mirrored from OpenFrame |
| `stripe` | Stripe | Identifies records mirrored from Stripe |
| `quickbooks` | QuickBooks | Identifies records mirrored from QuickBooks |

The key is the machine-facing value. The mapped string is the display-facing value. Consumers should use the registry instead of duplicating display labels so that synchronization marks, source rows, documentation hooks, and hosts remain consistent.

### Source Key Type

The source type is derived from the registry rather than maintained as a separate union:

```typescript
type DataSyncSource = keyof typeof DATA_SYNC_SOURCES;
```

This design keeps the runtime allowlist and compile-time type synchronized. Adding or removing a registry entry changes the accepted `DataSyncSource` values automatically.

## Runtime Validation

`isDataSyncSource(value: unknown): value is DataSyncSource` checks two conditions:

1. The input is a string.
2. The string is an own property of `DATA_SYNC_SOURCES`.

The implementation uses `Object.prototype.hasOwnProperty.call`, which avoids relying on a potentially shadowed property and checks only the registry's own keys. The type predicate also narrows the value for subsequent TypeScript code.

```typescript
if (isDataSyncSource(input)) {
  const displayName = DATA_SYNC_SOURCES[input];
  // input is narrowed to DataSyncSource here.
}
```

The guard rejects non-string values, unknown strings, inherited properties, and empty strings. It validates the source identifier only; it does not validate synchronization timestamps, network responses, or whether a source is currently available.

### Validation Flow

```mermaid
flowchart TD
    Input["Unknown input"] --> IsString{{"Is it a string?"}}
    IsString -->|"No"| Reject["Reject as an invalid source"]
    IsString -->|"Yes"| RegistryLookup["Check own key in DATA_SYNC_SOURCES"]
    RegistryLookup -->|"No"| Reject
    RegistryLookup -->|"Yes"| Accept["Accept and narrow to DataSyncSource"]
    Accept --> Display["Read display name from registry"]
```

## Core Contracts

### DataSync

`DataSync` represents synchronization metadata returned beside a shared page's records.

| Property | Type | Meaning |
| --- | --- | --- |
| `source` | `DataSyncSource` | The system from which the records were read |
| `syncedAt` | `string \| null` | ISO instant of the mirror's last successful read, or `null` if it has never run |

`source` must be one of the registry keys. `syncedAt` is deliberately represented as a string rather than a JavaScript `Date`, making the shape safe for transport and server-side use. Consumers should treat it as an ISO timestamp and format it at the presentation boundary.

A null timestamp is meaningful: it distinguishes a known source that has not completed a successful read from a source with an unavailable or malformed timestamp.

```typescript
const sync: DataSync = {
  source: 'github',
  syncedAt: '2026-01-15T10:30:00.000Z',
};

const neverSynced: DataSync = {
  source: 'stripe',
  syncedAt: null,
};
```

### PicturedSource

`PicturedSource` is the presentation shape for one source in a source row.

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `key` | `string` | No | Optional source or record identifier |
| `name` | `string` | Yes | Name displayed to the user |
| `avatarUrl` | `string \| null` | No | Avatar or site-icon URL, when available |

`PicturedSource` is intentionally less restrictive than `DataSync`: its `key` is optional and is a general string, while `name` is required. This allows a source row to display sources that may not map one-to-one with the synchronization registry or that are still loading.

The `avatarUrl` field has two absence states: it may be omitted or explicitly set to `null`. Presentation code should render a fallback when either state occurs.

### DataLiveSources

`DataLiveSources` summarizes all sources associated with a page while carrying only the first sources needed for immediate display.

| Property | Type | Meaning |
| --- | --- | --- |
| `total` | `number` | Total number of sources |
| `sources` | `PicturedSource[]` | The first sources, ordered with the best-known source first |

The `total` value and `sources` length are intentionally independent. A host can return a short list for rendering while using `total` to show that additional sources exist. The source-row presentation constant in the same file, `SOURCES_ROW_FACES`, is `4`; it indicates that a host displays up to four faces before a possible `+N` indicator.

```mermaid
flowchart LR
    SourceSet["All live sources"] --> Count["DataLiveSources.total"]
    SourceSet --> Ordered["Best-known sources first"]
    Ordered --> Preview["DataLiveSources.sources"]
    Preview --> FaceLimit["SOURCES_ROW_FACES = 4"]
    FaceLimit --> Row["Source row with optional +N indicator"]
```

### DataChannel

`DataChannel` describes a way to take page data away and the page that explains that method.

| Property | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | User-facing name of the channel, such as MCP, API, or RSS |
| `href` | `string` | Destination URL for the channel or its instructions |

The module does not constrain `label` to a fixed set. This allows a page to expose different channels without changing the shared type contract. Consumers should treat `href` as a navigable URL and apply their normal URL safety and navigation policies.

## Synchronization and Presentation Flow

The following flow shows how the contracts work together without implying that this module performs network activity.

```mermaid
sequenceDiagram
    participant Host as Shared page host
    participant Registry as Data Sync Types
    participant Page as Page response
    participant UI as Page presentation
    Host->>Registry: Validate source key
    Registry-->>Host: DataSyncSource or rejection
    Host->>Page: Attach DataSync metadata and live source data
    Page-->>UI: Return records, sync, sources, and channels
    UI->>Registry: Resolve display name from DATA_SYNC_SOURCES
    UI-->>UI: Render sync status, source faces, and channel links
```

A typical consumer flow is:

1. Receive an external or API-provided source identifier as unknown input.
2. Call `isDataSyncSource` before indexing `DATA_SYNC_SOURCES` or constructing `DataSync`.
3. Build `DataSync` with the validated key and an ISO instant or `null`.
4. Build `DataLiveSources` with the total count and the ordered display subset.
5. Render each `PicturedSource`, using an avatar or site icon when available and a fallback otherwise.
6. Render `DataChannel` links as the available data access options.

## Dependency Relationships

The module has no imports in the supplied implementation. Its dependency direction is therefore primarily contractual:

```mermaid
flowchart TD
    External["External source identifiers"] --> Guard["isDataSyncSource"]
    Guard --> SourceType["DataSyncSource"]
    SourceType --> DataSync["DataSync"]
    Registry["DATA_SYNC_SOURCES"] --> Labels["Display labels"]
    DataSync --> Status["Sync status presentation"]
    PicturedSource["PicturedSource"] --> LiveSources["DataLiveSources"]
    LiveSources --> SourcesRow["Sources row presentation"]
    DataChannel["DataChannel"] --> Access["Data access presentation"]
```

The module is part of the frontend-core type surface consumed by the web application. It complements, rather than replaces, integration clients, page data loaders, and UI components. Those consumers own fetching, ordering, timestamp formatting, link navigation, and error handling.

## Design Invariants

The following invariants are important when extending or consuming the module:

- **Registry is canonical:** source keys and visible names should be read from `DATA_SYNC_SOURCES` rather than duplicated.
- **Runtime and compile-time contracts agree:** `DataSyncSource` is derived from the registry, so registry changes affect both validation and typing.
- **Unknown data is validated before use:** external values should pass through `isDataSyncSource` before being used as registry keys.
- **Timestamps remain transport-safe:** `DataSync.syncedAt` is a string or `null`; conversion to a `Date` belongs at the consuming boundary.
- **Never-synced is explicit:** `null` means that a successful read has not occurred, not that the source is absent.
- **Preview lists may be truncated:** `DataLiveSources.total` can exceed `DataLiveSources.sources.length`.
- **Source imagery is optional:** missing or null `avatarUrl` must have a visual fallback.
- **Channels are extensible:** `DataChannel.label` is free-form so new delivery mechanisms do not require a type change.

## Extension Guidance

When adding a synchronization source:

1. Add a stable lowercase key and its display label to `DATA_SYNC_SOURCES`.
2. Confirm that all consumers can handle the new label and icon or avatar fallback.
3. Keep source validation based on `isDataSyncSource`; do not introduce a second allowlist.
4. Check any API or persistence layer that serializes source keys.
5. Update tests and fixtures in the consuming integration or page layer.

When changing a contract:

- Preserve the distinction between omitted, null, and populated `avatarUrl` values unless every consumer is updated.
- Preserve ISO-string transport semantics for `syncedAt`.
- Do not assume that `sources` contains every source when `total` is larger than the preview list.
- Treat changes to `DataSyncSource` as an integration-facing change because the union is derived from the public registry.

## Source Reference

The authoritative implementation and inline comments are available in the [OpenFrame OSS Library Data Sync Types source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/data-sync.ts).