# Users Utils

## Overview

The Users Utils module centralizes presentation and normalization rules used by the Users area of the OpenFrame web application. It converts directory and device data into stable labels, names, refusal messages, and editable phone-field values without changing the underlying records.

The module contains three focused utilities:

- **Device presentation** identifies the directory source of a device, formats last-seen details, explains directory matches, and builds machine-link summaries.
- **Primary-user presentation** turns machine-use and primary-user metadata into tags and labels, resolves the technician or directory that added a device, formats mutation refusals, and chooses consistent device names and model labels.
- **User phone** projects three wire-level phone fields into the single Phone field used by the user page and edit flow while retaining enough metadata to write the value back to its original provider field.

These utilities are presentation-oriented. They do not fetch users or devices, mutate records, or define GraphQL operations other than the inline fragment needed to read phone data.

## Architecture Overview

Users Utils sits between generated directory data and user-facing controls. Generated schema enums and Relay data provide the raw values, while shared helpers supply exhaustive enum presentation, device naming, date parsing, and system-name formatting.

```mermaid
flowchart TD
    DirectoryData["Directory And Device Data"] --> DevicePresentation["Device Presentation"]
    DirectoryData --> PrimaryUserPresentation["Primary User Presentation"]
    RelayAccount["Relay Directory Account"] --> UserPhone["User Phone"]
    SchemaEnums["Generated Schema Enums"] --> DevicePresentation
    SchemaEnums --> PrimaryUserPresentation
    SharedHelpers["Shared Presentation And Formatting Helpers"] --> DevicePresentation
    SharedHelpers --> PrimaryUserPresentation
    FrontendViews["Users Views And Edit Flows"] --> DevicePresentation
    FrontendViews --> PrimaryUserPresentation
    FrontendViews --> UserPhone
    DevicePresentation --> FrontendViews
    PrimaryUserPresentation --> FrontendViews
    UserPhone --> FrontendViews
```

## Module Responsibilities

### Device Presentation

The device-presentation utility defines the `DeviceOrigin` contract and provides small pure functions for directory-device display:

- `deviceOrigin(source, sourceId)` classifies records using the source ID prefix first, then falls back to the directory provider. The recognized prefixes are `intune:`, `chromeos:`, and `mobile:`. Other records are shown as Entra ID for Microsoft 365 records and Google Workspace otherwise.
- `recordDetail(origin, lastSeenAt)` appends a relative last-seen phrase when `lastSeenAt` parses as a valid date. Invalid, missing, or empty timestamps produce only the origin name.
- `matchedKeysLabel(keys)` maps directory match keys such as hostname, operating system, and serial number to display labels, preserving unknown keys as supplied.
- `machineSummary(type, osVersion)` produces the first line of the link dialog and normalizes the machine type to title-like casing.
- `machineLinkFacts(serialNumber, directorySources)` produces the second link-dialog line, indicating the serial number and whether a directory record exists.

The implementation deliberately keeps the origin vocabulary in one place. Rows and group-member lists can therefore use the same source classification while choosing the appropriate `name` or `member` label.

### Primary User Presentation

The primary-user utility translates device ownership metadata into language suitable for cards, dialogs, and error states:

- `machineUseTag(use)` maps primary-user, spare, shared, and unassigned states to a label and UI tag variant. Unknown values remain visible with a neutral variant rather than disappearing.
- `technicianName(user)` prefers a technician's first and last name, then falls back to email.
- `primaryUserSourceLabel(source)` labels technician, directory, and join origins, with an unknown source preserved as a fallback.
- `deviceAddedBy(device, personSystems)` resolves the most useful attribution. A named technician wins; a directory device uses the unique directory associated with the device or person; all other cases use the source label.
- `primaryUserErrorMessage(error, context)` converts known API refusal codes into contextual copy and falls back to the API message or a retry message for unknown errors.
- `primaryUserErrorsDescription(errors, context)` removes duplicate refusal messages and joins the remaining messages into one description.
- `machineName(machine)` uses the shared `getDeviceName` policy and falls back to the machine ID, ensuring a selected machine has the same name a device page would show.
- `deviceModel(machine)` combines manufacturer and model while avoiding duplicated manufacturer text when the model already begins with it.

The utility imports `getDeviceName` from the published `@flamingo-stack/openframe-frontend-core` package. This repository consumes the OpenFrame OSS Library package at the pinned preview version `0.0.1124` recorded in the repository ecosystem metadata.

### User Phone

The user-phone utility adapts provider-shaped phone data to the single Phone field used by the Users UI. The Relay fragment reads:

- `phone`, the locally stored value;
- `details.mobilePhone`, the provider mobile number; and
- `details.businessPhones`, the provider business-number list.

`readUserPhone(ref)` applies this precedence:

1. Use the provider mobile number and set `target` to `mobile`.
2. Otherwise use the first provider business number and retain the remaining business numbers in `otherBusinessPhones`.
3. Otherwise use the local `phone` value and set `target` to `local` when a local value exists or the provider details are unavailable.
4. If provider details exist but contain no number, return an empty business target so a later write can create a business number.

