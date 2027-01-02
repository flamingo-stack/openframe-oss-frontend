# Device Metadata And List Presentation

The Device Metadata And List Presentation module contains the device-focused transformations that sit between GraphQL data, URL state, and the user interface. It does not fetch devices or render a page. Instead, it gives device pages and device lists stable, presentation-ready values for three concerns:

- identifying the person associated with a device and explaining how that association was established,
- translating device-list URL filters into server query narrowing and consistent facet counts, and
- converting package-manager state into the ordered cards shown in a device's Tools tab.

The module is part of the device utilities area under `openframe-frontend-core-utils`, alongside action availability, command construction, menu and search presentation, and installer-link delivery utilities. The implementation is application-local and consumes shared frontend types, feature helpers, generated schema enums, and device package-manager data.

## Module Scope

The module exposes three primary contracts:

| Component | Responsibility | Main Consumer Concern |
| --- | --- | --- |
| `DevicePrimaryUser` and `readDevicePrimaryUser` | Read an inline Relay fragment and normalize primary-user metadata | Device page header and card presentation |
| `AgentVersionNarrowing` and related functions | Parse URL selections and construct list, facet, and outdated-client query inputs | Device list filtering and sorting |
| `PackageManagerCard` and `packageManagerCards` | Filter, order, and normalize package-manager records | Device Tools tab |

These utilities deliberately keep backend representations out of view-level code. The primary-user reader turns nested GraphQL records into a small display model. The agent-version functions reconcile legacy and current URL filter forms. The package-manager mapper separates eligibility and ordering rules from card rendering.

## Architecture Overview

```mermaid
flowchart TD
    GraphQLData["GraphQL device data"] --> PrimaryUserReader["readDevicePrimaryUser"]
    PackageManagerData["Device package-manager data"] --> PackageManagerMapper["packageManagerCards"]
    UrlState["Device-list URL state"] --> AgentParams["readAgentVersionParams"]
    AgentParams --> AgentNarrowing["agentVersionNarrowing"]
    SharedHelpers["Shared feature helpers"] --> AgentNarrowing
    SchemaEnums["Generated schema enums"] --> PrimaryUserReader
    SchemaEnums --> PackageManagerMapper
    PrimaryUserReader --> DevicePage["Device page presentation"]
    AgentNarrowing --> DeviceListQuery["Device list query inputs"]
    PackageManagerMapper --> ToolsTab["Tools tab cards"]
```

The module has three mostly independent paths. The primary-user and package-manager paths transform records already available to the client. The agent-version path transforms address state before a list query is issued. Their common design principle is normalization: callers receive a predictable shape even when backend data is incomplete, unknown to the current build, or still loading.

## Primary User Metadata

### Relay Fragment And Store Updates

`devicePrimaryUserFieldsFragment` is an inline Relay fragment on `Machine`. It reads:

- `use`, the device's declared use;
- `primaryUser.source`, `setAt`, and `setBy`;
- `primaryUser.person.id` and `primaryUser.person.displayName`; and
- `directorySources`, which identifies directories that know the device.

The fragment is intended to be spread by the device page query and by the three mutations that change the primary user. Because the mutation payloads contain the same fragment, Relay can update the device card and page header from its normalized store without an additional request.

### `DevicePrimaryUser` Display Contract

The exported interface reduces the GraphQL shape to four fields:

| Field | Meaning |
| --- | --- |
| `use` | The raw `MachineUse` value represented as a string. Keeping it as a string allows a newer backend value to pass through an older frontend build. |
| `person` | The selected person's identifier and display name, or `null` when no person is selected or the backend did not provide one. |
| `addedBy` | The most useful explanation of who or what established the association. |
| `addedOn` | The timestamp at which the association was set, or `null` when the directory does not provide a time. |

`readDevicePrimaryUser` returns an all-null association explanation when `primaryUser` is absent. This distinguishes an unassigned device from a partially populated assigned record while keeping the consumer logic simple.

### Attribution Precedence

When a primary user exists, the reader resolves `addedBy` using this precedence:

1. the technician name from `setBy`,
2. the linked directory name when the source is `DIRECTORY` and exactly one directory is available, or
3. the generic label for the primary-user source.

The directory branch intentionally requires exactly one directory. If several directories could have supplied the choice, the reader avoids presenting an incorrect directory attribution and falls back to the source label.

