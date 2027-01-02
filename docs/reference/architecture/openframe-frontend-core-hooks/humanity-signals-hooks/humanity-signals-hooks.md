# Humanity Signals Hooks

The Humanity Signals Hooks module provides the client-side primitive used to attach invisible bot-protection signals to public form submissions. Its central hook, `useHumanitySignals`, owns the honeypot input reference, records when a form interaction window begins, and produces a small wire object that callers can merge into a POST body.

The implementation lives in the OpenFrame OSS Library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [`use-humanity-signals.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-humanity-signals.ts).

## Purpose and Scope

Humanity Signals Hooks centralizes two form-level signals:

- A honeypot field value, intended to identify automated clients that fill hidden or non-user-facing fields.
- An elapsed-time measurement, calculated from the form's mount or reset point until signal collection.

The hook does not submit forms, validate signals, or decide whether a request is human-originated. It supplies the field props and signal values so each form can apply its own submission and server-validation policy.

The implementation is deliberately client-only. It uses browser timing and an input element reference, while guarding access to `performance` so the hook remains safe during environments where that global is unavailable.

## Module Architecture

```mermaid
flowchart TD
    FormComponent["Public Form Component"] --> UseHumanitySignals["useHumanitySignals Hook"]
    UseHumanitySignals --> InputRef["Honeypot Input Ref"]
    UseHumanitySignals --> StartTime["Monotonic Start Timestamp"]
    UseHumanitySignals --> SignalConstants["Humanity Signals Utility Constants and Type"]
    FormComponent --> GetSignals["getSignals()"]
    GetSignals --> WireObject["Humanity Signals Wire Object"]
    WireObject --> PostBody["Merged POST Body"]
    FormComponent --> ResetSignals["resetSignals()"]
    ResetSignals --> InputRef
    ResetSignals --> StartTime
```

The hook is a thin boundary between presentation and transport:

1. The form renders a honeypot input using `honeypotInputProps`.
2. The input's DOM node is retained by the hook through a React ref.
3. On submission, `getSignals()` reads the current input value and computes elapsed time.
4. The form merges the returned object into its existing payload.
5. After a successful submission, `resetSignals()` clears the honeypot and starts a new timing window.

## Core Component

### `useHumanitySignals`

`useHumanitySignals` is a React client hook with no arguments. It returns a readonly object containing three values:

| Return value | Purpose |
| --- | --- |
| `honeypotInputProps` | Props for the honeypot input, including the React ref and the canonical field name. |
| `getSignals` | Stable callback that reads the honeypot and returns the current signal object. |
| `resetSignals` | Stable callback that clears the honeypot and restarts the elapsed-time window. |

The hook's public shape is inferred by TypeScript and preserved with `as const`. This keeps the returned property structure stable for consumers while allowing the signal payload to retain its declared `HumanitySignals` type.

## Internal State and References

### Honeypot Input Reference

The hook creates an `HTMLInputElement` ref initialized to `null`. The ref is exposed through `honeypotInputProps`, allowing the form's honeypot field to be connected without requiring the hook to render UI itself.

When `getSignals()` runs, it reads `ref.current?.value`. If the input has not mounted or is otherwise unavailable, the value falls back to an empty string. `resetSignals()` also tolerates an unavailable input and only clears the field when a node is present.

### Mount Timestamp

The hook samples `performance.now()` once in a lazy `useState` initializer. That value is then copied into `startedAtRef`, a mutable ref that can be updated without causing a form re-render.

This design has two important properties:

- `performance.now()` is monotonic, so elapsed-time calculations are not affected by wall-clock changes.
- Resetting the timing window does not update React state, avoiding a re-render of the containing form for a value that is not rendered directly.

If `performance` is unavailable, initialization falls back to `0`. Signal collection and reset use the same availability guard.

## Signal Collection

`getSignals()` is memoized with `useCallback` and has no dependencies. Each invocation creates a fresh `HumanitySignals` object with two computed entries:

| Signal | Value | Calculation |
| --- | --- | --- |
| Honeypot field | Current input value or `''` | Reads the DOM input through the internal ref. |
| Elapsed time | Rounded number of milliseconds | `performance.now() - startedAtRef.current`, rounded with `Math.round`. |

The property names are imported from the Humanity Signals utility rather than duplicated in the hook. This keeps the wire shape centralized and allows forms and validators to agree on canonical names.

```typescript
const { honeypotInputProps, getSignals, resetSignals } = useHumanitySignals();

const submitPayload = {
  ...formData,
  ...getSignals(),
};

await fetch(submitUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(submitPayload),
});

resetSignals();
```

The example illustrates the hook contract. The actual request URL, authentication, error handling, and form state remain responsibilities of the calling form.

## Reset Behavior

`resetSignals()` is intended for a successful submission boundary. It performs two independent operations:

1. It sets the honeypot input value to an empty string when the input is mounted.
2. It replaces `startedAtRef.current` with a fresh `performance.now()` value when timing is available.

The callback does not update React state and does not return a value. Calling it before a submission is complete would discard the current signal window, so consumers should invoke it only at the point where a new form interaction window should begin.

## Request Data Flow

```mermaid
sequenceDiagram
    participant Form as Form Component
    participant Hook as Humanity Signals Hook
    participant Input as Honeypot Input
    participant Server as Form Endpoint
    Form->>Hook: Initialize useHumanitySignals()
    Hook->>Hook: Record monotonic start time
    Form->>Input: Render with honeypotInputProps
    Form->>Hook: Call getSignals()
    Hook->>Input: Read current value through ref
    Hook->>Hook: Compute rounded elapsed milliseconds
    Hook-->>Form: Return HumanitySignals object
    Form->>Server: POST form data merged with signals
    Server-->>Form: Return submission result
    Form->>Hook: Call resetSignals() after success
    Hook->>Input: Clear honeypot value
    Hook->>Hook: Restart timing window
