# Features Software

The Features Software module provides the shared user interface for installing and updating software on managed devices. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the frontend application. The module is deliberately host-integrated: it owns form state and presentation, while the host supplies catalog search, device selection, schedule rules, and submission behavior.

The module supports two product actions:

- **Install**: choose packages from Brew or WinGet and install them immediately or on a schedule.
- **Update**: update selected packages, optionally configure behavior when an application is open, and optionally keep the package auto-updated.

The implementation is distributed across the verified source files in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software).

## Module Position

OpenFrame OSS Frontend pins the shared package through the preview package URL at `@flamingo-stack/openframe-frontend-core@0.0.977`. The module uses shared UI primitives such as selects, autocomplete, radio groups, checkboxes, date pickers, page layouts, and generated package-manager icons. The host application supplies data-bound integrations through render slots and callbacks.

```mermaid
flowchart LR
    Host["Host application"] --> Form["Software action form"]
    Catalog["Catalog search"] --> Form
    Devices["Device picker"] --> Form
    Timing["Schedule rules"] --> Form
    Form --> Submit["Install or update submission"]
    Form --> Shared["Shared UI primitives"]
    Submit --> Backend["Software bundle and schedule services"]
```

## Architecture Overview

The module has four cooperating layers:

1. **Catalog and row model** — identifies the supported package managers and retains the selected package's identity, description, version, and Homebrew package type.
2. **Action form** — coordinates package rows, run mode, scheduling, update settings, and device scope.
3. **Schedule and update policy controls** — render reusable timing and application-open behavior fields while delegating business rules to the host or constants.
4. **Copy and presentation** — keeps install and update terminology consistent across forms, status messages, detail pages, and log headings.

```mermaid
flowchart TD
    Managers["Package manager definitions"] --> Row["Software row model"]
    Row --> RowFields["Software row fields"]
    RowFields --> Form["Software action form"]
    Form --> Schedule["Schedule fields"]
    Form --> Policies["Update settings"]
    Copy["Install and update copy"] --> Form
    Form --> Scope["Operating-system device scope"]
    Form --> Result["Host submission callback"]
```

## Package Managers and Inventory Sources

The package-manager definitions in [`package-managers.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/package-managers.ts) establish the product's supported installation catalogs:

- `BREW`, displayed as **Brew**, mapped to `MAC_OS`.
- `WINGET`, displayed as **WinGet**, mapped to `WINDOWS`.

Each manager has a grey brand icon for row controls. `packageManagerLabel` provides a safe display label for a raw value. The UI intentionally does not offer Chocolatey as an installation choice, although inventory can report `CHOCOLATEY`. Inventory source labels therefore distinguish Brew, WinGet, Chocolatey, and Unmanaged software.

This distinction is important: the installation form describes what OpenFrame can submit, while inventory describes how software was found on a device.

## Software Rows and Package Search

[`software-row.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-row.ts) defines the row state:

- `key` provides stable identity for React rendering and row updates.
- `packageManager` is the selected supported catalog.
- `pkg` is either absent or a `SelectedPackage` containing `id`, `name`, nullable `description`, nullable `version`, and an optional Homebrew `FORMULA` or `CASK` type.

`newSoftwareRow` creates a Brew row with no package selected. The default row is therefore immediately usable for the common macOS catalog while remaining explicit about the package choice.

[`software-row-fields.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-row-fields.tsx) renders the package manager selector, host-provided software search field, description, current version, and remove action. Changing the package manager clears the selected package so a package from one catalog cannot accidentally be submitted under another catalog.

The search control is a slot. The host receives `PackageSearchSlotProps` with the active manager, selected package, and an `onChange` callback. [`package-search-field-placeholder.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/package-search-field-placeholder.tsx) supplies a disabled fallback labeled **Software Name** and **Search for Software** when search is unavailable or deferred.

## Software Action Form

