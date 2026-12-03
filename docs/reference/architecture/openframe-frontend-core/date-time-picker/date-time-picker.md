# Date Time Picker

The Date Time Picker module provides a reusable client-side form control for selecting a calendar date and, by default, a time. It is implemented in the OpenFrame frontend core library and consumed by applications in this repository through the shared component package.

The component combines a labeled field, a `react-datepicker` calendar and time-selection surface, shared input styling, and dark-theme popup styling. Its state is controlled by the caller: the caller supplies the selected `Date` value and receives changes through `onChange`.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/date-time-picker.tsx`
- **Exported component:** `DateTimePicker`
- **Runtime consumer:** The repository's `apps/web` application
- **Source reference:** [Date Time Picker source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/date-time-picker.tsx)

The implementation belongs to the OpenFrame OSS Library rather than this frontend application repository. Changes to behavior or styling should therefore be made in the library and then consumed through the repository's pinned frontend-core dependency.

## Purpose And Responsibilities

The Date Time Picker has five primary responsibilities:

1. Render an optional field label.
2. Present a full-width date input backed by `react-datepicker`.
3. Provide date and time selection with configurable display and interval settings.
4. Forward the selected value to the parent through a controlled callback.
5. Apply OpenFrame design tokens and dark popup styling consistently across the application.

It does not own application data, persistence, validation, timezone conversion, form submission, or API communication. Those concerns remain with the parent form or feature that embeds the component.

## Architecture Overview

The module is a thin presentation adapter around a third-party picker. The parent owns the value, while `DateTimePicker` maps application-facing props to the picker and supplies the shared visual treatment.

```mermaid
flowchart TD
    Parent["Parent Form"] -->|"value: Date"| DateTimePicker["DateTimePicker"]
    Parent -->|"onChange callback"| DateTimePicker
    DateTimePicker -->|"selected, formatting, and disabled props"| ReactDatePicker["react-datepicker"]
    DateTimePicker -->|"optional label"| Label["Label"]
    DateTimePicker -->|"shared classes and popup CSS"| Theme["OpenFrame Theme"]
    ReactDatePicker -->|"Date or null"| DateTimePicker
    DateTimePicker -->|"Date or null"| Parent
```

### Component Boundaries

| Boundary | Responsibility |
| --- | --- |
| Parent form or feature | Stores the selected value, handles changes, and decides how the date is used or persisted. |
| `DateTimePicker` | Composes the label and picker, applies defaults, and passes configuration through. |
| `react-datepicker` | Provides calendar navigation, date selection, optional time selection, and input interaction. |
| `Label` | Renders the optional accessible visual label using the shared UI primitive. |
| OpenFrame design tokens | Supply field colors, focus colors, spacing conventions, and dark popup colors. |

## Component API

`DateTimePicker` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `Date \| undefined` | `undefined` | The currently selected date and time. The component passes this value to the underlying picker as its selected value. |
| `onChange` | `(date: Date \| null) => void` | Required | Callback invoked when the picker changes. A `Date` represents a selection; `null` represents no selection. |
| `disabled` | `boolean` | `false` | Disables the input and picker interaction when true. |
| `label` | `string` | `undefined` | Optional field label. The label is rendered only when a value is supplied. |
| `placeholder` | `string` | `Select date and time` | Placeholder shown when no date is selected. |
| `className` | `string` | `undefined` | Additional classes applied to the outer wrapper. |
| `showTimeSelect` | `boolean` | `true` | Controls whether the time-selection area is shown. |
| `timeFormat` | `string` | `HH:mm` | Format passed to the time selector. |
| `timeIntervals` | `number` | `15` | Minutes between available time options. |
| `dateFormat` | `string` | `MMMM d, yyyy h:mm aa` | Display format passed to the input and calendar. |

### Controlled Value Contract

The component is controlled rather than internally stateful:

- `value` is supplied by the parent.
- User interaction is handled by `react-datepicker`.
- The picker calls the component's `onChange` handler with either a `Date` or `null`.
- The parent is responsible for storing the new value and passing it back as `value`.

This contract makes the component suitable for form libraries and local React state without introducing a second source of truth.

## Rendering And Data Flow

The rendered structure is intentionally small:

1. An outer `div` receives `space-y-2` and the optional caller-provided `className`.
2. When `label` is present, a shared `Label` receives the label text and secondary OpenFrame typography classes.
3. A full-width inner wrapper contains `DatePicker`.
4. `DatePicker` receives the controlled value, callback, interaction flags, formatting options, placeholder, and input classes.
5. The component emits the picker result through `onChange` without transforming it.

```mermaid
sequenceDiagram
    participant User
    participant Picker as DateTimePicker
    participant Library as react-datepicker
    participant Form as Parent Form

    User->>Library: Select date or time
    Library->>Picker: Invoke onChange with Date or null
    Picker->>Form: Forward Date or null
    Form->>Picker: Render with updated value
    Picker->>Library: Pass selected value
