# Hooks Use Humanity Signals

The Hooks Use Humanity Signals module provides the client-side primitive for OpenFrame's invisible bot-protection signals. It is implemented by the `useHumanitySignals` hook in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by public forms that need to attach a honeypot value and elapsed-time measurement to a submission.

The hook deliberately keeps these signals in the request body rather than deriving them from the request origin. This allows the same form behavior to work when an application is embedded behind a reverse proxy or served from a prefixed URL.

## Module Scope

The module contains one application-facing hook:

| Component | Responsibility |
| --- | --- |
| `useHumanitySignals` | Owns the honeypot input reference, records the start time, exposes render props, creates the wire-format signals, and resets the signal window after a successful submission. |

The hook is backed by the shared Humanity Signals utility family, which defines the signal field names, extraction rules, and server-side verdict evaluation. The hook itself does not decide whether a submission is human; it only collects the evidence.

## Architecture Overview

```mermaid
flowchart TD
    Form["Public form"] --> Hook["useHumanitySignals hook"]
    Hook --> Input["Honeypot input"]
    Hook --> Clock["Monotonic performance clock"]
    Hook --> Signals["Humanity signals object"]
    Signals --> Body["Form POST body"]
    Body --> Evaluator["evaluateHumanitySignals"]
    Evaluator --> Verdict["Humanity verdict"]
```

The application form renders the invisible honeypot field using the props returned by the hook. At submit time it merges the hook's signal object into the existing form payload. A receiving service can then use the shared evaluator to produce an allow or reject verdict and diagnostic metadata.

## Core Hook API

### `useHumanitySignals`

`useHumanitySignals` takes no arguments and returns an immutable object with three values:

| Return value | Shape or behavior |
| --- | --- |
| `honeypotInputProps` | An object containing the input `ref` and the shared honeypot field `name`. Spread these props onto the honeypot input. |
| `getSignals` | A stable callback that reads the current honeypot value and computes elapsed milliseconds since the current signal window began. |
| `resetSignals` | A stable callback that clears the honeypot input and starts a new elapsed-time window. |

The exact field names are supplied by `HONEYPOT_FIELD` and `ELAPSED_MS_FIELD` from the shared Humanity Signals utility. Consumers should use `honeypotInputProps` and `getSignals` rather than duplicating those names.

### Usage Pattern

```typescript
const { honeypotInputProps, getSignals, resetSignals } = useHumanitySignals();

// Render the field through the application's honeypot field component.
// <HoneypotField {...honeypotInputProps} />

const body = {
  ...formData,
  ...getSignals(),
};

await submitForm(body);
resetSignals();
```

The reset should occur only after the application considers the submission successful. Resetting earlier would shorten the evidence window for a retry and would erase the honeypot value before the request is assembled.

## Internal State And Lifecycle

The hook uses three pieces of client state:

1. A DOM ref points to the honeypot input and permits reading and clearing its value without putting that value into React state.
2. A lazy `useState` initializer samples `performance.now()` once when the hook is initialized.
3. A ref stores the active start timestamp so resetting the signal window does not re-render the entire form.

`performance.now()` is monotonic, so elapsed time is not affected by wall-clock changes. The hook also guards access to `performance` for server-rendering safety, even though the module is marked as client-only.

```mermaid
stateDiagram-v2
    [*] --> Started
    Started --> Collecting: "Form is mounted"
    Collecting --> Submitted: "getSignals is called"
    Submitted --> Collecting: "resetSignals after success"
    Collecting --> Submitted: "Retry or repeated submit"
```

### Why The Timestamp Uses Lazy State

The initial timestamp is created with a lazy state initializer and then copied into a ref. This avoids evaluating `performance.now()` during every render. A direct `useRef(performance.now())` expression would still evaluate its argument on every render, even though React would retain only the first ref value.

State alone is also inappropriate: resetting the timestamp after a successful submission would trigger a form-wide render even though the timestamp is not rendered. The ref provides mutable lifecycle state without that extra render.

## Data Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Form as "Form component"
    participant Hook as "useHumanitySignals"
    participant API as "Submission endpoint"
    participant Check as "Humanity evaluator"
    User->>Form: "Open form"
    Form->>Hook: "Initialize signal window"
    User->>Form: "Fill visible fields"
    Form->>Hook: "Render honeypot props"
    User->>Form: "Submit form"
    Form->>Hook: "Call getSignals()"
    Hook-->>Form: "Honeypot value and elapsed milliseconds"
    Form->>API: "POST form data plus signals"
    API->>Check: "Evaluate extracted signals"
    Check-->>API: "Allow or reject verdict"
    API-->>Form: "Submission result"
    Form->>Hook: "Call resetSignals after success"
