# Meeting Booking Schema

The Meeting Booking Schema module defines the shared wire contracts, form-control vocabulary, and Zod validation factories for OpenFrame meeting scheduling. It is implemented in the OpenFrame OSS Library and consumed by host applications through the server-safe `./schemas/meeting-booking-schema` subpath.

The module has two equally important responsibilities:

- Describe the sanitized availability, host, form, consent, confirmation, and booking-context payloads that cross the host and browser boundary.
- Build the same per-link validation rules for the client booking widget and the host server route, without trusting a schema instance supplied by the client.

Source implementation: [meeting-booking-schema.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/schemas/meeting-booking-schema.ts).

## Module Context

The Meeting Booking Schema module belongs to `openframe-frontend-core` and is a leaf schema subpath rather than a broad barrel export. Zod is kept local to this vertical because the module is used by both client-side scheduler code and a host's server-side booking route.

The host application owns proxying and server-side metadata retrieval. The shared module owns the shape and validation behavior that both sides must agree on.

```mermaid
flowchart LR
    HostServer["Host Server Route"] -->|"rebuilds schema from link metadata"| Schema["Meeting Booking Schema"]
    Browser["Browser Scheduler Widget"] -->|"builds schema from availability"| Schema
    Schema -->|"validated wire contracts"| HubSpot["HubSpot Meetings API"]
    Schema -->|"sanitized payloads"| Browser
```

## Architectural Responsibilities

### Shared Contract Ownership

The module is the canonical home for cross-boundary scheduling types. Its wire interfaces describe data that the host proxy deliberately exposes, rather than leaking organizer emails, busy-time data, or arbitrary upstream responses to the browser.

The availability contract contains:

- `meetingId`, `monthOffset`, and `hasMore` for identifying the requested meeting and paging through months.
- `durationsMs`, using HubSpot's millisecond unit.
- `slotsByDurationMs`, mapping duration keys to absolute epoch-millisecond start times.
- `formFields`, containing the declared booking questions.
- `legalConsent`, containing verbatim consent copy or `null`.
- Optional display-only `hosts` with name, avatar URL, and title.

Availability intentionally has no timezone field. Slot instants are treated as absolute values, availability fetching is UTC-pinned, and timezone rendering occurs in the client.

### Sanitized Directory And Result Contracts

The source file also defines the directory and confirmation shapes used by scheduling pages:

- `SchedulingLink` is a whitelist projection containing the public link, slug, purpose, title, description, kind, display durations, display hosts, and the earliest current-month slot.
- `SchedulingLinksPayload` groups links by purpose and records `fetchedAt`.
- `BookingConfirmation` returns only the meeting ID, title, confirmed start instant, and duration.

These contracts are designed so a browser receives useful display data without receiving organizer-derived data.

### Per-Link Schema Construction

A booking schema cannot be static because every scheduling link can declare different required questions and consent requirements. `makeBookingSchema` and `makeDeferredBookingSchema` therefore construct a schema from the link's form fields and legal-consent metadata.

The client builds a schema from the availability payload it rendered. The server independently fetches the link metadata and rebuilds the schema before sending anything to HubSpot. This makes server validation authoritative even if a browser modifies its own form state.

## Core Data Model

```mermaid
classDiagram
    class MeetingAvailability {
        +string meetingId
        +number monthOffset
        +boolean hasMore
        +number[] durationsMs
        +Record slotsByDurationMs
        +MeetingFormField[] formFields
        +MeetingLegalConsent legalConsent
        +MeetingHost[] hosts
    }
    class MeetingFormField {
        +string name
        +string label
        +string type
        +string dataType
        +boolean required
        +string[] options
        +Record optionLabels
    }
    class MeetingLegalConsent {
        +string processingConsentText
        +string processingConsentCheckboxLabel
        +string communicationConsentText
        +ConsentCheckbox[] communicationConsentCheckboxes
        +string privacyPolicyText
        +boolean isLegitimateInterest
    }
    class MeetingHost {
        +string name
        +string avatarUrl
        +string title
    }
    class BookingConfirmation {
        +string meetingId
        +string title
        +number startTimeMs
        +number durationMs
    }
    MeetingAvailability "1" --> "many" MeetingFormField
    MeetingAvailability "1" --> "zero or many" MeetingHost
    MeetingAvailability "1" --> "zero or one" MeetingLegalConsent
```

### Form Field Contract

`MeetingFormField.type` preserves HubSpot's `fieldType`, while `dataType` preserves the stored-value kind when available. Neither value is treated as a closed upstream vocabulary. Unknown values are resolved to the nearest supported native control rather than automatically making a link unusable.

