# Form Rescue

The Form Rescue module defines the shared, server-safe contract for preserving partially completed public forms. It lets an application save enough progress to follow up with a visitor who leaves before submitting, while preventing credentials, payment data, and arbitrary free-form values from entering a draft.

The module is implemented in the OpenFrame OSS Library and consumed by this repository's web application through `@flamingo-stack/openframe-frontend-core`. Its central design principle is that the browser and host use the same allowlists, exclusions, validation rules, payload limits, and completion calculation.

Implementation source: [Form Rescue source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/form-rescue.ts).

## Responsibilities

Form Rescue provides five related capabilities:

- Registers forms with stable wire identifiers and human-readable labels.
- Filters draft data so only explicitly approved contact and company values are retained.
- Reports non-allowlisted fields as filled or unfilled without retaining their values.
- Validates and normalizes draft-save requests on the host boundary.
- Defines analytics event names and a failure-isolated PostHog adapter.

The module is deliberately framework-independent. It contains pure validation and transformation functions plus a small analytics bridge that safely checks for a browser and for `window.posthog`.

## Architecture Overview

```mermaid
flowchart LR
    BrowserForm["Public Form"] --> RescueHook["Form Rescue Hook"]
    RescueHook --> SharedRules["Shared Form Rescue Rules"]
    SharedRules --> DraftEndpoint["Host Draft Endpoint"]
    DraftEndpoint --> ServerParser["parseFormDraftSaveRequest"]
    ServerParser --> DraftStore["Draft Storage"]
    DraftStore --> ResumeLink["Resume Link"]
    ResumeLink --> BrowserForm
    SharedRules --> Analytics["captureFormRescueEvent"]
    Analytics --> PostHog["PostHog"]
```

The browser may use the module to prepare a save payload, but the host must treat every request as untrusted and call `parseFormDraftSaveRequest` before storing it. This server-side reapplication makes the host enforce the same policy even if a client is modified or bypassed.

## Form Registration

### Form Rescue Definition

A `FormRescueDefinition` has two immutable properties:

| Property | Meaning |
| --- | --- |
| `id` | Stable lower snake case identifier stored on drafts and sent over the wire. |
| `label` | Human-readable name shown to the team handling a rescued submission. |

Form identifiers must match the following shape:

- Start with a lowercase letter.
- Continue with lowercase letters, digits, or underscores.
- Contain between two and 48 characters in total.

`defineRescueForm` registers a definition in a process-local registry. Registration is idempotent when the same identifier and label are registered again. A second definition with the same identifier but a different label throws an error, preventing two forms from sharing incompatible draft semantics.

```typescript
const customForm = defineRescueForm({
  id: 'partner_request',
  label: 'Partner request',
});
```

`getRescueForm` returns the registered definition for a string identifier and returns `null` for unknown or non-string input. `listRescueForms` returns all registered definitions for host-side discovery or administration.

### Built-In Forms

The library registers these forms through `RESCUE_FORMS`:

| Identifier | Display label |
| --- | --- |
| `contact` | Contact form |
| `case_study_pitch` | Case study pitch |
| `data_room_request` | Data room request |
| `trust_center_request` | Trust Center document request |
| `meeting_booking` | Meeting booking |
| `waitlist` | Waitlist |

Hosts can register additional forms beside the forms that use them. No central list or host code change is required solely to introduce a new definition, provided the host imports and registers the definition before parsing requests for it.

## Data Handling Policy

Form Rescue separates data into two categories:

1. **Allowlisted values**: selected identity and company fields are trimmed and retained, up to 200 characters per value.
2. **Filled-field metadata**: all other fields can contribute only their field name when filled. Their values are discarded.

The value allowlist is `FORM_RESCUE_VALUE_FIELDS`:

- `email`
- `name`
- `firstName`
- `lastName`
- `company`
- `jobtitle`
- `companySize`
- `linkedin_url`

The allowlist accommodates multiple form naming conventions. For example, a contact form can use `name` and `companySize`, while a meeting form can use `firstName`, `company`, and `jobtitle`.

Free text such as `message` and phone numbers are intentionally not retained as values. They may still appear in `fields_filled` when populated, which allows progress reporting without storing their contents.

### Excluded Fields

`isExcludedRescueField` applies a case-insensitive pattern to every field name, regardless of whether the name appears on the value allowlist. It excludes names associated with:

- Passwords and passcodes
- Payment cards and card security codes
- Social Security numbers
- Bank, IBAN, and routing information
- Tokens and secrets
- One-time passwords
- PINs

This is a defense-in-depth rule. An excluded name is never retained as a value and is never accepted as filled-field metadata, even if a future allowlist or form supplies that name.

## Sanitization Functions

### `sanitizeRescueValues`

`sanitizeRescueValues` is the shared value filter. It:

1. Returns an empty object for missing or non-object input.
2. Iterates only over `FORM_RESCUE_VALUE_FIELDS`.
3. Skips excluded field names.
4. Accepts strings only.
5. Trims whitespace.
6. Truncates each value to `FORM_RESCUE_MAX_VALUE_CHARS`, which is 200.
7. Omits empty results.

The result is always a `Record<string, string>` containing only safe, non-empty values.

### `filledRescueFields`

`filledRescueFields` evaluates a form's field names without retaining values. A value counts as filled when:

- A non-empty string remains after trimming.
- A boolean is `true`.
- An array has at least one item.
- An object contains at least one recursively filled value.
- A non-null primitive is present.

The function removes excluded field names and caps the output at `FORM_RESCUE_MAX_FIELDS`, which is 40. This gives the host a bounded list of progress metadata.

### `sanitizeRescueFieldName`

Field names stored in `last_field` or `fields_filled` must be printable and bounded. The function accepts only trimmed names containing letters, digits, underscores, periods, or hyphens, with a length from one to 64 characters. Excluded names are rejected even when their characters otherwise match the format.

### `rescueCompletionPct`

Completion is calculated as a percentage and normalized to the inclusive range from 0 to 100:

```typescript
rescueCompletionPct(filledCount, totalCount)
```

The function returns `0` when `totalCount` is zero or negative, rounds fractional percentages to the nearest integer, and clamps out-of-range results. This prevents malformed progress values from escaping the shared calculation boundary.

## Draft Data Contracts

### `FormDraftProgress`

A progress snapshot contains:

| Field | Type | Purpose |
| --- | --- | --- |
| `values` | `Record<string, string>` | Sanitized values from the allowlist. |
| `fields_filled` | `string[]` | Bounded names of fields that contain something. |
| `last_field` | `string \| null` | The most recently reached safe field name. |
| `completion_pct` | `number` | Normalized completion percentage. |

### `FormDraftSaveRequest`

A save request extends progress with request and attribution metadata:

| Field | Type | Purpose |
| --- | --- | --- |
| `attempt_id` | `string` | UUID idempotency key for one form attempt. |
| `form_id` | `string` | Registered `FormRescueDefinition.id`. |
| `source_path` | `string` | Same-site path where the form was started. |
| `utm` | Optional object | Bounded campaign attribution fields. |
| `resume_token` | Optional string | Associates a returning visitor with an existing draft. |

The host should update the draft identified by `attempt_id` rather than creating a new draft for every debounced save. A valid `resume_token` instructs the host to continue the matching draft when a visitor returns through a resume link.

### Resume Response

`FormDraftResumeResponse` contains only:

- `form_id`
- The sanitized allowlisted `values`

Internal draft state, analytics metadata, filled-field lists, and other host data are not returned through the resume response contract.

## Request Validation Flow

`parseFormDraftSaveRequest` is the server-side entry point for a draft save. It returns either a normalized request with a list of dropped value keys or `null` when the request cannot be associated with a known form and valid attempt.

```mermaid
flowchart TD
    Receive["Receive Draft Body"] --> FormCheck{"Known Form ID?"}
    FormCheck -->|"No"| Reject["Return null"]
    FormCheck -->|"Yes"| AttemptCheck{"Valid Attempt UUID?"}
    AttemptCheck -->|"No"| Reject
    AttemptCheck -->|"Yes"| Values["Sanitize Allowlisted Values"]
    Values --> Fields["Sanitize Filled Field Names"]
    Fields --> Progress["Normalize Completion and Last Field"]
    Progress --> Path["Keep Same-Site Source Path"]
    Path --> Attribution["Cap UTM and Resume Token"]
    Attribution --> Accepted["Return Request and Dropped Keys"]
```

The parser applies these rules:

1. `form_id` must resolve through `getRescueForm`.
2. `attempt_id` must be a UUID in the expected hexadecimal and hyphenated form.
3. `values` is passed through `sanitizeRescueValues`.
4. `fields_filled` is filtered through `sanitizeRescueFieldName` and capped at 40 entries.
5. `last_field` is sanitized with the same field-name policy.
6. `completion_pct` is normalized through `rescueCompletionPct` using a total of 100.
7. `source_path` is retained only when it starts with one slash and does not start with two slashes. It is capped at 500 characters, preventing absolute and scheme-relative URLs.
8. UTM keys are limited to `source`, `medium`, `campaign`, `content`, and `term`, with each value trimmed and capped at 200 characters.
9. `resume_token` is retained only when it matches the resume-token format.
10. `dropped` records the original value keys that did not survive sanitization, without exposing their values.

An unknown form or invalid attempt identifier causes an immediate `null` result. Other malformed fields are normalized to safe defaults or omitted, allowing the host to process a valid remainder of the request.

## Identifiers and Validation

### Attempt IDs

`isFormAttemptId` accepts only UUID-shaped strings matching eight, four, four, four, and twelve hexadecimal characters separated by hyphens. This identifier is the idempotency key for one form attempt.

### Resume Tokens

`isResumeToken` accepts base64url-shaped strings between 16 and 128 characters. The accepted alphabet is letters, digits, underscore, and hyphen. The resume query parameter is named `resume`, and the submit-body field is `form_resume_token`.

### Rescue Email

`isRescueEmail` uses the same basic email shape expected by the host's contact-submission email check. It requires a string no longer than 200 characters and an address with a local part, domain, and two-or-more-character suffix. The function trims the value for validation, while the general value sanitizer also trims the stored representation.

## Draft Lifecycle and Submit Integration

The lifecycle statuses are:

- `started`: The form attempt has begun.
- `rescuable`: The draft has enough progress to be eligible for rescue handling.
- `rescued`: The team has been alerted or the draft has otherwise entered the rescued state. It can still become submitted.
- `submitted`: The final state after successful form submission.

`FORM_RESCUE_ATTEMPT_FIELD` is `form_attempt_id`, and `FORM_RESCUE_RESUME_FIELD` is `form_resume_token`. Both are grouped in `FORM_RESCUE_SUBMIT_KEYS` so hosts forwarding a submission can strip rescue-only keys before sending the business payload upstream.

The `submitted` status is final. A `rescued` draft is not final because the visitor can return and complete the original form.

### Skip Reasons

When a due draft is settled without alerting the team, the host can store one of `FORM_RESCUE_SKIP_REASONS`:

| Constant | Wire value | Meaning |
| --- | --- | --- |
| `finishedElsewhere` | `finished_elsewhere` | The visitor completed the form through another path. |
| `alreadyRescued` | `already_rescued` | The draft was already handled as a rescue. |
| `internal` | `internal_email` | The address is internal and should not generate an external follow-up. |

## Timing and Payload Bounds

The module exports these operational limits:

| Constant | Value | Effect |
| --- | ---: | --- |
| `FORM_RESCUE_MAX_VALUE_CHARS` | `200` | Maximum retained characters per value and UTM field. |
| `FORM_RESCUE_DEBOUNCE_MS` | `1500` milliseconds | Recommended delay after typing stops before saving progress. |
| `FORM_RESCUE_MAX_FIELDS` | `40` | Maximum filled field names reported in a progress snapshot. |
| Maximum source path | `500` characters | Maximum source path retained by the request parser. |

The debounce constant belongs to the client integration. The sanitizer and parser bounds are security and storage-contract limits that must remain in force regardless of client timing.

## Analytics Events

`FORM_RESCUE_EVENTS` defines the event names emitted to PostHog:

| Constant | Event name | Intended meaning |
| --- | --- | --- |
| `started` | `form_started` | A form attempt began. |
| `progress` | `form_progress` | Progress was recorded. |
| `leadCaptured` | `form_lead_captured` | Enough identity information was captured for lead handling. |
| `abandoned` | `form_abandoned` | The visitor left without submitting. |
| `submitted` | `form_submitted` | The form was submitted. |
| `rescued` | `form_rescued` | A draft entered rescue handling. |
| `resumed` | `form_resumed` | A visitor returned through a resume flow. |