This preserves the write-back decision made by the read. In particular, a Google user's additional business numbers are not lost merely because the UI displays one number.

## Data Flow

The following flow shows how a device record and a directory account become display values.

```mermaid
flowchart LR
    DeviceRecord["Device Record"] --> Origin["Classify Origin"]
    DeviceRecord --> Dates["Parse Last Seen"]
    Origin --> RecordDetail["Build Record Detail"]
    Dates --> RecordDetail
    DeviceRecord --> MachineFacts["Build Machine Summary And Link Facts"]
    RecordDetail --> DeviceView["Device Or Link View"]
    MachineFacts --> DeviceView

    AccountRecord["Directory Account"] --> PhoneFragment["Read Inline Phone Fragment"]
    PhoneFragment --> PhonePrecedence["Apply Mobile, Business, Local Precedence"]
    PhonePrecedence --> PhoneView["Phone Field And Write Target"]
```

## Invariants and Fallback Behavior

### Stable Device Identity

`machineName` must not return an empty selection label when a machine ID is available. It delegates normal naming to the shared device-name policy, which prefers a nickname, then the OpenFrame name, then the host name, and finally uses `machineId` as the local fallback.

### Unknown Enum Values

The presentation maps are exhaustive for the currently generated enum values, but the public functions accept strings. Unknown values are intentionally preserved. This makes newer server values visible and avoids silently rendering an empty label during an older frontend deployment.

### Error Message Safety

Known refusal codes receive product copy and contextual names where available. Unknown codes use the API-provided message. If that message is empty, the user sees `Try again in a moment.` rather than a blank error state.

### Date Handling

`recordDetail` delegates timestamp validation to `toValidDate`. Relative time is added only for a valid timestamp, so malformed provider data cannot produce an invalid date string in the UI.

### Phone Write-Back

The returned `target` is part of the normalized phone value, not merely display metadata. Callers should use it when submitting edits, and should preserve `otherBusinessPhones` when the selected target is `business`.

## Component Interaction Details

| Component | Input Boundary | Output | Primary Consumers |
|---|---|---|---|
| `DeviceOrigin` | Directory source and source ID | Row and member-list origin labels | Device-link and directory views |
| `deviceOrigin` | `source`, `sourceId` | `DeviceOrigin` | Device presentation |
| `recordDetail` | Origin and optional timestamp | Origin plus relative last-seen text | Device rows |
| `machineUseTag` | Machine-use value | Label and tag variant | Device cards and ownership controls |
| `deviceAddedBy` | Device attribution and person systems | Human-readable attribution | Person device lists |
| `primaryUserErrorMessage` | API refusal and optional context | Product-facing error copy | Primary-user mutations |
| `machineName` | Device name source and machine ID | Stable display name | Selection and dialog views |
| `readUserPhone` | Relay account fragment reference | Phone, target, and other numbers | User detail and edit forms |

## Representative Processing Examples

The examples below describe behavior rather than prescribing a new public API:

- An `intune:` source ID produces `Intune` as the row origin and `Intune device` as the member-list origin.
- A Microsoft 365 record without a recognized source prefix produces `Entra ID`; a record from another provider produces `Google Workspace`.
- A device with match keys for hostname and operating system displays `Hostname, OS`.
- A primary-user refusal with code `MACHINE_HAS_PRIMARY_USER` names the device and current owner when both are available.
- A technician with no name but an email is attributed by email, while a directory device with one unambiguous system is attributed by that system's linked name.
- An account with a mobile number displays that number and targets `mobile`; otherwise the first business number is displayed and the remaining numbers are retained.

## Dependency Boundaries

Users Utils depends on local application contracts and shared OpenFrame packages:

- Generated schema enums provide `DirectoryProvider`, `DirectoryMatchKey`, `MachineUse`, and `PrimaryUserSource`.
- Local helpers provide exhaustive-map presentation, date validation, linked-system naming, and standardized refusal messages.
- `@flamingo-stack/openframe-frontend-core` supplies the shared device-name policy and the `DeviceNameSource` type.
- Relay supplies `graphql`, `readInlineData`, and the generated account-fragment reference type for phone normalization.

No downstream repository consumers are recorded in the current partial ecosystem graph; that absence is not proof that no external consumer exists. The functions are internal application utilities, so changes should be validated against the Users views, device-link flows, primary-user mutations, and user edit flow that call them.

## Maintenance Guidance

When extending this module:

1. Add new enum presentation entries beside the existing map and retain a fallback for unknown server values.
2. Keep formatting functions pure and free of network or mutation side effects.
3. Preserve the distinction between display values and write-back metadata, especially for phone targets and additional business numbers.
4. Reuse the shared device-name policy rather than introducing a second naming order.
5. Update refusal copy with a context-aware message only when the API code is stable and the required context is available.
6. Test malformed dates, missing names, unknown enum values, duplicate refusal codes, ambiguous directory systems, and accounts with multiple business numbers.
