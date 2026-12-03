# Features Waitlist Form

The Features Waitlist Form module provides a reusable, platform-agnostic registration form for collecting a business email address and an optional phone number. It is implemented in the OpenFrame Frontend Core library and consumed by applications through injected callbacks and configuration props.

The form owns presentation, client-side interaction, consent gating, bot-signal collection, phone normalization, geo-based country selection, and form-rescue coordination. The host application owns authentication context, the registration request, persistence, and application-specific error handling.

## Module Scope

The module contains two public TypeScript identities from the OpenFrame Frontend Core artifact:

| Identity | Role |
| --- | --- |
| `WaitlistForm` | Client-side form component that renders the waitlist experience and coordinates submission. |
| `WaitlistFormProps` | Configuration and integration contract for the component. |

The implementation is maintained in [`waitlist-form.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/waitlist-form.tsx) in the upstream OpenFrame OSS Library.

## Architectural Position

The form is a boundary component. It combines shared user-interface controls and browser-only hooks, while leaving the registration transport to the embedding application.

```mermaid
flowchart LR
    App["Embedding Application"] -->|"Props and onRegister callback"| Form["WaitlistForm"]
    Form -->|"Email, E.164 phone, bot signals, rescue fields"| Register["Host Registration Handler"]
    Register --> Backend["Application Registration API"]
    Form --> UI["Shared OpenFrame UI Controls"]
    Form --> Hooks["Shared Interaction Hooks"]
    Hooks --> Signals["Humanity Signals"]
    Hooks --> Rescue["Form Rescue"]
```

### Responsibilities

| Layer | Responsibility |
| --- | --- |
| `WaitlistForm` | Maintains field state, renders controls, validates submit prerequisites, starts geo detection, and invokes the registration callback. |
| Shared OpenFrame Frontend Core hooks | Provide hydration detection, bot-protection signals, form-rescue behavior, and toast notifications. |
| Shared OpenFrame Frontend Core controls | Provide the email input, phone input, checkbox, button, honeypot, policy links, logo, and loading skeleton. |
| Host application | Supplies registration transport, handles persistence and server responses, and decides how application-level failures are reported. |

## Component Interaction

`WaitlistForm` coordinates independent concerns without coupling itself to a particular backend or authentication system.

```mermaid
flowchart TD
    Props["WaitlistFormProps"] --> State["Email, phone, country, consent state"]
    State --> Inputs["Email and phone controls"]
    Inputs --> Warnings["Email and phone warnings"]
    Signals["useHumanitySignals"] --> Honeypot["Honeypot field"]
    Signals --> Submit["Submission signals"]
    Rescue["useFormRescue"] --> Draft["Half-filled form tracking"]
    Rescue --> Submit
    Geo["Geo endpoint"] --> Country["Country code selection"]
    Country --> Phone["PhoneInput"]
    Submit --> Guard["Submission guards"]
    Guard --> Register["onRegister"]
    Register --> Success["Success state"]
```

## Public Integration Contract

### `WaitlistFormProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | `waitlist-form` | Optional container ID for anchor links. |
| `className` | `string` | None | Additional container classes. |
| `onRegister` | `(email, phone?, signals?, rescue?) => Promise<void>` | Required | Registration callback. The form passes the email, an optional E.164 phone number, humanity signals, and rescue fields. The callback should throw when registration fails. |
| `isSubmitting` | `boolean` | `false` | Disables inputs and displays button loading state while a request is active. |
| `isSuccess` | `boolean` | `false` | Selects the success label for the button. |
| `defaultEmail` | `string` | Empty string | Initial or externally supplied email, such as an authenticated profile email. |
| `defaultPhone` | `string` | Empty string | Initial phone value. |
| `geoApiUrl` | `string \| null` | `/api/geo` | Endpoint used for client-side country detection. Set to `null` to disable detection. |
| `submitLabel` | `string` | `Get Beta Access` | Button label before success. |
| `successLabel` | `string` | `You're in!` | Button label after success. |
| `smsCheckboxLabel` | `string` | Built-in label | Label for the SMS consent checkbox. |
| `genericEmailHint` | `string` | Built-in warning | Warning displayed for generic email domains. |
| `invalidPhoneHint` | `string` | Built-in warning | Warning displayed when phone validation reports an invalid number. |
| `termsOfServiceUrl` | `string` | None | Terms of Service destination. If omitted, the rendered policy link falls back to `#`. |
| `privacyPolicyUrl` | `string` | None | Privacy Policy destination. If omitted, the rendered policy link falls back to `#`. |
| `consentText` | `string` | Built-in SMS disclosure | Disclosure displayed below the SMS checkbox label. |
| `rescue` | `FormRescueDefinition \| null` | `null` | Opt-in form-rescue configuration for saving and completing a partially filled form. |

The callback receives `phone` only when a phone value is present. The component converts the value using the selected country before invoking the callback. The optional `signals` and `rescue` arguments preserve compatibility with older consumers while allowing newer hosts to forward bot-protection and draft-completion data.

## Rendered States

The component has two primary render branches and several interactive states.

```mermaid
stateDiagram-v2
    [*] --> Hydrating
    Hydrating --> Ready: "Client hydration completes"
    Ready --> Validating: "Submit requested"
    Validating --> Ready: "Required input or consent missing"
    Validating --> Submitting: "Submission guards pass"
    Submitting --> Success: "onRegister resolves"
    Submitting --> Ready: "onRegister rejects"
    Success --> Submitting: "A later submit is requested"
```

### Hydration State

Before client hydration completes, the form renders a static skeleton. The skeleton reserves space for:

- An email input.
- A country selector and phone input.
- The consent area.
- The submit button.

This avoids running browser-dependent behavior during server rendering and prevents a hydration mismatch while preserving the expected layout.

### Ready State

After hydration, the form renders:

1. An invisible honeypot field for bot detection.
2. A required business email input.
3. An optional phone input with country selection.
4. A conditional generic-domain warning.
5. A conditional phone-format warning.
6. An SMS consent checkbox and disclosure.
7. Terms of Service and Privacy Policy links.
8. A submit button with the OpenFrame logo.

## Submission Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as WaitlistForm
    participant Signals as HumanitySignals
    participant Rescue as FormRescue
    participant Host as RegistrationHandler
    participant API as RegistrationAPI
    User->>Form: Enter email and optional phone
    Form->>Rescue: Track filled fields
    User->>Form: Request submission
    Form->>Form: Reject while already submitting
    Form->>Form: Require a non-empty email
    Form->>Form: Require SMS consent when phone is present
    Form->>Form: Format phone as E.164
    Form->>Signals: Collect honeypot and timing signals
    Form->>Rescue: Collect rescue fields
    Form->>Host: Call onRegister
    Host->>API: Persist registration
    API-->>Host: Registration result
    Host-->>Form: Resolve or reject callback
    Form->>Rescue: Complete saved draft on success
    Form->>Signals: Reset signals on success
```

### Submission Guards

The component applies the following checks in order:

1. If `isSubmitting` is true, the request is ignored.
2. If the trimmed email is empty, a destructive toast reports that an email is required.
3. If a phone number is present without SMS consent, the consent error is shown and the callback is not invoked.
4. If the guards pass, the phone is normalized with `formatPhoneE164` using the selected country.
5. The form calls `onRegister` with the normalized values, humanity signals, and rescue fields.
6. When the callback resolves, the rescue record is completed and humanity signals are reset.
7. When the callback rejects, the form catches the error and leaves application-specific error reporting to the callback owner.

The Enter key follows the same submission path as clicking the button. The keyboard handler prevents the browser's default action and invokes the guarded submit function.

## Phone and Country Handling

The phone field is optional, but entering a phone number changes the consent requirement. The phone input reports validation status to the form through `onValidationChange`; the form displays `invalidPhoneHint` when the value is invalid.

Country selection starts with `US`. When `geoApiUrl` is not null and the component is hydrated, the form fetches the endpoint and looks for a string `country` property in the JSON response. The value is accepted only when it belongs to the runtime country list returned by `libphonenumber-js`. Invalid, missing, or unsupported values are ignored, and fetch failures retain the US default.

The form does not submit a raw phone value. A populated phone is passed through `formatPhoneE164` before it reaches `onRegister`.

```mermaid
flowchart TD
    Start["Hydrated form"] --> Config{"Geo endpoint enabled?"}
    Config -->|"No"| Default["Keep US country code"]
    Config -->|"Yes"| Fetch["Fetch geo endpoint"]
    Fetch --> Parse["Read JSON country value"]
    Parse --> Supported{"Supported country?"}
    Supported -->|"No"| Default
    Supported -->|"Yes"| Selected["Use detected country code"]
    Default --> Input["Phone input"]
    Selected --> Input
    Input --> Format["Format as E.164 on submit"]
```

## Email Guidance

The form calls `hasGenericEmailDomain` for the current email value. A generic domain does not block submission. Instead, it changes the email input to a warning state and displays `genericEmailHint`, which defaults to guidance to use a work email.

This distinction is important for host applications: the component provides user guidance, but final approval, verification, and persistence remain server-side responsibilities.

## Consent and Privacy Surface

The SMS checkbox is controlled locally and defaults to unchecked. When a phone value is present, submission requires the checkbox to be selected. Removing the phone clears the consent error; selecting the checkbox also clears the error.

The consent description combines:

- The configurable recurring-message disclosure in `consentText`.
- A Terms of Service link.
- A Privacy Policy link.

Hosts should provide valid policy URLs when they render the form in a production surface. If a URL is omitted, the component uses `#` as the link target rather than inventing a route.

## Bot-Protection Signals

The form uses `useHumanitySignals` and renders its `honeypotInputProps` through `HoneypotField`. A normal visitor should not interact with the invisible field. On submission, `getSignals()` supplies the host callback with the collected signals, including the honeypot and timing information described by the integration contract.

The form resets these signals only after a successful registration callback. This allows the host to forward the complete signal set to its registration API without coupling the shared component to a particular anti-abuse service.

## Form Rescue

Form rescue is opt-in through the `rescue` prop. When enabled, the form registers `email` and `phone` as tracked fields and calls `rescue.track` whenever either value changes.

The phone value is tracked only as a filled-state signal during rescue tracking; its value is not sent early. On submit, `rescue.submitFields()` supplies rescue metadata to the registration callback. After a successful callback, `rescue.complete()` closes the saved draft. If a saved draft is restored, its email is used only when the current email field is still empty.

This design lets the host close the draft associated with a completed registration while keeping persistence and follow-up behavior outside the form component.

## Dependency Map

The component is assembled from the OpenFrame Frontend Core library plus the `libphonenumber-js` package.

| Dependency | Use in the module |
| --- | --- |
| `useIsHydrated` | Gates browser-only rendering and geo detection. |
| `useFormRescue` | Tracks optional half-filled form state, restores fields, and completes a draft after success. |
| `useHumanitySignals` | Supplies honeypot and timing signals and exposes honeypot field props. |
| `useToast` | Reports the missing-email validation error. |
| `formatPhoneE164` | Converts an entered phone number into the callback's normalized format. |
| `hasGenericEmailDomain` | Provides non-blocking business-email guidance. |
| `getCountries` and `CountryCode` | Validate geo-detected country codes against the runtime phone-country list. |
| `UnifiedSkeleton` | Provides the hydration-safe loading layout. |
| `Input` | Renders and validates the email field. |
| `PhoneInput` | Renders the country selector and phone field and reports validation state. |
| `CheckboxBlock` | Renders SMS consent and its validation message. |
| `HoneypotField` | Renders the invisible bot-trap field. |
| `Button` | Renders loading, disabled, icon, and label states. |
| `PolicyLink` | Renders policy destinations in the consent disclosure. |
| `OpenframeLogoIcon` | Supplies the submit button's leading brand icon. |

## Operational Considerations

### Host Callback Requirements

The host's `onRegister` implementation should:

- Accept the normalized E.164 phone value rather than attempting to interpret the user's original formatting.
- Forward the humanity signals to the server-side registration boundary.
- Merge rescue fields into the request body when form rescue is enabled.
- Reject or throw on failed registration so the form's success cleanup does not run.
- Provide application-level error feedback when the registration API fails.

### Geo Endpoint Requirements

The default geo endpoint is `/api/geo`, but the endpoint is configurable. Its response is treated defensively: only an object containing a supported string country code changes the selected country. Network failures are intentionally non-fatal.

### Accessibility and Interaction

The form supports keyboard submission through Enter, exposes required email semantics, disables controls during submission, and displays inline warnings for email-domain, phone-format, and consent conditions. Hosts should preserve meaningful labels and provide real policy URLs for a complete production experience.

## Testing Focus

Tests or manual verification for this module should cover:

- Hydration skeleton rendering before client readiness.
- Default email synchronization when authentication data arrives after initial render.
- Geo detection with a supported country, unsupported country, malformed body, disabled endpoint, and network failure.
- Empty-email toast behavior.
- Phone submission without consent.
- Phone normalization with multiple country codes.
- Invalid phone warning display.
- Generic email-domain warning without submission blocking.
- Enter-key submission and duplicate-submit prevention.
- Successful callback cleanup for form rescue and humanity signals.
- Failed callback behavior, including preservation of form state.
- Restoring a rescued email without overwriting an email already entered by the user.

## Summary

Features Waitlist Form is a reusable registration boundary rather than a complete registration service. It standardizes the user experience and client-side safeguards while allowing each consuming application to provide its own API, authentication context, policy URLs, and success or failure behavior. Its principal integration point is `onRegister`, which receives normalized registration data together with anti-abuse and optional form-rescue metadata.
