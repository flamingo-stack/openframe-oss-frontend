# Mingo Approval Refusal Store Types

The Mingo Approval Refusal Store Types module defines the client-side state contract and update adapter for approval requests that the server refuses. It keeps refusal errors keyed by approval request ID, exposes actions for recording and clearing them, and normalizes unknown transport failures into `Error` instances.

The store is intentionally small and bounded. It supports transient feedback in the chat approval flow while allowing a host editor, such as Mingo Memory's Remember or Forget editor, to continue displaying the refusal after a toast disappears.

## Purpose and Scope

The Mingo Approval Refusal Store Types module provides:

- The `MingoApprovalRefusalState` state shape.
- A Zustand store, `useMingoApprovalRefusalStore`, containing refusal data and mutation actions.
- `noteApprovalOutcome`, a transport-facing adapter that converts approval outcomes into `note` or `clear` operations.
- A maximum retention policy of 20 request IDs for the current client session.

The module does not send approval requests, render approval cards, or decide whether an approval is permitted. It records the result of an approval transport operation so other Mingo surfaces can present that result consistently.

## Source Location

The implementation is in [`mingo-approval-refusal-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-approval-refusal-store.ts).

## Architecture Overview

The module sits between the approval transport and UI or chat state consumers. The chat engine can use the state to preserve a refusal after returning an approval card to a waiting state, while a host editor can use the same entry to keep an explanatory error visible during editing.

```mermaid
flowchart LR
    Transport["Approval Transport"] -->|"outcome"| Adapter["noteApprovalOutcome"]
    Adapter -->|"error"| Note["note(requestId, Error)"]
    Adapter -->|"no error"| Clear["clear(requestId)"]
    Note --> Store["Zustand Refusal Store"]
    Clear --> Store
    Store --> State["refusals: request ID to Error"]
    State --> Chat["Chat Approval Flow"]
    State --> Editor["Host Approval Editor"]
```

### Module Boundaries

| Boundary | Responsibility | Implementation in this module |
| --- | --- | --- |
| Approval transport | Reports whether an Approve or Reject operation completed or failed | Calls `noteApprovalOutcome` |
| Outcome adapter | Distinguishes failure from success and normalizes error values | `noteApprovalOutcome` |
| Store | Retains the most recent refusal by request ID | `useMingoApprovalRefusalStore` |
| State consumers | Display or react to a refusal | External consumers; not implemented here |

## State Model

`MingoApprovalRefusalState` contains three members:

| Member | Type | Meaning |
| --- | --- | --- |
| `refusals` | `Readonly<Record<string, Error>>` | Refusal errors indexed by approval request ID |
| `note` | `(requestId: string, error: Error) => void` | Adds or replaces the refusal for a request |
| `clear` | `(requestId: string) => void` | Removes the refusal for a request, if present |

The record uses request IDs as keys rather than storing one global error. This prevents a refusal for one approval request from appearing on another request and allows multiple recent requests to retain independent outcomes.

```mermaid
classDiagram
    class MingoApprovalRefusalState {
        +Readonly refusals: Record~string, Error~
        +note(requestId: string, error: Error): void
        +clear(requestId: string): void
    }

    class Error {
        +message: string
    }

    MingoApprovalRefusalState --> Error : stores by request ID
```

## Store Behavior

### Initial State

The store starts with an empty `refusals` record. No request is considered refused until an error is explicitly recorded.

### Recording a Refusal

Calling `note(requestId, error)` performs three operations:

1. Removes any existing entry for the same request ID.
2. Retains only the newest 19 entries from the remaining record.
3. Appends the new request ID and error as the newest entry.

This ordering gives the newly noted request priority and guarantees that the record contains no more than 20 entries. Re-noting a request also moves it to the newest position instead of leaving a stale insertion order.

### Clearing an Outcome

Calling `clear(requestId)` removes the matching entry. If the request ID is not present, the action returns the existing state unchanged. That no-op behavior avoids an unnecessary state replacement for an already-resolved request.

A successful Approve or Reject clears a refusal for the same request. Consequently, a refusal is treated as transient state associated with the latest unresolved outcome rather than as permanent approval history.

### Retention Policy

`MAX_KEPT` is set to 20. The retention policy is session-local and deliberately limited: a refusal that an approver has abandoned should not remain visible for the lifetime of a desktop session. The store does not persist entries to a database, URL, or browser storage in the supplied implementation.

## Outcome Normalization

`noteApprovalOutcome(requestId, error?)` is the public adapter for transport-side results:

- When `error` is `undefined`, it calls `clear(requestId)`.
- When `error` is already an `Error`, it records that instance.
- When `error` is another value, it converts the value with `String(error)` and wraps the result in a new `Error`.

This keeps the store contract strict while accepting the broad failure shapes commonly produced by fetch, GraphQL, NATS, or other transport layers.

```mermaid
flowchart TD
    Start["Approval outcome received"] --> HasError{{"error is undefined?"}}
    HasError -->|"Yes"| Success["clear(requestId)"]
    HasError -->|"No"| IsError{{"error is an Error?"}}
    IsError -->|"Yes"| Existing["Use the existing Error"]
    IsError -->|"No"| Wrapped["Create Error(String(error))"]
    Existing --> Record["note(requestId, normalized Error)"]
    Wrapped --> Record
    Success --> Finish["Refusal state updated"]
    Record --> Finish
```

## Approval Outcome Flow

The intended interaction is that an approval attempt and a rejection attempt both report through the same adapter. A failed Approve records a refusal. A successful Approve or Reject clears the request's previous refusal.

```mermaid
sequenceDiagram
    participant User as Approver
    participant Flow as Chat Approval Flow
    participant Adapter as noteApprovalOutcome
    participant Store as Refusal Store
    participant View as Approval Card or Host Editor
    User->>Flow: Choose Approve or Reject
    Flow->>Adapter: Report request ID and outcome
    alt Transport returns an error
        Adapter->>Store: note(requestId, normalized Error)
        Store-->>View: Refusal available for request ID
    else Transport succeeds
        Adapter->>Store: clear(requestId)
        Store-->>View: Refusal removed for request ID
    end
    View-->>User: Show current request state
```

## API Reference

### `MingoApprovalRefusalState`

The state interface is the module's type-level contract. Its `refusals` property is exposed as a readonly record to discourage direct mutation by consumers. Updates should go through `note` and `clear`, which preserve the retention and replacement rules.

### `useMingoApprovalRefusalStore`

The exported Zustand store provides the hook-style access pattern used by React consumers and also exposes Zustand's imperative store access. The outcome adapter uses `useMingoApprovalRefusalStore.getState()` so transport code can update the store without requiring a rendered component.

Typical consumer responsibilities are:

- Select the refusal for the approval request currently being rendered.
- Keep the request ID stable while an approval card or editor is mounted.
- Stop showing the refusal after `clear` removes it.
- Avoid mutating the `refusals` record directly.

### `noteApprovalOutcome`

```typescript
export function noteApprovalOutcome(requestId: string, error?: unknown): void
```

Use this function at the boundary where an approval operation produces a result. The optional parameter is intentionally `unknown`, requiring the adapter to normalize non-`Error` values before they enter the typed store.

## Data and Invariants

The implementation maintains the following invariants:

1. Every stored value is an `Error` instance.
2. Each request ID appears at most once.
3. A newly noted request is the newest retained entry.
4. The number of retained entries never exceeds 20.
5. Clearing an absent request does not alter the state object.
6. A successful outcome for a request removes only that request's refusal.
7. A refusal for one request cannot overwrite a different request's refusal.

The record's insertion order is used as the recency order. This is appropriate for the in-memory bounded cache implemented here; consumers should treat the keys as identifiers and the values as the authoritative refusal details, not as a durable audit log.

## Integration Guidance

### Reporting Transport Results

Call `noteApprovalOutcome` once the transport result is known and pass the approval request ID used by the rendered request. Pass the original error when available. Passing an arbitrary failure value is supported, but it will be converted to text and may lose structured fields from the original object.

### Reading Refusals

A consumer should look up the request ID in `refusals` and render the associated `Error` only for that request. The same state can support a short-lived toast and a longer-lived editor message without requiring either surface to own duplicate error state.

### Clearing on Alternate Decisions

Do not retain a refusal after a successful Reject or a successful subsequent Approve for the same request. The adapter already encodes this behavior when called without an error, so integrations should report successful outcomes rather than clearing unrelated request IDs.

### Session and Lifetime Expectations

Treat the store as ephemeral UI state. It is not a replacement for server-side approval history, durable event logging, or retry bookkeeping. A page reload or application lifecycle reset may discard the record, and older entries are intentionally evicted once the 20-entry limit is reached.

## Error Handling Considerations

The adapter's `String(error)` fallback is useful for primitives and unknown thrown values, but it is lossy for plain objects whose useful details are not represented by their default string conversion. Integrations that need structured diagnostic information should create or pass an `Error` with an appropriate message before calling the adapter.

The store records the `Error` object as supplied. Consumers should therefore avoid exposing sensitive transport details directly in user-facing UI unless the error message has been reviewed or transformed for presentation.

## Testing Focus

Tests for this module should cover:

- The initial empty record.
- Recording one refusal under the correct request ID.
- Replacing and repositioning an existing request ID.
- Retaining no more than 20 entries after 21 or more notes.
- Clearing an existing request.
- Clearing an absent request without changing state.
- Clearing on `undefined` error input.
- Preserving an existing `Error` instance.
- Wrapping strings, numbers, and other unknown values as `Error` instances.
- Keeping refusals for different request IDs independent.

## Summary

Mingo Approval Refusal Store Types is a focused state boundary for transient approval failures. It combines request-scoped error storage, bounded recency, explicit clearing, and error normalization. By centralizing these rules in a Zustand store and a transport-facing adapter, chat and host-editor surfaces can present consistent approval feedback without owning separate refusal lifecycles.