`captureFormRescueEvent` is intentionally defensive:

- It does nothing during server-side execution.
- It does nothing when `window.posthog.capture` is unavailable.
- It catches analytics errors and never allows them to interrupt form behavior.
- Its documented event properties are identifiers, field names, and numeric or status metadata, never retained field values.

This separation ensures that draft values go to the host's draft endpoint only and do not enter analytics payloads.

## End-to-End Process

```mermaid
sequenceDiagram
    participant Visitor
    participant Form as Public Form
    participant Rules as Form Rescue Rules
    participant Host as Host Endpoint
    participant Store as Draft Store
    participant Analytics as PostHog

    Visitor->>Form: Enter fields
    Form->>Rules: Sanitize values and calculate progress
    Rules->>Host: Send debounced draft save
    Host->>Rules: Reapply parser and validation
    Rules->>Store: Upsert draft by attempt ID
    Rules->>Analytics: Capture event metadata only
    Visitor->>Form: Leave before submit
    Host->>Store: Mark draft rescuable or due
    Host->>Visitor: Send resume link when applicable
    Visitor->>Form: Return with resume token
    Form->>Host: Resume the existing draft
    Visitor->>Form: Submit
    Form->>Host: Include form attempt ID
    Host->>Store: Mark matching draft submitted
```

## Security and Privacy Properties

Form Rescue is designed as a data-minimizing mechanism rather than a general form persistence layer:

- Values are allowlisted rather than denylisted.
- Credential and payment-like names are excluded even when allowlisted accidentally.
- Arbitrary values, including free text and phone numbers, are not retained.
- Field names are syntactically constrained and bounded.
- Source paths cannot become absolute or scheme-relative redirect targets.
- Resume tokens and attempt IDs are shape-checked before use.
- Draft responses expose only the form identifier and safe values.
- Analytics receives no form values.
- The parser revalidates browser-produced data at the host boundary.

The module does not itself provide authentication, authorization, persistence, email delivery, or resume-link generation. Those responsibilities belong to the host application. The host must still enforce access control around draft lookup and ensure that a resume token is bound to the intended draft.

## Integration Guidance

A form integration should follow this sequence:

1. Define and register a form beside the form implementation with `defineRescueForm`.
2. Use the returned stable identifier in draft saves and submit metadata.
3. Collect field names for progress reporting, using `filledRescueFields` rather than sending arbitrary values.
4. Pass candidate values through `sanitizeRescueValues` before a browser save.
5. Debounce saves using `FORM_RESCUE_DEBOUNCE_MS`.
6. Send the request to the host's draft endpoint with the attempt ID and form ID.
7. Parse the body with `parseFormDraftSaveRequest` on the host before storing it.
8. Use `FORM_RESCUE_SUBMIT_KEYS` to identify rescue-only fields when forwarding a final submission.
9. Emit analytics through `captureFormRescueEvent` with metadata only.
10. On resume, validate the token and return a `FormDraftResumeResponse` containing only sanitized values.

A host should not infer safety from the fact that a request originated in the browser. The server-side parser is the authoritative normalization point.

## Testing Considerations

Tests for an integration should cover:

- Registration of valid identifiers.
- Idempotent registration of the same definition.
- Rejection of conflicting labels for one identifier.
- Unknown form and invalid attempt rejection.
- Trimming, truncation, and removal of empty values.
- Removal of excluded names from both values and filled-field metadata.
- Handling of booleans, arrays, objects, and empty strings in filled-field detection.
- The 40-field and 64-character field-name limits.
- Completion percentages below zero, above 100, fractional values, and zero totals.
- Rejection of absolute and scheme-relative source URLs.
- UTM key filtering and value truncation.
- Resume-token and UUID validation.
- Analytics no-op behavior outside a browser and error isolation when PostHog fails.
- Updating one draft across repeated saves with the same attempt ID.
- Closing the matching draft on submit and preserving the submitted terminal state.

## Module Boundaries

Form Rescue is a shared utility in the OpenFrame OSS Library, not a UI component. In this repository it supports application-level form and hook integrations, while the library owns the reusable contract. The module tree also contains related hook and schema areas, but this document intentionally describes only the verified Form Rescue source contract. Refer to the owning application's integration code for endpoint routes, persistence schema, notification delivery, and user-interface behavior.
