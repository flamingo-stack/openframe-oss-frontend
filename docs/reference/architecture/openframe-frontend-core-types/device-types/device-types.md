# Device Types

The Device Types module is the device-domain type contract for the OpenFrame web application. It defines the normalized device model used by device lists, device details, Fleet-backed inventory views, tool-connection status, enrollment metadata, and related UI surfaces.

The module is implemented in `apps/web/src/app/(app)/devices/types/device.types.ts`. Its central design is a unified, root-level `Device` shape: hardware, operating-system, connectivity, organization, inventory, policy, and integration data are represented as fields on one object rather than as nested provider-specific payloads.

## Responsibilities

The Device Types module provides:

- A single `Device` representation for list rows and detail views.
- Supporting types for software, vulnerabilities, compliance policies, users, batteries, geolocation, connections, and installed agents.
- Explicit status types for Fleet detail fan-out operations.
- Compatibility fields and aliases for data produced by older device APIs.
- GraphQL response and node shapes used at the boundary before data is normalized.
- A name-preserving partial device shape for contexts that only have some device fields.

It is a type-only module. It does not fetch data, transform payloads, validate runtime values, or render UI.

## Architecture Overview

```mermaid
flowchart TD
    Sources["Device and integration sources"] --> Boundary["GraphQL boundary"]
    Boundary --> Node["DeviceGraphQlNode"]
    Node --> Normalized["Unified Device"]
    Normalized --> Inventory["Software, batteries, users, and policies"]
    Normalized --> Connections["Tool connections and installed agents"]
    Normalized --> DeviceViews["Device lists and detail views"]
    Normalized --> FleetViews["Fleet-backed inventory and policy views"]
    Boundary --> Errors["GraphQlResponse errors"]
```

The source file models two related stages:

1. **Boundary data** — `GraphQlResponse<T>` and `DeviceGraphQlNode` describe data close to a GraphQL response.
2. **Application data** — `Device` and its supporting interfaces describe the normalized object consumed by the application.

The normalization boundary is intentionally represented by types rather than by a runtime mapper in this module. Consumers can select the fields they need while retaining a common contract.

## Core Device Model

### Device Identity And Naming

`Device` requires the following identity fields:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Application-level device identifier. |
| `machineId` | `string` | Machine identifier used by the device back end. |
| `hostname` | `string` | Host-reported name. |
| `displayName` | `string` | Display-oriented device name. |
| `nickname` | `string \| undefined` | User-defined name, preferred when present. |

The required `nickname` key is deliberate. Although its value may be `undefined`, every constructor must state the field. This prevents a partial source from silently omitting the name-selection decision and falling back to a hostname unexpectedly.

A device-like value that is incomplete but still preserves this naming contract can use `PartialNamedDevice`, which is equivalent to a partial `Device` plus a required `nickname` property.

### Hardware And Storage

Hardware fields support both detailed inventory and display-ready values:

- CPU identity and capacity: `cpu_brand`, `cpu_type`, `cpu_subtype`, `cpu_physical_cores`, and `cpu_logical_cores`.
- Memory: `memory` stores bytes, while `totalRam` may contain a formatted value such as `16.00 GB`.
- Hardware identity: `hardware_serial`, `hardware_vendor`, `hardware_model`, `hardware_version`, `serial_number`, `manufacturer`, and `model`.
- Storage: available space, total space, availability percentage, and `disk_encryption_enabled`.

Several fields overlap intentionally. The `hardware_*` and `serial_number` forms support inventory-oriented payloads, while `manufacturer`, `model`, and related aliases support existing device and UI contracts.

### Network And Connectivity

The model separates network identity from service connectivity:

- Network values include `primary_ip`, `primary_mac`, `public_ip`, `local_ips`, `ip`, and `macAddress`.
- Lifecycle state is represented by the required `status` field.
- Current reachability is represented independently by nullable `connectivity`.
- Timing fields include `uptime`, `last_seen`, `lastSeen`, `last_restarted_at`, `last_enrolled_at`, and `boot_time`.

`status` describes lifecycle values such as `PENDING`, `MANAGED`, `PENDING_DELETION`, `ARCHIVED`, and `DELETED`. The comments also preserve legacy `ONLINE` and `OFFLINE` values. `connectivity` describes the current online state and may be absent or `null` when the device has never reported; consumers should treat that condition as offline according to the source contract.

```mermaid
flowchart LR
    Lifecycle["Device status"] --> LifecycleMeaning["Lifecycle state"]
    Reachability["Device connectivity"] --> ReachabilityMeaning["Current online or offline state"]
    LastSeen["Last seen timestamps"] --> Freshness["Reporting freshness"]
    LifecycleMeaning --> DeviceState["Device state presentation"]
    ReachabilityMeaning --> DeviceState
    Freshness --> DeviceState
```

### Operating System And Agent Versions

Operating-system fields include both normalized and compatibility names:

