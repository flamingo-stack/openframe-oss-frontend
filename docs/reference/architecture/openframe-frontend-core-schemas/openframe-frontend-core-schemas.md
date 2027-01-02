# Openframe Frontend Core Schemas

The Openframe Frontend Core Schemas module is the shared contract layer for contact forms and meeting scheduling in the OpenFrame frontend ecosystem. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by this repository's frontend applications through schema-specific exports.

The module centralizes runtime validation, inferred TypeScript types, sanitized scheduling wire contracts, form-control resolution, consent enforcement, and booking-context handling. It does not render forms, perform HTTP requests, or persist submissions.

## Source and Package Context

The implementation is supplied by the pinned `@flamingo-stack/openframe-frontend-core` dependency. The two documented source files are:

- [Contact Schema source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/schemas/contact-schema.ts)
- [Meeting Booking Schema source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/schemas/meeting-booking-schema.ts)

The package is pinned in this repository through the ecosystem dependency recorded for `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose and Scope

Openframe Frontend Core Schemas provides two complementary schema families:

1. **Contact validation** — reusable contact fields, shared dropdown values, safe LinkedIn URL validation, generic contact-form validation, and a response envelope.
2. **Meeting-booking contracts** — sanitized availability and confirmation models, a closed native-control vocabulary over HubSpot's open field vocabulary, strict and deferred booking schemas, consent rules, timezone and locale validation, and booking-page context helpers.

The module is designed for both browser and server boundaries. Client widgets can validate the values they render, while host servers rebuild booking schemas from authoritative link metadata before sending data upstream.

## Architecture Overview

```mermaid
flowchart LR
    ContactConsumers["Contact Form Consumers"] --> ContactSchemas["Contact Schemas"]
    SchedulerWidget["Scheduler Widget"] --> BookingSchemas["Meeting Booking Schemas"]
    HostRoute["Host Booking Route"] --> BookingSchemas
    ContactSchemas --> ContactApi["Contact API Boundary"]
    BookingSchemas --> HubSpot["HubSpot Meetings Boundary"]
    BookingSchemas --> SanitizedWire["Sanitized Browser Wire Contracts"]
    ContactSchemas -.-> SharedLibrary["OpenFrame Frontend Core Library"]
    BookingSchemas -.-> SharedLibrary
```

The important architectural property is single-source validation. Constants and registries drive both UI choices and runtime checks, while schema factories derive per-link rules rather than relying on a static booking form shape.

## Sub-Modules

### [Contact Schema](contact-schema.md)

Contact Schema defines `ContactBaseSchema`, `ContactSchema`, `LinkedInUrlSchema`, shared option tuples, the inferred `ContactFormData` type, and `ContactApiResponse`. It is the reusable foundation for generic contact forms and related contact-style forms.

### [Meeting Booking Schema](meeting-booking-schema.md)

Meeting Booking Schema defines availability, scheduling-directory, host, consent, confirmation, and booking-context contracts. It also owns `FORM_FIELD_TYPES`, HubSpot field resolution, `makeBookingSchema`, `makeDeferredBookingSchema`, primitive validators, and email-domain policy helpers.

## Component Relationships

```mermaid
flowchart TD
    ContactBase["ContactBaseSchema"] --> ContactSchema["ContactSchema"]
    LinkedIn["LinkedInUrlSchema"] --> ContactBase
    ContactOptions["Contact Option Tuples"] --> ContactSchema
    ContactSchema --> ContactData["ContactFormData"]
    ContactSchema --> ContactResponse["ContactApiResponse Boundary"]

    Availability["MeetingAvailability"] --> FormFields["MeetingFormField List"]
    FormFields --> Resolver["resolveFormFieldControl"]
    Resolver --> Normalized["normalizeFormFields"]
    Normalized --> StrictBooking["makeBookingSchema"]
    Normalized --> DeferredBooking["makeDeferredBookingSchema"]
    Consent["MeetingLegalConsent"] --> StrictBooking
    Consent --> DeferredBooking
    BookingContext["BookingContext"] --> ContextHelpers["Booking Context Helpers"]