```mermaid
flowchart TD
    PrimaryUser["Primary user exists?"] -->|"No"| EmptyResult["Return use with null person, addedBy, and addedOn"]
    PrimaryUser -->|"Yes"| PersonResult["Copy person id and display name"]
    PersonResult --> Technician["Technician name available?"]
    Technician -->|"Yes"| TechnicianAttribution["Use technician name"]
    Technician -->|"No"| DirectoryCheck["Directory source with exactly one directory?"]
    DirectoryCheck -->|"Yes"| DirectoryAttribution["Use linked directory name"]
    DirectoryCheck -->|"No"| SourceAttribution["Use primary-user source label"]
    TechnicianAttribution --> CompleteResult["Return normalized primary-user model"]
    DirectoryAttribution --> CompleteResult
    SourceAttribution --> CompleteResult
```

## Device List Sorting And Agent Version Filtering

### Sorting

The list accepts one address-controlled sort override:

- `?sort=clientOutdated` produces descending `clientOutdated` order, placing outdated clients first.
- Any other value, including a missing value, produces descending `connectivity` order.

Connectivity is used instead of lifecycle status because a backend may assign the same `MANAGED` status to every managed device. Connectivity therefore gives the default list a meaningful online-first order.

`parseDeviceListSort` is intentionally closed over the supported values. Unknown sort values do not create arbitrary server inputs or appear as partially applied UI state; they safely return the default.

### Reading URL Filter State

Older URL state represents the outdated choice through the status filter value `DEVICE_FILTER_OUTDATED`. Newer state represents it through the agent-version group. `readAgentVersionParams` reconciles both forms:

1. retain only recognized agent-version option values,
2. remove the legacy outdated status from lifecycle statuses,
3. add the `OUTDATED` agent-version option when the legacy status was present and the option is not already selected, and
4. discard unknown values so the UI does not show a filter that has no corresponding option.

The legacy status is removed from the returned lifecycle statuses because it is a bridge representation, not a real `DeviceStatus`. The next filter change can then write the canonical agent-version form back to the address.

### Building Query Narrowing

`agentVersionNarrowing` starts with the selected lifecycle statuses, or the supplied defaults when none are selected. It then calls the shared `agentVersionStatuses` helper to determine the status universe relevant to agent-version facets.

When no agent-version option is selected, the returned `statuses` are the base statuses and no `clientOutdated` input is sent. When one or more options are selected:

- `statuses` becomes the facet-compatible status set,
- `clientOutdatedFilter` determines whether the server should receive `clientOutdated: true` or `clientOutdated: false`, and
- the property is omitted when the selected combination does not require a single boolean predicate, such as both sides being selected.

The returned `facetStatuses` is always the status universe used for the Outdated and Up to date counts. This keeps the counts aligned with the list, including while the user is changing filters.

```mermaid
flowchart LR
    Address["Address statuses and agent-version values"] --> ReadParams["readAgentVersionParams"]
    ReadParams --> BaseStatuses["Selected statuses or defaults"]
    BaseStatuses --> FacetStatuses["agentVersionStatuses"]
    ReadParams --> VersionPicks["Recognized agent-version picks"]
    VersionPicks --> Narrowing["agentVersionNarrowing"]
    FacetStatuses --> Narrowing
    Narrowing --> StatusInput["Server statuses input"]
    Narrowing --> OutdatedInput["Optional clientOutdated input"]
    Narrowing --> FacetInput["Facet count statuses"]
```

This design prevents three common inconsistencies: outdated-only views accidentally including archived or deleted devices, counts being calculated under different statuses than the list, and unsupported URL values appearing as active filters.

## Package Manager Cards

### Card Contract

`PackageManagerCard` is the display model for one package manager in the Tools tab:

- `type` preserves the schema enum value;
- `label` supplies the product-facing name;
- `pending` indicates that OpenFrame is installing the manager;
- `version` is the installed version, or `null` while installation is pending; and
- `versionChangedAt` is the installed-version timestamp, or `null` while installation is pending.

The labels intentionally follow the product language: `BREW` is displayed as `Homebrew`, while the software forms may use a shorter name such as Brew.

### Eligibility And Ordering

`packageManagerCards` returns no cards for `null` or `undefined`, covering both a backend that does not expose the field and data that has not been read yet. For a present collection, a manager receives a card only when:

- OpenFrame manages it on the device, and
- it is currently being installed or its state is `PRESENT`.