```

## Default Selection Behavior

The default configuration is optimized for scheduling and administrative forms:

- Time selection is enabled.
- Time options are displayed in 24-hour `HH:mm` format.
- Available times are separated by 15-minute intervals.
- The input displays a long month name, day, year, and 12-hour time with an AM or PM suffix.
- The placeholder communicates that both a date and time can be selected.

Consumers can disable time selection or change the formatting and granularity without changing the component implementation.

## Styling And Theming

### Input Styling

The shared `inputClassName` is built with the `cn` utility and follows the application's input pattern. It provides:

- A fixed 40-pixel control height.
- Full width and rounded borders.
- Standard horizontal and vertical padding.
- Focus-visible outline and ring behavior.
- Disabled cursor and opacity behavior.
- OpenFrame token-based border, surface, text, placeholder, and accent colors.
- A mobile text size adjustment to reduce browser zoom behavior on small screens.

The `className` prop affects the outer layout wrapper, not the picker input itself. This allows callers to control placement and spacing while preserving the module's field-control styling.

### Calendar Popup Styling

The component injects CSS for the `react-datepicker` popup because the popup is rendered by the third-party library rather than by the input's local class list. The rules establish a dark visual system:

- Popup surface: dark charcoal background.
- Popup border: dark gray border.
- Header: slightly lighter charcoal surface.
- Primary text: near-white.
- Secondary weekday and navigation glyphs: muted gray.
- Hover state: dark gray highlight.
- Selected and keyboard-selected dates: OpenFrame yellow with black text.
- Time panel: matching dark surface and separating border.
- Selected time: OpenFrame yellow with black text.

The popup and its popper are assigned a high stacking order so the calendar remains above surrounding application surfaces such as drawers and modals.

```mermaid
flowchart LR
    Input["Full-Width Input"] --> Popup["Calendar Popup"]
    Popup --> Calendar["Calendar Days"]
    Popup --> TimePanel["Time Selection"]
    Calendar --> Selected["Yellow Selected State"]
    TimePanel --> Selected
    Popup --> Layer["High Z-Index Layer"]
```

## Interaction Flow

```mermaid
flowchart TD
    Start["User Focuses Field"] --> Open["Picker Opens"]
    Open --> Date["User Chooses Date"]
    Date --> TimeDecision{{"Time Selection Enabled?"}}
    TimeDecision -->|"Yes"| Time["User Chooses Time"]
    TimeDecision -->|"No"| Commit["Picker Emits Selection"]
    Time --> Commit
    Commit --> Callback["onChange Receives Date or null"]
    Callback --> Store["Parent Updates Its State"]
    Store --> Render["DateTimePicker Renders New Value"]