```

## Contact Validation Model

The contact family starts with `ContactBaseSchema`, which validates the fields shared by contact-style forms:

- `name` is required, has a minimum length of two characters, and is capped at 255 characters.
- `email` is required, must be a complete email address, and is capped at 255 characters.
- `linkedin_url` is optional and accepts an empty string, but non-empty values must be valid URLs whose hostname is `linkedin.com` or a subdomain of it.
- `helpCategory` must be non-empty and no longer than 255 characters.
- `message` must contain at least 10 characters and no more than 5,000 characters.
- `rdt_cid` is an optional string attribution value.

`ContactSchema` extends that base with optional `companySize` and `referralSource` values. When supplied, those values must be members of the exported option tuples. `defaultHelpCategoryOptions` supplies presentation defaults but does not restrict custom platform-specific help categories.

The LinkedIn validator parses the URL and checks the hostname boundary rather than searching for a substring. This rejects deceptive values such as a URL hosted by another domain whose path contains `linkedin.com`.

## Meeting-Booking Contract Model

Meeting Booking Schema separates upstream scheduling data from browser-facing data. `MeetingAvailability` contains meeting identity, month paging, durations in milliseconds, absolute epoch-millisecond slots, declared form fields, legal consent, and optional display-only hosts. `SchedulingLink` and `SchedulingLinksPayload` support directory views, while `BookingConfirmation` exposes only the data needed to display a successful booking.

The wire contracts intentionally omit organizer emails, busy-time data, and other upstream details that are not required by the visitor. Availability has no timezone field because slot values are absolute instants, upstream availability is UTC-pinned, and local rendering occurs in the browser.

## Dynamic Form Resolution

HubSpot's field vocabulary is open-ended, but the native scheduler controls are deliberately closed. `resolveFormFieldControl` maps a raw `MeetingFormField` to one of these controls:

- `text`
- `textarea`
- `number`
- `phone`
- `date`
- `select`
- `radio`
- `multiselect`
- `checkbox`
- `display`
- `unanswerable`

Resolution uses explicit `fieldType` mappings first, then `dataType`, and finally a fallback to `select` when options exist or `text` otherwise. Calculation fields become display-only. File fields become unanswerable. A required unanswerable field is the only condition reported by `blocksNativeBooking` as preventing native booking.

`FORM_FIELD_TYPES` is the single registry for drawable controls. Each entry specifies the wire kind, option behavior, validator, and optional placeholder factory. `normalizeFormField` applies the resolution, preserves the original HubSpot type as `hubspotType`, removes irrelevant option metadata, and returns `null` for display-only or unanswerable fields.

```mermaid
flowchart TD
    RawQuestion["Raw HubSpot Question"] --> Resolve["Resolve Field Control"]
    Resolve --> Supported["Supported Native Control"]
    Resolve --> Display["Display-Only Field"]
    Resolve --> Unanswerable["Unanswerable Field"]
    Supported --> Normalize["Normalize Field"]
    Normalize --> Validate["Schema Validator"]
    Display --> Omit["Omit From Submission"]
    Unanswerable --> RequiredCheck{{"Required Field?"}}
    RequiredCheck -->|"No"| Omit
    RequiredCheck -->|"Yes"| Fallback["Use Upstream Booking Page"]
```

## Booking Schema Factories

`makeBookingSchema` builds the strict wire schema for a selected slot. It requires a meeting ID, positive integer `startTimeMs` and `durationMs`, valid built-in identity fields, a valid IANA timezone, optional BCP-47 locale, normalized form answers, and required consent responses.

`makeDeferredBookingSchema` uses the same field and consent rules but permits the slot, duration, and timezone to be nullish. This supports a details-first flow in which the visitor enters identity and custom answers before choosing a time. The parent flow must attach authoritative slot and timezone values before the booking request is sent.

Both factories rebuild their answer validators from raw link metadata. This is important because a server must not trust a client-shaped schema or client-provided field requirements.

```mermaid
sequenceDiagram
    participant Visitor as "Visitor"
    participant Widget as "Scheduler Widget"
    participant Host as "Host Booking Route"
    participant Upstream as "HubSpot Meetings API"
    Visitor->>Widget: Enter identity and form answers
    Widget->>Widget: Build strict or deferred schema
    Widget->>Widget: Validate answers, consent, locale, and timezone
    Widget->>Host: Submit booking request
    Host->>Host: Fetch authoritative link metadata
    Host->>Host: Rebuild strict schema
    Host->>Host: Validate and strip undeclared fields
    Host->>Upstream: Submit validated booking
    Upstream-->>Host: Confirmation or typed error
    Host-->>Widget: Whitelisted result
```

## Validation and Security Boundaries

The schemas provide validation, not complete authorization or abuse prevention:

- Zod object parsing strips undeclared keys from parsed output. Humanity-signal fields can therefore be read from the raw request by a host bot gate before parsing and removed from the upstream payload.
- Required communication consent is checked even when the response array is omitted, because enforcement occurs in an object-level refinement.
- `isValidIanaTimezone` uses a shape check and `Intl.DateTimeFormat` resolution, explicitly allowing `UTC` and rejecting unknown zones.
- `isValidBcp47Locale` delegates validity to `Intl.getCanonicalLocales` and does not coerce invalid values.
- `emailDomainDenied` and `withDeniedEmailDomains` provide immediate client-facing feedback, but the host must enforce denied-domain policy on its server as well.
- `BookingContext` is independently bounded and validated. `readBookingContext` returns `null` for absent or malformed context, while `bookingContextFields` emits no field when there is no meaningful context.

These rules protect the schema boundary, but they do not replace server authorization, rate limiting, spam controls, upstream error handling, or persistence policy.

## Integration Guidance

- Import the contact and meeting schemas from their dedicated package subpaths rather than duplicating validation logic.
- Reuse exported option tuples and `FORM_FIELD_TYPES` so controls and validators cannot drift.
- Use `ContactBaseSchema` for contact-style extensions and explicitly declare every additional field.
- Build booking schemas from the availability metadata rendered by the widget, but always rebuild them server-side from authoritative metadata.
- Treat `MeetingBookingPayload` as the strict booking wire type and `BookingFormValues` as the relaxed form-state type.
- Render `MeetingLegalConsent` text verbatim and submit required responses using the declared communication type IDs.
- Keep `BookingContext` separate from link-declared questions; it is host-page context, not a HubSpot booking answer.

## Operational Boundaries

Openframe Frontend Core Schemas does not define:

- Contact or booking HTTP routes.
- Form rendering or field layout.
- HubSpot authentication and API transport.
- Persistence, deduplication, spam prevention, or authorization.
- Localization of validation messages.
- The host's server-side email-domain policy.

Those responsibilities remain with the consuming application and its server boundaries. The module's responsibility is to make the shared data and validation contracts explicit, reusable, and consistent across those boundaries.
