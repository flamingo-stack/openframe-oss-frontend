# Humanity Signals

The Humanity Signals module provides shared, framework-independent bot-detection primitives for public forms. It extracts two signals from a submitted form body—a hidden honeypot value and client-measured elapsed time—and evaluates them through one canonical decision function.

The module lives in the OpenFrame frontend core library and is consumed by this repository's web application. It is intentionally React-free so the same implementation can run in browser-facing form helpers and in server-side route guards without crossing a client-reference boundary.

[View the Humanity Signals source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/humanity-signals.ts)

## Purpose And Scope

Humanity Signals addresses low-cost automated form submissions while keeping the client and server in agreement about the decision rules. The module is responsible for:

- Defining the wire-field names used by public forms.
- Reading malformed, missing, or untrusted form-body values safely.
- Detecting a filled hidden honeypot field.
- Recognizing the specific autofill pattern in which the honeypot copies a visible form value.
- Rejecting submissions that arrive faster than the configured minimum fill time.
- Returning log-safe diagnostics with every verdict.
- Providing the complete signal-key list so forwarding handlers can remove bot-protection fields before sending data to upstream systems.

It does not provide rate limiting, IP reputation, schema validation, first-party BotID checks, or form rendering. Those controls remain complementary enforcement layers around this module.

## Architectural Role

Humanity Signals is a small shared policy module at the boundary between public form clients and request handlers. A client-side signal producer adds the two wire fields to a normal POST body. A server-side gate imports the same evaluator and decides whether the request may continue.

```mermaid
flowchart LR
    FormClient["Public Form Client"] -->|"Adds Signal Fields"| PostBody["POST Body"]
    PostBody --> SignalReader["extractHumanitySignals"]
    SignalReader --> Decision["evaluateHumanitySignals"]
    Decision -->|"Allow"| RouteHandler["Route Handler"]
    Decision -->|"Block"| BotResponse["Bot Response"]
    Decision -->|"Diagnostics"| Observability["Hub Logging"]
    RouteHandler -->|"Strip Signal Keys"| Upstream["CRM Or Booking Provider"]
```

The single decision function is the source of truth. Callers should consume its `ok`, `reason`, and diagnostic fields rather than independently recomputing honeypot or timing predicates.

## Signal Model

The module defines two body fields:

| Field | Constant | Meaning | Default Behavior |
| --- | --- | --- | --- |
| Honeypot | `HONEYPOT_FIELD` | Hidden decoy input that a real user should not fill | A non-empty value blocks unless it matches another body field as an autofill copy |
| Elapsed Time | `ELAPSED_MS_FIELD` | Milliseconds from form mount to submit | A present value below `minFillMs` blocks |

The current honeypot wire name is `form_extra_note`. It deliberately avoids common browser and password-manager autofill tokens such as `name`, `email`, `phone`, `url`, and `confirm`.

The current default minimum fill time is `700` milliseconds, exposed as `DEFAULT_MIN_FILL_MS`. The evaluator accepts `minFillMs` explicitly, allowing a caller to choose the policy appropriate for its route while keeping the comparison logic centralized.

## Public Components

### Humanity Signals

`HumanitySignals` is the wire-object type produced by the client-side signal hook. It is a string-or-number record because the honeypot is textual while elapsed time is numeric.

The module does not construct this object itself. It defines the contract expected when signal values are spread into a form payload.

### Humanity Verdict Diagnostics

`HumanityVerdictDiagnostics` contains information that is safe to log:

- `honeypotLength` reports the number of characters in the decoy value, never the value itself.
- `timingAffirmed` is `true` only when a finite elapsed-time value is present and meets the configured floor. Missing timing does not affirm human timing.

Diagnostics are included on both allowed and blocked results so the route gate can record the module's computed facts without duplicating predicates.

### Humanity Verdict

`HumanityVerdict` combines diagnostics with a discriminated allow or block result.

Allowed results have `ok: true`. When a filled honeypot is forgiven because it matches another field, the result also includes:

- `note: 'honeypot_autofill'`
- `sourceField`, identifying the matching field path

Blocked results have `ok: false` and one of these reasons:

- `honeypot`: the decoy is non-empty and no copied-value source was found.
- `too_fast`: the finite elapsed time is below the configured minimum.

### Humanity Signal Keys

`HUMANITY_SIGNAL_KEYS` is the canonical list containing both wire fields. `isHumanitySignalKey` checks whether a body key belongs to that list.

Forwarding code should use this list or predicate to strip signal fields before sending a payload to HubSpot, a booking provider, a CRM, or another upstream service. This prevents the honeypot value and timing metadata from becoming business-record data and ensures future field renames propagate consistently.

## Extraction And Normalization Flow

`extractHumanitySignals` is deliberately tolerant and never throws. It converts an unknown body into two normalized values:

