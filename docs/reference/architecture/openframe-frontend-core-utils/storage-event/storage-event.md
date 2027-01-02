# Storage Event

The Storage Event module defines and validates the payload used by the browser-side `localStorageUpdate` custom event. It provides one shared contract for code that publishes local-storage changes and code that reacts to them, preventing each listener from interpreting untrusted `CustomEvent.detail` data independently.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/storage-event.ts). In this frontend, it is a small boundary module used by local-storage state synchronization.

## Purpose And Scope

Storage Event has two responsibilities:

- Define `LocalStorageUpdateDetail`, the TypeScript contract for a changed storage key and its serialized value.
- Decode an event payload through `readLocalStorageUpdateDetail` and return either a normalized contract or `null`.

It does not read from browser storage, write to browser storage, dispatch events, subscribe listeners, parse JSON, or update application state. Those responsibilities remain with the storage and state-management modules that use this contract.

## Architecture Overview

```mermaid
flowchart LR
    StorageWriter["Storage State Writer"] -->|"localStorageUpdate"| EventBoundary["Storage Event Boundary"]
    EventBoundary -->|"readLocalStorageUpdateDetail"| ListenerA["Local Storage Listener"]
    EventBoundary -->|"readLocalStorageUpdateDetail"| ListenerB["Onboarding State Listener"]
    ListenerA --> StateA["Local Storage State"]
    ListenerB --> StateB["Onboarding State"]
    Contract["LocalStorageUpdateDetail"] -.-> EventBoundary
```

The source comments identify `saveOnboardingState` as a dispatcher and `useLocalStorage` and `useOnboardingState` as listeners. The Storage Event module sits between those producers and consumers as a validation boundary.

## Core Components

### LocalStorageUpdateDetail

`LocalStorageUpdateDetail` is an interface with two fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | The local-storage key that changed. |
| `newValue` | `string \| null` | The serialized replacement value. `null` represents removal or clearing of the key. |

The value remains serialized. Consumers are responsible for deciding whether and how to parse it for their own state shape.

### readLocalStorageUpdateDetail

`readLocalStorageUpdateDetail(event: Event): LocalStorageUpdateDetail | null` decodes the event boundary without throwing.

The function performs these checks:

1. Confirm that the event exposes a `detail` property.
2. Confirm that `detail` is a non-null object.
3. Confirm that `detail.key` exists and is a string.
4. Read `detail.newValue`, treating a missing or `undefined` value as `null`.
5. Reject non-null, non-`undefined` values unless they are strings.
6. Return a new normalized object containing `key` and `newValue`.

Malformed input produces `null`. The function does not mutate the event detail and does not throw for rejected payloads.

## Event Contract

The event name is `localStorageUpdate`. Its payload is carried in the event's `detail` property:

```typescript
interface LocalStorageUpdateDetail {
  key: string;
  newValue: string | null;
}
```

A valid payload can represent a write:

```json
{
  "key": "onboarding-state",
  "newValue": "{\"completed\":true}"
}
```

A valid removal or clear notification can use:

```json
{
  "key": "onboarding-state",
  "newValue": null
}
```

The JSON examples describe payload values, not a requirement that the module parse JSON. `readLocalStorageUpdateDetail` returns `newValue` as the original serialized string.

## Validation And Normalization Flow

```mermaid
flowchart TD
    Input["Event Input"] --> HasDetail{{"Has detail property?"}}
    HasDetail -->|"No"| Reject["Return null"]
    HasDetail -->|"Yes"| ObjectDetail{{"Is detail a non-null object?"}}
    ObjectDetail -->|"No"| Reject
    ObjectDetail -->|"Yes"| ValidKey{{"Is key a string?"}}
    ValidKey -->|"No"| Reject
    ValidKey -->|"Yes"| ReadValue["Read newValue"]
    ReadValue --> NormalizeUndefined["Normalize missing or undefined to null"]
    NormalizeUndefined --> ValidValue{{"Is value null or a string?"}}
    ValidValue -->|"No"| Reject
    ValidValue -->|"Yes"| Result["Return normalized detail"]
```

