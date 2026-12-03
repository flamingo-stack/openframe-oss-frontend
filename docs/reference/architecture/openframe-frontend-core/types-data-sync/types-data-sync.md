# Types Data Sync

The Types Data Sync module defines the shared contract for describing records mirrored from external systems. It provides the canonical source registry, a type guard for validating source identifiers, and the `DataSync` metadata shape used to report the last successful synchronization read.

The module is supplied by the OpenFrame Frontend Core library and consumed at runtime by applications such as `apps/web`. Its implementation is maintained in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/data-sync.ts).

## Module Scope

Types Data Sync is a small, shared type-and-validation boundary rather than a synchronization engine. It does not initiate reads, persist records, schedule jobs, or communicate with external providers. Instead, it standardizes the metadata that shared pages and their hosts exchange when records originate in another system.

The module has three core exports:

| Export | Kind | Purpose |
| --- | --- | --- |
| `DATA_SYNC_SOURCES` | Constant registry | Maps stable source identifiers to display names. |
| `DataSync` | Interface | Describes the source of mirrored records and the time of the last successful read. |
| `isDataSyncSource` | Type guard | Determines whether an unknown value is a valid `DataSyncSource`. |

## Architecture Overview

The module sits at the boundary between upstream synchronization metadata, shared page endpoints, and presentation components. The upstream system supplies or records synchronization state; a page endpoint returns that state beside its records; and shared UI components render the source name and timestamp.

```mermaid
flowchart LR
    Upstream["Mirrored External System"] --> Metadata["DataSync Metadata"]
    Metadata --> Endpoint["Shared Page Endpoint"]
    Endpoint --> Page["Shared Page"]
    Page --> Presentation["DataSyncLine or DataSyncIcon"]
    Registry["DATA_SYNC_SOURCES"] --> Presentation
    Registry --> Validation["isDataSyncSource"]
    Validation --> Endpoint
```

The source file documents this contract as being consumed by `DataSyncLine`, `DataSyncIcon`, the documentation hook, and hosts that answer a `sync` read. Those consumers are part of the OpenFrame Frontend Core library and are not reimplemented in this module.

## Source Registry

`DATA_SYNC_SOURCES` is the canonical allowlist of supported mirror sources. It is declared with `as const`, so TypeScript preserves both the exact keys and their literal display-name values.

| Source Key | Display Name |
| --- | --- |
| `clickup` | ClickUp |
| `hubspot` | HubSpot |
| `github` | GitHub |
| `openframe` | OpenFrame |
| `stripe` | Stripe |
| `quickbooks` | QuickBooks |

The keys are intended for serialized data and comparisons. The values are intended for user-facing display. Consumers should use the registry instead of duplicating provider labels, which keeps validation and presentation aligned.

### Source Identity

The source type is derived from the registry keys:

```typescript
type DataSyncSource = keyof typeof DATA_SYNC_SOURCES
```

This means a valid source is one of the six literal identifiers in the registry. Adding a source requires updating `DATA_SYNC_SOURCES`; the derived type then expands automatically.

## DataSync Contract

The `DataSync` interface represents synchronization metadata associated with a list of mirrored records.

```typescript
interface DataSync {
  source: DataSyncSource
  syncedAt: string | null
}
```

### `source`

`source` identifies the external or internal system from which the records are read. It must be a `DataSyncSource`, ensuring that the value corresponds to a key in `DATA_SYNC_SOURCES`.

### `syncedAt`

`syncedAt` is an ISO instant representing the mirror's last successful read. It may be `null` when the mirror has never run successfully. Consumers should therefore distinguish between:

- A timestamp, which indicates that at least one successful read has occurred.
- `null`, which indicates that no successful read has been recorded yet.

The interface does not impose a display format or timezone policy. Formatting belongs to the consuming page or presentation component.

## Validation Flow

External responses, URL parameters, persisted state, and other runtime inputs are not trusted by TypeScript alone. `isDataSyncSource` narrows an unknown value only when it is a string and an own property of `DATA_SYNC_SOURCES`.

