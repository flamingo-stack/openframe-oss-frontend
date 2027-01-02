# Device Metadata And List Presentation

## Purpose

This utility normalizes primary-user data, device-list URL filters, agent-version narrowing, and package-manager state for device pages and lists.

## Primary User

`devicePrimaryUserFieldsFragment` reads the machine use, primary-user source, person, setter, timestamp, and directory sources. `readDevicePrimaryUser` returns a compact `DevicePrimaryUser` model. Attribution prefers technician name, then an unambiguous single directory name, then the source label. Missing users produce null person and attribution fields, while unknown machine-use strings pass through for forward compatibility.

## List State

`parseDeviceListSort` accepts `clientOutdated` as the only override and otherwise defaults to descending connectivity, keeping online devices first. `readAgentVersionParams` removes unknown version values and translates the legacy outdated status into the canonical `OUTDATED` agent-version selection. `agentVersionNarrowing` aligns server statuses, optional `clientOutdated`, and facet statuses so counts and results use the same scope.

## Package Manager Cards

`packageManagerCards` emits cards only for managed managers that are installing or present. Pending cards suppress version data. Output is deterministic: Chocolatey, WinGet, then Homebrew. Missing data returns an empty list.

```mermaid
flowchart TD
    GraphQL["GraphQL machine data"] --> User["Primary-user display model"]
    URL["List URL state"] --> Filters["Agent-version narrowing"]
    Managers["Package-manager records"] --> Cards["Eligible ordered cards"]
    Filters --> ListQuery["Device list query"]
```

## Source

[Primary-user implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-primary-user-fields.ts)

[List and package-manager implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/outdated-client-list.ts)