Options are represented in two ways:

- `options` contains submitted values.
- `optionLabels` maps submitted values to display labels when those labels differ from the values.

The normalized field retains the original HubSpot spelling in `hubspotType` and changes `type` to the control selected by the resolver.

### Legal Consent Contract

`MeetingLegalConsent` is a GDPR-facing display contract. The widget renders the text verbatim and does not summarize or edit it. Communication consent responses are keyed by `communicationTypeId`, and required communication checkboxes are enforced by the generated schema.

### Booking Context Contract

`BookingContext` carries visitor-provided context from the host page, such as a heading and selected issue lines. It is display and recording context, not a HubSpot booking question. `bookingContextFields` adds it to a request only when it contains a non-empty label and at least one non-empty item.

`readBookingContext` validates the context independently and returns `null` for absent or malformed data. Accepted bounds are:

- Label: at least one trimmed character and at most 120 characters.
- Items: 1 to 20 entries.
- Each item: at least one trimmed character and at most 400 characters.

The booking schema does not submit this context to the booking endpoint as a declared answer. The host can read it separately and record it where the call operator can see it.

## Control Registry And Type Resolution

`FORM_FIELD_TYPES` is the single registry for native controls. Each entry declares the wire kind, whether options are expected, the answer validator, and optionally a placeholder factory.

| Control | Wire Kind | Options | Validation Behavior |
| --- | --- | --- | --- |
| `text` | String | No | Maximum 1,000 characters |
| `textarea` | String | No | Maximum 5,000 characters |
| `number` | String | No | Canonical decimal literal, maximum 32 characters |
| `phone` | String | No | Phone-shaped punctuation with 5 to 20 digits |
| `date` | String | No | Real ISO `YYYY-MM-DD` date |
| `select` | String | Yes | Value must be one of the declared options |
| `radio` | String | Yes | Value must be one of the declared options |
| `multiselect` | String | Yes | Semicolon-separated values must all be declared options |
| `checkbox` | Boolean | No | Boolean answer, or literal `true` when required |

Strings are submitted as strings because HubSpot's booking endpoint accepts `{ name, value: string }`. The notable exceptions in form behavior are boolean checkboxes, decimal literals represented as strings, semicolon-joined multiselect values, and ISO dates.

### Resolution Algorithm

`resolveFormFieldControl` maps an open HubSpot vocabulary to the closed native-control vocabulary:

1. Lowercase the incoming `fieldType`.
2. Treat a `checkbox` with options as `multiselect`; without options, treat it as `checkbox`.
3. Treat `calculation*` fields as `display` fields.
4. Look up an explicit field-type mapping.
5. If no explicit mapping exists, look up `dataType`.
6. If no mapping exists, use `select` when options exist, otherwise use `text`.
7. If an option control has no usable options, degrade it to `text`.

The result is total for input fields: an unrecognized upstream type normally becomes a usable text control. `display` fields are read-only and never submitted. `unanswerable` fields, such as file uploads, cannot be represented by the native form.

```mermaid
flowchart TD
    RawField["Raw HubSpot Field"] --> CheckboxCheck{"Checkbox With Options?"}
    CheckboxCheck -->|"Yes"| MultiSelect["multiselect"]
    CheckboxCheck -->|"No"| ExplicitType["Explicit Field Type Lookup"]
    ExplicitType --> CalculationCheck{"Calculation Field?"}
    CalculationCheck -->|"Yes"| Display["display: Render Only"]
    CalculationCheck -->|"No"| DataType["Data Type Lookup"]
    DataType --> Fallback["Fallback By Options"]
    Fallback -->|"Options Present"| Select["select"]
    Fallback -->|"No Options"| Text["text"]
    ExplicitType -->|"Known Control"| NativeControl["Native Control"]
    ExplicitType -->|"Unknown"| DataType
    NativeControl --> Normalize["normalizeFormField"]
    MultiSelect --> Normalize
    Select --> Normalize
    Text --> Normalize
    Display --> EndDisplay["Omit From Form"]
```

`normalizeFormField` applies that resolution, drops option metadata from controls that do not use options, and records the original type as `hubspotType`. `normalizeFormFields` preserves declared order and removes display or unanswerable fields. `isSupportedFormField` reports whether normalization produces a drawable field.

`blocksNativeBooking` is deliberately narrower than `isSupportedFormField`: it returns true only when a required field resolves to `unanswerable`. Optional unanswerable questions do not block native booking.

## Built-In Identity Fields

HubSpot's booking endpoint expects `firstName`, `lastName`, and `email` at the top level. These fields are not part of a link's declared `formFields`, so the module declares them in `BUILT_IN_BOOKING_FIELDS` and validates them through the same form-control concepts.