- `platform`, `platform_like`, `os_version`, `build`, `code_name`, and `operating_system`.
- `osType`, `osVersion`, and `osBuild` for GraphQL and application-facing naming.
- `osquery_version`, `orbit_version`, and `fleet_desktop_version` for installed Fleet components.
- `agentVersion` and the legacy `version` alias for the OpenFrame agent version.

`clientOutdated` is a server-provided verdict. The type documentation explicitly says consumers must not derive it by comparing `agentVersion` with a local threshold.

`mdmStatus` carries the device MDM state when the device table is configured to include Windows MDM information. `scripts_enabled` indicates whether scripts are enabled for the device.

## Unified Supporting Types

### Software And Vulnerabilities

`Software` represents one software title from the Fleet host payload. It includes:

- Required identity: `id`, `name`, `version`, and `source`.
- Source values: `apps`, `chrome_extensions`, `vscode_extensions`, `homebrew_packages`, or `python_packages`.
- Optional vendor and package identity fields such as `vendor`, `bundle_identifier`, `browser`, and `extension_id`.
- Installation and activity information through `installed_paths` and `last_opened_at`.
- Code-signing information through `signed` and `signature_team_id`.
- `generated_cpe` for the generated common platform enumeration.
- A `vulnerabilities` array containing the CVEs associated with the title.

`Vulnerability` models one CVE and requires `cve`, `details_link`, and `created_at`. Fleet Premium severity and remediation fields are optional and nullable: `cvss_score`, `epss_probability`, `cisa_known_exploit`, `cve_published`, and `resolved_in_version`.

```mermaid
flowchart TD
    Device["Device"] --> SoftwareList["software array"]
    SoftwareList --> Software["Software title"]
    Software --> VulnerabilityList["vulnerabilities array"]
    VulnerabilityList --> Vulnerability["Vulnerability CVE"]
    Vulnerability --> Severity["Optional severity and remediation fields"]
```

### Policies

`DevicePolicy` describes a compliance policy evaluated against one device. It contains:

- `id`, `name`, and optional `description`.
- A `critical` flag.
- An optional comma-separated `platform` value, such as `darwin,windows`.
- A `response` whose allowed values are `pass`, `fail`, and the empty string.

The empty response represents a policy that has not yet been evaluated. It is distinct from a passing response.

### Batteries, Users, And Geolocation

`Battery` contains a cycle count and a health display string. `User` describes a local or reported device user with a required `username` and optional UID, type, group, shell, and login-state fields.

`DeviceGeolocation` contains optional `city` and `country` values derived from Fleet GeoIP data. The parent device exposes this through the optional `geolocation` field.

## Integration And Source Status

### Tool Connections

`ToolConnection` describes a connection between a machine and an integrated tool. Its required fields are:

- `id`
- `machineId`
- `toolType`
- `agentToolId`
- `status`

`toolType` is currently limited to `MESHCENTRAL` and `FLEET_MDM`. Optional timestamps distinguish connection state, last observation, and last detail retrieval:

- `lastSeen` records the tool's most recent observation.
- `lastFetched` records when Fleet details were fetched.
- `connectedAt` and `disconnectedAt` describe connection transitions.
- `metadata` carries an optional raw JSON string for consumers that need provider-specific details.
- `vulnerabilitiesUpdatedAt` records the Fleet instance-level vulnerability matching timestamp when applicable.

The vulnerability timestamp must not be interpreted as a per-device clean result. The source contract states that `null` means matching has not completed or Fleet was unreachable, and should be presented as pending rather than clean.

### Device Data Sources

`DeviceDataSources` reports the result of the Fleet detail fan-out. The `fleet` field can be:

- `skipped-pending`
- `skipped-disconnected`
- `skipped-unsupported`
- `skipped-no-access`
- `ok`
- `error`

These states let device detail tabs distinguish collection in progress, a disconnected or unsupported integration, a permissions restriction, a failed or deleted Fleet host, and successful collection. The `sources` field on `Device` is optional because list rows do not necessarily perform the detail fetch that produces it.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Ok: "Fleet detail succeeds"
    Pending --> Error: "Request fails or host is absent"
    Pending --> Disconnected: "No live connection"
    Pending --> Unsupported: "OS is unsupported"
    Pending --> NoAccess: "Viewer lacks Fleet access"
    Ok --> [*]
    Error --> [*]
    Disconnected --> [*]
    Unsupported --> [*]
    NoAccess --> [*]
