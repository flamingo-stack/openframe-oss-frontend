# Utils Humanity Signals

The Utils Humanity Signals module provides the shared, framework-independent bot-protection primitives used by public forms and server-side human-verification gates. It extracts a hidden honeypot and client-measured elapsed time from a request body, evaluates both signals through one decision function, and returns log-safe diagnostics for callers.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [humanity-signals source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/humanity-signals.ts). In this application, it is consumed by the frontend core integration rather than implemented locally.

## Purpose and Scope

Utils Humanity Signals is intentionally pure and React-free. This allows the same implementation to run in browser-facing form helpers and in server-side route gates without introducing a client-reference boundary.

The module establishes a single contract for:

- Identifying the humanity-signal fields carried in a form POST body.
- Tolerantly reading malformed, missing, or non-string request values.
- Detecting hidden-field submissions that do not resemble browser autofill.
- Recognizing autofill false positives when the honeypot mirrors another submitted field.
- Rejecting submissions that arrive faster than the configured minimum.
- Returning diagnostics that can be logged without exposing the honeypot value.
- Parsing comma-separated configuration values for consumers that need them.

It does not provide IP rate limiting, route-schema validation, or first-party bot detection. Those controls remain complementary enforcement layers around this module.

## Architecture Overview

The module sits between public form clients and the server-side verification boundary. Client code produces the wire fields, while the server-side gate calls the shared evaluator instead of duplicating its predicates.

```mermaid
flowchart LR
    FormClient["Public Form Client"] -->|"honeypot and elapsed time"| RequestBody["POST Request Body"]
    RequestBody --> Extractor["extractHumanitySignals"]
    Extractor --> Evaluator["evaluateHumanitySignals"]
    Evaluator --> CopyMatcher["findHoneypotCopySource"]
    Evaluator --> Verdict["HumanityVerdict"]
    Verdict --> RouteGate["Server Route Human Gate"]
    Verdict --> Diagnostics["Safe Monitoring Diagnostics"]
    RouteGate --> Decision["Allow or Block"]
```

### Runtime Ownership

The module is defined in the OpenFrame frontend core library and is consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The source file is a library-owned implementation, so changes to signal names or evaluation rules must be coordinated with every client and server consumer.

## Wire Contract

The module defines two request-body fields:

| Field | Meaning | Default or constraint |
| --- | --- | --- |
| `form_extra_note` | Hidden honeypot value | Empty for a normal user submission |
| `form_elapsed_ms` | Milliseconds from form mount to submit | A present value below the configured floor is rejected |

The exported `HUMANITY_SIGNAL_KEYS` tuple contains both names. Upstream forwarding handlers should remove fields by iterating this shared tuple instead of maintaining a second list of string literals. This prevents the honeypot or timing metadata from leaking into CRM, booking, or other upstream records when a field is renamed.

The module also exports `isHumanitySignalKey`, which identifies whether a top-level body key belongs to the wire contract, and the `HumanitySignals` type used for the keyed object produced by a client signal hook.

## Core Components

### `HumanityVerdictDiagnostics`

`HumanityVerdictDiagnostics` contains the values that every evaluation returns:

- `honeypotLength`: The length of the extracted honeypot value. The value itself is never included, making the diagnostic safe to log.
- `timingAffirmed`: `true` only when timing is present and meets or exceeds the configured minimum. Missing timing does not affirm humanity.

Consumers should use these computed fields rather than re-deriving predicates for logging or downstream policy decisions.

### `HumanityVerdict`

`HumanityVerdict` combines the diagnostics with a discriminated allow or block result.

An allowed verdict has `ok: true`. It may additionally contain:

- `note: 'honeypot_autofill'`, indicating that a filled honeypot was forgiven because it matched another submitted field.
- `sourceField`, identifying the matching field path, such as `email`, `formFields.phone`, or `tags[]`.

A blocked verdict has `ok: false` and one of these reasons:

- `honeypot`: The honeypot was non-empty and did not match another field.
- `too_fast`: Present timing was below the configured minimum.

A copied honeypot is still subject to the timing check. Autofill forgiveness is therefore not an unconditional allow.

### `extractHumanitySignals(body)`