```

The signals travel in the request body rather than being derived from the request origin. This makes the hook suitable for forms served behind reverse proxies or prefixed URLs, where an origin-dependent mechanism could be unreliable.

## Component Interaction and Responsibilities

```mermaid
flowchart LR
    Render["Render Form"] --> Props["honeypotInputProps"]
    Props --> Honeypot["Honeypot Input"]
    Honeypot --> Ref["Input Ref"]
    Submit["Submit Event"] --> Collect["getSignals()"]
    Ref --> Collect
    Timer["startedAtRef"] --> Collect
    Collect --> Signals["Typed Signal Object"]
    FormData["Existing Form Data"] --> Merge["Payload Merge"]
    Signals --> Merge
    Merge --> Request["POST Request"]
    Success["Successful Submission"] --> Reset["resetSignals()"]
    Reset --> Honeypot
    Reset --> Timer
```

The hook intentionally does not own the form's visible fields, submit state, network client, response handling, or server policy. Those concerns remain in the form component or its application-specific data layer.

## Dependency Boundary

The hook imports three values from the sibling `humanity-signals` utility:

- `HONEYPOT_FIELD`, the canonical honeypot field name.
- `ELAPSED_MS_FIELD`, the canonical elapsed-time field name.
- `HumanitySignals`, the TypeScript payload type.

The module tree identifies that utility under `openframe-frontend-core-utils/humanity-signals`. Its implementation is not included in the supplied core component code, so this document treats its field names and type as the contract consumed by the hook rather than reproducing their definitions.

At runtime, the hook depends on React's `useCallback`, `useRef`, and `useState` primitives. It does not depend on a network transport, router, storage provider, or global event bus.

## Lifecycle and Invariants

### Initialization

- The input ref starts as `null`.
- The initial timestamp is sampled once during hook initialization.
- The mutable start-time ref is initialized from that timestamp.
- The returned callbacks are stable across renders because they have empty dependency arrays.

### During Form Use

- Re-rendering the form does not reset the timing window.
- `getSignals()` reads the latest DOM value at call time rather than capturing an earlier value.
- Elapsed time is measured from the current start-time ref, not from the most recent render.

### After Successful Submission

- The honeypot value is cleared.
- The timing reference is restarted.
- No state update is issued solely for the reset operation.

## Usage Guidance

### Render the Provided Input Props

Consumers should pass `honeypotInputProps` to the input element designated as the honeypot. The hook supplies the ref and canonical name; presentation-specific attributes, such as concealment and accessibility treatment, are owned by the consuming form or its field component.

### Merge Signals at Submission Time

Call `getSignals()` as close as practical to request construction. This captures the latest honeypot value and the most accurate elapsed time for that submission attempt.

### Reset Only at the Correct Boundary

Call `resetSignals()` after the submission succeeds and a new interaction window should begin. If the request fails and the form remains available for retry, retaining the current window may be preferable to silently replacing it.

### Preserve the Payload Contract

Do not rename or independently recreate the two signal fields in application code. Use the object returned by `getSignals()` so the canonical names from the Humanity Signals utility remain the single source of truth.

## Error and Environment Considerations

- A missing input node produces an empty honeypot value rather than throwing.
- An unavailable `performance` global produces an elapsed value of `0` during collection and does not prevent the hook from being used.
- The hook does not catch network errors because it performs no network operations.
- The hook does not determine whether a request is legitimate. Server-side processing must interpret and validate the submitted signals.
- The hook is marked as a client module because it uses browser-oriented React and DOM primitives.

## Testing Considerations

Tests for consumers of Humanity Signals Hooks should verify the integration boundary rather than implementation details of the consuming form:

1. The honeypot field receives the supplied ref and canonical name.
2. `getSignals()` returns the current honeypot value.
3. Elapsed time is rounded and increases from initialization or the latest reset.
4. An unmounted input results in an empty honeypot value without an exception.
5. `resetSignals()` clears a mounted input and restarts elapsed-time measurement.
6. A successful form submission merges the signal object into the request body.
7. A failed submission follows the consumer's retry policy without an unintended reset.

When testing time-dependent behavior, mock or control `performance.now()` rather than relying on wall-clock sleeps. This reflects the implementation's monotonic-clock contract and keeps tests deterministic.

## Operational Summary

Humanity Signals Hooks is a reusable client-side adapter for invisible bot-protection metadata. It centralizes field naming, DOM access, timing, and reset behavior while leaving rendering, request transport, and server-side enforcement to the applications that use it. This narrow responsibility makes the hook suitable for multiple public forms without duplicating the signal-shape logic across each form implementation.