```

The signal object is designed to be transport-neutral. It can be merged into JSON or another body representation alongside ordinary form data. No URL, host, or route is constructed by the hook.

## Signal Collection Semantics

### Honeypot Signal

The returned input props bind the DOM ref and assign the shared honeypot field name. A normal user should leave this decoy field empty. Automated clients that populate every discovered field may fill it, allowing the receiving service to identify suspicious submissions.

The hook reads the value at submission time with a safe empty-string fallback. It does not mirror the field in React state, which keeps the decoy field unobtrusive and avoids unnecessary renders.

### Elapsed-Time Signal

`getSignals` computes the difference between the current `performance.now()` value and the active start timestamp. The value is rounded to an integer number of milliseconds. If `performance` is unavailable, the hook returns `0`, preserving a serializable signal shape in non-browser environments.

The elapsed time measures the current form interaction window, not the lifetime of the browser tab. Calling `resetSignals` starts a fresh window for the next attempt.

## Evaluation Boundary

The shared utility layer evaluates the collected evidence. Its public types and functions include:

- `extractHumanitySignals`, which reads the honeypot and elapsed-time fields from an unknown body.
- `evaluateHumanitySignals`, which applies a configured minimum fill time and returns diagnostics.
- `HumanityVerdict`, which represents an allowed or rejected result.
- `HumanityVerdictDiagnostics`, which reports honeypot length and whether timing met the configured threshold.
- `splitCsvEnv`, which parses comma-separated configuration values used by the utility layer.

The evaluator treats a non-string honeypot value as suspicious rather than silently accepting it. A filled honeypot is rejected unless the utility recognizes it as a copied value produced by browser autofill. A valid elapsed time below the configured minimum produces a `too_fast` result. Otherwise, the verdict is successful.

```mermaid
flowchart LR
    Payload["Submitted body"] --> Extract["extractHumanitySignals"]
    Extract --> HP["Honeypot value"]
    Extract --> Time["Elapsed milliseconds"]
    HP --> Decision["evaluateHumanitySignals"]
    Time --> Decision
    Decision --> Allow["ok: true"]
    Decision --> RejectHp["reason: honeypot"]
    Decision --> RejectFast["reason: too_fast"]
```

A successful verdict may include a `honeypot_autofill` note and the source field that explains why a decoy value was forgiven. Rejection diagnostics include the observed honeypot length and whether the timing threshold was met.

## Integration Guidance

### Rendering

Render the honeypot input through the application's established hidden-field component and spread `honeypotInputProps` onto it. The hook supplies the ref and field name; presentation, accessibility treatment, and layout remain the responsibility of the consuming form.

Do not create a second honeypot field or manually assign a different field name. The shared constants and evaluator must remain aligned.

### Submission

Call `getSignals` as close as possible to request construction so the elapsed value represents the full interaction interval. Merge the returned object with the form data without overwriting it afterward.

```typescript
const signals = getSignals();
const requestBody = { ...formData, ...signals };

await fetch(submitUrl, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(requestBody),
});
```

The hook does not perform the network request, show errors, or interpret the verdict. Those concerns belong to the form and its submission service.

### Resetting

Call `resetSignals` after a successful submission when the same form remains mounted for another submission. The callback clears the current honeypot value and replaces the start timestamp with a fresh monotonic timestamp.

If a submission fails and the user can retry the same attempt, preserve the current signal window unless the product intentionally starts a new form attempt.

## Design Properties And Constraints

- **Single source of truth:** Public forms share one signal shape through the common hook and utility constants.
- **Origin independence:** Signals travel in the body, so reverse proxies and URL prefixes do not change collection behavior.
- **Render efficiency:** The honeypot value and start timestamp are stored in refs rather than render-driving state.
- **SSR safety:** Clock access is guarded, and the hook is explicitly client-only.
- **Stable callbacks:** `getSignals` and `resetSignals` have no dependencies, making them safe to pass to memoized children or submit handlers.
- **No security decision in the browser:** The client supplies evidence only; the receiving service must validate and interpret it.

## Testing Considerations

Tests for consumers should verify the integration contract rather than duplicate the evaluator's implementation:

1. The honeypot field receives the name and ref from `honeypotInputProps`.
2. A submission body includes both signal fields returned by `getSignals`.
3. `resetSignals` clears the decoy field and causes a later `getSignals` call to measure from a new start point.
4. Failed submissions do not reset the signal window unless that behavior is explicitly required by the form.
5. The form still constructs a serializable request when browser timing APIs are unavailable.

The shared implementation source is available in [`use-humanity-signals.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-humanity-signals.ts). The runtime artifact consumed by this repository is `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for the application.

## Operational Summary

Hooks Use Humanity Signals is intentionally small: it collects two pieces of client evidence and leaves policy enforcement to the shared utility and receiving service. When adding a new public form, reuse `useHumanitySignals`, render its honeypot props, merge `getSignals()` into the request body, and reset only after a successful submission. This preserves consistent bot-protection behavior across the frontend.