```mermaid
flowchart TD
    Input["Unknown Runtime Value"] --> StringCheck{"Is the value a string?"}
    StringCheck -->|"No"| Invalid["Invalid DataSyncSource"]
    StringCheck -->|"Yes"| KeyCheck{"Is it an own registry key?"}
    KeyCheck -->|"No"| Invalid
    KeyCheck -->|"Yes"| Valid["Narrowed DataSyncSource"]
    Valid --> Build["Build or Accept DataSync"]
```

The check uses an own-property lookup rather than accepting arbitrary inherited properties. This keeps the runtime validation aligned with the registry-derived type.

## Data Flow

A typical data path for a shared page is:

1. A mirror reads records from a configured source.
2. The host records the time of the successful read, or leaves it unset when no successful read has occurred.
3. The page endpoint returns records together with a `DataSync` value under its synchronization metadata.
4. The page passes the metadata to shared presentation components.
5. The presentation layer resolves the source key through `DATA_SYNC_SOURCES` and formats `syncedAt` for the user.

```mermaid
sequenceDiagram
    participant Mirror as Mirror
    participant Host as Page Host
    participant API as Page Endpoint
    participant UI as Shared Page UI
    Mirror->>Host: Read records from source
    Host->>Host: Record successful read time
    UI->>API: Request records and sync metadata
    API-->>UI: Records plus DataSync
    UI->>UI: Resolve source display name
    UI-->>UI: Render source and last-read status
```

The contract does not define transport details, retry behavior, freshness thresholds, or error handling. Those concerns remain with the host, endpoint, and consuming UI.

## Consumer Guidance

### Rendering A Source Name

Use the registry to convert the stable source key into a display label:

```typescript
const sourceLabel = DATA_SYNC_SOURCES[sync.source]
```

This avoids exposing serialized keys such as `quickbooks` directly to users and preserves the product spelling for names such as GitHub and QuickBooks.

### Handling An Unsynced Source

A `null` `syncedAt` value is a valid state, not a malformed timestamp. Presentation code should provide an appropriate never-synced or unavailable state rather than attempting to parse `null`.

```typescript
const lastReadLabel = sync.syncedAt === null
  ? 'Not synced yet'
  : formatSyncTimestamp(sync.syncedAt)
```

The exact wording and timestamp formatting should be chosen by the consuming surface.

### Validating Runtime Data

Use the type guard before treating an unknown source as a `DataSyncSource`:

```typescript
function readSource(value: unknown): DataSyncSource | null {
  return isDataSyncSource(value) ? value : null
}
```

Validation of `syncedAt` is separate. The type guard validates only the source identifier; consumers that accept untrusted payloads should independently verify that a timestamp is either `null` or a valid ISO instant according to their API validation policy.

## Extension And Compatibility Rules

When introducing a new synchronization source:

1. Add a stable, lower-case key to `DATA_SYNC_SOURCES`.
2. Add the exact user-facing display name as its value.
3. Confirm that API producers emit the new key.
4. Confirm that consumers resolve labels through the registry.
5. Add coverage for valid and invalid runtime values in the consuming library.
6. Consider how an older client should behave when it receives a source key introduced by a newer server.

Because `DataSyncSource` is derived from the registry, source additions are compile-time visible to TypeScript consumers. Removing or renaming a key is a compatibility change for serialized payloads and should be coordinated with all producers and consumers.

## Operational Boundaries

Types Data Sync intentionally leaves the following responsibilities outside its scope:

- Scheduling or triggering synchronization jobs.
- Choosing the upstream provider or credentials.
- Persisting mirror state.
- Defining endpoint routes or response envelopes.
- Retrying failed reads.
- Determining whether a timestamp is fresh enough for a page.
- Formatting dates for a particular locale or timezone.
- Displaying icons, labels, or status lines.

This separation allows the same metadata contract to be used by different pages and hosts while keeping provider-specific behavior out of the shared type definition.

## Source Reference

The implementation and authoritative inline comments are maintained in the OpenFrame Frontend Core repository:

- [data-sync.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/data-sync.ts)

The Types Data Sync module is consumed through the pinned OpenFrame Frontend Core dependency, currently recorded for this application as `@flamingo-stack/openframe-frontend-core` version `0.0.977`.
