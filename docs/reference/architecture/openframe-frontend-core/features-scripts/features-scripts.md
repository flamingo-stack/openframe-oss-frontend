# Features Scripts

The Features Scripts module provides the shared presentation and interaction layer for script libraries, script schedules, and execution history. It is consumed at runtime by the frontend application through the `@flamingo-stack/openframe-frontend-core` artifact. The module is intentionally host-agnostic: application code maps API and Relay records into the view models defined here, supplies navigation and search slots, and owns form schemas and persistence.

The implementation is sourced from the [OpenFrame Frontend Core Scripts components](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/scripts).

## Module Responsibilities

Features Scripts covers five related concerns:

- **Script presentation**: shell labels and icons, script names, descriptions, supported operating systems, and authors.
- **Schedule authoring**: trigger selection, date and time selection, timezone interpretation, recurrence, offline-device behavior, and an ordered list of scripts.
- **Schedule presentation**: schedule timing, trigger descriptions, recurrence, supported platforms, and device counts.
- **Execution presentation**: execution status, dispatch source, timestamp, device, initiator, and output.
- **Shared table behavior**: card and grid layouts, column sizing, responsive visibility, loading skeletons, row navigation, and optional actions.

The module does not fetch records, define application routes, submit mutations, or decide how host applications validate and serialize their API payloads.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["Host Application"] --> ViewModels["Script, Schedule, And Execution View Models"]
    ViewModels --> Tables["Scripts, Schedules, And Execution Tables"]
    ViewModels --> ScheduleForm["Schedule Form Fields"]
    ScheduleForm --> Timing["Timing And Offline Rules"]
    ScheduleForm --> OrderedScripts["Ordered Script Cards"]
    Tables --> SharedLayout["Shared Table Layout And Loading"]
    Tables --> Cells["Script, Schedule, And Execution Cells"]
    Cells --> Presentation["Shell, Status, Platform, And Text Presentation"]
    ScheduleForm --> HostApp
    Tables --> HostApp
```

The host application is the integration boundary. It translates backend records into stable display values such as formatted dates, names, links, and repeat descriptions. The shared components then render those values consistently in both the product UI and reduced-height or demonstration layouts.

## Primary Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host Application"
    participant Form as "Schedule Form"
    participant Timing as "Timing Helpers"
    participant List as "Ordered Script List"
    participant API as "Host API Adapter"

    Host->>Form: Provide form context and search slot
    Form->>Timing: Build time slots and enforce UI constraints
    Form->>List: Render selected scripts in run order
    List-->>Form: Return reordered scripts and parameter edits
    Form-->>Host: Expose controlled form values
    Host->>API: Validate and serialize schedule
    API-->>Host: Return saved schedule or validation error
```

## Script Library

### Script Tables

`ScriptsTable` renders the script library from `ScriptTableRow` values. A row contains an identifier, name, optional description, shell type, supported operating-system identifiers, an optional author, and an optional detail-page link.

The table supports:

- Card rows with a two-line name and description.
- Grid rows with a primary name and truncated secondary description.
- Shell presentation through `ScriptShellBadge` and `ScriptShellGridCell`.
- Operating-system badges through the shared OS badge group.
- Author avatars with initials fallback.
- Optional row actions and an open-in-new-tab action.
- Loading rows that use the real cell renderers, preserving final geometry.
- Empty-state copy and configurable table layout settings.

### Shell Presentation

`shell-types.ts` defines the user-facing script shell subset: PowerShell, CMD, and Bash. `scriptShellType` resolves a lowercase shell identifier to its definition, while `scriptShellLabel` returns the display label or safely falls back to the original identifier. Unknown values therefore remain visible rather than disappearing.

`ScriptShellBadge` renders the shell icon and label in card layouts. `ScriptShellGridCell` adapts the same information to the one-line grid cell and renders a skeleton icon and text when the row is still loading.

## Schedule Authoring

The schedule form is composed from `ScheduleFormFields` and its schedule-form helpers. It reads and writes a `ScheduleFormData` object from a `react-hook-form` context. The host supplies the form provider, schema, initial record loading, script search implementation, and submit behavior.

### Schedule Form Model

The form model contains:

- A schedule name and description.
- A trigger: `DATE_TIME` or `DEVICE_ONLINE`.
- Date, time, and time-reference fields for date-driven schedules.
- Repeat enablement, interval, and duration unit.
- Offline behavior and reconnect-window values.
- Supported platform identifiers.
- An ordered `scripts` array containing selected script IDs, timeout display values, arguments, environment variables, and inherited defaults.

