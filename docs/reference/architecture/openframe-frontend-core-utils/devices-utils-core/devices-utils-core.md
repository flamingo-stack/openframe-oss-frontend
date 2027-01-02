# Devices Utils Core

## Purpose

The Devices Utils Core module contains the device-domain policies and presentation helpers used by the OpenFrame web application. It turns device, connectivity, tool-connection, package-manager, and agent-version data into safe UI decisions, shell commands, menu entries, search filters, primary-user fields, and installer-delivery outcomes.

The module is deliberately policy-oriented: views and hooks can consume stable results without reimplementing lifecycle checks, platform normalization, command quoting, filter semantics, or delivery-error classification.

## Scope and Ownership

The module lives under `apps/web/src/app/(app)/devices/utils/` and contains eight utility files:

- [Action and Tool Availability](devices-utils-core/action_and_tool_availability/action_and_tool_availability.md) centralizes whether remote actions, lifecycle actions, and Fleet or MeshCentral identifiers are usable.
- [Command and Installer Construction](devices-utils-core/command_and_installer_construction/command_and_installer_construction.md) builds platform-specific install, registration, uninstall, diagnostic, and package-manager commands.
- [Menu and Search Presentation](devices-utils-core/menu_and_search_presentation/menu_and_search_presentation.md) produces device action menus and parses bounded log-search expressions.
- [Device Metadata and List Presentation](devices-utils-core/device_metadata_and_list_presentation/device_metadata_and_list_presentation.md) reads the primary-user view, derives package-manager cards, and normalizes device-list sort and agent-version filters.
- [Installer-Link Delivery](devices-utils-core/installer_link_delivery/installer_link_delivery.md) sends installer links through the GraphQL gateway and classifies confirmed, failed, refused, and uncertain outcomes.

These child documents are the detailed references for the corresponding responsibilities; this page describes the module-wide architecture and contracts.

## Architecture Overview

```mermaid
flowchart LR
    DeviceData["Device and Tool Data"] --> Policy["Action Availability"]
    DeviceData --> Metadata["Metadata and List Presentation"]
    Policy --> Menus["Device Action Menus"]
    Platform["Platform and Runtime Config"] --> Commands["Command Construction"]
    Credentials["Install Keys and Tenant Context"] --> Commands
    Commands --> Enrollment["Install, Register, Uninstall, Doctor"]
    SearchText["Log Search Text"] --> LogSearch["Bounded Search Parser"]
    InstallerInput["Installer Link Input"] --> Delivery["GraphQL Delivery"]
    Delivery --> Outcome["SENT, NOT_SENT, or UNCONFIRMED"]
```

## Design Principles

### One Source of Truth for Action State

`getDeviceActionAvailability` derives all action flags from the same lifecycle and connectivity rules. Remote shell, remote control, file management, and reboot require a live MeshCentral connection plus a managed and currently connected device. Run Script uses the managed-and-online rule but does not yet require a dedicated RMM connection. Trash-state rules separately control rename, delete, and force-delete actions.

A stale tool identifier is not treated as a live capability. Fleet host indexing accepts only live Fleet connections and keeps the most recently seen device when duplicate host identifiers occur.

### Platform-Aware Command Generation

Command builders distinguish Windows PowerShell from macOS and Linux shell syntax. Downloads use the tenant gateway, the stable asset endpoint `/v0/api/assets/download`, and a fresh `x-machine-id` UUID. Windows downloads use `Invoke-WebRequest` and `Expand-Archive`; Unix-like platforms use `curl` and `tar`. Install and diagnostic commands run the downloaded client, while package-manager registration invokes the already-installed client.

The command layer also preserves operational safety: failed downloads stop before the command tail, Windows errors are surfaced without closing the user's shell, and optional log keys, user identifiers, remote-access modes, and extra arguments are appended only when provided.

### Explicit, Bounded User Input

Device log search accepts quoted phrases and negative terms, but limits each side to five terms and each term to 256 characters. Invalid input returns an error alongside the parsed arrays so callers can avoid sending partial filters.

Agent-version filters likewise normalize URL state: unknown version values are dropped, the legacy `OUTDATED` status is translated into the agent-version selection, and facet counts use the same lifecycle scope as the displayed list.

### Confirmed Versus Uncertain Side Effects

Installer-link delivery does not infer success from an absent response. A confirmed `SENT` or explicit `FAILED` result is distinguished from pre-send refusal and `UNCONFIRMED` cases where the request may have reached the mail system. This prevents a retry from accidentally sending duplicate email.

## Core Data Flow

```mermaid
flowchart TD
    DeviceRecord["Device Record"] --> Normalize["Normalize OS, Lifecycle, and Connectivity"]
    Normalize --> Availability["Compute Action Availability"]
    Availability --> Menu["Build Menu Items"]
    Normalize --> FleetIndex["Index Live Fleet Hosts"]
    DeviceRecord --> PrimaryUser["Read Primary User Inline Data"]
    DeviceRecord --> PackageManagers["Filter Package Manager Cards"]
    URLState["List URL State"] --> AgentFilters["Build Agent Version Narrowing"]
    PlatformState["Platform and Tenant State"] --> InstallCommands["Build Client Commands"]
    InstallCommands --> EnrollmentFlow["Show or Execute Enrollment Flow"]
    LinkAndMailbox["Link, Recipient, Mailbox"] --> SendMutation["Send GraphQL Mutation"]
    SendMutation --> DeliveryState["Classify Delivery State"]
```

## Cross-Module Dependencies

The local utilities consume shared frontend-core contracts for OS normalization, device lifecycle and connectivity interpretation, agent-version filter options, icons, menu item types, and class-name composition. They also consume local device types, tool-connection status, runtime configuration, routes, GraphQL scalar types, generated schema enums, API-client behavior, and user-presentation helpers.

The module is an application utility layer rather than a published package. The repository publishes the `openframe_console` Cargo artifact, while the frontend consumes the pinned OpenFrame frontend-core package and shared Rust dependencies described by the repository ecosystem metadata.

## Operational Invariants

- A device in `DELETED`, legacy `ARCHIVED`, or `PENDING_DELETION` state cannot be edited; force delete is available only for `PENDING_DELETION`.
- A device can be online while still being ineligible for remote actions if its lifecycle is not managed.
- MeshCentral action links require a live connection, not merely an agent identifier.
- Fleet host IDs from disconnected connections are excluded from monitoring and onboarding targets.
- Unknown operating systems default to the Darwin command path, while asset downloads map every non-Windows platform to the macOS bundle.
- Installer delivery without confirmation is treated as uncertain, not as a safe-to-retry failure.

## Maintenance Guide

When changing a device lifecycle or connectivity rule, update the availability policy and its menu consumers together. When changing installer arguments, preserve the platform-specific shell behavior and the machine-id header contract. When changing list filters, keep URL parsing, server narrowing, and facet-status scope aligned. When changing delivery error handling, retain the distinction between refusal-before-send and loss-of-confirmation.

For detailed component contracts, follow the child documents linked in [Scope and Ownership](#scope-and-ownership).