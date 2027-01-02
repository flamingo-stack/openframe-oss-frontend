# Date Picker Ui

The Date Picker Ui module provides reusable React date-selection controls for OpenFrame frontend applications. It centralizes single-date selection, date-range selection, optional time selection, calendar rendering, sorting and date filtering, validation presentation, responsive layout, and viewport-safe popovers.

The module is implemented by the `date-picker.tsx` source file in the OpenFrame OSS Library and consumed through the `@flamingo-stack/openframe-frontend-core` artifact. The [Date Picker Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/date-picker.tsx) is the authoritative implementation.

## Purpose and Scope

Date Picker Ui standardizes how applications collect and display calendar values:

- Select one calendar date with `DatePicker`.
- Select a start and end date with the range mode of `DatePicker`.
- Select a date and time with `DatePickerInput` or `DatePickerInputSimple`.
- Render the shared calendar surface directly with `DatePickerCalendar`.
- Combine date selection with sort direction in `DateFilterPanel`.
- Manage draft filter state and Apply, Reset, and Close actions with `DateFilterMenu`.
- Apply minimum and maximum date bounds consistently across all calendar placements.
- Keep date popovers inside the visible viewport, including short mobile windows.

The module is a presentation and interaction layer. Consumers own the selected value, receive changes through callbacks, and decide how selected dates affect queries, forms, or data loading.

## Architecture Overview

The module is organized around one shared calendar implementation. Higher-level controls compose that calendar with triggers, popovers, field wrappers, sort controls, and time selectors.

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> DatePicker["DatePicker"]
    Consumer --> DateInput["DatePickerInput"]
    Consumer --> SimpleInput["DatePickerInputSimple"]
    Consumer --> FilterMenu["DateFilterMenu"]
    Consumer --> FilterPanel["DateFilterPanel"]
    Consumer --> Calendar["DatePickerCalendar"]
    DatePicker --> Calendar
    DateInput --> Calendar
    SimpleInput --> Calendar
    FilterMenu --> FilterPanel
    FilterPanel --> Calendar
    DatePicker --> Popover["Radix Popover"]
    DateInput --> Popover
    SimpleInput --> Popover
    FilterMenu --> Popover
    Calendar --> DayPicker["react-day-picker"]
    Calendar --> DateUtils["Date Formatting Utilities"]
    Calendar --> Responsive["Responsive and Collision Hooks"]
    DateInput --> Select["Select Controls"]
    SimpleInput --> Select
    DatePicker --> FieldWrapper["Field Wrapper"]
    DateInput --> FieldWrapper
    SimpleInput --> FieldWrapper
