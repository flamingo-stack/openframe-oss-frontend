# Monitoring Policy Device Row Types

The Monitoring Policy Device Row Types module defines the normalized row contract used to represent a device in monitoring-policy views. It combines device identity, display metadata, organization context, operating-system information, Fleet correlation, and policy compliance into one TypeScript shape.

The module is intentionally small: it exports the `ComplianceStatus` union and the `PolicyDeviceRow` interface. It does not fetch data, transform records, render UI, or perform compliance evaluation.

## Module Scope

The source file is [`policy-device-row.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/policy/types/policy-device-row.ts).

| Element | Kind | Purpose |
| --- | --- | --- |
| `ComplianceStatus` | String-literal union | Restricts a policy result to `non-compliant`, `passing`, or `pending`. |
| `PolicyDeviceRow` | Interface | Describes one device row presented by monitoring-policy features. |

## Architecture Overview

The module sits at the type boundary between monitoring-policy data preparation and row-oriented consumers such as tables, filters, summaries, or navigation handlers. The interface is a compile-time contract; runtime behavior remains in the code that creates or consumes these rows.

```mermaid
flowchart LR
    SourceData["Monitoring and device source data"] --> Normalization["Row normalization"]
    Normalization --> PolicyRow["PolicyDeviceRow"]
    PolicyRow --> RowConsumers["Policy row consumers"]
    PolicyRow --> Compliance["ComplianceStatus"]
```

The provided source does not define the normalization function or identify individual consumers. Consequently, this module documents the contract those components can share without attributing fetching or rendering responsibilities to the type file.

## Type Model

### Compliance Status

`ComplianceStatus` is a closed set of policy outcomes:

- `non-compliant`: the device does not satisfy the applicable policy.
- `passing`: the device satisfies the applicable policy.
- `pending`: the policy result is not yet final or available.

Using a string-literal union prevents callers from silently introducing additional status values without changing the contract. Consumers can therefore use exhaustive branching or map each status to a stable label, color, icon, or filter value.

```typescript
type ComplianceStatus = 'non-compliant' | 'passing' | 'pending';
```

### Policy Device Row

`PolicyDeviceRow` represents a single row and contains five groups of information.

| Group | Fields | Role |
| --- | --- | --- |
| Identity | `id`, `hostname`, `name` | Identifies the device and supplies machine-oriented and user-facing names. |
| Device classification | `deviceType`, `osType` | Describes the device category and operating-system type when known. |
| Organization context | `organization`, `organizationImageUrl`, `organizationImageHash` | Associates the device with an organization and optional organization branding. |
| Compliance and correlation | `complianceStatus`, `machineId`, `fleetHostId` | Carries the policy result and identifiers used to correlate records across systems. |

## Field Reference

| Field | Type | Requiredness | Interpretation |
| --- | --- | --- | --- |
| `id` | `string` | Required | Primary row/device identifier exposed to row consumers. |
| `hostname` | `string` | Required | Hostname associated with the device. |
| `name` | `string` | Required | Display name. The source comment specifies that this is the name rendered by other screens through `getDeviceName`, or the Fleet host name when no device record exists. |
| `deviceType` | `string \| undefined` | Optional value | Device type when available. `undefined` represents unavailable type information. |
| `organization` | `string \| undefined` | Optional value | Organization name when available. |
| `organizationImageUrl` | `string \| null \| undefined` | Optional value | Organization image URL. `null` and `undefined` are both permitted, so consumers must handle both absence representations. |
| `organizationImageHash` | `string \| null \| undefined` | Optional value | Organization image hash, also allowing either `null` or `undefined` when absent. |
| `osType` | `string \| undefined` | Optional value | Operating-system type when available. |
| `complianceStatus` | `ComplianceStatus` | Required | Current policy compliance state. |
| `machineId` | `string \| undefined` | Optional value | Machine identifier when the underlying record supplies one. |
| `fleetHostId` | `number` | Required | Numeric Fleet host identifier used for host-level correlation. |

## Identity and Display Semantics

The interface deliberately carries both `hostname` and `name`:

- `hostname` is the host-oriented value and should not be assumed to be the preferred display label.
- `name` is the display-oriented value. The source contract explicitly preserves the naming convention used elsewhere in the application and falls back to the Fleet host name when a device record is unavailable.
- `id` and `fleetHostId` serve different correlation purposes. The interface does not state that they are interchangeable, so consumers should preserve both values rather than derive one from the other.

This separation allows a row to remain useful when data comes from a Fleet host without a complete device record.

## Optional Data and Nullability

The contract uses two forms of absence:

- `undefined` is used for optional strings such as `deviceType`, `organization`, `osType`, and `machineId`.
- `null | undefined` is used for organization image metadata.

A renderer or serializer should normalize these cases deliberately. For example, an image component should treat both `null` and `undefined` as “no image,” while a table cell can provide a fallback label for any missing organization, device type, operating system, or machine identifier.

The required fields are not nullable in the declared interface. A producer should therefore resolve missing values before constructing a `PolicyDeviceRow`, or change the contract explicitly if incomplete rows become a supported use case.

## Data Flow

A typical flow for this contract is conceptual rather than implemented in the type module:

```mermaid
flowchart TD
    Inputs["Device, Fleet, organization, and policy inputs"] --> Identity["Resolve id, hostname, name, and machineId"]
    Inputs --> Metadata["Resolve device, organization, image, and OS metadata"]
    Inputs --> Fleet["Resolve numeric Fleet host identifier"]
    Inputs --> Status["Resolve compliance status"]
    Identity --> Row["Construct PolicyDeviceRow"]
    Metadata --> Row
    Fleet --> Row
    Status --> Row
    Row --> Presentation["Render, filter, sort, or navigate rows"]
```

The diagram describes the fields represented by the contract; it does not imply that these operations are implemented in `policy-device-row.ts`.

## Component Interaction

`PolicyDeviceRow` is a passive shared shape. Its interactions are defined by data producers and consumers elsewhere in the application:

```mermaid
sequenceDiagram
    participant Producer as Row producer
    participant Contract as PolicyDeviceRow contract
    participant Consumer as Policy row consumer
    Producer->>Contract: Create a type-conforming row
    Contract-->>Consumer: Provide typed identity and metadata
    Consumer->>Consumer: Display or process complianceStatus
    Consumer->>Consumer: Use fleetHostId for host correlation
```

There are no functions, classes, side effects, network calls, state stores, or validation routines in the provided module.

## Process Flow for Compliance Presentation

The union does not prescribe visual treatment, but it gives consumers a stable decision set:

```mermaid
flowchart TD
    RowInput["PolicyDeviceRow"] --> StatusCheck{{"Which compliance status?"}}
    StatusCheck -->|"non-compliant"| NonCompliant["Present a non-compliant state"]
    StatusCheck -->|"passing"| Passing["Present a passing state"]
    StatusCheck -->|"pending"| Pending["Present a pending state"]
```

The labels in this flow are behavioral guidance for consumers, not implementations supplied by this module.

## Usage Guidance

When producing a row:

1. Populate `id`, `hostname`, `name`, `complianceStatus`, and `fleetHostId`.
2. Preserve the display-name rule documented on `name`; do not replace it with `hostname` merely because both values are present.
3. Keep `id` and `fleetHostId` separate because they represent distinct identifier domains in the contract.
4. Use `undefined` or `null` consistently with the field declaration when optional source data is absent.
5. Assign only one of the three declared `ComplianceStatus` values.

When consuming a row:

1. Use `name` for user-facing display unless a more specific product rule says otherwise.
2. Treat all optional metadata as potentially absent.
3. Handle both `null` and `undefined` for organization image fields.
4. Use `complianceStatus` as the authoritative typed status value rather than inferring compliance from unrelated fields.
5. Use `fleetHostId` when a Fleet host correlation is required.

## Testing Considerations

Tests around this contract should focus on the code that constructs or renders rows rather than on runtime behavior in the type-only source file. Useful cases include:

- Each allowed compliance status is accepted.
- An unknown status is rejected by TypeScript.
- A row with missing optional device, organization, OS, image, or machine metadata remains renderable.
- Both `null` and `undefined` image metadata produce the intended fallback behavior.
- The display `name` remains distinct from `hostname` when the naming fallback is exercised.
- `id` and `fleetHostId` are preserved independently.

## Boundaries and Non-Responsibilities

The Monitoring Policy Device Row Types module does not define:

- policy evaluation rules or compliance calculations;
- device or Fleet data fetching;
- organization-image loading or fallback rendering;
- row sorting, filtering, pagination, or table layout;
- navigation behavior based on either identifier;
- runtime validation or serialization;
- API request and response shapes.

Those concerns belong to the producers and consumers that use `PolicyDeviceRow`. Keeping them outside this module preserves a small, reusable type boundary for monitoring-policy device rows.
