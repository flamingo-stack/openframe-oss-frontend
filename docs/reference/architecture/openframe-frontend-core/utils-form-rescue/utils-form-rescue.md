# Utils Form Rescue

The Utils Form Rescue module provides the shared, server-safe rules for capturing, validating, storing, and resuming partially completed public forms. It is implemented by the OpenFrame Frontend Core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package.

The module keeps a narrowly defined set of contact and company values, records completion metadata for other fields, excludes credential and payment-like fields, and supplies the identifiers needed to associate saves, resume links, and final submissions with one draft.

Source implementation: [form-rescue.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/form-rescue.ts)

## Purpose and Scope

Utils Form Rescue supports a two-sided contract:

- The browser-side rescue hook can save progress using the same allowlist and limits that the host uses.
- The host can parse an untrusted draft-save body and re-apply every validation rule before persistence.
- Public forms can register themselves beside their implementation instead of modifying a central host list.
- Resume responses contain only allowlisted form values.
- Analytics receive event names and non-sensitive metadata, never form values.

This module is a policy and data-shaping layer. It does not implement the browser hook, the draft endpoint, persistence, email delivery, or the resume page itself.

## Library Boundary

The implementation comes from the `openframe-oss-lib` repository, in the `openframe-frontend-core` artifact. The frontend application consumes the pinned package snapshot recorded for this repository:

```text
@flamingo-stack/openframe-frontend-core@0.0.977
```

The same source file is designed for browser and server consumers. The browser hook and host draft endpoint should import the shared utilities rather than reimplementing filtering or completion logic.

## Architecture Overview

```mermaid
flowchart LR
    Form["Public form"] --> Hook["Browser rescue hook"]
    Hook --> Shared["Utils Form Rescue rules"]
    Shared --> Save["Draft save request"]
    Save --> Endpoint["Host draft endpoint"]
    Endpoint --> Parser["parseFormDraftSaveRequest"]
    Parser --> Store["Draft persistence"]
    Store --> Resume["Resume response"]
    Shared --> Analytics["PostHog event adapter"]
    Parser --> Alerts["Rescue lifecycle handling"]
```

The shared rules sit between form state and all external boundaries. The browser may prepare a payload, but the host remains authoritative because it validates the form identifier, attempt identifier, field names, values, source path, UTM data, and resume token again.

## Form Registration

A rescuable form is represented by `FormRescueDefinition`:

| Property | Meaning |
| --- | --- |
| `id` | Stable wire identifier stored on drafts and sent in save requests. |
| `label` | Human-readable name shown to the team. |

`defineRescueForm` registers a definition in a module-level map. Registration is idempotent when the same identifier and label are encountered again, which protects against duplicate module evaluation. Reusing an identifier with a different label throws an error so two forms cannot share an ambiguous draft vocabulary.

Form identifiers must match the lower snake case pattern `[a-z][a-z0-9_]{1,47}`. Registered definitions are frozen before being returned.

The library registers these built-in definitions through `RESCUE_FORMS`:

| Identifier | Label |
| --- | --- |
| `contact` | Contact form |
| `case_study_pitch` | Case study pitch |
| `data_room_request` | Data room request |
| `trust_center_request` | Trust Center document request |
| `meeting_booking` | Meeting booking |
| `waitlist` | Waitlist |

Hosts can register additional forms with `defineRescueForm` beside the form that owns the definition. `getRescueForm` resolves one identifier and returns `null` for unknown or non-string input. `listRescueForms` returns all registered definitions for host-side listing or inspection.

## Data Classification

Utils Form Rescue deliberately distinguishes between values and presence metadata.

### Values That May Be Retained

`FORM_RESCUE_VALUE_FIELDS` permits values for:

- `email`
- `name`
- `firstName`
- `lastName`
- `company`
- `jobtitle`
- `companySize`
- `linkedin_url`

Only string values are retained. They are trimmed and capped at 200 characters by `FORM_RESCUE_MAX_VALUE_CHARS`. Empty strings are removed.

Free-text messages and phone numbers are not retained as values. They can still appear in `fields_filled` when present, allowing the team to understand progress without storing their contents.

### Fields That Are Always Excluded

`isExcludedRescueField` rejects names that look like credentials or payment data, including names containing or ending in patterns for passwords, cards, CVV or CVC values, social security numbers, bank or routing data, tokens, secrets, OTPs, and PINs.

This exclusion takes precedence over the allowlist. A field is never retained merely because it is named in an allowlisted collection.

### Presence Metadata

`filledRescueFields` returns field names whose values are meaningfully filled. The `isFilled` helper treats the following as filled:

- Non-empty strings after trimming.
- `true` booleans.
- Non-empty arrays.
- Objects containing at least one filled value.
- Other non-null primitive values.

Excluded fields are omitted, and the result is limited to 40 names by `FORM_RESCUE_MAX_FIELDS`.

## Sanitization Pipeline