[`software-action-form.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-action-form.tsx) is the orchestration component for both installation and update flows.

### Form State

`SoftwareActionFormValues` contains:

- `rows`: one or more selected package rows, unless the form targets one existing software title.
- `mode`: `now` or `schedule`.
- `date`, `time`, and `timeReference`: schedule inputs.
- `updateSettings`: optional update policy values for update flows.

The form initializes missing rows, defaults the mode to `now`, and requires the host to provide the initial time reference. It does not guess a timezone or query catalog data itself.

### Host Integration Slots

The host must provide two render functions:

- `renderPackageSearch`: renders the data-bound search control for each row.
- `renderDevicePicker`: renders device selection for the calculated operating-system scope.

This keeps the shared component independent of the application's catalog API and device-query implementation. The device picker receives `SoftwareDeviceScope`, including sorted unique OS values and an `osTypesKey` suitable as a remount key when the candidate operating systems change.

### Multiple Packages and Single-Title Updates

By default, users can add rows with **Add Software**. A row cannot be removed when it is the only row. A host can disable row addition for a one-package experience.

For an update initiated from a software detail page, the host can provide `software`. In that mode the form renders the supplied title and optional summary instead of package rows, submits an empty `rows` array, and uses the title's OS types for device filtering. The server can then select the package that manages that title on each device.

### Run Modes and Submission

The form renders a radio group for immediate or scheduled execution. The submit action label changes with both the action and mode, for example **Run Installation**, **Schedule Install**, **Run Update**, or **Schedule Update**. Submission is delegated to `onSubmit`, so the host controls the request and resulting navigation or notification.

```mermaid
flowchart TD
    Start["Open form"] --> Choose["Choose package manager and software"]
    Choose --> Scope["Calculate supported device operating systems"]
    Scope --> Mode{"Run now or schedule?"}
    Mode -->|"now"| Immediate["Submit immediate run"]
    Mode -->|"schedule"| Timing["Choose date, time, and timezone"]
    Timing --> Validate["Validate schedule start"]
    Validate --> Submit["Submit scheduled run"]
    Immediate --> Host["Host onSubmit callback"]
    Submit --> Host
```

## Scheduling

[`schedule-fields.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/schedule-fields.tsx) renders Date, Time, and Timezone controls. `SoftwareScheduleTiming` is a policy interface supplied by the host:

- `timeReferenceOptions` lists timezone or other time-reference choices.
- `getTimeOptions` calculates valid times for a date and reference.
- `getEarliestDay` limits the date picker.
- `getStartError` reports an invalid or elapsed start.

The component supports `page` and `fill` column layouts. It shows scheduling fields only when the action form's mode is `schedule`; the host therefore owns the actual scheduling constraints while the shared UI remains reusable with script scheduling conventions.

The action copy documents the delivery semantics. Immediate runs start on online devices and are delivered to offline devices when they come online. Scheduled runs use reconnect retry behavior for devices offline at the scheduled time, within the documented seven-day reconnect window. The backend remains the source of truth for dispatch and retry behavior.

## Install and Update Copy

[`software-action-copy.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-action-copy.ts) centralizes all user-facing differences between installation and update:

- action verb and form title;
- run and schedule labels;
- immediate and scheduled mode descriptions;
- started, scheduled, and failed messages;
- detail-page title and per-device log heading.

`softwareActionCopy` safely returns undefined for an unknown action, while `SOFTWARE_ACTION_DETAIL_TITLE` provides the neutral title used before a payload identifies a known action. Keeping this vocabulary in one record prevents a page, toast, and log heading from drifting apart.

## Update Settings

[`update-settings-fields.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/update-settings-fields.tsx) adds update-specific behavior beneath the timing controls.

### Application-Open Policy

`SoftwareUpdatePolicy` models what happens when the target application is running:

- `FORCE` closes the application after the configured countdown.
- `WAIT` waits for the application to close. It can optionally enable a deadline after the first attempt.
- `deadlineSeconds` selects the deadline, from one day through 30 days.
- `countdownSeconds` selects a one-, five-, 15-, or 30-minute countdown when closing can occur.

