# Schemas Meeting Booking Schema

The Schemas Meeting Booking Schema module defines the shared wire contracts, field-control vocabulary, validation rules, and booking-context helpers for meeting scheduling. It is implemented in the OpenFrame frontend core library and consumed by host applications through the dedicated `schemas/meeting-booking-schema` subpath.

The module has two equally important responsibilities:

- It describes the data exchanged between a scheduling widget, a host proxy, and HubSpot-backed booking routes.
- It builds the same validation rules on the client and server, while allowing each scheduling link to supply its own questions and consent requirements.

The implementation is provided by the [meeting-booking-schema.ts source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/schemas/meeting-booking-schema.ts) in `@flamingo-stack/openframe-frontend-core`.

## Module Role

The Schemas Meeting Booking Schema module is a contract boundary rather than a page or visual component. The meeting scheduler UI uses its types and factories to render fields and validate submissions. The host server uses the same factories after fetching the scheduling link's metadata independently. This prevents a browser-shaped schema from becoming the authority for a booking request.

```mermaid
flowchart LR
    HostPage["Host page"] --> Scheduler["Meeting scheduler widget"]
    Scheduler --> Availability["Availability payload"]
    Availability --> Schema["Schemas Meeting Booking Schema"]
    Schema --> Form["Rendered form and client validation"]
    Form --> Proxy["Host booking proxy"]
    Proxy --> Rebuild["Server schema rebuild"]
    Rebuild --> HubSpot["HubSpot booking endpoint"]
```

The module is intentionally exposed as a per-file subpath. This keeps the optional `zod` dependency isolated and supports both client-side widget validation and server-side schema reconstruction without forcing the schema through a broad library barrel.

## Architecture Overview

The module is organized around four layers:

1. **Wire contracts** describe availability, hosts, form fields, legal consent, booking confirmations, error codes, and booking context.
2. **Control registries** convert HubSpot's open-ended field vocabulary into a closed set of controls that the native form can render.
3. **Validation factories** build strict or deferred schemas from the current link's fields and consent metadata.
4. **Normalization and context helpers** make raw fields drawable, identify when native booking is impossible, and safely carry page-level context beside the booking form.

```mermaid
flowchart TD
    Wire["Wire contracts"] --> Resolution["HubSpot field resolution"]
    Resolution --> Normalization["Field normalization"]
    Normalization --> Registry["Control registry"]
    Registry --> Strict["Strict booking schema"]
    Registry --> Deferred["Deferred booking schema"]
    Context["Booking context helpers"] --> HostNote["Host-side contextual note"]
    Strict --> Booking["Booking request"]
    Deferred --> Booking
```

## Wire Contracts

### Availability

`MeetingAvailability` is the sanitized payload returned by the host availability proxy. It contains:

- `meetingId`, identifying the scheduling link.
- `monthOffset` and `hasMore`, supporting month-by-month slot navigation.
- `durationsMs`, the offered meeting durations in HubSpot's native millisecond unit.
- `slotsByDurationMs`, mapping duration strings to epoch-millisecond slot starts.
- `formFields`, the questions forwarded by the host.
- `legalConsent`, either a verbatim consent configuration or `null`.
- Optional display-only `hosts`, containing names, avatar URLs, and titles.

Slot instants are absolute epoch milliseconds. The availability contract deliberately has no timezone field: availability is fetched with UTC-pinned behavior, while the client applies the visitor's display timezone when presenting slots.

```mermaid
flowchart LR
    HubSpot["HubSpot availability"] --> Whitelist["Host whitelist projection"]
    Whitelist --> Payload["MeetingAvailability"]
    Payload --> Slots["Slots by duration"]
    Payload --> Questions["Meeting form fields"]
    Payload --> Consent["Legal consent"]
    Payload --> Hosts["Display-only hosts"]
```

### Host Identity and Confirmation

`MeetingHost` is a display-only identity projection. It intentionally excludes organizer email addresses and busy-time data. `BookingConfirmation` applies the same whitelist principle to the booking result and exposes only the meeting ID, title, start time, and duration.

These projections allow the widget to present useful context without exposing organizer-derived information to the browser.

### Form Fields