This flow makes the decoder suitable for event listeners that receive values from outside their immediate call site. TypeScript declarations alone do not validate runtime event data, so the decoder performs the checks at the point where the payload enters application code.

## Data Flow

```mermaid
sequenceDiagram
    participant Writer as "Storage State Writer"
    participant Browser as "Browser Event Target"
    participant Decoder as "Storage Event Decoder"
    participant Consumer as "State Consumer"
    Writer->>Browser: "Dispatch localStorageUpdate with detail"
    Browser-->>Consumer: "Deliver event"
    Consumer->>Decoder: "readLocalStorageUpdateDetail(event)"
    alt "Payload is valid"
        Decoder-->>Consumer: "LocalStorageUpdateDetail"
        Consumer->>Consumer: "Filter key and process serialized value"
    else "Payload is invalid"
        Decoder-->>Consumer: "null"
        Consumer->>Consumer: "Ignore malformed event"
    end
```

The decoder does not determine which consumer should handle a change. A listener must compare `key` with the storage key it owns and then process `newValue` according to its state model.

## Integration Points

### Event Dispatch

The source documentation identifies `saveOnboardingState` in the OpenFrame frontend core storage utilities as a dispatcher. That writer is responsible for creating the event and placing the storage key and serialized value in `detail`. Storage Event only defines and validates the resulting payload.

### Event Listening

The source documentation identifies `useLocalStorage` and `useOnboardingState` as listeners. A listener should treat the decoder result as untrusted input:

- Ignore the event when the result is `null`.
- Ignore valid events for unrelated keys.
- Treat `newValue: null` as removal or clearing.
- Parse a non-null serialized value only after validation.
- Apply state updates using the listener's own state contract.

### Artifact Boundary

The implementation is assembled into this application through the `@flamingo-stack/openframe-frontend-core` dependency. The module's source of truth is therefore the OpenFrame OSS Library rather than a local implementation in this repository.

## Failure Behavior

`readLocalStorageUpdateDetail` is deliberately total at its public boundary:

- Missing `detail` returns `null`.
- Primitive or null detail values return `null`.
- A missing or non-string `key` returns `null`.
- A non-string `newValue`, other than `null` or `undefined`, returns `null`.
- An omitted or `undefined` `newValue` is normalized to `null`.
- No validation failure throws an exception.

The function does not validate the meaning of the key, the syntax of serialized data, or the schema represented by that data. Those checks belong to the consuming feature.

## Design Considerations

### Runtime Safety Over Type Assertion

`CustomEvent.detail` is not strongly typed by the general DOM event-listener API. The decoder avoids asserting that the payload already matches `LocalStorageUpdateDetail`; it checks the runtime shape and constructs a normalized result.

### Removal Semantics

The contract uses `null` for a removed or cleared value. Normalizing `undefined` to `null` gives listeners one consistent signal for deletion, including events whose producer omitted `newValue`.

### Serialized Values

Keeping `newValue` as a string preserves the browser storage representation and avoids coupling this utility to any particular state schema. Consumers can choose their own parsing, migration, and error-handling behavior.

### Key-Based Routing

The event is a page-level notification rather than a feature-specific channel. The `key` field is the routing discriminator. Consumers must filter by key before applying the update so that unrelated storage changes do not alter their state.

## Testing Guidance

Tests for this module should cover the observable contract:

- A valid object with a string key and string value returns both fields unchanged.
- A valid object with `newValue: null` returns `null` for the value.
- Missing or `undefined` `newValue` is normalized to `null`.
- Events without usable detail return `null`.
- Null, primitive, or array-like invalid details are rejected when they do not provide the required object shape.
- Non-string keys are rejected.
- Numeric, boolean, object, or array `newValue` values are rejected.
- The decoder does not throw for malformed event input.

Integration tests should additionally verify that storage writers dispatch the expected key and serialized value and that listeners ignore unrelated keys and removal notifications appropriately.

## Source Reference

The implementation and source-level comments are available in [`storage-event.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/storage-event.ts).