```

When `showTimeSelect` is false, the flow skips the time panel and the selected calendar date is emitted directly. When the user clears or otherwise removes the selection, the callback can receive `null`; the parent should handle that state explicitly.

## Integration Guidance

A consumer should treat `DateTimePicker` as a controlled field and keep the selected value in the surrounding form state. A typical integration has these responsibilities:

- Initialize the field with `undefined` or a valid `Date`.
- Pass the state value to `value`.
- Update state in `onChange`.
- Persist or submit the value only in the parent feature.
- Decide whether an empty value is valid.
- Apply business validation such as minimum dates, maximum dates, required fields, or timezone rules outside this component.

The component does not expose minimum-date, maximum-date, filtering, or timezone props. If a consumer needs those behaviors, the shared component API must be extended rather than relying on undocumented picker behavior.

## Accessibility And Usability Considerations

The component supports several baseline usability behaviors through its composition and styling:

- The optional label is rendered through the shared `Label` primitive.
- The picker remains a native text-input-like control supplied by `react-datepicker`.
- Focus-visible styling makes keyboard focus apparent.
- Keyboard-selected dates receive the same high-contrast selected-state treatment as pointer-selected dates.
- Disabled styling communicates unavailable interaction.
- Full-width layout improves touch targeting on narrow screens.
- `touch-manipulation` and the mobile text sizing reduce friction on touch devices.

Consumers should provide a meaningful `label` when the field's purpose is not otherwise obvious. They should also define validation and error presentation at the parent form level, since the current API has no error or help-text props.

## Date And Time Semantics

`DateTimePicker` forwards JavaScript `Date` objects without converting them. Consequently, the parent feature owns the interpretation of the selected instant:

- Do not assume the display format is the persistence format.
- Normalize the value explicitly before sending it to an API.
- Apply the relevant user, customer, device, or organization timezone in the parent feature when required.
- Avoid deriving a date-only value from a date-time selection without defining the timezone used for that conversion.

The component's `dateFormat` controls presentation only. It does not change the underlying `Date` value.

## Dependency And Runtime Context

The module has three direct implementation dependencies:

1. `react-datepicker` supplies the picker behavior and popup structure.
2. The shared `cn` utility merges CSS class names.
3. The shared `Label` UI primitive renders the optional label.

The component is marked `'use client'`, so it is intended for a browser-rendered React environment. Calendar interaction, focus behavior, and event callbacks occur on the client. No server-side data fetch or mutation is performed by this module.

```mermaid
flowchart TD
    App["OpenFrame Web App"] --> Core["OpenFrame Frontend Core"]
    Core --> DateTimePicker["DateTimePicker"]
    DateTimePicker --> ReactDatePicker["react-datepicker"]
    DateTimePicker --> Cn["cn Utility"]
    DateTimePicker --> Label["Label Primitive"]
```

## Error Handling And Edge Cases

The component delegates most input behavior to `react-datepicker` and does not add custom error handling. Consumers should account for the following cases:

- **No initial value:** The picker renders its placeholder.
- **Cleared selection:** `onChange` may receive `null`; the parent should decide whether to retain, clear, or reject that state.
- **Disabled field:** The input cannot be interacted with and receives disabled visual treatment.
- **Date-only mode:** Set `showTimeSelect` to false and choose a date format appropriate for a date-only field.
- **Custom intervals:** Smaller intervals increase the number of time options and may affect popup usability.
- **Invalid business range:** Enforce range rules in the parent because the current component does not expose range constraints.
- **Timezone-sensitive values:** Convert or serialize explicitly at the application boundary.

## Maintenance Notes

When modifying the module, preserve the following invariants unless the public contract is intentionally changed:

- Keep `onChange` nullable because clearing is a supported picker outcome.
- Keep the component controlled by `value` rather than adding internal selected-date state.
- Keep the popup above overlay content unless the application's layering model changes.
- Keep selected and keyboard-selected states visually consistent.
- Keep the input full width so the component remains usable in responsive forms.
- Keep presentation formatting separate from date serialization and business validation.

Changes to the public props, default formats, or date semantics should be reviewed by all consumers in the frontend-core dependency before release.

## Summary

Date Time Picker is a focused, reusable UI adapter for selecting a `Date` or clearing a selection. It centralizes the calendar and time-picker experience, shared input styling, responsive behavior, and dark popup presentation while leaving state management, validation, timezone handling, and persistence to the embedding feature.