- `honeypot`: a string, with `null` and `undefined` treated as an empty value.
- `elapsedMs`: a finite number or `null`.

A normal client sends the honeypot as a string. Present non-string honeypot values are serialized as non-empty values where possible, rather than being silently collapsed to an empty string. This keeps malformed attempts from bypassing the empty-decoy check. Missing or null values remain the legitimate empty case.

Elapsed time is accepted only when its raw value is a finite JavaScript number. Strings, `NaN`, positive infinity, negative infinity, and other malformed values become `null`. A missing or invalid timing signal does not itself block a request, but it also does not set `timingAffirmed` to `true`.

```mermaid
flowchart TD
    Body["Unknown Request Body"] --> Extract["extractHumanitySignals"]
    Extract --> Honeypot["Normalize Honeypot To String"]
    Extract --> Elapsed["Accept Finite Numeric Elapsed Time"]
    Honeypot --> Decision["evaluateHumanitySignals"]
    Elapsed --> Decision
    Decision --> CopyCheck["Check Autofill Copy Source"]
    CopyCheck --> TimingCheck["Apply Minimum Fill Time"]
    TimingCheck --> Verdict["Humanity Verdict With Diagnostics"]
```

## Honeypot Evaluation

A trimmed, non-empty honeypot is treated as suspicious because a real user should never interact with the hidden decoy. Before blocking, the evaluator calls `findHoneypotCopySource`.

A filled decoy is forgiven only when its content matches another value in the same request body. This models browser or password-manager autofill reaching the decoy while filling a visible field. The allowed verdict records the match as `honeypot_autofill` and identifies the source path for monitoring.

The copied-value search has these boundaries:

- It skips both humanity-signal fields.
- It scans top-level string fields.
- It scans arrays of strings and reports paths with `[]`.
- It scans one nested object level, including paths such as `formFields.phone`.
- It ignores empty and non-string candidate values.
- It uses Unicode NFKC normalization, trimming, and case folding for ordinary equality.
- It also supports phone-sized digit matching when one digit sequence ends with the other, which accommodates national and country-code formats.
- It rejects ordinary copy matches shorter than two normalized characters.
- It requires at least seven digits before applying phone matching.

The function returns the first matching field path or `null`. It does not return or log the copied value.

## Timing Evaluation

Timing is evaluated after honeypot handling. If the elapsed-time field is present and below `minFillMs`, the submission is blocked with `reason: 'too_fast'`.

This check still applies to a submission whose honeypot was forgiven as autofill. Autofill forgiveness addresses a known false-positive pattern; it does not override an independently suspiciously fast submission.

A missing or malformed elapsed-time value does not block by itself. In that case, `timingAffirmed` remains `false`, allowing the surrounding route gate to combine this result with other controls if required.

## Decision Algorithm

`evaluateHumanitySignals(body, { minFillMs })` follows this order:

1. Extract and normalize the honeypot and elapsed-time values.
2. Build log-safe diagnostics.
3. Determine whether the honeypot is non-empty after trimming.
4. If filled, search the body for an autofill copy source.
5. Block with `honeypot` when no source is found.
6. Block with `too_fast` when a finite elapsed time is below `minFillMs`.
7. Allow with `honeypot_autofill` metadata when the decoy was copied from another field.
8. Otherwise allow with the computed diagnostics.

```mermaid
flowchart TD
    Start["Receive Body And Minimum Fill Time"] --> Read["Extract Signals"]
    Read --> Filled{{"Honeypot Filled?"}}
    Filled -->|"No"| Fast{{"Elapsed Time Below Floor?"}}
    Filled -->|"Yes"| Source["Find Matching Body Field"]
    Source --> Copied{{"Copy Source Found?"}}
    Copied -->|"No"| BlockHoney["Block: Honeypot"]
    Copied -->|"Yes"| Fast
    Fast -->|"Yes"| BlockFast["Block: Too Fast"]
    Fast -->|"No"| Allow["Allow With Diagnostics"]
```

## Integration Contract

### Client Form Integration

A public form integration should measure elapsed time from form mount until submission and include both values in its POST body. The hidden honeypot renderer is responsible for making the decoy unobtrusive to users and less attractive to autofill systems. This module only evaluates the resulting body; it does not render inputs or manage timers.

### Server Route Integration

A route-level human-verification gate should:

1. Pass the untrusted request body and route-specific minimum to `evaluateHumanitySignals`.
2. Stop processing when `ok` is `false`.
3. Record `reason`, `honeypotLength`, and `timingAffirmed` without logging the honeypot value.
4. Warn-log forgiven autofill verdicts, including `sourceField`, for false-positive monitoring.
5. Continue with the normal route schema validation and business operation when allowed.
6. Remove all keys in `HUMANITY_SIGNAL_KEYS` before forwarding the remaining payload upstream.

