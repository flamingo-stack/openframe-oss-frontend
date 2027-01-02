# Fleet Types

The Fleet Types module defines the TypeScript contracts used to represent Fleet MDM host data in the device area of OpenFrame OSS Frontend. It models a complete host response together with software inventory, operating-system users, batteries, MDM state, labels, policies, issues, geolocation, and end-user identity.

The module is type-only: it does not fetch data, transform responses, validate payloads, or render UI. Its primary responsibility is to give Fleet-backed device screens and services a shared vocabulary for data returned by Fleet's host APIs.

Source: [fleet.types.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/types/fleet.types.ts)

## Purpose And Scope

Fleet Types sits at the boundary between Fleet MDM responses and the frontend's device-facing code. The contracts serve four related purposes:

- Describe the host record returned by Fleet, including required operational fields and optional enrichment.
- Preserve nested relationships such as hosts to software, vulnerabilities, policies, labels, users, batteries, and end users.
- Encode constrained values where the frontend depends on known Fleet states, such as host status, policy response, and software source.
- Keep Premium-only and installation-dependent fields optional or nullable when Fleet may omit them.

The module is adjacent to the broader device type surface in the module tree. `FleetHost` is the Fleet-specific representation; it should not be assumed to be interchangeable with the application's general `Device` type without an explicit mapping.

## Architecture Overview

Fleet Types is a leaf type module consumed by device data-access and presentation code. External Fleet responses enter through a service or query layer, are represented by `FleetHostResponse`, and are then available to device views through the nested `FleetHost` contract.

```mermaid
flowchart LR
    FleetApi["Fleet MDM host API"] --> HostResponse["FleetHostResponse"]
    HostResponse --> FleetHost["FleetHost"]
    FleetHost --> Inventory["Software and vulnerability inventory"]
    FleetHost --> PolicyState["Policies, labels, and issues"]
    FleetHost --> DeviceState["Hardware, OS, network, and status"]
    FleetHost --> Identity["Users and end-user identity"]
    FleetHost --> Management["MDM and battery state"]
    DeviceState --> DeviceViews["Device-facing views"]
    Inventory --> DeviceViews
    PolicyState --> DeviceViews
    Identity --> DeviceViews
    Management --> DeviceViews
```

## Type Inventory

| Type | Role | Main Relationships |
| --- | --- | --- |
| `FleetHostResponse` | Top-level host response envelope | Contains one `FleetHost` |
| `FleetHost` | Complete host record | Aggregates all other Fleet Types except the response envelope |
| `FleetSoftware` | Installed software record | Contains `FleetVulnerability[]` and `FleetSignatureInfo[]` |
| `FleetVulnerability` | Vulnerability associated with software | Optional Fleet Premium severity and remediation fields |
| `FleetSignatureInfo` | Software code-signing information | Used by `FleetSoftware` |
| `FleetUser` | Operating-system account | Stored in `FleetHost.users` |
| `FleetBattery` | Battery health and cycle information | Stored in `FleetHost.batteries` |
| `FleetMdmInfo` | Mobile device management state | Stored in `FleetHost.mdm` |
| `FleetHostPolicy` | Policy definition and per-host result | Stored in `FleetHost.policies` |
| `FleetLabel` | Fleet label metadata | Stored in `FleetHost.labels` |
| `FleetIssues` | Aggregated issue counts | Stored in `FleetHost.issues` |
| `FleetGeolocation` | GeoIP enrichment for the public IP | Optional on `FleetHost` |
| `FleetEndUser` | End-user and identity-provider information | Optional array on `FleetHost` |

## Response And Host Model

### FleetHostResponse

`FleetHostResponse` is the response envelope:

```typescript
interface FleetHostResponse {
  host: FleetHost;
}
```

The envelope deliberately separates transport shape from the host model. Callers can consume `response.host` while preserving compatibility with Fleet endpoints that wrap a host object rather than returning the host fields at the top level.

### FleetHost

`FleetHost` is the central aggregate. It contains the following groups of information:

- **Identification:** numeric `id`, stable `uuid`, `hostname`, `computer_name`, and `hardware_serial`.
- **Platform and operating system:** `platform`, `platform_like`, `os_version`, `build`, and `code_name`.
- **Hardware:** CPU type, subtype, brand, physical and logical core counts, vendor, model, version, and memory.
- **Network:** public IP, primary IP, and primary MAC address.
- **Storage:** available and total disk capacity, available percentage, and disk-encryption state.
- **System status:** uptime, host status, last-seen time, enrollment time, and restart time.
- **Software and versions:** software inventory, osquery, Orbit, Fleet Desktop, script capability, and software refresh time.
- **Configuration:** distributed query interval and TLS refresh or logging periods.
- **Organization:** nullable team identifier and name.
- **Users and access:** operating-system users.
- **Power:** battery records.
- **MDM:** enrollment, connection, encryption-key, profile, and pending-action state.
- **Policy and labeling:** policies, labels, packs, and pack statistics.
- **Issues:** aggregate failing-policy and total-issue counts.
- **Enrichment:** optional geolocation and end-user identity records.
- **Presentation and refetch metadata:** display fields and refetch request state.

Most host fields are required because the interface describes the expected shape of a detailed host response. The exceptions are intentional: software may not be loaded, geolocation and end-user identity depend on Fleet configuration or available data, and several values use `null` to represent an explicit absence.

## Nested Data Contracts

### Software And Vulnerabilities

`FleetSoftware` describes inventory from one of five sources:

- `apps`
- `chrome_extensions`
- `vscode_extensions`
- `homebrew_packages`
- `python_packages`

Each software record includes an identifier, name, version, installation paths, signature information, and a nullable vulnerability collection. Browser, extension, vendor, bundle identifier, generated CPE, and last-opened metadata are optional because they are source-specific.

`FleetVulnerability` always identifies a CVE, a details link, and its creation time. Severity and remediation properties are optional or nullable because Fleet Premium fields are not guaranteed to be present on every Fleet instance:

- `cvss_score`
- `epss_probability`
- `cisa_known_exploit`
- `cve_published`
- `resolved_in_version`

The distinction between `undefined` and `null` matters here. An omitted property commonly means that the response does not provide the field, while `null` represents an explicitly empty API value.

`FleetSignatureInfo` records the installed path and team identifier associated with software signing information.

### Policies, Labels, And Issues

`FleetHostPolicy` combines policy metadata with the result for the current host. Its `response` field is constrained to `pass`, `fail`, or an empty string. The empty string represents a policy that has not yet been evaluated for that host. The `critical` flag indicates policy importance, while query, description, resolution, and platform provide explanatory and targeting context.

`FleetLabel` describes a Fleet label, including its query, platform, membership mode, and lifecycle timestamps. `FleetIssues` provides the aggregate counters used to summarize host health:

```typescript
interface FleetIssues {
  failing_policies_count: number;
  total_issues_count: number;
}
```

The host also exposes `packs` and `pack_stats`, but these remain `unknown[]` and `unknown[] | null`. This preserves the response shape without asserting an incomplete application-level model.

### Users, End Users, And Identity

`FleetUser` represents a local operating-system account with a numeric UID, username, account type, group, and shell.

`FleetEndUser` represents identity information associated with a host, such as Chrome-profile or identity-provider emails. All primary identity fields are optional, and `idp_info_updated_at` is optional and nullable. Additional email addresses retain their source through the nested `{ email, source? }` shape, while `groups` captures identity-provider group membership.

These two types describe different concepts: `FleetUser` is an OS account, whereas `FleetEndUser` is an end-user identity association. Consumers should not merge them solely because both are attached to a host.

### MDM And Power State

`FleetMdmInfo` captures management state including enrollment status, DEP profile errors, Fleet server URL, device name and status, encryption-key availability, pending actions, Fleet connectivity, and profiles. Profiles are represented as `unknown[] | null`, allowing the module to preserve Fleet's payload without prematurely fixing a profile schema.

`FleetBattery` provides `cycle_count` and a string `health` value. A host can have multiple battery records through `FleetHost.batteries`, which accommodates hardware with more than one battery or Fleet responses that expose multiple battery entries.

### Geolocation

`FleetGeolocation` models Fleet's built-in GeoIP enrichment for a host's public IP. The country and city are optional. `geometry` is also optional and contains an optional geometry type and numeric coordinate array. Because the coordinate convention is not refined in this module, consumers should treat the array as opaque unless the upstream API contract supplies ordering guarantees.

## Relationships And Data Flow

The following diagram shows the composition of the aggregate and the optional or nullable boundaries that callers should account for.