Each built-in field includes a label, required status, browser autocomplete hint, and the field-specific required or format message. Email uses Zod's email validator and all identity fields have a 255-character maximum. The derived `BuiltInBookingFieldName` union prevents the identity list and validators from drifting apart.

## Validation Factories

### Strict Booking Schema

`makeBookingSchema(formFields, legalConsent)` creates the wire contract used when a slot has been selected. It requires:

- A non-empty `meetingId`.
- Positive integer `startTimeMs` and `durationMs` values.
- Valid built-in identity fields.
- A valid IANA `timezone`, including `UTC`.
- An optional BCP-47 `locale`.
- Declared form answers according to their normalized controls.
- Required legal-consent responses.

The strict schema is the source of `MeetingBookingPayload`.

### Deferred Booking Schema

`makeDeferredBookingSchema(formFields, legalConsent)` has the same questions, identity fields, consent checks, and presentation fields, but allows `startTimeMs`, `durationMs`, and `timezone` to be `null` or `undefined`. This supports a details-first flow in which the visitor completes identity and custom questions before choosing a slot.

The parent flow must attach authoritative slot and timezone values before the booking POST. The relaxed schema is the source of `BookingFormValues`, which is intentionally distinct from the strict wire payload.

```mermaid
sequenceDiagram
    participant Visitor as Browser Visitor
    participant Widget as Scheduler Widget
    participant Host as Host Booking Route
    participant HubSpot as HubSpot API
    Visitor->>Widget: Select link and enter details
    Widget->>Widget: Build strict or deferred schema from availability
    Widget->>Widget: Validate identity, answers, timezone, locale, and consent
    Widget->>Host: Submit booking payload and bot-gate signals
    Host->>Host: Read raw bot signals before parsing
    Host->>Host: Fetch link metadata from the authoritative source
    Host->>Host: Rebuild strict schema from fetched metadata
    Host->>Host: Strip unknown fields and validate payload
    Host->>HubSpot: Submit validated booking request
    HubSpot-->>Host: Booking result or typed error
    Host-->>Widget: Whitelisted confirmation or recovery code
```

### Required Answers And Optional Answers

For each normalized field, the factory selects validation based on the field's wire kind:

- Required strings begin with a non-empty rule, so the required message appears before type-specific errors.
- Optional strings allow omission or the empty string, then apply the control-specific validator.
- Required booleans accept only literal `true`.
- Optional booleans may be absent.

If at least one supported question is required, the `formFields` object itself is required. This prevents an omitted parent object from bypassing all per-question rules.

### Consent Enforcement

The factory extracts required communication consent IDs from `legalConsent`. A `superRefine` rule checks the submitted response array even when the array itself is omitted. Every required ID must have a corresponding response with `consented: true`.

The consent text is presentation data, while the generated schema enforces only the required response IDs. This keeps the enforcement path tied to the same link metadata used to render the form.

### Unknown Keys And Humanity Signals

The generated object is intentionally not strict. Zod's default object behavior strips unknown keys from parsed output. This accommodates humanity-signal fields that the host bot gate reads from the raw request before parsing and removes before anything reaches HubSpot.

Unknown fields are therefore not a way to add arbitrary HubSpot answers. Only normalized declared fields, built-in identity fields, slot values, presentation values, and consent responses survive parsing.

## Primitive Validation Helpers

The module keeps low-level validation rules close to the schema factory:

- `DECIMAL_LITERAL_RE` accepts signed decimal literals and rejects exponent notation or other non-canonical forms.
- `splitMultiValue` splits a multiselect wire value on HubSpot's semicolon separator.
- `PHONE_RE` performs a permissive shape check for commonly typed phone punctuation, while digit bounds reject values with fewer than 5 or more than 20 digits.
- `ISO_DATE_RE` checks the wire shape, and the real-date check rejects impossible dates such as a nonexistent calendar day.
- `isValidIanaTimezone` performs a shape prefilter and asks `Intl.DateTimeFormat` to authoritatively resolve the timezone.
- `isValidBcp47Locale` delegates locale validity to `Intl.getCanonicalLocales` without coercing invalid input.

These helpers reject invalid values; they do not silently rewrite user input, except where the form control canonicalizes a number before it reaches validation.

## Email-Domain Policy

`DeniedEmailDomains` is a host-owned typing-time policy. `emailDomainDenied` extracts the lowercased domain after `@` and compares it as a whole string against the host's domain list. Subdomains are not treated as their parent domain.