`extractHumanitySignals` is a tolerant reader with the signature:

```typescript
extractHumanitySignals(body: unknown): {
  honeypot: string;
  elapsedMs: number | null;
}
```

Its behavior is deliberately defensive:

- `null` and `undefined` honeypot values become an empty string.
- String honeypot values are preserved.
- Other present honeypot values are serialized so arrays and objects remain non-empty and can still trigger the honeypot rule.
- Timing is accepted only when it is a finite number.
- Missing, non-numeric, infinite, or otherwise invalid timing becomes `null`.

This function does not throw for an unknown body shape. It is intended to be safe at an untrusted request boundary.

### `findHoneypotCopySource(body, honeypot)`

`findHoneypotCopySource` returns the body-field path from which the honeypot appears to have been copied, or `null` when no match exists.

The scan covers:

- Top-level string values.
- Top-level arrays of strings, reported with an `[]` suffix.
- One nested object level, including paths such as `formFields.phone` and `formFields.tags[]`.
- Other humanity-signal fields are excluded from matching.

Comparison uses normalized equality: Unicode NFKC normalization, trimming, and lowercasing. Phone-like values also match when their digit strings are at least seven digits and one ends with the other. This supports national and E.164 representations of the same phone number.

Short normalized values below two characters are not considered a copy match unless they qualify as a phone-sized digit value. This reduces accidental forgiveness from coincidental one-character values.

### `evaluateHumanitySignals(body, opts)`

`evaluateHumanitySignals` is the single source of truth for the allow or block decision:

```typescript
evaluateHumanitySignals(
  body: unknown,
  opts: { minFillMs: number },
): HumanityVerdict
```

Evaluation order is:

1. Extract the honeypot and timing values.
2. Compute log-safe diagnostics.
3. If the honeypot is filled, search for an autofill copy source.
4. Block with `reason: 'honeypot'` when the filled honeypot has no copy source.
5. Block with `reason: 'too_fast'` when present timing is below `minFillMs`.
6. Allow the request, marking autofill forgiveness when a copy source was found.

The timing check intentionally does not block missing timing. A missing measurement is not positive evidence of humanity, but compatibility and server-side policy may still permit the request. Callers should rely on the returned `timingAffirmed` value when they need to distinguish affirmed timing from missing timing.

### `splitCsvEnv(s)`

`splitCsvEnv` parses optional comma-separated configuration:

```typescript
splitCsvEnv(s?: string): string[]
```

It splits on commas, trims each entry, removes empty values, and returns an empty array for `undefined`. It does not interpret quoting or escaping, so it is intended for simple environment-variable lists.

## Decision Flow

```mermaid
flowchart TD
    Start["Receive unknown request body"] --> Extract["Extract honeypot and finite timing"]
    Extract --> Filled{{"Honeypot filled?"}}
    Filled -->|"No"| Timing{{"Timing present and below minimum?"}}
    Filled -->|"Yes"| Copy["Search top-level and one nested level"]
    Copy --> Source{{"Copy source found?"}}
    Source -->|"No"| BlockHoneypot["Block: honeypot"]
    Source -->|"Yes"| Timing
    Timing -->|"Yes"| BlockFast["Block: too_fast"]
    Timing -->|"No"| Allow["Allow with diagnostics"]
    BlockHoneypot --> End["Return HumanityVerdict"]
    BlockFast --> End
    Allow --> End
```

## Autofill False-Positive Protection

The honeypot design includes three coordinated protections against browser and password-manager autofill:

1. The field name, `form_extra_note`, avoids common autofill heuristic tokens such as name, email, phone, URL, website, confirm, company, address, and code.
2. The client-side field should be rendered read-only until focus and marked with password-manager ignore attributes so ordinary autofill skips it.
3. The evaluator forgives a filled honeypot only when its value matches another submitted field according to the copy-match rules.

The third layer is important because some autofill systems can still populate hidden or decoy fields. Removing this forgiveness would recreate a known false-positive failure mode. Forgiven submissions should remain visible through the returned `note`, `sourceField`, and diagnostics so the server gate can warn-log them.

