# Phone Input Ui

The Phone Input Ui module provides a reusable React telephone-number field for OpenFrame applications. It combines a country selector with a telephone input, keeps country and number state controlled by the parent, and reports delayed or immediate validation results through an optional callback.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through that library's published frontend package.

## Module Purpose

Phone Input Ui standardizes three related concerns:

- Selecting a country from a prioritized or complete country list.
- Accepting a constrained, human-readable telephone-number format.
- Validating a non-empty number against the selected country without validating on every keystroke.

The component does not own the phone value or country selection. Its parent remains the source of truth and receives changes through callbacks.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library:

- [Phone Input source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-input.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The module is part of the `openframe-frontend-core-components` area in the supplied module tree. Its country metadata and validation behavior come from the sibling utility `country-phone-utils` in the same frontend library.

## Architecture Overview

Phone Input Ui is a controlled presentation component. The parent supplies the current values and receives user actions, while the component coordinates presentation primitives and local validation state.

```mermaid
flowchart LR
    Parent["Parent Form"] -->|"value and countryCode"| PhoneInput["PhoneInput"]
    PhoneInput -->|"onPhoneChange"| Parent
    PhoneInput -->|"onCountryChange"| Parent
    PhoneInput -->|"onValidationChange"| Parent
    PhoneInput --> CountryData["country-phone-utils"]
    PhoneInput --> Select["Select"]
    PhoneInput --> Input["Input"]
    CountryData --> PhoneParser["libphonenumber-js"]
```

### Responsibilities By Component

| Component | Responsibility |
| --- | --- |
| `PhoneInput` | Coordinates country selection, number entry, validation timing, and rendering. |
| `PhoneInputProps` | Defines the controlled-value and callback contract. |
| `getCountryPhoneData` | Supplies memoized country metadata divided into priority and other countries. |
| `validatePhoneNumber` | Treats blank input as valid and otherwise delegates country-aware validation. |
| `Select` primitives | Render the country trigger, grouped options, and separator. |
| `Input` | Render the telephone input and forward standard input behavior. |
| `libphonenumber-js` | Performs country-aware phone-number validation through the utility layer. |

## Public API

### `PhoneInputProps`

`PhoneInputProps` defines the following contract:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `value` | `string` | Yes | Controlled phone-number text. |
| `countryCode` | `CountryCode` | Yes | Controlled ISO-style country code used for display and validation. |
| `onPhoneChange` | `(phone: string) => void` | Yes | Called when accepted input text changes. |
| `onCountryChange` | `(country: CountryCode) => void` | Yes | Called when the selected country changes. |
| `onValidationChange` | `(isInvalid: boolean) => void` | No | Receives the current invalid state when validation runs or the field is cleared. |
| `disabled` | `boolean` | No | Disables both the selector and input when true. |
| `placeholder` | `string` | No | Input placeholder. Defaults to `Phone Number (optional)`. |
| `onKeyDown` | `KeyboardEvent` callback | No | Receives keyboard events from the telephone input. |

The component does not expose a ref or an imperative validation method. Validation is triggered by input activity, country changes, and blur events.

## Rendering Structure

The rendered layout is a full-width flex row with a fixed-width country selector and a flexible telephone input.

```mermaid
flowchart TD
    Wrapper["Full-width flex wrapper"] --> CountrySelect["Country selector, 130px"]
    Wrapper --> PhoneField["Telephone input, flexible width"]
    CountrySelect --> Trigger["Flag and dial code"]
    CountrySelect --> Menu["Scrollable country menu"]
    Menu --> PriorityGroup["Priority countries"]
    Menu --> Separator["Visual separator"]
    Menu --> OtherGroup["Other countries"]
    PhoneField --> Placeholder["Optional phone placeholder"]
    PhoneField --> WarningBorder["Warning border when invalid"]
```

### Country Selector

The country selector uses the `countryCode` prop as its controlled value. The selected country is located by searching the concatenation of the priority and other country arrays. When found, the trigger displays its flag and dial code.

The menu has these characteristics:

- Priority countries are rendered first.
- A separator divides priority countries from all other countries.
- Each option displays a flag, dial code, and country name.
- The country name is supplied as the option's text value for selection and accessibility behavior.
- The menu is capped at a height of 300 pixels and uses a wider surface than the trigger.

If the supplied country code cannot be found in the metadata, the trigger has no selected-country content, although the controlled country value is still passed to the selector.

### Telephone Input

The telephone field is rendered as an input of type `tel`. It accepts only an empty string or characters matching the following format:

```text
Digits, hyphens, parentheses, and spaces
```

The input deliberately does not accept a plus sign through its local input filter. The country dial code is represented by the separate selector. Accepted text is passed unchanged to `onPhoneChange`; formatting and persistence remain the responsibility of the parent or downstream form logic.

## State And Validation Model

The component has two local stateful mechanisms:

1. `isInvalid`, which controls the warning-border presentation.
2. A timeout reference used to debounce validation by 300 milliseconds.

The phone value and country code themselves are not local state. They are read from props, so the parent must update them after receiving callbacks.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Editing: accepted input with digits
    Editing --> Pending: more than four digits
    Pending --> Valid: debounce completes and number is valid
    Pending --> Invalid: debounce completes and number is invalid
    Editing --> Empty: input cleared
    Invalid --> Pending: accepted input changes
    Valid --> Pending: accepted input changes
    Pending --> Valid: blur confirms valid number
    Pending --> Invalid: blur confirms invalid number
    Invalid --> Pending: country changes with a value
    Valid --> Pending: country changes with a value
```

### Validation Rules

Validation is performed by `validatePhoneNumber(phone, countryCode)` and follows these rules:

- Empty or whitespace-only values are valid because the field is optional.
- A value with no digits is treated as valid and clears the invalid state.
- While typing, validation is scheduled only after the value contains more than four digits.
- Scheduled validation waits 300 milliseconds after the latest qualifying change.
- A new qualifying change cancels the previous scheduled validation.
- Blur runs validation immediately with the current controlled value.
- Changing country calls `onCountryChange` and schedules validation when a phone value exists.
- The invalid result is reported through `onValidationChange` when validation runs.

The component uses the selected country code to validate the number. The utility delegates non-empty validation to the phone-number parser, so a number can be syntactically accepted by the input filter and still be semantically invalid for the selected country.

### Invalid Presentation

When validation marks the value invalid, the input receives an additional warning-border class. The component does not render an error message, alter the placeholder, or block form submission itself. A parent can use `onValidationChange` to display messaging or disable submission.

## Interaction And Data Flow

```mermaid
sequenceDiagram
    participant User
    participant PhoneInput
    participant Parent
    participant Validator

    User->>PhoneInput: Types accepted phone characters
    PhoneInput->>Parent: onPhoneChange(value)
    Parent-->>PhoneInput: Renders updated value
    PhoneInput->>PhoneInput: Waits 300 milliseconds after more than four digits
    PhoneInput->>Validator: validatePhoneNumber(value, countryCode)
    Validator-->>PhoneInput: Valid or invalid
    PhoneInput->>Parent: onValidationChange(isInvalid)
    User->>PhoneInput: Blurs field
    PhoneInput->>Validator: Validates immediately
    Validator-->>PhoneInput: Valid or invalid
    PhoneInput->>Parent: Reports validation result
```

### Country Change Flow

```mermaid
flowchart TD
    SelectAction["User selects country"] --> CountryCallback["Call onCountryChange"]
    CountryCallback --> HasValue{{"Phone value exists?"}}
    HasValue -->|"No"| NoValidation["Do not schedule validation"]
    HasValue -->|"Yes"| Schedule["Schedule 300ms validation"]
    Schedule --> CancelPrevious["Cancel previous timeout"]
    CancelPrevious --> Validate["Validate current phone against country"]
    Validate --> Report["Update local border and optional callback"]
```

## Lifecycle And Cleanup

The component creates a timeout only when delayed validation is requested. On unmount, it clears the pending timeout. This prevents a delayed validation callback from running after the component has been removed and avoids retaining the component through an obsolete timer.

The timeout is also cleared before every new delayed validation request, ensuring that rapid typing produces one validation for the latest qualifying value rather than one validation per keystroke.

## Integration Guidance

A parent form should:

1. Store the phone text and country code.
2. Pass both values to `PhoneInput`.
3. Update the stored phone text in `onPhoneChange`.
4. Update the stored country code in `onCountryChange`.
5. Optionally store the invalid flag from `onValidationChange`.
6. Decide whether an empty value is acceptable for the surrounding form, since this component treats empty input as valid.

A minimal integration shape is:

```tsx
<PhoneInput
  value={phone}
  countryCode={countryCode}
  onPhoneChange={setPhone}
  onCountryChange={setCountryCode}
  onValidationChange={setPhoneInvalid}
  disabled={isSaving}
/>
```

The component should be treated as controlled. Passing a constant value or failing to apply callback results will make the field appear not to accept changes because the rendered value always comes from the unchanged prop.

## Accessibility And Interaction Considerations

The underlying selector and input primitives provide the interactive controls. The selector exposes country names as option text values, while the input uses the semantic `tel` type to support telephone-oriented mobile keyboards.

Consumers should provide surrounding label and error content when the form requires explicit field labeling or explanatory validation text. Phone Input Ui itself provides a placeholder and visual invalid border, but it does not provide a label, an error message, or an ARIA description.

The optional `onKeyDown` callback is forwarded to the telephone input, allowing a parent to coordinate keyboard submission or navigation without replacing the component's own change and blur behavior.

## Dependency Boundaries

The module has a narrow runtime boundary:

- It depends on React hooks for memoization, callbacks, state, effects, and timeout cleanup.
- It depends on `libphonenumber-js` types indirectly through `CountryCode` and on the utility layer for validation.
- It depends on the shared `Input` and `Select` UI primitives for consistent styling and interaction.
- It does not perform network requests, persistence, analytics, or form submission.
- It does not normalize or format values before sending them to the parent.

```mermaid
flowchart LR
    App["OpenFrame application"] --> PhoneInput["PhoneInput"]
    PhoneInput --> React["React hooks"]
    PhoneInput --> SharedInput["Shared Input"]
    PhoneInput --> SharedSelect["Shared Select"]
    PhoneInput --> CountryUtils["country-phone-utils"]
    CountryUtils --> LibPhone["libphonenumber-js"]
```

## Operational Notes And Edge Cases

- The default placeholder explicitly communicates that the field is optional, but requiredness is not enforced by the component.
- Characters outside digits, hyphens, parentheses, and spaces are ignored because the change callback is not called for those candidate values.
- Values with four or fewer digits are not asynchronously validated while typing. Blur still validates them immediately.
- Clearing the field immediately clears the invalid state and reports `false` through `onValidationChange`.
- Country changes with an existing value trigger delayed validation rather than immediate validation.
- The selected country is derived from metadata on every country-code change, while the country data itself is memoized for the component instance.
- The input's warning border is local visual state and can briefly reflect the previous value until the next validation event completes.

## Summary

Phone Input Ui is a small, controlled form primitive that combines country selection and country-aware phone validation. Its design keeps application state and submission policy outside the component while providing consistent presentation, delayed typing validation, immediate blur validation, and cleanup of pending work. The principal integration requirement is to keep the parent values synchronized with the two change callbacks.