`withDeniedEmailDomains` adds a refinement to a deferred booking schema and places the resulting error on the `email` path. The host must enforce the same policy on its server. The client refinement is an immediate user-facing message, not the security boundary.

## Booking Context Flow

```mermaid
flowchart TD
    PageContext["Host Page Context"] --> ContextCheck{"Has Non-Empty Label And Item?"}
    ContextCheck -->|"No"| NoContext["Send No Context Field"]
    ContextCheck -->|"Yes"| AddContext["bookingContextFields"]
    AddContext --> BookingBody["Booking Request Body"]
    BookingBody --> HostRead["Host Reads Context Separately"]
    HostRead --> ContextValidate["readBookingContext"]
    ContextValidate -->|"Valid"| RecordNote["Record For Call Operator"]
    ContextValidate -->|"Invalid"| IgnoreContext["Return Null And Ignore"]
```

`BookingContextSlot` is a display-only layout contract. It lets a page reserve a stable number of lines before context is available, avoiding layout shifts during loading or selection. It is not part of the booking payload and should not be confused with `BookingContext`.

## Booking Error Contract

`MEETING_BOOKING_ERROR_CODES` is the runtime source of truth for typed booking failures. `MeetingBookingErrorCode` derives its union from that array so runtime recognition and compile-time typing stay synchronized.

The codes communicate recovery behavior:

| Code | Meaning | Expected UI Behavior |
| --- | --- | --- |
| `SLOT_TAKEN` | The selected slot was claimed by another booking | Refetch availability and recover |
| `VALIDATION` | The submitted values failed validation | Show field or form errors |
| `INVALID_EMAIL` | HubSpot rejected the attendee address | Ask the visitor to correct the email |
| `LINK_GONE` | The scheduling link no longer exists upstream | Treat the link as unavailable |
| `TEMPORARILY_UNAVAILABLE` | A transient booking failure occurred | Offer a retry |
| `MEETING_UNAVAILABLE` | The meeting's daily ceiling is exhausted | Show an unavailable escape path, not a retry timer |

Adding a code requires updating the runtime array. Extending only a handwritten type is unsafe because deployed widgets validate server codes against the array and would coerce an unlisted code to `TEMPORARILY_UNAVAILABLE`.

## End-To-End Booking Process

1. The host proxy obtains availability and returns only whitelisted fields.
2. The widget resolves raw HubSpot questions into native controls.
3. The widget normalizes fields, renders the controls, and creates either a strict or deferred schema.
4. The visitor supplies identity, custom answers, timezone, optional locale, and required consent.
5. The host receives the request and reads bot-gate signals from the raw body before schema parsing.
6. The host fetches the link's own metadata and rebuilds the strict schema; it never trusts the client-shaped schema.
7. Zod validates the slot, duration, identity fields, normalized answers, timezone, locale, and consent.
8. Unknown keys are stripped and the validated request is sent to HubSpot.
9. The host returns a whitelisted `BookingConfirmation` or a typed `MeetingBookingErrorCode`.
10. The widget either displays confirmation or performs the recovery action associated with the error code.

## Extension Guidelines

When adding a scheduling field or behavior:

- Add cross-boundary types to this module rather than duplicating them in a widget or host route.
- Extend `FORM_FIELD_TYPES` when adding a native control. Its key union drives supported control typing and should force the renderer to provide a matching control.
- Prefer adding a field-type mapping to improve control selection, not to make an unknown HubSpot type technically acceptable. Unknown types already fall back safely.
- Preserve the distinction between HubSpot's raw `type` and the normalized control type in `hubspotType`.
- Keep availability UTC-oriented and send timezone only as a booking presentation field.
- Rebuild schemas on the server from authoritative link metadata.
- Add a runtime error code to `MEETING_BOOKING_ERROR_CODES` before relying on it in UI recovery logic.
- Treat legal-consent copy as verbatim display data.
- Keep organizer-derived data out of browser-facing whitelist contracts.

## Invariants And Failure Modes

The most important invariants are:

- A slot is an absolute epoch-millisecond instant, not a timezone-relative value.
- HubSpot's open-ended field vocabulary maps to a closed set of native controls.
- A required unanswerable question is the only field-level condition that blocks native booking.
- Client validation improves interaction, but server schema reconstruction is authoritative.
- Required consent cannot be bypassed by omitting the response array.
- The strict and deferred factories share one private builder so their field rules cannot drift.
- Booking context is separately bounded and parsed, and does not become an undeclared HubSpot answer.
- Runtime error-code recognition is derived from the exported allowlist.

This design makes the scheduler resilient to new HubSpot field spellings while keeping the browser, host route, and upstream booking endpoint aligned on the values that are actually accepted.