```typescript
const verdict = evaluateHumanitySignals(requestBody, {
  minFillMs: DEFAULT_MIN_FILL_MS,
});

if (!verdict.ok) {
  return respondAsBot(verdict.reason);
}

const cleanPayload = Object.fromEntries(
  Object.entries(requestBody).filter(([key]) => !isHumanitySignalKey(key)),
);

return continueWithValidatedPayload(cleanPayload, verdict);
```

The example describes the integration shape; concrete response handling, schema validation, logging, and upstream calls belong to the consuming route.

## False-Positive Protection

The module documents a production false-positive involving a honeypot name that contained autofill-like words. The current design retains three defenses:

1. The decoy field name avoids common autofill heuristic tokens.
2. The form renderer uses read-only-until-focus and password-manager ignore attributes so ordinary autofill is less likely to target the decoy.
3. The evaluator recognizes a decoy value copied from another field and marks it as autofill rather than blocking it.

The third layer is intentional. Removing it would reintroduce legitimate browser autofill failures. Its accepted tradeoff is that a bot filling every field with the same value may pass the honeypot check. That class of bot is still expected to be handled by timing, per-IP rate limits, route validation, and first-party BotID controls. Forgiven results should remain observable through warning logs.

## Security And Privacy Considerations

- Treat the request body as untrusted input.
- Do not log the honeypot content. Use `honeypotLength` instead.
- Do not forward humanity-signal fields to business systems.
- Do not treat `timingAffirmed: false` as proof of automation; missing timing is tolerated by this module.
- Do not treat an allowed verdict as a complete security decision. Apply the route's other abuse controls.
- Keep client and server on the same library implementation to prevent policy drift.
- Preserve the copy-match normalization rules when changing field formats, especially phone serialization.

## Operational Diagnostics

The verdict is designed to give route gates enough information for monitoring without exposing sensitive form values. Useful aggregate signals include:

| Diagnostic | Operational Question |
| --- | --- |
| `ok` | How many submissions passed the shared humanity policy? |
| `reason` | Are blocked submissions primarily honeypot or timing failures? |
| `honeypotLength` | Are decoys unexpectedly being populated, without retaining their contents? |
| `timingAffirmed` | Did the client provide timing that positively met the threshold? |
| `note` | How often does browser or password-manager autofill trigger the forgiveness path? |
| `sourceField` | Which field path is most often copied into the decoy? |

The `sourceField` value is a field path, not a field value. It should still be handled as diagnostic data and kept within the route's normal logging policy.

## Testing Guidance

Tests for this module should cover the decision boundaries and the tolerant input contract, including:

- Empty, missing, `null`, and `undefined` honeypot values.
- String, object, array, and other non-string honeypot values.
- Finite elapsed times exactly below, equal to, and above `minFillMs`.
- Missing, string, `NaN`, and infinite elapsed-time values.
- A filled decoy with no matching source.
- Exact, normalized, case-insensitive, and whitespace-insensitive copy matches.
- Phone matches where one representation includes a country-code prefix.
- Values shorter than the copy-match minimum.
- Top-level arrays and one-level nested object fields.
- Exclusion of both humanity-signal keys from copy-source scanning.
- Autofill-forgiven submissions that are still rejected for being too fast.
- Safe diagnostics that never contain the honeypot value.
- CSV parsing behavior in `splitCsvEnv` for undefined, empty, whitespace-only, and comma-separated environment values.

## Environment Utility

`splitCsvEnv` is a small configuration helper exported from the same module. It converts an optional comma-separated environment string into trimmed, non-empty entries:

- `undefined` produces an empty array.
- Empty entries are removed.
- Surrounding whitespace is removed from each retained entry.
- Ordering is preserved.

It does not deduplicate values or interpret the entries, so callers remain responsible for any domain-specific validation.

## Dependencies And Ownership

Humanity Signals is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and runs as part of this repository's web application. The module is a pure TypeScript utility with no React dependency and no runtime dependency on a transport, database, or framework.

The source of truth for implementation details is the library source file linked above. This repository's consumers should avoid reimplementing the policy locally; import the shared evaluator and wire-field helpers instead.

## Change Guidelines

When changing Humanity Signals:

- Treat `evaluateHumanitySignals` as the compatibility boundary between clients and route gates.
- Update `HUMANITY_SIGNAL_KEYS` whenever a wire field is added or renamed.
- Preserve log safety by returning metadata rather than raw decoy values.
- Revisit autofill behavior with realistic browser and password-manager scenarios before changing the honeypot name or forgiveness logic.
- Keep the module React-free so server-side imports remain safe.
- Update tests for both allow and block paths, especially the ordering between autofill forgiveness and timing rejection.
- Consider downstream payload stripping whenever a signal field changes.