`MeetingFormField` represents a question declared by HubSpot or forwarded by a host. Its `type` is the HubSpot `fieldType`, and `dataType` is the stored-value type when available. Neither is treated as a closed union because HubSpot may add new values.

A field can also carry:

- `required`, controlling schema presence and validation.
- `options`, containing submitted values.
- `optionLabels`, mapping submitted values to display labels.
- `name` and `label`, identifying and presenting the question.

The module preserves HubSpot's raw vocabulary at the wire boundary, then resolves it to a supported native control before rendering or validation.

### Legal Consent

`MeetingLegalConsent` carries consent copy verbatim. The widget must not rewrite, summarize, or reinterpret the text. Required communication consent checkboxes are identified by `communicationTypeId` and enforced by the schema factory.

## Control Vocabulary

`FORM_FIELD_TYPES` is the single registry for controls supported by the native form. Each entry defines the answer kind, whether options are expected, the validator, and optionally a placeholder generator.

| Control | Wire kind | Options | Validation behavior |
| --- | --- | --- | --- |
| `text` | String | No | Maximum length of 1,000 characters |
| `textarea` | String | No | Maximum length of 5,000 characters |
| `number` | String | No | Decimal literal, maximum length of 32 characters |
| `phone` | String | No | Shape check with 5 to 20 digits |
| `date` | String | No | Real `YYYY-MM-DD` date |
| `select` | String | Yes | Value must be one declared option |
| `radio` | String | Yes | Value must be one declared option |
| `multiselect` | String | Yes | Semicolon-separated values must all be declared options |
| `checkbox` | Boolean | No | Required checkboxes must be `true` |

String answers are sent as strings because the HubSpot booking endpoint expects `{ name, value: string }`. The checkbox is the one boolean control. Multiselect values use the `;` separator defined by `MULTI_VALUE_SEPARATOR`.

`FORM_FIELD_TYPES_WITH_OPTIONS` and `formFieldTypeHasOptions` are compatibility surfaces derived from the registry. New code should use the registry and resolver directly.

## HubSpot Field Resolution

HubSpot field types form an open set, but the native widget must render a closed set of controls. `resolveFormFieldControl` performs that conversion in a deliberate fallback order:

1. Handle special cases such as `checkbox` and `calculation*`.
2. Resolve an explicit control or `fieldType` mapping.
3. Fall back to the HubSpot `dataType` mapping.
4. Use a generic `select` when usable options exist.
5. Otherwise use a generic `text` control.

The resolver can return:

- A supported control such as `text`, `select`, or `checkbox`.
- `display` for read-only fields such as HTML or calculation fields.
- `unanswerable` for fields such as file uploads that cannot be carried by the booking POST.

An unknown HubSpot type therefore does not automatically make a link unusable. It normally degrades to the nearest answerable control. A field with an option-based resolution but no declared options degrades to `text`, ensuring that the visitor can still provide an answer.

```mermaid
flowchart TD
    Raw["Raw HubSpot field"] --> Special{{"Special field?"}}
    Special -->|"calculation or HTML"| Display["display"]
    Special -->|"file upload"| Unanswerable["unanswerable"]
    Special -->|"ordinary field"| Explicit["Explicit field-type mapping"]
    Explicit -->|"no result"| DataType["Data-type mapping"]
    DataType -->|"no result"| Options{{"Declared options?"}}
    Options -->|"yes"| Select["select"]
    Options -->|"no"| Text["text"]
    Explicit --> Control["Native control"]
```

`isRecognisedFormFieldType` reports whether the raw `fieldType` has an explicit mapping. A false result is diagnostic rather than fatal: the resolver still produces a usable fallback where possible.

## Normalization and Native Booking Fallback

`normalizeFormField` resolves a raw field and returns a drawable `SupportedMeetingFormField`, or `null` for `display` and `unanswerable` fields. For controls that do not use options, normalization removes `options` and `optionLabels` to keep the resolved representation stable and idempotent.

`normalizeFormFields` applies this behavior in declaration order. `isSupportedFormField` is the convenient predicate for testing whether a field produces a native control.

`bookingFormAsks` determines whether a declared question belongs in the form:

- Required fields are always asked.
- Optional fields are asked when `optionalFields` is absent or explicitly names the field.
- Optional fields not selected by the host are omitted.

