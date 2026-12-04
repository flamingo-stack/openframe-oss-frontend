# Utils Storage Event

The Utils Storage Event module defines and validates the page-local event contract used to notify listeners when a value in browser storage changes. It provides a shared detail type and a defensive decoder for the `localStorageUpdate` custom event.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by the OpenFrame frontend application. Its source is [`storage-event.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/storage-event.ts).

## Purpose and Scope

Utils Storage Event solves two related problems:

- It gives dispatchers and listeners one shared TypeScript contract for storage-update payloads.
- It treats `CustomEvent.detail` as untrusted runtime input and validates it before use.

The module does not read from or write to `localStorage`. It only describes the event payload and decodes an event into a safe, normalized value. The supplied source identifies `saveOnboardingState` as a dispatcher and `useLocalStorage` and `useOnboardingState` as listeners.

## Position in the Application

The module sits between code that persists state and code that reacts to state changes. The event is page-local: it coordinates independently mounted application code that shares the same browser page, rather than defining a server transport or a cross-origin protocol.

```mermaid
flowchart LR
    StorageWriter["Storage writer"] -->|"localStorageUpdate"| EventBus["Page event dispatch"]
    EventBus --> Decoder["readLocalStorageUpdateDetail"]
    Decoder --> StorageListener["Storage listeners"]
    Contract["LocalStorageUpdateDetail"] -.-> Decoder
    Contract -.-> StorageWriter
    Contract -.-> StorageListener
```

In the current contract, the known application participants are:

| Role | Known participant | Responsibility |
| --- | --- | --- |
| Dispatcher | `saveOnboardingState` | Publishes a storage-update event after onboarding state changes. |
| Decoder | `readLocalStorageUpdateDetail` | Validates and normalizes the event payload without throwing. |
| Listener | `useLocalStorage` | Consumes validated storage-update details for local-storage-backed state. |
| Listener | `useOnboardingState` | Reacts to onboarding storage updates. |

## Contract Model

`LocalStorageUpdateDetail` contains exactly the fields needed to identify a changed storage entry and represent its serialized value:

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | The storage key that changed. |
| `newValue` | `string \| null` | The serialized new value. `null` represents removal or clearing of the key. |

The value is deliberately serialized rather than parsed. Consumers that store structured data are responsible for parsing `newValue` according to their own storage schema after the event has been validated.

```mermaid
classDiagram
    class LocalStorageUpdateDetail {
        +string key
        +string|null newValue
    }
    class Event {
        +unknown detail
    }
    Event --> LocalStorageUpdateDetail : "decoded as"
```

## Event Decoding

`readLocalStorageUpdateDetail(event)` accepts an `Event` and returns either a validated `LocalStorageUpdateDetail` or `null`.

```typescript
readLocalStorageUpdateDetail(event: Event): LocalStorageUpdateDetail | null
```

The decoder applies these checks in order:

1. The event must expose a `detail` property.
2. `detail` must be a non-null object.
3. `detail.key` must exist and be a string.
4. `detail.newValue` may be a string, `null`, or `undefined`.
5. A missing or `undefined` `newValue` is normalized to `null`.
6. Any other shape is rejected with `null`.

The function never throws for malformed input. This is important because event payloads are runtime values, and the browser event system does not provide compile-time guarantees for a non-standard event name.

```mermaid
flowchart TD
    Start["Receive Event"] --> HasDetail{"Has detail property?"}
    HasDetail -->|"No"| Reject["Return null"]
    HasDetail -->|"Yes"| ObjectDetail{"Is detail a non-null object?"}
    ObjectDetail -->|"No"| Reject
    ObjectDetail -->|"Yes"| KeyValid{"Is key a string?"}
    KeyValid -->|"No"| Reject
    KeyValid -->|"Yes"| ValueValid{"Is newValue string, null, or undefined?"}
    ValueValid -->|"No"| Reject
    ValueValid -->|"Yes"| Normalize["Normalize undefined to null"]
    Normalize --> Accept["Return validated detail"]
```

## Data Flow

A typical update follows this sequence:

1. A storage-writing operation changes a persisted value.
2. The dispatcher emits a `localStorageUpdate` custom event with the changed key and serialized value.
3. A listener receives the event through the browser event system.
4. The listener passes the event to `readLocalStorageUpdateDetail`.
5. The listener ignores the event when decoding returns `null`.
6. For a valid result, the listener compares `key` with the storage key it owns and uses `newValue` to update or invalidate its state.

```mermaid
sequenceDiagram
    participant Writer as Storage writer
    participant Page as Page event system
    participant Listener as Storage listener
    participant Decoder as Event decoder
    Writer->>Page: Dispatch localStorageUpdate
    Page-->>Listener: Deliver Event
    Listener->>Decoder: readLocalStorageUpdateDetail(event)
    Decoder-->>Listener: Detail or null
    alt payload is valid
        Listener->>Listener: Match key and apply serialized value
    else payload is invalid
        Listener->>Listener: Ignore event
    end
```

## Component Interaction

The type and decoder have distinct responsibilities:

- `LocalStorageUpdateDetail` is the compile-time shape shared by producers and consumers.
- `readLocalStorageUpdateDetail` is the runtime boundary that converts an untyped event into that shape.
- Dispatchers should create event details that follow the contract.
- Listeners should decode before reading fields from `event.detail`.

```mermaid
flowchart TD
    Writer["saveOnboardingState"] --> Payload["Event detail"]
    Payload --> Browser["localStorageUpdate event"]
    Browser --> ListenerA["useLocalStorage"]
    Browser --> ListenerB["useOnboardingState"]
    ListenerA --> Decoder["readLocalStorageUpdateDetail"]
    ListenerB --> Decoder
    Decoder --> Result["LocalStorageUpdateDetail or null"]
```

The decoder is safe to share between listeners because it has no storage side effects, does not mutate the input event, and returns a fresh normalized object for accepted payloads.

## Accepted and Rejected Inputs

The following examples describe the runtime behavior. They are illustrative payloads, not a replacement for the source implementation.

| Input detail | Result |
| --- | --- |
| `{ key: "onboarding", newValue: "{...}" }` | Accepted with the same string value. |
| `{ key: "onboarding", newValue: null }` | Accepted as a removal or clear signal. |
| `{ key: "onboarding" }` | Accepted with `newValue` normalized to `null`. |
| `{ key: "onboarding", newValue: undefined }` | Accepted with `newValue` normalized to `null`. |
| `{ key: 42, newValue: "value" }` | Rejected with `null`. |
| `{ key: "onboarding", newValue: 42 }` | Rejected with `null`. |
| `null`, an array, or a primitive detail | Rejected with `null`. |
| An event with no `detail` property | Rejected with `null`. |

This normalization makes missing values equivalent to removal while still rejecting values that cannot be interpreted as serialized storage data.

## Usage Guidance

### Dispatching an Update

A dispatcher should use the established event name and provide a detail object containing the changed key and serialized value. Removal or clearing should be represented by `null`.

```typescript
window.dispatchEvent(
  new CustomEvent("localStorageUpdate", {
    detail: {
      key: "example-key",
      newValue: JSON.stringify({ enabled: true }),
    },
  }),
)
```

When a key is removed, dispatch the same event shape with `newValue: null`. The module documentation identifies `saveOnboardingState` as the application dispatcher; new producers should follow the same contract rather than defining a second payload format.

### Listening for an Update

Listeners should decode before using the payload. A malformed event should be ignored rather than causing a listener callback to throw.

```typescript
function onStorageUpdate(event: Event): void {
  const detail = readLocalStorageUpdateDetail(event)
  if (detail === null) return

  if (detail.key !== "example-key") return

  if (detail.newValue === null) {
    // Treat the value as removed or cleared.
    return
  }

  const value = JSON.parse(detail.newValue) as { enabled: boolean }
  // Apply the value only after validating the event contract.
}
```

For listeners that handle multiple storage keys, compare `detail.key` before parsing `detail.newValue`. Parsing is outside this module and should be guarded according to the stored data format.

## Error Handling and Trust Boundary

The browser event system types `CustomEvent.detail` as `any`, and a non-standard event name is commonly received as a generic `Event`. Consequently, TypeScript assertions alone would not protect listeners from malformed events. Utils Storage Event establishes a runtime trust boundary:

```mermaid
flowchart LR
    External["Untyped event input"] --> Boundary["Runtime validation"]
    Boundary -->|"valid"| Safe["Normalized detail"]
    Boundary -->|"invalid"| Ignore["null and no exception"]
```

Consumers should preserve this boundary by:

- Calling `readLocalStorageUpdateDetail` for every received event.
- Treating `null` as an invalid or irrelevant event.
- Treating `newValue: null` as a valid removal signal, not as a decoder failure.
- Parsing serialized values only after key matching and successful decoding.
- Avoiding assumptions that every event carrying the name `localStorageUpdate` came from trusted application code.

## Testing Considerations

Tests for this module should cover both the contract and the defensive behavior:

- A valid string key and string value are returned unchanged.
- An explicit `null` value is preserved.
- Missing and `undefined` values become `null`.
- Missing `detail`, primitive detail, and null detail return `null`.
- Missing or non-string keys return `null`.
- Non-string, non-null values return `null`.
- Malformed input never causes the decoder to throw.
- The returned object contains normalized values and does not depend on later mutation of the original detail object.

Integration tests for listeners should additionally verify that unrelated keys are ignored and that a removal event causes the listener to clear or invalidate its corresponding state.

## Dependencies and Integration Boundaries

The supplied module has no declared child modules and no direct storage implementation dependency. Its integration boundaries are:

- Browser `Event` and `CustomEvent` runtime behavior.
- The application dispatcher `saveOnboardingState`.
- The application listeners `useLocalStorage` and `useOnboardingState`.
- The `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application.

The event contract is intentionally small so it can be used by unrelated state hooks without coupling them to onboarding-specific serialization or storage APIs.

## API Summary

| Export | Kind | Description |
| --- | --- | --- |
| `LocalStorageUpdateDetail` | Interface | Describes a changed storage key and its serialized value. |
| `readLocalStorageUpdateDetail` | Function | Validates an event payload and returns normalized detail or `null`. |

## Source Reference

- [`storage-event.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/storage-event.ts)