```mermaid
flowchart TD
    Input["Untrusted draft body"] --> Identity["Validate form and attempt IDs"]
    Identity --> Values["Allowlist and sanitize values"]
    Identity --> Fields["Sanitize filled field names"]
    Identity --> Context["Bound path, UTM, and resume data"]
    Values --> Progress["Build normalized progress"]
    Fields --> Progress
    Context --> Progress
    Progress --> Accepted["FormDraftSaveRequest"]
    Values --> Dropped["Value keys reported as dropped"]
```

`parseFormDraftSaveRequest` is the server-side entry point. It returns `null` when either the form is unknown or `attempt_id` is not a UUID. Otherwise it produces a normalized `FormDraftSaveRequest` and a `dropped` list containing input value keys that were not present in the sanitized output.

The parser applies these rules:

1. Resolve `body.form_id` with `getRescueForm`.
2. Require a UUID-shaped `body.attempt_id` using `isFormAttemptId`.
3. Filter `body.values` through `sanitizeRescueValues`.
4. Keep only valid, non-excluded field names in `fields_filled`.
5. Sanitize `last_field` using the same bounded field-name rule.
6. Clamp `completion_pct` to the range 0 through 100.
7. Accept `source_path` only when it begins with one slash and not two; cap it at 500 characters.
8. Keep only the five supported UTM keys and cap each value at 200 characters.
9. Keep `resume_token` only when it passes `isResumeToken`.

The parser's `dropped` result contains names only. It is suitable for diagnostic logging without exposing rejected values.

## Draft Lifecycle

`FORM_DRAFT_STATUSES` defines the lifecycle states:

| Status | Meaning |
| --- | --- |
| `started` | The form has been opened or an initial interaction has occurred. |
| `rescuable` | Enough progress exists for follow-up to be useful. |
| `rescued` | A follow-up or rescue action has occurred; submission remains possible. |
| `submitted` | The form was completed and the draft is final. |

`submitted` is terminal. `rescued` is not terminal because a visitor can still return and submit the form.

A due draft can be settled without alerting the team for one of the reasons in `FORM_RESCUE_SKIP_REASONS`:

- `finished_elsewhere`: the visitor completed the form through another path.
- `already_rescued`: the draft was already handled.
- `internal_email`: the address belongs to an internal user or test flow.

## Identity, Resume, and Submission Correlation

Three identifiers coordinate the draft lifecycle:

- `attempt_id` is the idempotency key for one browser attempt. Repeated saves update the same draft.
- `resume_token` identifies the draft referenced by a resume link. `isResumeToken` accepts a base64url-shaped token between 16 and 128 characters.
- `form_id` selects a registered `FormRescueDefinition` and prevents unknown forms from writing drafts.

The submit body can carry `form_attempt_id` and `form_resume_token`, defined by `FORM_RESCUE_SUBMIT_KEYS`. Hosts forwarding submissions upstream should strip or handle those keys according to that shared array. A resume link uses the `resume` query parameter, represented by `FORM_RESCUE_RESUME_PARAM`.

`FormDraftResumeResponse` contains only `form_id` and the sanitized `values` map. Internal progress data, field names, analytics metadata, and rejected values are not part of a resume response.

## Completion Calculation

`rescueCompletionPct` calculates a bounded integer percentage:

```text
round((filledCount / totalCount) * 100)
```

The result is 0 when `totalCount` is zero or negative, and is clamped to the inclusive range 0 through 100. This protects both UI progress indicators and server records from invalid percentages.

`FormDraftProgress` packages the progress snapshot:

| Property | Description |
| --- | --- |
| `values` | Sanitized allowlisted string values. |
| `fields_filled` | Bounded names of fields with content. |
| `last_field` | The most recently filled safe field name, or `null`. |
| `completion_pct` | Bounded completion percentage. |

## Save Timing and Payload Limits

The constants define operational bounds used by the browser rescue hook and expected by the host:

| Constant | Value | Role |
| --- | ---: | --- |
| `FORM_RESCUE_MAX_VALUE_CHARS` | 200 | Maximum retained value or UTM value length. |
| `FORM_RESCUE_DEBOUNCE_MS` | 1,500 ms | Delay after typing before a progress save. |
| `FORM_RESCUE_MAX_FIELDS` | 40 | Maximum number of reported filled fields. |
| Source path limit | 500 | Maximum retained `source_path` length. |

The debounce interval reduces request volume while a visitor is typing. The field and value caps bound the draft payload and reduce accidental data collection.

## Analytics Contract

`FORM_RESCUE_EVENTS` names the lifecycle events exposed to PostHog:

- `form_started`
- `form_progress`
- `form_lead_captured`
- `form_abandoned`
- `form_submitted`
- `form_rescued`
- `form_resumed`

`captureFormRescueEvent` is intentionally defensive. It does nothing during server execution, does nothing when `window.posthog.capture` is unavailable, and catches analytics errors so telemetry cannot break form interaction.

Analytics properties are restricted to `AnalyticsValue` types, but callers are responsible for following the module contract: event properties should contain identifiers, field names, statuses, and percentages, never retained form values. Draft values go to the host only and never to analytics.