`blocksNativeBooking` identifies the only remaining native-booking blocker: a required field resolving to `unanswerable`. Optional unanswerable fields can be omitted, but a required one means the application should direct the visitor to HubSpot's own booking page.

## Built-In Identity Fields

`BUILT_IN_BOOKING_FIELDS` defines the fixed identity trio submitted at the top level of the booking request:

- `firstName`
- `lastName`
- `email`

These fields do not appear in a link's `formFields`, but the widget renders them through the same text-control path as declared questions. Their metadata supplies labels, browser autocomplete hints, the email input type, placeholders, and field-specific required messages.

The internal identity validator enforces:

- Non-empty first and last names.
- Valid email syntax for the email field.
- A maximum of 255 characters for each identity value.

## Booking Schema Factories

### Strict Schema

`makeBookingSchema(formFields, legalConsent)` creates the wire contract used when a slot is available. It validates:

- A non-empty `meetingId`.
- Positive integer `startTimeMs` and `durationMs` values.
- The identity trio.
- A valid IANA `timezone`.
- An optional valid BCP-47 `locale`.
- Link-specific form answers.
- Optional consent responses, including required-consent enforcement.

The server must rebuild this schema from the scheduling link's own metadata. The server-side rebuild is authoritative for required questions, options, and consent.

### Deferred Schema

`makeDeferredBookingSchema(formFields, legalConsent)` uses the same field and consent rules but makes `startTimeMs`, `durationMs`, and `timezone` nullable or undefined. This supports a `details-first` flow in which the visitor supplies identity and question answers before selecting a slot.

At submission time, the parent flow reattaches authoritative slot values. The deferred schema is a separate named factory so TypeScript inference preserves the strict payload's required slot types for consumers of `makeBookingSchema`.

```mermaid
sequenceDiagram
    participant Visitor
    participant Widget
    participant Host
    participant HubSpot
    Visitor->>Widget: Enter identity and link questions
    Widget->>Widget: Validate deferred schema
    Visitor->>Widget: Select duration and slot
    Widget->>Host: Submit booking payload with slot
    Host->>Host: Fetch link metadata
    Host->>Host: Rebuild strict schema
    Host->>HubSpot: Submit validated booking
    HubSpot-->>Host: Booking result or typed error
    Host-->>Widget: Whitelisted confirmation or recovery code
```

### Unknown Keys and Humanity Signals

The booking object is intentionally not strict. Humanity-signal fields may travel in the same request body so the host's bot gate can inspect them before parsing. Zod's default unknown-key stripping ensures those fields do not remain in the parsed booking output or reach HubSpot.

### Timezone and Locale Validation

`isValidIanaTimezone` first applies a shape check and then asks `Intl.DateTimeFormat` to resolve the zone. This explicitly permits `UTC`, which is not reliably covered by `Intl.supportedValuesOf('timeZone')`.

`isValidBcp47Locale` delegates validation to `Intl.getCanonicalLocales`. Both validators reject invalid values rather than coercing them.

## Consent and Email-Domain Rules

The schema derives required communication consent IDs from `legalConsent`. A required consent must appear in `legalConsentResponses` with `consented: true`. The check runs at the object level so it still executes when the response array is omitted entirely.

`DeniedEmailDomains` is a host-owned typing rule. `withDeniedEmailDomains` adds a refinement to the deferred schema and reports the configured message on the `email` path. `emailDomainDenied` compares a lower-cased, whole email domain; subdomains do not implicitly match a parent domain.

This rule improves the visitor's feedback but is not a security boundary. The host must apply the same policy on its server.

## Booking Context

Booking context represents information selected on the host page before the scheduling form. It is not a HubSpot question and is not sent to the booking endpoint as an answer.

`BookingContext` contains:

- `label`, the heading and note lead.
- `items`, the ordered lines selected by the visitor.

`BookingContextSlot` describes reserved display space before items are available. It allows the form to preserve layout stability by reserving the number of lines the page can eventually provide.

The context helpers are:

- `hasBookingContext`, which requires a non-empty label and at least one non-empty item.
- `bookingContextFields`, which returns the booking-body field only when context is meaningful.
- `readBookingContext`, which validates the context against the module's limits and returns `null` for absent or malformed data.