`DEFAULT_SCHEDULE_FORM_VALUES` starts a schedule with a date-time trigger, server time reference, no recurrence, skip-on-offline behavior, a minimum reconnect window, Windows as the initial platform, and one empty script row. `EMPTY_SCHEDULE_SCRIPT_ROW` is the sentinel state for a card with no selected script.

### Trigger And Timing Behavior

`SCRIPT_SCHEDULE_TRIGGER` defines the two schedule modes:

- **Run on schedule**: exposes date, time, recurrence, and offline-device behavior.
- **Run when device comes online**: collapses date-driven controls and stores the offline behavior as the default skip mode because reconnect is already the trigger.

`ScheduleTimingFields` renders date, time, optional timezone, repeat controls, and their validation states. Its date-driven section remains mounted while hidden so switching triggers restores the values previously entered. The section uses an intrinsic-height transition and `inert` behavior to remove collapsed controls from keyboard navigation.

### Time References And Time Slots

The schedule can interpret a date and time in two ways:

- `SERVER`: the selected wall-clock value is converted to one absolute instant.
- `DEVICE_LOCAL`: the selected wall-clock value is preserved and evaluated in each target device's timezone.

`getTimeSlotOptions` produces 48 half-hour slots, adjusted for the viewer's local offset when the server reference is used. `isSlotOnGrid` detects whether a stored value is valid for the selected reference. `earliestDeviceLocalDay` uses the westernmost world clock as the safe calendar boundary for device-local schedules, while `startOfToday` supplies the normal local boundary.

A server-time schedule cannot start in the past when its date or time has been changed. An existing stored past start remains readable and valid until the user changes it. Device-local schedules do not use the viewer's current instant to judge whether a wall-clock value has passed.

### Recurrence And Reconnect Windows

`DURATION_UNIT_OPTIONS` provides minute, hour, day, week, and month units. A month is represented as 30 days because the backend stores recurrence as seconds.

The backend recurrence grid is based on 30-minute slots. Consequently:

- `snapRepeatInterval` raises minute-based recurrence to at least 30 minutes and aligns it to the grid.
- Other recurrence units are already whole multiples of the grid.
- `snapReconnectInterval` enforces the reconnect-window minimum when minutes are selected, but does not force reconnect windows onto a 30-minute multiple.

`ScheduleOfflineFields` offers `SKIP` and `RETRY_ON_RECONNECT`. The reconnect window is enabled only for retry behavior and is submitted only with that behavior. The fields collapse for the device-online trigger while remaining mounted so the user's previous choice is restored if the trigger changes back.

### Interval Editing

`ScheduleIntervalInput` keeps the raw input text local while sending a parsed number or `null` to the form. This prevents a validated minimum from reappearing while a user is deleting or replacing a value. The form-to-input synchronization is intentionally suppressed while the input is focused and resumes on blur, where the display is normalized to the stored numeric value.

This behavior also keeps Enter submission correct: the form receives each parsed change immediately rather than waiting for blur. Validation remains the host form's responsibility and can be shown only after the first save attempt.

### Ordered Script Selection

`ScheduleScriptsField` manages the `scripts` field array and renders one `ScheduleScriptPickerCard` per entry. Card order is the execution order and is persisted as the order of script IDs. Desktop layouts use the shared sortable-list drag handle; narrow or touch layouts use explicit move buttons.

Each card provides:

- A host-provided script search slot.
- A timeout display seeded from the selected script.
- Script arguments and environment variables.
- Secret environment-variable entry support.
- Remove and reorder controls.

A selected script seeds its own defaults and supported platforms. The schedule carries the default values beside editable values so the host can persist only actual overrides and continue inheriting later script-default changes. The timeout is displayed but is not treated as a schedule-level persisted override by this component.

`ScheduleScriptSearchField` uses server-side search supplied by the host. Client-side filtering is disabled, the currently selected script is reinserted when it is absent from the current result page, and duplicate selections are allowed because a sequence such as `A, B, A` is a valid run order.

## Schedule And Execution Tables

### Schedule Table

`ScriptSchedulesTable` consumes `ScriptScheduleTableRow` values containing the schedule name, description, supported platforms, optional start date and time, optional trigger, optional repeat description, device count, and optional detail link.

The table displays:

- Script name and description.
- Supported operating systems.
- Date and time, or the event trigger when no date exists.
- Repeat description.
- Target device count.
- Optional row actions.
- An open-in-new-tab control.

It supports card and grid layouts, sticky headers, hidden columns, configurable skeleton row counts, and host-provided right-side header content.

### Execution History Table

`ScriptExecutionsTable` consumes `ScriptExecutionTableRow` values containing the execution identifier, formatted dispatch timestamp, status, machine name, organization, initiator, dispatch source, optional script name, output, and detail link.

The table renders:

- Timestamp and execution identifier.
- Status tag.
- Device and customer.
- Initiator and dispatch source.
- Optional script output.
- Optional sub-rows, useful for an execution result panel.
- Open-in-new-tab navigation.

`scriptExecutionStatus` maps the known statuses exhaustively:

| API Status | Display Label | Variant | In Flight |
| --- | --- | --- | --- |
| `QUEUED` | Queued | Grey | Yes |
| `RUNNING` | Running | Warning | Yes |
| `SUCCESS` | Completed | Success | No |
| `FAILED` | Failed | Error | No |

Unknown or absent statuses return no presentation. The table then falls back to the raw value and a neutral tag, while the typed presentation map ensures known status additions are caught during compilation in consumers that use the declared status type.

`ExecutionSourceBadge` identifies scheduled and Mingo-dispatched runs. Manual runs do not receive a chip because the initiating technician already communicates that source. `ScriptExecutionResult` distinguishes loading, in-flight-without-output, completed-with-output, and completed-without-output states.

## Shared Table Infrastructure

### Column Contracts

`scripts-table-columns.ts` is the data-only source of truth for column identifiers, headers, card widths, grid sizes, minimum sizes, responsive visibility, sorting flags, filter flags, and secondary-line metadata. It defines separate layouts for:

- The script library.
- Schedules.
- Execution history.

`scriptsColumnMeta` converts that layout into table metadata, while `scriptsColumnSize` supplies grid sizing. Keeping these values independent of table components allows live tables, skeletons, and visual fixtures to use identical geometry.

### Loading And Navigation

All three table components use the loading scope or their explicit `isLoading` property as a single loading switch. Loading rows preserve stable row IDs and pass empty view-model values through the production cells, so the skeletons match loaded content.

Rows can navigate through their detail link. `OpenInNewTabCell` prevents row-click bubbling and opens the same link in a separate tab. It becomes inert while the table is loading. `RowActionsCell` provides the equivalent event boundary for host-supplied action menus.

### Responsive Rendering

Card cells generally render a primary line and an optional secondary line with truncation. Grid cells reduce the same information to one compact line using `DataTableCell` or `GridTextWithDetailCell`. Column metadata controls when card columns disappear and which grid columns remain available through table settings.

## Integration Contract

A host application integrating Features Scripts should:

1. Import the required components from `@flamingo-stack/openframe-frontend-core`.
2. Map API records to the relevant row interface and pre-format user-facing dates, times, repeat descriptions, and names.
3. Provide stable detail links only when the corresponding page exists in the host application.
4. Wrap schedule fields in a `react-hook-form` provider using a schema compatible with `ScheduleFormData`.
5. Implement `renderScriptSearch` with the host's server-side script query and map selected records to `ScheduleFormScriptRow`.
6. Serialize schedule timing according to the selected time reference and the host API contract.
7. Treat script-card order as execution order when building the mutation payload.
8. Keep validation and mutation errors in the host layer; the shared fields expose controlled values and visual error slots but do not submit data.

## Dependency Summary

Features Scripts is a frontend-core library module rather than an independently published application module. In this repository it is supplied by the pinned npm preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`, published from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The repository consumes that artifact from the configured package preview URL. The repository's application also participates in the broader NATS-based runtime, but the components documented here do not themselves define NATS subjects or network requests.

## Maintenance Notes

- Add a new execution status to the typed status union and presentation map together.
- Keep schedule enum values aligned with the API strings.
- Preserve the distinction between server-time instants and device-local wall-clock values when changing timing helpers.
- Do not replace raw interval editing with eager numeric coercion; it reintroduces cursor and deletion bugs.
- Preserve `useFieldArray` keys rather than script IDs because duplicate scripts are valid.
- Keep loading rows routed through real cells so responsive geometry does not shift after data arrives.
- Verify host links and API serialization at the application boundary; this module intentionally does not invent routes or backend mutations.