```

## Component Responsibilities

### DatePickerCalendar

`DatePickerCalendar` is the shared calendar surface behind the other date controls. It accepts either a single date or a date range and delegates day-grid rendering to `react-day-picker`.

Its responsibilities include:

- Rendering one or two months on medium and larger viewports.
- Reducing a two-month view to one month on smaller viewports.
- Rendering custom previous and next month buttons.
- Applying `fromDate` and `toDate` as disabled-date matchers.
- Combining date bounds with additional `disabledDays` matchers.
- Stopping month navigation when the visible months reach a date bound.
- Preserving a month shape with outside days and fixed weeks.
- Applying design-system styles for selected, today, disabled, outside, and range states.
- Supporting controlled month navigation through `month` and `onMonthChange`.
- Supporting fluid and bare layouts for panels that own their surrounding surface.

The component owns draft range state so that the first range click can be emitted immediately and the second click completes the range. It also tracks the hovered date to show a temporary range preview between the first selected date and the hovered date.

### DatePicker

`DatePicker` is the general-purpose popover control. Its `mode` discriminant determines whether `value` is a `Date` or a `DateRange` and whether `onChange` receives a date or range.

Single-date behavior closes the popover after a date is selected. Range behavior remains open after the first click and closes only after both range endpoints exist.

The trigger is a field-style button with a calendar icon, placeholder or formatted value, disabled presentation, and an invalid marker. `label`, `error`, and `id` are passed to `FieldWrapper` so the control participates in standard field labeling and validation presentation.

### DatePickerInput

`DatePickerInput` combines a calendar date trigger with separate hour and minute selects. In 12-hour mode it also renders an AM or PM select.

When a new calendar date is selected and a previous value exists, the existing hours and minutes are preserved. Time changes clone the existing date when possible, update the relevant local-time fields, and call `onChange` with the resulting date.

The component generates:

- 24 hour options in 24-hour mode.
- 12 hour options in 12-hour mode.
- 60 minute options from `00` through `59`.
- An AM or PM selector only when 12-hour mode is active.

### DatePickerInputSimple

`DatePickerInputSimple` provides the same calendar interaction as `DatePickerInput` but uses one time select. The `timeInterval` prop controls the generated options and defaults to 30 minutes.

Time values are stored as `HH:MM` strings while the display label follows either 24-hour or 12-hour formatting. Selecting a new date preserves the existing time when a value is already present.

### DateFilterPanel

`DateFilterPanel` is a controlled composition of:

1. A sort-direction select.
2. A fluid, single-month `DatePickerCalendar`.

It owns no state. The consumer supplies the current sort and selection and receives updates through `onSortChange` and `onSelect`. Its default mode is range selection, and its labels can be customized for ascending and descending choices.

### DateFilterMenu

`DateFilterMenu` is a calendar-icon-triggered popover for date filtering. It combines `DateFilterPanel` with action buttons and maintains an internal draft until the user applies or resets it.

Important state transitions are:

- Opening the menu initializes the draft from the applied `sort`, `date`, or `range` props.
- Selecting dates or changing sort updates only the draft.
- Apply emits a `DateFilterResult` and closes the menu.
- Close discards the draft and invokes `onClose`.
- Reset clears the date selection, restores `defaultSort`, emits an empty filter result, and leaves the menu open.
- The secondary action is labeled `Reset` when a selection or non-default sort exists; otherwise it is labeled `Close`.

## Data and Type Model

### Selection Modes

The public selection model is discriminated by `mode`:

| Mode | Value | Change callback | Typical use |
| --- | --- | --- | --- |
| `single` | `Date` or `undefined` | `(date: Date \| undefined) => void` | A due date, start date, or appointment date |
| `range` | `DateRange` or `undefined` | `(range: DateRange \| undefined) => void` | Reporting windows and date filters |

`DateRange` comes from `react-day-picker` and contains an optional `from` endpoint and an optional `to` endpoint. During range selection, the first click produces a range with `from` set and `to` unset.

### Shared Base Properties

`DatePickerBaseProps` provides the common configuration surface:

| Property | Type | Description |
| --- | --- | --- |
| `placeholder` | `string` | Text shown when no value is selected. |
| `formatDate` | `(date: Date) => string` | Custom display formatter. |
| `disabled` | `boolean` | Disables the trigger and related time controls. |
| `className` | `string` | Additional trigger or field styling. |
| `numberOfMonths` | `1 \| 2` | Requested calendar width on larger viewports. |
| `fromDate` | `Date` | Inclusive lower calendar bound. Earlier days are disabled. |
| `toDate` | `Date` | Inclusive upper calendar bound. Later days are disabled. |
| `locale` | `DayPickerProps['locale']` | Locale passed to `react-day-picker`. |
| `label` | `string` | Field label rendered by `FieldWrapper`. |
| `error` | `string` | Error message rendered below the field. |
| `invalid` | `boolean` | Explicit invalid state for the trigger. |
| `id` | `string` | Trigger identifier and label target. |

The default formatter uses the viewer timezone and viewer locale. This treats a picked date as a local calendar date rather than converting it through UTC, avoiding a day shift for viewers east of Greenwich.

### DateFilterResult

`DateFilterMenu` emits one of two result shapes:

| Mode | Result shape |
| --- | --- |
| `single` | `{ sort, date }` |
| `range` | `{ sort, range }` |

The result is emitted only by Apply or Reset. Intermediate edits remain internal to the menu.

## Date Selection Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Date Trigger
    participant Calendar as DatePickerCalendar
    participant Consumer as Consumer
    User->>Trigger: Open picker
    Trigger->>Calendar: Render selected value and visible month
    User->>Calendar: Select a day
    Calendar->>Calendar: Validate bounds and disabled matchers
    alt Single mode
        Calendar->>Consumer: Emit selected date
        Calendar->>Trigger: Close popover
    else Range mode, first click
        Calendar->>Calendar: Store range start
        Calendar->>Consumer: Emit incomplete range
    else Range mode, second click
        Calendar->>Calendar: Order range endpoints
        Calendar->>Consumer: Emit complete range
        Calendar->>Trigger: Close popover
    end
```