The accepted limits are 120 characters for the label, 20 items, and 400 characters per item. The server can use the parsed context to add a note to the relevant HubSpot contact while the booking schema strips the undeclared context field from the HubSpot booking payload.

```mermaid
flowchart LR
    Page["Host page selections"] --> Context["BookingContext"]
    Context --> Summary["Form context summary"]
    Context --> Body["bookingContext body field"]
    Body --> Server["Host server"]
    Server --> Note["Contact or call note"]
    Body -.->|"not a booking answer"| BookingEndpoint["HubSpot booking endpoint"]
```

## Error Contract

`MEETING_BOOKING_ERROR_CODES` is the runtime source of truth for typed booking failures. `MeetingBookingErrorCode` is derived from that array so runtime validation and TypeScript types remain aligned.

| Code | Expected recovery behavior |
| --- | --- |
| `SLOT_TAKEN` | Refetch availability and let the visitor select again |
| `VALIDATION` | Show field or payload validation feedback |
| `INVALID_EMAIL` | Ask the visitor to correct the attendee address |
| `LINK_GONE` | Explain that the scheduling link was deleted upstream |
| `TEMPORARILY_UNAVAILABLE` | Offer a retry action |
| `MEETING_UNAVAILABLE` | Explain that the daily ceiling or meeting availability is exhausted |

The array must be updated whenever a new server error code is introduced. Adding only a TypeScript union would not update runtime validation and could cause the widget to coerce the new code to `TEMPORARILY_UNAVAILABLE`.

## End-to-End Data Flow

```mermaid
flowchart TD
    Link["Scheduling link metadata"] --> HostProjection["Host whitelist projection"]
    HostProjection --> AvailabilityPayload["MeetingAvailability"]
    AvailabilityPayload --> RawFields["Raw MeetingFormField values"]
    RawFields --> ResolvedFields["normalizeFormFields"]
    ResolvedFields --> Draw["Native controls"]
    Draw --> Answers["Form answers"]
    Answers --> Factory["makeBookingSchema or makeDeferredBookingSchema"]
    Factory --> Validated["Validated booking payload"]
    Validated --> ServerRebuild["Server rebuild from link metadata"]
    ServerRebuild --> Book["HubSpot booking request"]
    Book --> Result["BookingConfirmation or error code"]
```

## Integration Guidance

### For Widget Consumers

- Build controls from `normalizeFormFields` and `fieldTypeSpec` rather than duplicating HubSpot type checks.
- Use the deferred factory for details-first flows and the strict factory once slot values exist.
- Render consent text verbatim and submit communication IDs exactly as provided.
- Treat `display` fields as non-input content and omit `unanswerable` optional fields.
- Use `blocksNativeBooking` to decide when to offer HubSpot's own booking page.
- Keep epoch milliseconds for booking values; apply timezone only for presentation.

### For Host Servers

- Fetch scheduling metadata independently and rebuild the schema on every booking request.
- Whitelist availability, host identity, and confirmation fields before returning them to a browser.
- Strip or ignore booking context when sending the HubSpot booking payload, then process it separately for host-side notes.
- Re-check denied email domains and all authorization or bot-gate policies server-side.
- Map typed error codes to recovery behavior without exposing organizer-derived data.

### For Maintainers

- Add new native controls only through `FORM_FIELD_TYPES`; the renderer should use the same key union.
- Prefer adding a HubSpot mapping to improve control selection, not to make an already answerable field suddenly valid.
- Preserve resolver idempotence: normalized fields should resolve to the same control again.
- Keep runtime arrays and derived unions together, especially for error codes and built-in field names.
- Avoid broad re-exports of this module because its `zod` dependency is intentionally isolated to the scheduling subpath.

## Operational Invariants

The following invariants are central to the module's correctness:

1. The server never trusts a client-shaped schema instance.
2. Availability slots are copied from the approved availability source and are never derived from busy-time data.
3. Organizer emails and busy-time data never appear in browser-facing host projections.
4. Required questions and required consent are enforced by the rebuilt server schema.
5. Unknown HubSpot field types degrade to a usable control whenever possible.
6. A required unanswerable question is the only native-booking blocker.
7. Booking values use milliseconds end-to-end; minutes are display-only projections.
8. Booking context is separate from HubSpot booking answers and is validated independently.