Managers that belong to another operating system, are unsupported, are disabled, are missing without an active installation, or failed installation are omitted. This keeps the Tools tab focused on usable or actively recoverable capabilities.

Cards are ordered as Chocolatey, WinGet, and Homebrew. The mapper uses a fixed order rather than backend response order, so the layout remains stable across devices and refreshes.

```mermaid
flowchart TD
    Managers["Package-manager records"] --> HasData["Collection available?"]
    HasData -->|"No"| NoCards["Return empty list"]
    HasData -->|"Yes"| Eligibility["Managed and installing or present?"]
    Eligibility -->|"No"| Omit["Omit manager"]
    Eligibility -->|"Yes"| Order["Order Chocolatey, WinGet, Homebrew"]
    Order --> Pending["Installing?"]
    Pending -->|"Yes"| PendingCard["Pending card with no version"]
    Pending -->|"No"| InstalledCard["Installed card with version and timestamp"]
```

## Component Interaction And Data Flow

The following sequence shows how the three transformations participate in their surrounding UI flows. The module does not own network requests; it receives records or URL values from higher-level device queries and hooks.

```mermaid
sequenceDiagram
    participant Query as Device query
    participant Relay as Relay store
    participant Reader as Primary-user reader
    participant List as Device-list controller
    participant Narrowing as Agent-version narrowing
    participant Tools as Tools-tab controller
    participant Cards as Package-manager mapper
    Query->>Relay: Store machine and package-manager data
    Relay->>Reader: Read inline machine fragment
    Reader-->>Query: Return normalized primary-user model
    List->>Narrowing: Pass URL statuses and agent-version picks
    Narrowing-->>List: Return statuses, optional clientOutdated, and facetStatuses
    List->>Query: Request device list with normalized inputs
    Tools->>Cards: Pass package-manager records
    Cards-->>Tools: Return eligible ordered cards
```

## Dependencies And Integration Boundaries

The module depends on the following integration boundaries:

- **Relay and generated GraphQL types:** The primary-user fragment uses `graphql` and `readInlineData`, with a generated fragment key enforcing the expected Relay reference shape.
- **Generated schema enums:** `PrimaryUserSource`, `PackageManagerState`, and `PackageManagerType` define backend-compatible discriminators.
- **Shared user presentation utilities:** Technician and directory attribution are delegated to `technicianName`, `primaryUserSourceLabel`, and `linkedSystemName` rather than reimplemented locally.
- **Shared feature helpers:** Agent-version status expansion and boolean filtering come from `agentVersionStatuses` and `clientOutdatedFilter`, with the shared agent-version constants defining valid options.
- **Device package-manager hook types:** The mapper accepts `DevicePackageManager` records produced by the device package-manager hook layer.
- **GraphQL scalar types:** `Instant` keeps timestamps consistent with the rest of the frontend data model.

The module does not own mutation behavior, URL writing, pagination, fetching, card rendering, or package-manager installation. Those responsibilities remain with the device page, list controller, hooks, and UI components that consume these contracts.

## Invariants And Edge Cases

- Unknown `MachineUse` values are preserved as strings rather than rejected.
- A missing primary user produces a complete, safe empty association model.
- Directory attribution is used only when one directory can be identified unambiguously.
- Unknown agent-version URL values are removed.
- The legacy outdated status is normalized into the agent-version group.
- Unknown sort values fall back to online-first connectivity sorting.
- Agent-version facet counts and list statuses share the same status basis.
- `clientOutdated` is omitted when the selected options do not represent one boolean side.
- Missing package-manager data yields no cards rather than a loading-state guess.
- Pending package-manager cards never display a stale version or version-change timestamp.
- Package-manager output is deterministic and independent of backend response order.

## Maintenance Guidance

When changing this module, preserve the separation between domain normalization and presentation. New backend enum values should generally remain forward-compatible where the current contract already uses strings, while new package-manager types require an explicit product label and ordering decision. Changes to URL filter semantics should update both the legacy compatibility logic and the facet-status calculation so address state, server results, and counts remain aligned.

Any change to the primary-user fragment should also be reviewed against the device page query and the mutations that update primary-user data. The fragment's store-update behavior depends on those operations selecting the same fields. Likewise, changes to package-manager eligibility should be checked against the Tools tab's loading, unsupported, failed, and installing states.