The accepted tradeoff is that a bot filling every field with one identical value may pass the honeypot test. Such a bot could already evade the honeypot by leaving the decoy empty, and should instead be handled by the timing rule, per-IP rate limits, route validation, and first-party bot detection.

## Data Flow and Field Hygiene

```mermaid
sequenceDiagram
    participant User as "User or Browser"
    participant Form as "Public Form"
    participant Gate as "Server Human Gate"
    participant Upstream as "Upstream Record API"
    User->>Form: Fill visible fields
    Form->>Form: Measure mount-to-submit time
    Form->>Gate: Submit visible fields plus humanity signals
    Gate->>Gate: Extract and evaluate signals
    alt Blocked submission
        Gate-->>Form: Reject request
    else Allowed submission
        Gate->>Gate: Remove HUMANITY_SIGNAL_KEYS
        Gate->>Upstream: Forward business fields only
        Upstream-->>Gate: Record result
    end
```

The signal fields are transport metadata, not business data. Any handler that forwards request bodies must strip them before persistence or external synchronization. The shared key tuple is the canonical mechanism for doing so.

## Configuration and Defaults

The source defines `DEFAULT_MIN_FILL_MS` as `700` milliseconds. The evaluator itself accepts `minFillMs` explicitly, which keeps policy selection at the call site while preserving a shared decision algorithm.

A caller should normally select the configured minimum once and pass it to `evaluateHumanitySignals`. It should not recreate the honeypot, timing, normalization, or autofill rules independently.

## Operational Guidance

### Logging

Log the returned diagnostics and structured verdict fields:

- `ok`
- `reason`, when blocked
- `note`, when autofill forgiveness occurred
- `sourceField`, when present
- `honeypotLength`
- `timingAffirmed`

Do not log the honeypot value itself. `honeypotLength` exists specifically to support safe observability.

### Handling Missing or Invalid Input

The reader is tolerant by design, but tolerance does not imply that every request is human. A missing timing value produces `timingAffirmed: false`, while malformed timing is treated as absent. Route-specific validation and other anti-abuse controls should determine whether such a request is acceptable.

A non-string honeypot value is treated as a non-empty serialized value when present. This prevents a caller from bypassing the empty-field check by submitting an array or object instead of the string a legitimate client produces.

### Maintaining the Module

When changing this system:

- Keep `HONEYPOT_FIELD`, `ELAPSED_MS_FIELD`, and `HUMANITY_SIGNAL_KEYS` synchronized.
- Preserve the autofill-safe field naming strategy.
- Preserve the read-only-until-focus client behavior in the consuming form implementation.
- Keep copy-match forgiveness and the timing check in the shared evaluator.
- Extend tests for both verdict behavior and log-safe diagnostics.
- Update forwarding handlers to use the shared signal-key tuple rather than copied field names.
- Treat the library source as the implementation authority for all consumers.

## Testing Considerations

Tests for this module should cover at least:

- Empty honeypot with sufficient timing: allowed and timing affirmed.
- Empty honeypot with missing timing: allowed but timing not affirmed.
- Filled honeypot with no matching field: blocked with `honeypot`.
- Filled honeypot copied from a top-level field: allowed with `honeypot_autofill`.
- Copied values with case, whitespace, or Unicode-format differences: allowed.
- National and E.164 phone representations: allowed when the digit suffixes match.
- A one-character coincidental match: not forgiven.
- A copied honeypot with too-fast timing: blocked with `too_fast`.
- Non-string honeypot values: treated as filled rather than silently emptied.
- Invalid, infinite, and missing timing values: extracted as `null`.
- Nested fields and string arrays: reported with stable field paths.
- CSV configuration values: trimmed, empty entries removed, and undefined converted to an empty list.

## Module Boundaries

Utils Humanity Signals is a focused utility module. It depends on no React components, network clients, storage adapters, or application state. Its surrounding system supplies the following responsibilities:

- Client form rendering and elapsed-time measurement.
- Server route integration and response handling.
- Request schema validation.
- Per-IP rate limiting.
- First-party bot detection.
- Business-field forwarding after signal removal.

Keeping these boundaries intact allows the evaluator to remain portable across public forms and server-side gates while ensuring that the security-sensitive decision logic has one implementation.