```mermaid
flowchart TD
    Response["FleetHostResponse"] --> Host["FleetHost"]
    Host --> Software["FleetSoftware[]"]
    Software --> Vulnerabilities["FleetVulnerability[] or null"]
    Software --> Signatures["FleetSignatureInfo[]"]
    Host --> Policies["FleetHostPolicy[]"]
    Host --> Labels["FleetLabel[]"]
    Host --> Users["FleetUser[]"]
    Host --> Batteries["FleetBattery[]"]
    Host --> Mdm["FleetMdmInfo"]
    Host --> Issues["FleetIssues"]
    Host --> Geolocation["FleetGeolocation optional"]
    Host --> EndUsers["FleetEndUser[] optional"]
```

A typical read path is:

```mermaid
sequenceDiagram
    participant Api as Fleet MDM API
    participant Service as Device data layer
    participant Types as Fleet Types
    participant View as Device view
    Api-->>Service: Host response envelope
    Service->>Types: Interpret host as FleetHostResponse
    Types-->>Service: Typed FleetHost aggregate
    Service-->>View: Host state and nested records
    View->>View: Render status, inventory, policies, and management state
```

The types themselves do not perform any of the calls or transformations shown in the sequence. They describe the contracts at the boundaries so the data layer and view layer can agree on field names and optionality.

## State And Value Semantics

### Host Status

`FleetHost.status` is one of:

- `online`: the host is currently available according to Fleet.
- `offline`: the host is known but not currently online.
- `mia`: the host is considered missing in action by Fleet.

The status is separate from `seen_time`, uptime, and refetch metadata. A consumer should not infer a different status by comparing timestamps alone.

### Policy Response

`FleetHostPolicy.response` has three states rather than a boolean:

- `pass`: the host passed the policy.
- `fail`: the host failed the policy.
- `''`: Fleet has not yet evaluated the policy for this host.

Treating the empty string as failure would incorrectly inflate issue counts and misrepresent pending evaluation.

### Nullability And Optionality

The module uses both optional properties and nullable values:

- Optional properties, such as `software`, `geolocation`, and `end_users`, may be absent from a response.
- Nullable properties, such as `team_id`, `team_name`, `pack_stats`, and `refetch_critical_queries_until`, are present in the modeled shape but can explicitly contain no value.
- Collections such as `FleetSoftware.vulnerabilities` and `FleetMdmInfo.profiles` can be `null`, so callers must handle both an empty array and a null collection where the contract permits them.

## Consumer Guidance

### Safe Consumption Pattern

When consuming a host response, unwrap the envelope first and handle optional data at the point of use:

```typescript
function summarizeHost(response: FleetHostResponse) {
  const host = response.host;
  const softwareCount = host.software?.length ?? 0;
  const vulnerabilityCount =
    host.software?.reduce(
      (count, software) => count + (software.vulnerabilities?.length ?? 0),
      0,
    ) ?? 0;

  return {
    name: host.display_name || host.hostname,
    status: host.status,
    softwareCount,
    vulnerabilityCount,
    failingPolicies: host.issues.failing_policies_count,
  };
}
```

This example illustrates the intended handling of optional software and nullable vulnerability lists. It does not add runtime validation; if untrusted data enters the application, validation belongs in the data-access boundary.

### Mapping To Other Device Models

The module tree also contains general device contracts. When mapping a `FleetHost` to another device model:

1. Preserve Fleet identifiers such as `id`, `uuid`, and `hardware_serial`.
2. Map `status` explicitly rather than assuming another model uses the same values.
3. Keep Fleet-specific collections such as policies, labels, MDM data, and end-user identity available when the destination model supports them.
4. Preserve missing, null, and empty states rather than converting every value to an empty string or empty array.
5. Treat `unknown` packs, pack statistics, and MDM profiles as opaque until their upstream schemas are documented.

## Extension And Maintenance Rules

When Fleet adds fields, prefer additive changes:

- Add optional properties for fields that may be absent across Fleet versions or configurations.
- Use nullable properties when Fleet explicitly returns `null`.
- Extend literal unions only when the upstream Fleet contract confirms a new value.
- Keep source-specific software fields optional.
- Replace an `unknown` field with a structured type only after the payload shape is stable and verified.

Changes to constrained values or required host fields can affect device views and mapping code. Review consumers of `FleetHost`, `FleetHostPolicy`, and `FleetSoftware` before changing their public shapes.

## Limitations

Fleet Types intentionally does not define:

- HTTP request functions or authentication.
- Runtime schema validation or coercion.
- Mutation request payloads.
- UI state, loading state, or error state.
- A normalized database model.
- Detailed schemas for Fleet packs, pack statistics, MDM profiles, or geometry coordinates.

Those concerns belong to the surrounding device services, hooks, utilities, or views. This module remains focused on the TypeScript representation of Fleet host data.
