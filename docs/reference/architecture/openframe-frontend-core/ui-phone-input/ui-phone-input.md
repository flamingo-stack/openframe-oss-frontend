# Ui Phone Input

The Ui Phone Input module provides a controlled telephone-number field composed of a country selector and a telephone input. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by the web application in this repository. The component keeps country selection, user-entered text, and validation state coordinated while leaving the canonical phone value and selected country under the parent form's control.

**Source:** [`phone-input.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-input.tsx) in OpenFrame Frontend Core.

## Purpose And Scope

Ui Phone Input is intended for forms that need a phone number together with the country context required to interpret it. It provides:

- A country selector displaying a flag and international dialing code.
- A telephone input that accepts common human-readable punctuation.
- Debounced validation while the user is typing.
- Immediate validation when the field loses focus.
- A validation callback for integrating with a parent form.
- Disabled, placeholder, and keyboard-event passthrough support.

The component does not submit data, format the value into a canonical representation, or own the form's persisted value. Those responsibilities remain with the parent component and the phone utility functions it delegates to.

## Module Architecture

Ui Phone Input is a thin composition layer over shared country-phone utilities and primitive UI controls. The component obtains country metadata from `getCountryPhoneData`, validates with `validatePhoneNumber`, renders the selector with the shared `Select` primitives, and renders the number field with the shared `Input` primitive.

```mermaid
flowchart LR
    ParentForm["Parent Form"] -->|"value and countryCode"| PhoneInput["PhoneInput"]
    PhoneInput -->|"onPhoneChange and onCountryChange"| ParentForm
    PhoneInput -->|"country metadata"| CountryUtils["Country Phone Utilities"]
    PhoneInput -->|"phone validation"| CountryUtils
    PhoneInput --> SelectPrimitive["Select Primitives"]
    PhoneInput --> InputPrimitive["Input Primitive"]
```

The core implementation is the `PhoneInput` component and its public `PhoneInputProps` interface. `CountryOption` is an internal presentation helper used to render each country in the selector; it is not part of the module's public API.

## Public API

### PhoneInputProps

`PhoneInputProps` defines the controlled data flow and optional integration hooks.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `value` | `string` | Yes | Current phone-number text supplied by the parent. |
| `countryCode` | `CountryCode` | Yes | Selected country code from `libphonenumber-js`. |
| `onPhoneChange` | `(phone: string) => void` | Yes | Called after an accepted input change. |
| `onCountryChange` | `(country: CountryCode) => void` | Yes | Called when the selected country changes. |
| `onValidationChange` | `(isInvalid: boolean) => void` | No | Receives the current invalid state when validation runs or an empty value is cleared. |
| `disabled` | `boolean` | No | Disables both the country selector and phone input. |
| `placeholder` | `string` | No | Input placeholder. Defaults to `Phone Number (optional)`. |
| `onKeyDown` | `(event: KeyboardEvent) => void` | No | Receives key-down events from the telephone input. |

The component does not expose its internal `isInvalid` state directly. Consumers that need to block submission should use `onValidationChange` and their own form state.

## Rendered Structure

The rendered control is a full-width flex row with a fixed-width country selector and a flexible telephone input.

```mermaid
flowchart TD
    Row["Full-Width Input Row"] --> CountrySelect["Country Select"]
    Row --> PhoneField["Telephone Input"]
    CountrySelect --> PriorityGroup["Priority Countries"]
    CountrySelect --> OtherGroup["Other Countries"]
    PriorityGroup --> CountryOption["Country Option"]
    OtherGroup --> CountryOption
```

### Country Selector

The selector is populated once from `getCountryPhoneData`, which returns `priority` and `others` country collections. Priority countries appear first, followed by a separator and the remaining countries.

Each option uses the country code as its selection value and the country name as its searchable text value. The visible option contains:

- The country's flag.
- Its international dialing code.
- Its name, truncated when it exceeds the available option width.

The trigger is fixed at `130px` and the dropdown is capped at `300px` in height with a `280px` width. If `countryCode` does not match a returned country, no selected-country flag or dialing code is rendered in the trigger.

### Telephone Input

The number field uses the shared `Input` primitive with `type="tel"`. It is flexible within the row and uses `min-w-0` so it can shrink without forcing horizontal overflow. When the internal invalid state is true, the component adds the `!border-ods-warning` class to the input.

## Input And Validation Flow

The component separates syntactic input acceptance from semantic phone-number validation:

1. The input handler rejects characters outside digits, hyphens, parentheses, and spaces.
2. Accepted text is sent to `onPhoneChange`.
3. After more than four digits, validation is scheduled after 300 milliseconds of inactivity.
4. Empty or punctuation-only input is treated as valid and reports `false` through `onValidationChange`.
5. Blur runs validation immediately, without waiting for the debounce timer.
6. Changing the country preserves the phone text and schedules validation using the new country context.

```mermaid
flowchart TD
    Start["User Edits Phone Field"] --> Allowed["Allowed Characters?"]
    Allowed -->|"No"| Ignore["Ignore Change"]
    Allowed -->|"Yes"| Notify["Call onPhoneChange"]
    Notify --> Digits["Count Digits"]
    Digits -->|"More Than Four"| Debounce["Schedule 300ms Validation"]
    Digits -->|"Zero"| Clear["Clear Invalid State"]
    Digits -->|"One To Four"| Wait["Wait For Blur Or Later Input"]
    Debounce --> Validate["validatePhoneNumber"]
    Blur["Input Blur"] --> Immediate["Run Validation Immediately"]
    Immediate --> Validate
    Country["Country Changes"] --> CountryValidation["Debounce Current Value"]
    CountryValidation --> Validate
    Validate --> Result["Update State And Notify Parent"]
    Clear --> Result
```

### Accepted Input Characters

The change handler accepts only values matching the following policy:

- Digits from `0` through `9`.
- Hyphens.
- Parentheses.
- Spaces.

Letters, plus signs, extensions, and other symbols are rejected by the component and do not reach `onPhoneChange`. This is an input policy, not a complete validity check: an accepted string can still fail country-aware validation.

### Digit Threshold

The component counts digits after removing all non-digit characters. It does not use the visible string length for the threshold. Consequently, punctuation-only input has zero digits and is considered empty for validation purposes.

Typing one to four digits forwards the value to the parent but does not schedule validation. Once the value contains more than four digits, validation is debounced. Clearing the field immediately resets the invalid state. A value containing one to four digits is validated immediately when the field loses focus.

### Debouncing And Cleanup

A single timeout is stored in `debounceRef`. Scheduling a new validation clears the previous timeout, ensuring that only the latest pending value is checked. The timeout is also cleared when the component unmounts, preventing delayed work from running after the component has been removed.

The debounce interval is `300ms`. Blur validation is synchronous from the component's event-handler perspective and calls `runValidation` directly.

### Validation Results

`runValidation` treats a missing value or a value with no digits as valid. Otherwise it calls `validatePhoneNumber(phone, countryCode)` and negates the result to derive `isInvalid`.

For every completed validation, the component:

1. Updates its internal invalid-state flag.
2. Calls `onValidationChange` when that callback is supplied.

The callback receives `true` for an invalid number and `false` for a valid or empty value. It is not called for rejected character input, and it is not called for ordinary one-to-four-digit typing unless the value is cleared or the field is blurred.

## State And Data Ownership

Ui Phone Input uses a controlled boundary for its externally meaningful values:

- `value` is always rendered from the prop.
- `countryCode` is always rendered from the prop.
- `onPhoneChange` and `onCountryChange` request updates from the parent.
- `isInvalid` is local display state derived from the latest validation run.
- The debounce timeout is local lifecycle state held in a ref.

```mermaid
sequenceDiagram
    participant Form as Parent Form
    participant Input as PhoneInput
    participant Utility as Phone Utility
    Form->>Input: Render value and countryCode
    Input->>Form: Request phone change
    Form->>Input: Render updated value
    Input->>Input: Schedule debounced validation
    Input->>Utility: Validate phone and country
    Utility-->>Input: Valid or invalid result
    Input->>Form: Report validation state
    Form->>Input: Render updated countryCode
```

The component does not independently change `value` or `countryCode`. If a parent does not update those props after receiving a callback, the displayed control remains unchanged because the component is controlled.

## Usage Pattern

A parent form should store both the visible phone text and the selected country, then pass them back into the component. It may also store the invalid state reported by `onValidationChange`.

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

The example shows the component contract only. The parent remains responsible for choosing the initial country, persisting the value, deciding whether an empty value is permitted, and preventing submission when the reported invalid state is not acceptable.

## Integration Guidance

### Form Submission

Treat the component's validation callback as a field-level signal rather than a complete form-validation system. A parent should combine it with required-field rules and any server-side validation. The default placeholder says that the phone number is optional, but the component itself does not enforce optionality; it simply regards an empty value as valid.

### Country Changes

The phone text is intentionally preserved when the country changes. The parent should not assume that changing the selector automatically rewrites the number. Instead, the current text is revalidated against the newly selected country after the debounce interval.

### Disabled State

Pass `disabled` while a form is saving or unavailable. The same value is forwarded to both the country selector and the telephone input, so users cannot change either part of the compound control during that period.

### Keyboard Handling

Use `onKeyDown` when the surrounding form needs to coordinate Enter, Escape, or other keyboard behavior. The handler is attached only to the telephone input, not to the country selector.

## Behavioral Edge Cases

| Situation | Behavior |
| --- | --- |
| Empty input | Parent receives an empty value; invalid state is cleared. |
| Punctuation without digits | The text is accepted by the character filter, but validation treats it as empty. |
| One to four digits while typing | Value is forwarded; no debounced validation is scheduled. |
| One to four digits on blur | Immediate country-aware validation runs. |
| More than four digits | Validation runs after 300ms without a newer scheduled validation. |
| Invalid characters | The change is ignored and the parent is not notified. |
| Country change with a value | Country callback runs, then current text is debounced for validation. |
| Country change without a value | Country callback runs; no validation is scheduled. |
| Component unmount | Any pending validation timeout is cleared. |
| Unknown country code | Selector value remains controlled, but the trigger has no selected-country display. |

## Dependencies And Runtime Boundary

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its direct implementation dependencies are:

- `libphonenumber-js` for the `CountryCode` type.
- The shared country-phone utility module for country metadata and country-aware validation.
- Shared `Input` and `Select` UI primitives for rendering and interaction.
- React hooks for memoization, controlled callbacks, local invalid state, and timeout cleanup.

No network request, browser storage operation, NATS interaction, or application route is performed by Ui Phone Input. Runtime effects are limited to local event handling, validation delegation, and parent callbacks.

## Maintenance Considerations

When modifying this module, preserve the following contracts unless the public API is intentionally versioned:

- Keep the component controlled through `value` and `countryCode`.
- Keep rejected characters from reaching `onPhoneChange`.
- Clear pending debounce work before scheduling replacement work.
- Clear pending work during unmount.
- Keep empty values non-invalid so optional forms remain usable.
- Report validation changes through `onValidationChange` whenever validation or empty-state clearing changes the field's validity.
- Keep country option keys stable and based on country codes.

Changes to country metadata or validation semantics should be made in the shared country-phone utility layer when the behavior is intended to apply beyond this component. Changes limited to layout, event timing, or form integration belong in Ui Phone Input.