## End-to-End Process Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Form
    participant Hook
    participant Host
    participant DraftStore
    participant Analytics
    Visitor->>Form: Enter fields
    Form->>Hook: Report changed values
    Hook->>Hook: Filter values and compute progress
    Hook->>Host: Debounced draft save
    Hook->>Analytics: Capture event metadata
    Host->>Host: Parse and validate request again
    Host->>DraftStore: Upsert by form and attempt identity
    Visitor->>Form: Leave before submit
    Host->>DraftStore: Mark draft rescuable or skipped
    Visitor->>Host: Open resume link
    Host->>DraftStore: Resolve resume token
    DraftStore-->>Host: Sanitized values only
    Host-->>Form: FormDraftResumeResponse
    Visitor->>Form: Submit completed form
    Form->>Host: Submit with rescue correlation keys
    Host->>DraftStore: Mark matching draft submitted
```

The browser-side filtering is an optimization and privacy boundary, not the final trust boundary. The host must always call `parseFormDraftSaveRequest` before persisting a request.

## Public API Reference

### Registry and Definitions

- `FormRescueDefinition`: stable form identifier and display label.
- `defineRescueForm`: validate, freeze, and register a form definition.
- `getRescueForm`: resolve a registered definition or return `null`.
- `listRescueForms`: enumerate registered definitions.
- `RESCUE_FORMS`: built-in library form definitions.

### Field and Identity Validation

- `isExcludedRescueField`: identify credential, payment, and secret-like field names.
- `isRescueEmail`: validate a bounded email value using the host-compatible pattern.
- `isFormAttemptId`: validate a UUID-shaped attempt identifier.
- `isResumeToken`: validate the bounded base64url resume-token shape.
- `sanitizeRescueFieldName`: validate printable, bounded field names.

### Progress and Sanitization

- `sanitizeRescueValues`: retain only approved, trimmed, capped string values.
- `filledRescueFields`: derive safe field-presence metadata.
- `rescueCompletionPct`: calculate a bounded completion percentage.
- `parseFormDraftSaveRequest`: normalize and validate an untrusted save body.

### Contracts and Events

- `FormDraftProgress`: progress snapshot shared by save requests.
- `FormDraftSaveRequest`: normalized draft-save payload.
- `FormDraftResumeResponse`: safe values returned for resume.
- `FORM_RESCUE_EVENTS`: PostHog event names.
- `FORM_RESCUE_SKIP_REASONS`: non-alerting settlement reasons.
- `FORM_RESCUE_VALUE_FIELDS`: retained-value allowlist.
- `FORM_RESCUE_SUBMIT_KEYS`: rescue correlation keys carried by submission bodies.
- `captureFormRescueEvent`: non-throwing PostHog adapter.

## Integration Guidance

When adding a new rescuable form:

1. Define its stable lower snake case identifier beside the form implementation.
2. Register it once with `defineRescueForm`.
3. Use the returned definition or identifier in browser saves.
4. Use the shared `sanitizeRescueValues`, `filledRescueFields`, and `rescueCompletionPct` behavior in the browser path.
5. Parse every incoming save with `parseFormDraftSaveRequest` before storage.
6. Use `attempt_id` as the idempotent save key.
7. Return only allowlisted values from the resume endpoint.
8. Keep PostHog properties free of form values.
9. Preserve `FORM_RESCUE_SUBMIT_KEYS` when correlating final submissions with drafts.

## Security and Privacy Invariants

The following invariants are central to the module and should not be bypassed:

- Unknown form identifiers cannot create drafts.
- Invalid attempt identifiers cannot create drafts.
- Credential and payment-like fields are excluded even if a caller supplies them.
- Arbitrary field values are not retained; only the explicit allowlist is persisted.
- Non-allowlisted content is represented, at most, as a filled field name.
- Source paths are same-site paths, not absolute or scheme-relative URLs.
- Resume tokens and correlation identifiers are shape-checked.
- Analytics failures cannot interrupt a form.
- Analytics events do not carry draft values.
- Host-side validation must be repeated even when the browser already sanitized the payload.

## Testing and Troubleshooting Focus

Tests and reviews for integrations should cover:

- Duplicate registration with the same definition returns the existing frozen object.
- Conflicting registration for one identifier throws.
- Invalid identifiers, unknown forms, and malformed UUIDs are rejected.
- Values are trimmed, capped, and limited to `FORM_RESCUE_VALUE_FIELDS`.
- Secret-like names are excluded from both values and filled-field metadata.
- Empty strings, false booleans, empty arrays, and empty objects are not reported as filled.
- Completion percentages clamp correctly at both boundaries.
- Absolute and scheme-relative source URLs are removed.
- Unsupported UTM keys and malformed resume tokens are omitted.
- Analytics is a no-op without a browser or PostHog and never throws into form code.

When diagnosing a missing draft, inspect the normalized request and its `dropped` field rather than logging raw values. A `null` parser result indicates an unknown form or invalid attempt identifier; a successful result with omitted fields generally indicates allowlist, exclusion, shape, or size filtering.