## Range Selection Behavior

Range mode intentionally separates a draft range from the externally supplied selection:

1. The first click starts a range and immediately calls `onSelect` with `{ from, to: undefined }`.
2. Hovering another date paints a preview between the start and hovered date.
3. The second click completes the range.
4. If the second date precedes the first, the component orders the endpoints chronologically.
5. A completed range uses accent styling for the start and end and a lighter yellow style for middle days.
6. Selecting a new date after a completed range starts a new range.

A completed range requires distinct endpoints. A same-day second click is not considered a complete range for range-end styling or popover completion.

## Bounds and Disabled Days

The public API keeps the names `fromDate` and `toDate`, while the implementation translates them into `react-day-picker` matcher objects:

- `fromDate` becomes `{ before: fromDate }`.
- `toDate` becomes `{ after: toDate }`.
- `disabledDays` is appended to those matchers.

Bounds affect both day selection and navigation. The component compares month ordinals rather than exact dates, so a month containing a boundary remains reachable. For example, a lower bound on the twentieth day still permits navigation to that month so later days in the month can be selected.

Disabled days remain visible in the grid. They are greyed out, use a not-allowed cursor, do not respond to hover styling, and do not receive the today tint. This preserves calendar context while clearly communicating that the day is not actionable.

## Responsive and Layout Behavior

`DatePickerCalendar` uses `useMdUp` to choose the visible month count. A request for two months becomes a one-month view below the medium breakpoint. `fluid` makes the grid fill its host, while the default layout uses fixed day cells.

The `bare` layout removes the calendar card surface and outer inset for hosts that already provide a panel. It keeps the navigation header and grid aligned to the host width and uses a fixed row height so the calendar does not become excessively tall in a narrow column.

```mermaid
flowchart LR
    Host["Calendar Host"] --> ResponsiveCheck{{"Medium viewport?"}}
    ResponsiveCheck -->|"Yes"| Requested["Use requested month count"]
    ResponsiveCheck -->|"No"| OneMonth["Use one month"]
    Requested --> Layout["Apply fixed or fluid layout"]
    OneMonth --> Layout
    Layout --> SurfaceCheck{{"Bare host?"}}
    SurfaceCheck -->|"Yes"| BareSurface["Use host surface and elastic columns"]
    SurfaceCheck -->|"No"| CardSurface["Render bordered calendar surface"]
```

All popover-based controls use a shared collision strategy. Radix receives viewport-aware collision padding, and popover content is capped by the available viewport height with internal vertical scrolling. This keeps action buttons such as Apply visible in short windows.

## Formatting and Time Semantics

### Date Formatting

Without a custom formatter, dates use `formatDateWithTimezone` with `VIEWER_TIMEZONE`, numeric formatting, and the viewer locale. Consumers can replace this behavior with `formatDate` when an application needs a domain-specific representation.

Date ranges are displayed as:

- An empty string when there is no `from` endpoint.
- The formatted start date while the range is incomplete.
- The formatted start and end dates separated by ` - ` when complete.

### Time Formatting

`DatePickerInput` stores time in the selected `Date` using local `getHours`, `getMinutes`, and `setHours` or `setMinutes` operations. `DatePickerInputSimple` uses the same local-time model and generates options from midnight through the end of the day at the configured interval.

When changing the calendar day, both time-enabled inputs preserve the current hours and minutes if a value already exists. When changing time before a date exists, they create a new `Date` based on the current time and apply the selected time.

## Accessibility and Validation

The controls use several accessibility conventions:

- Calendar navigation buttons expose `Previous month` and `Next month` labels.
- Filter menu triggers expose an accessible label, with `Open date filter` as the default.
- A supplied `id` is assigned to the trigger and passed to `FieldWrapper` through `htmlFor`.
- The displayed trigger value receives an `id` derived by appending `-value` to the trigger id.
- The trigger uses `aria-describedby` to associate the value with the labeled control without hiding the selected date from assistive technology.
- Invalid state is exposed through the shared `data-invalid` marker used by other field controls.
- Disabled controls visibly change text, background, and cursor styles.