```

### Unsupported Tools And Installed Agents

`UnsupportedTool` records an integrated agent that cannot run on the device's current operating-system version. It includes the tool type, minimum supported OS version, and the device OS version. This is distinct from `InstalledAgent`, which records an agent actually installed on the device with identity, type, version, and creation and update timestamps.

A device exposes these collections through `unsupportedTools` and `installedAgents`. Both are optional because they are primarily populated by detail-oriented data flows.

## Device Relationships And Metadata

The `Device` type also carries:

- Organization identity and display metadata through `organizationId`, `organization`, `organizationEmail`, `organizationImageUrl`, and `organizationImageHash`.
- Directory information through `directorySources`, `directoryUserLink`, `directoryUserName`, and `directoryUserCount`.
- Tags through `tags`, using the shared `DeviceTag` type from `@flamingo-stack/openframe-frontend-core/components/features`.
- Enrollment and lifecycle timestamps through `registeredAt` and `updatedAt`.
- Device identity metadata through `osUuid`, `timezone`, `fleetId`, and `agent_id`.
- Fleet-derived summaries through `fleetTeamName`, `fleetTeamId`, `fleetLabels`, `failingPoliciesCount`, `totalIssuesCount`, `software_updated_at`, `endUserEmails`, and `geolocation`.
- UI-specific notification state through `unreadNotificationCount`.
- Enrollment provenance through `addedByUserId`, which is only available when the installation command recorded the enrolling user.

The model keeps reference IDs and display data at the root level. It does not embed a separate Fleet host, organization object, or tool-specific device object inside `Device`.

## GraphQL Boundary Types

`GraphQlResponse<T>` is a generic envelope with optional `data` and an optional array of GraphQL errors. Each error requires a `message` and may carry unknown `extensions`. Because both properties are optional, consumers must handle data-only, error-only, and mixed responses.

`DeviceGraphQlNode` represents a device-shaped GraphQL node before normalization. It requires core identity and lifecycle fields, while most display, organization, tag, connection, and enrollment fields are optional. Its organization data is nested because that reflects the GraphQL boundary; the normalized `Device` model flattens relevant organization values to root-level fields.

Tag assignments are also nested at the boundary. Each assignment contains an assignment ID, values, an optional `taggedAt` timestamp, and a tag definition. The source comments specify that normalization keys the resulting device tag by `tag.id`.

```mermaid
sequenceDiagram
    participant Query as GraphQL query
    participant Boundary as DeviceGraphQlNode
    participant Normalizer as Device normalization
    participant View as Device view
    Query->>Boundary: Return device node and optional errors
    Boundary->>Normalizer: Provide nested organization and tag assignments
    Normalizer->>View: Provide root-level Device
    View->>View: Read status, inventory, connections, and metadata
```

## Data Flow Through The Module

```mermaid
flowchart TD
    Query["GraphQL or integration response"] --> Envelope["GraphQlResponse<T>"]
    Envelope --> Node["DeviceGraphQlNode"]
    Node --> Identity["Identity and lifecycle"]
    Node --> Organization["Organization and enrollment"]
    Node --> Tags["Tag assignments"]
    Node --> Connections["Tool connections and installed agents"]
    Identity --> Device["Unified Device"]
    Organization --> Device
    Tags --> Device
    Connections --> Device
    Device --> Lists["Device list rows"]
    Device --> Details["Device detail views"]
    Device --> SoftwareTabs["Software and vulnerability tabs"]
    Device --> PolicyTabs["Policy and issue summaries"]
```

## Compatibility And Modeling Rules

### Root-Level Normalization

The module intentionally avoids nesting provider-specific records in the unified device contract. New consumers should prefer the normalized fields on `Device` and should only use `DeviceGraphQlNode` when handling the GraphQL boundary.

### Optionality Is Semantic

Optional fields do not all mean the same thing. They may indicate that:

- A list query did not request detail-only fields.
- A provider does not support the field.
- A device has not reported the value.
- A detail fan-out has not completed.
- A legacy record predates the field.

Consumers should preserve these distinctions rather than replacing every missing value with an empty string or empty array.

### Aliases Are Intentional

The type retains aliases such as `serialNumber` and `serial_number`, `lastSeen` and `last_seen`, `osVersion` and `os_version`, and `version` and `agentVersion`. These fields support backward compatibility across API generations and existing UI consumers. A consumer changing one representation should verify whether the corresponding alias is also needed.

### Provider-Specific Fields Remain Explicit

Fleet-specific data is named and grouped in comments, but remains part of the unified root-level type. This makes the source of values visible without forcing every consumer to understand a provider-specific nested schema.

## Consumer Guidance

When adding or changing a device consumer:

1. Use `Device` for normalized application state and UI props.
2. Use `DeviceGraphQlNode` only for raw GraphQL node boundaries.
3. Treat `status` and `connectivity` as separate concepts.
4. Do not infer `clientOutdated` from `agentVersion`.
5. Treat a missing or pending Fleet source state as different from a successful empty result.
6. Treat a `null` Fleet vulnerability update timestamp as pending, not clean.
7. Preserve `nickname` when constructing partial device values.
8. Prefer the canonical field documented for the data source, while retaining aliases when maintaining compatibility paths.
9. Keep software, vulnerability, policy, user, battery, and connection data in their existing arrays rather than introducing provider-specific nesting into `Device`.

## Summary

Device Types is the shared contract between device data sources and OpenFrame device experiences. `Device` provides a flattened, compatibility-aware representation; supporting types describe inventory and integration records; and boundary types preserve the shape and uncertainty of GraphQL responses. Together, these definitions allow device lists, details, Fleet tabs, policy indicators, and connection status views to consume the same model without duplicating provider-specific schemas.