The UI offers **Force update right away**, deadline choices, and **Update when app closes**. The countdown selector is hidden when the policy simply waits for the application to close and never closes it.

### Auto-Update Policy

`SoftwareUpdateSettingsValues` combines the policy for the current update with:

- `autoUpdate`, which enables installation of later catalog versions on the selected devices;
- `sameForAutoUpdate`, which reuses the current policy for later versions;
- `autoUpdatePolicy`, which supplies a separate policy when the settings differ.

The default policy waits with a seven-day deadline and a five-minute countdown. The default settings also enable auto-update and reuse the same policy. When user notifications are not available, `defaultSoftwareUpdateSettings(false)` opens with force-update behavior to avoid promising a delayed prompt that the device cannot display.

The **Keep it auto-updated** description reflects the backend behavior: enabling it causes later Brew or WinGet catalog versions to be installed on the selected devices. Leaving it unchecked does not necessarily turn off an already active policy; explicit auto-update management or package removal is responsible for turning that policy off.

The form can hide update settings entirely, hide the auto-update choice, or force the submitted `autoUpdate` value off when the host does not expose that capability. This prevents controls from appearing when their values are not yet supported by the host submission path.

## End-to-End Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as "Software action form"
    participant Host as "Host integration"
    participant Catalog as "Package catalog"
    participant Devices as "Device service"
    participant Backend

    User->>Form: Select package manager
    Form->>Host: Request package search slot
    Host->>Catalog: Search selected catalog
    Catalog-->>Host: Return package candidates
    Host-->>Form: Set selected package
    Form->>Host: Request device scope
    Host->>Devices: Load matching devices
    Devices-->>Host: Return selectable devices
    User->>Form: Choose run mode and settings
    Form->>Host: Submit rows, timing, and policies
    Host->>Backend: Submit software bundle or schedule
    Backend-->>Host: Return run status
    Host-->>User: Show started, scheduled, or failed copy
```

## Invariants and Edge Cases

- Only Brew and WinGet are offered for installation and update forms.
- Inventory may still display Chocolatey and Unmanaged sources.
- A package selection is cleared whenever its package manager changes.
- A single row cannot be removed, preventing an empty multi-package form.
- Device scope is derived from selected package managers or the targeted title's supplied OS types.
- OS values are deduplicated and sorted before they are passed to the device picker.
- Schedule controls are rendered only for scheduled mode.
- Update settings are submitted only for update actions when the host enables them.
- When auto-update controls are hidden, the form submits `autoUpdate: false`.
- Unknown action values receive neutral detail-page copy rather than crashing the presentation layer.
- A package described as not installed by its catalog is not implicitly reinstalled; adopting unmanaged software is a separate backend capability.

## Extension Guidance

When integrating this module into a new host:

1. Provide a catalog-backed `renderPackageSearch` implementation and preserve the selected package object in `onChange`.
2. Map each supported package manager to the host's device query and return the resulting picker through `renderDevicePicker`.
3. Reuse the host's scheduling rules through `SoftwareScheduleTiming` rather than duplicating date or timezone validation.
4. Pass the host's initial time reference explicitly.
5. Enable `showUpdateSettings` only when the submission path persists those values.
6. Keep install and update notifications driven by `SOFTWARE_ACTION_COPY` so visible terminology remains consistent.
7. Treat the shared component as presentation and state coordination; backend dispatch, reconnect retry, package adoption, and auto-update lifecycle remain server responsibilities.

## Source Components

The module's verified source components are maintained in the OpenFrame OSS Library:

- [Package manager definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/package-managers.ts)
- [Unavailable package search field](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/package-search-field-placeholder.tsx)
- [Schedule fields](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/schedule-fields.tsx)
- [Action copy](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-action-copy.ts)
- [Action form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-action-form.tsx)
- [Row fields](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-row-fields.tsx)
- [Row model](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/software-row.ts)
- [Update settings](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/software/update-settings-fields.tsx)