When supplying a custom `DateFilterMenu` trigger, the element must accept a ref because it is rendered through Radix's `asChild` trigger mechanism. A native button or a ref-forwarding component is appropriate.

## Integration Patterns

### Controlled Single Date

```tsx
<DatePicker
  mode="single"
  value={selectedDate}
  onChange={setSelectedDate}
  label="Start date"
  fromDate={minimumDate}
  toDate={maximumDate}
/>
```

### Controlled Date Range

```tsx
<DatePicker
  mode="range"
  value={selectedRange}
  onChange={setSelectedRange}
  numberOfMonths={2}
  label="Reporting period"
/>
```

### Date and Time With Separate Selects

```tsx
<DatePickerInput
  value={scheduledAt}
  onChange={setScheduledAt}
  showTime
  use24HourFormat
  label="Schedule time"
/>
```

### Date and Interval-Based Time

```tsx
<DatePickerInputSimple
  value={appointmentAt}
  onChange={setAppointmentAt}
  showTime
  timeInterval={30}
  label="Appointment"
/>
```

### Apply-Based Date Filtering

```tsx
<DateFilterMenu
  mode="range"
  sort="desc"
  range={appliedRange}
  onApply={result => {
    setSort(result.sort);
    setAppliedRange(result.range);
  }}
/>
```

## State and Event Contract

The module uses controlled values at its public boundaries:

- `DatePicker`, `DatePickerInput`, and `DatePickerInputSimple` report changes immediately.
- `DatePickerCalendar` reports day selections immediately, including an incomplete first range endpoint.
- `DateFilterPanel` reports sort and calendar edits immediately because its parent owns the state.
- `DateFilterMenu` buffers edits and reports only committed Apply or Reset results.

This distinction is important when integrating with data fetching. Immediate controls are suitable for forms or live filters. `DateFilterMenu` is suitable when a user should make several changes before causing a query refresh.

## Dependency Relationships

```mermaid
flowchart TD
    DatePickerUi["Date Picker Ui"] --> React["React State and Memoization"]
    DatePickerUi --> Radix["Radix Popover"]
    DatePickerUi --> DayPicker["react-day-picker"]
    DatePickerUi --> Icons["lucide-react Icons"]
    DatePickerUi --> DesignSystem["Button, FieldWrapper, Select"]
    DatePickerUi --> Hooks["Viewport and Responsive Hooks"]
    DatePickerUi --> Utilities["Date and Class Utilities"]
    DayPicker --> CalendarGrid["Calendar Grid and Matchers"]
    Radix --> SafeOverlay["Viewport-Safe Overlay"]
    DesignSystem --> FormPresentation["Labels and Validation"]
    Hooks --> SafeOverlay
    Utilities --> Formatting["Viewer-Locale Formatting"]
```

The implementation comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. It relies on the host application's design-system components and hooks for buttons, field wrappers, selects, portal placement, responsive breakpoints, viewport collision padding, class composition, and date formatting.

## Implementation Notes and Maintenance Guidance

- Keep all calendar placements on `DatePickerCalendar`; a second hand-styled day grid would allow interaction and visual states to drift.
- Preserve the translation from `fromDate` and `toDate` to disabled matchers when upgrading `react-day-picker`.
- Treat range selection as a two-step interaction and preserve the incomplete range callback, because filter consumers may use it to update draft state.
- Keep navigation bounds month-based so boundary months remain selectable.
- Preserve the explicit selected and disabled styling priorities. `react-day-picker` concatenates modifier classes, so important utility classes and explicit child selectors prevent disabled or selected states from being visually overridden.
- Preserve viewport collision padding and the available-height cap so Apply and Reset remain reachable in short viewports.
- When changing time behavior, retain the existing date's time while changing its calendar day and retain the existing date while changing time fields.
- When changing accessibility identifiers, keep the relationship among `id`, `htmlFor`, `aria-describedby`, and the derived value identifier intact.

## Summary

Date Picker Ui is a layered, controlled date interaction system. `DatePickerCalendar` supplies the canonical calendar surface and selection behavior; `DatePicker`, the two time-enabled inputs, and the filter components adapt it to common application workflows. Shared bounds, formatting, responsive behavior, accessibility conventions, and viewport-safe overlays make the module consistent across forms, schedulers, and filter experiences.
