# Ui Date Picker

The Ui Date Picker module provides the shared date-selection controls used by OpenFrame frontend applications. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is implemented in [`date-picker.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/date-picker.tsx).

The module supports single dates, date ranges, optional time selection, date bounds, localized display, responsive calendars, sorting controls, and draft-and-apply filtering. Its components are controlled at their public boundaries, while popovers and filter menus maintain transient UI state internally.

## Module Purpose

Ui Date Picker standardizes date interaction across forms, data tables, filter menus, and scheduling-style interfaces. It centralizes several behaviors that should remain consistent:

- Single-date and date-range selection.
- Calendar navigation with optional minimum and maximum dates.
- Date display in the viewer's timezone and locale by default.
- Responsive one-month or two-month calendar presentation.
- Optional hour, minute, period, or interval-based time selection.
- Accessible labels, validation state, disabled state, and error presentation.
- A shared sort-and-date filter surface with explicit Apply and Reset actions.
- Popover collision handling so date controls remain usable in short viewports.

The module does not fetch data or apply filters to a backend. Consumers own the selected values and decide what to do after `onChange` or `onApply` callbacks.

## Architecture Overview

Ui Date Picker is a layered component family. `DatePickerCalendar` is the reusable calendar surface; the input and filter components compose it with Radix popovers, field wrappers, select controls, and application-owned callbacks.

```mermaid
flowchart TD
    Consumer["OpenFrame application"] --> Picker["DatePicker"]
    Consumer --> Input["DatePickerInput"]
    Consumer --> SimpleInput["DatePickerInputSimple"]
    Consumer --> FilterMenu["DateFilterMenu"]
    FilterMenu --> FilterPanel["DateFilterPanel"]
    Picker --> Calendar["DatePickerCalendar"]
    Input --> Calendar
    SimpleInput --> Calendar
    FilterPanel --> Calendar
    Calendar --> DayPicker["react-day-picker"]
    Picker --> Popover["Radix Popover"]
    Input --> Popover
    SimpleInput --> Popover
    FilterMenu --> Popover
    Input --> TimeSelect["Select time controls"]
    SimpleInput --> TimeSelect
    Calendar --> DateFormat["formatDateWithTimezone"]
    Picker --> Field["FieldWrapper"]
    Input --> Field
    SimpleInput --> Field
```

### Component Responsibilities

| Component | Responsibility | State Ownership |
| --- | --- | --- |
| `DatePickerCalendar` | Renders the calendar grid, navigation, bounds, selection states, and range preview. | Owns draft range, hover date, and uncontrolled visible month; selection is reported through `onSelect`. |
| `DatePicker` | Provides a field-like trigger for a single date or range. | Owns popover open state; the selected value is controlled by the consumer. |
| `DatePickerInput` | Adds independent hour, minute, and optional AM/PM selects to a single-date picker. | Owns popover open state; date and time are controlled through `value` and `onChange`. |
| `DatePickerInputSimple` | Adds one interval-based time select to a single-date picker. | Owns popover open state; date and time are controlled through `value` and `onChange`. |
| `DateFilterPanel` | Combines sort direction with a fluid calendar. | Fully controlled; it owns no draft state. |
| `DateFilterMenu` | Provides a calendar-triggered filter popover with draft, Apply, Reset, and Close behavior. | Owns popover and draft filter state; applied values are emitted through `onApply`. |

## Selection Modes

The public `DatePickerProps` union is discriminated by `mode`:

- `mode: 'single'` uses a `Date | undefined` value and an `onChange` callback.
- `mode: 'range'` uses a `DateRange | undefined` value and an `onChange` callback.

The range calendar treats selection as a two-step interaction:

1. The first click creates `{ from: selectedDate, to: undefined }` and immediately calls `onSelect`.
2. The second click completes the range and orders the earlier date as `from` and the later date as `to`.
3. While the range is incomplete, hovering previews the interval between the first selected date and the hovered date.
4. A completed single-month or multi-month range is styled with accent-colored start and end cells and a distinct middle tint.

A range picker closes its popover only after both endpoints exist. A single picker closes after a date is selected.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> SingleDate: first date selected
    SingleDate --> CompleteRange: second date selected
    SingleDate --> SingleDate: hover previews range
    CompleteRange --> SingleDate: new date starts range
    Empty --> SelectedDate: single mode selection
    SelectedDate --> [*]: popover closes
    CompleteRange --> [*]: range popover closes
```

## Calendar Rendering

`DatePickerCalendar` wraps `react-day-picker` and supplies the shared design-system presentation. It always shows outside days and fixed weeks, which keeps the calendar shape stable between months.

### Calendar Layout

- One month is displayed by default.
- Two months can be requested with `numberOfMonths={2}`.
- On viewports below the module's medium breakpoint, the calendar displays one month even when two months were requested.
- `fluid` makes the calendar fill its host width and allows day cells to flex.
- `bare` removes the calendar card surface and outer inset for hosts that already provide their own panel surface.
- The calendar navigation uses fixed-size outline icon buttons and separate previous and next controls.
- The visible month caption is formatted as a localized month and year.

The filter panel uses `fluid` mode so the calendar aligns with the surrounding filter controls. A bare calendar is intended for an already-owned panel and should not be treated as a second card surface.

### Date Bounds and Disabled Days

The public `fromDate` and `toDate` props are converted into `react-day-picker` matcher objects:

- `fromDate` disables dates before the lower bound.
- `toDate` disables dates after the upper bound.
- `disabledDays` adds matcher predicates or matcher arrays on top of those bounds.

Disabled dates remain visible, retain the calendar's shape, and receive disabled styling. Navigation also stops at the first or last month containing a selectable bound. Bounds are compared at month granularity, so a month containing a bound remains reachable even if the bound falls partway through that month.

This translation is important because the implementation targets `react-day-picker` v9 semantics rather than forwarding the removed v8-style bound props directly.

### Month Control

The calendar supports both controlled and uncontrolled visible-month behavior:

- Omit `month` and `onMonthChange` to let the calendar manage visible month state.
- Provide both when month changes must trigger external work, such as refetching availability.
- `onMonthChange` is called after the component updates its internal month state.

When two months are visible, the second panel renders the month immediately after the controlled or uncontrolled primary month. The previous and next controls are placed at the outer edges of the two-month presentation.

## Date Formatting and Timezone Behavior

The default date formatter uses `formatDateWithTimezone` with `VIEWER_TIMEZONE`, numeric formatting, and the viewer locale. This preserves a picked local calendar date when it is displayed. Consumers can provide `formatDate` when their domain requires another presentation.

The component distinguishes date display from time editing:

- `DatePicker` formats the selected date or range as text.
- `DatePickerInput` reads and changes the hour, minute, and period from the `Date` value.
- `DatePickerInputSimple` exposes a single `HH:MM` value from a generated interval list.

When a new date is selected in either time-enabled input and an existing value is present, the existing time is preserved. When a time is selected before a date exists, the component starts from the current date and applies the chosen time.

## Time-Enabled Inputs

### DatePickerInput

`DatePickerInput` is a single-date control with optional independent selects:

- Hours use either `00` through `23` in 24-hour mode or `01` through `12` in 12-hour mode.
- Minutes use `00` through `59`.
- AM/PM is rendered only in 12-hour mode.
- Changing a date preserves the existing hour and minute.
- Changing a time emits a new `Date` through `onChange`.

Use this component when users need direct control over each time field or when the hour, minute, and period controls should remain visually separate.

### DatePickerInputSimple

`DatePickerInputSimple` renders one time select beside the date trigger. Its `timeInterval` defaults to 30 minutes and generates values from `00:00` through the last interval before the end of the day. Labels are shown in either 24-hour form or 12-hour form with an AM/PM suffix.

Use this component when a constrained set of time slots is preferable to three independent controls.

## Filter Workflow

`DateFilterPanel` is the shared presentation used by the filter menu and mobile filter surfaces. It combines:

1. A sort-direction select with `asc` and `desc` values.
2. A fluid one-month calendar.
3. Controlled selection callbacks supplied by its consumer.

`DateFilterMenu` adds the draft-and-commit workflow around that panel.

```mermaid
sequenceDiagram
    participant User
    participant Menu as DateFilterMenu
    participant Panel as DateFilterPanel
    participant Consumer

    User->>Menu: Open filter
    Menu->>Menu: Copy applied sort and date values to draft state
    User->>Panel: Change sort or calendar selection
    Panel->>Menu: Report draft change
    User->>Menu: Press Apply
    Menu->>Consumer: onApply drafted DateFilterResult
    Menu->>Menu: Close popover
```

### Draft State Rules

- Opening the menu resets the draft from the currently applied `sort`, `date`, or `range` props.
- Closing through the Close button, outside click, or Escape invokes `onClose` without applying draft changes.
- Apply emits the current draft in a mode-specific `DateFilterResult` and closes the menu.
- Reset restores `defaultSort`, clears the selection, and immediately emits an empty filter result through `onApply`.
- The action label changes from Close to Reset when a date selection exists or the draft sort differs from `defaultSort`.

The consumer should refetch or recompute its data in response to `onApply`; the menu itself does not perform filtering.

## Accessibility and Validation

The date controls use several accessibility and form-integration conventions:

- Calendar navigation buttons expose `Previous month` and `Next month` labels.
- A provided `id` is assigned to the trigger button and is used by `FieldWrapper` through `htmlFor`.
- The displayed value receives an `id` derived from the trigger id, and the trigger references it with `aria-describedby`.
- `DateFilterMenu` supplies an accessible trigger label, defaulting to `Open date filter`.
- A custom filter trigger is rendered through Radix `asChild` and must accept a ref, such as a native button.
- `disabled` prevents interaction and applies disabled text and background styling.
- `invalid` or `error` sets the shared `data-invalid` marker used by form validation behavior.
- `error` is rendered through `FieldWrapper` when the component's props include the error field.

Consumers should provide a meaningful `label` or `aria-label` when the surrounding UI does not otherwise identify the control.

## Popover and Viewport Behavior

All popover-based date controls use a shared collision strategy:

- Radix Popover renders through the configured portal container when one is available.
- The popover receives a collision padding of 16 pixels, increased when viewport-specific padding requires it.
- Content is capped by Radix's available-height CSS variable and scrolls vertically when the viewport is short.
- The filter menu keeps its action row fixed while the sort and calendar area scrolls.
- A high stacking order keeps the calendar above surrounding application surfaces.

This behavior prevents the calendar and Apply action from being placed below the visible viewport, especially on short lists and mobile shells.

## Data Flow

```mermaid
flowchart LR
    Props["Controlled value props"] --> Trigger["Trigger display"]
    Trigger --> Open["Popover open state"]
    Open --> Calendar["DatePickerCalendar"]
    Calendar --> Selection["Date or DateRange selection"]
    Selection --> Callback["onChange or onSelect"]
    Callback --> Owner["Consumer state"]
    Owner --> Props
    Bounds["fromDate, toDate, disabledDays"] --> Calendar
    Locale["locale and formatDate"] --> Trigger
    Time["Time select"] --> Callback
```

The key invariant is that the selected date or range belongs to the consumer. Internal state is limited to interaction details such as popover visibility, incomplete range drafting, hover preview, and visible month navigation.

## Integration Guidance

### Choosing a Component

| Requirement | Recommended component |
| --- | --- |
| One date or date range in a form | `DatePicker` |
| One date with separate hour, minute, and period controls | `DatePickerInput` with `showTime` |
| One date with interval-based time choices | `DatePickerInputSimple` with `showTime` |
| Sort plus date filtering with Apply and Reset | `DateFilterMenu` |
| Always-visible sort and calendar block | `DateFilterPanel` |
| Always-visible calendar only | `DatePickerCalendar` |

### Controlled Usage Pattern

The following example demonstrates the shape of a single-date integration. The application owns the value and passes updates back to the component.

```tsx
import { useState } from 'react';
import { DatePicker } from '@flamingo-stack/openframe-frontend-core';

export function ExampleDateField() {
  const [date, setDate] = useState<Date | undefined>();

  return (
    <DatePicker
      id="service-date"
      label="Service date"
      mode="single"
      value={date}
      onChange={setDate}
      fromDate={new Date()}
    />
  );
}
```

For range selection, store and pass a `DateRange` value. For filtering, keep applied values separate from the draft values managed by `DateFilterMenu` and update the applied state in `onApply`.

## Dependency Boundary

The module runs as part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The implementation assembles the following library and local primitives:

- `react-day-picker` for calendar mechanics, matchers, selection, and locale support.
- `@radix-ui/react-popover` for anchored popovers, portals, collision handling, and outside-close behavior.
- `lucide-react` for calendar, navigation, and sorting icons.
- OpenFrame frontend-core `Button`, `FieldWrapper`, `Select`, portal-container utilities, viewport-collision utilities, and date-formatting utilities.

The source of the library implementation is the verified external file linked at the top of this document. No application route or backend endpoint is required by Ui Date Picker itself.

## Maintenance Considerations

When changing this module, preserve the following contracts:

- Keep single and range props discriminated by `mode`.
- Keep `fromDate` and `toDate` translated into disabled matchers so bounds remain effective with the current calendar library.
- Keep range selection ordering deterministic when the second click precedes the first date.
- Preserve the distinction between an incomplete range and a completed range.
- Avoid duplicating calendar markup in consumers; use `DatePickerCalendar` for always-visible grids.
- Preserve viewer-locale formatting unless a consumer explicitly supplies `formatDate`.
- Keep disabled dates visibly distinct and non-interactive.
- Retain viewport collision padding and internal scrolling so action buttons remain reachable.
- Treat `DateFilterMenu` draft state as uncommitted until Apply, except for Reset, which intentionally commits the cleared filter immediately.
- Maintain accessible trigger naming when changing ids, labels, or displayed-value rendering.
