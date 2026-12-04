# Relay Id

The Relay Id module provides the frontend's boundary between raw entity identifiers and Relay-style global identifiers. It encodes a type name and raw identifier as an unpadded Base64 value, decodes and validates that representation, and supplies type-aware normalization helpers for GraphQL, notification, navigation, and Mingo workflows.

Source: [`apps/web/src/lib/relay-id.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/relay-id.ts)

## Responsibilities

- Encode `typename:rawId` pairs into backend-compatible, unpadded Base64 global IDs.
- Decode global IDs defensively into a [`DecodedGlobalId`](#decodedglobalid) value.
- Preserve already-correct global IDs while converting raw values to a requested type.
- Extract raw IDs for general use or only when a supplied type matches.
- Produce the canonical `Notification` global ID used by notification-related state updates.
- Work in both browser and server-side JavaScript environments.

## Architecture Overview

Relay Id is intentionally a small, stateless utility layer. It has no network calls, persistence, React state, or framework lifecycle. The public functions compose around two private Base64 adapters and the [`DecodedGlobalId`](#decodedglobalid) data contract.

```mermaid
flowchart TD
    Inputs["Raw IDs and global IDs"] --> Encoding["Base64 encoding and decoding"]
    Encoding --> Parsing["typename:rawId parsing"]
    Parsing --> Contract["DecodedGlobalId"]
    Contract --> Normalization["Type-aware normalization"]
    Normalization --> Consumers["GraphQL, notifications, Mingo, and UI flows"]
    Inputs --> Normalization
```

## Identifier Format

A global ID is created from the UTF-8 representation of a string with this logical shape:

```text
typename:rawId
```

That string is Base64-encoded without trailing `=` padding. For example, an identifier conceptually shaped like `Script:<id>` becomes a value beginning with `U2NyaXB0Oj`. The exact encoded value depends on the type name and raw identifier.

The unpadded representation is significant:

- It matches the backend encoder's `Base64.getEncoder().withoutPadding()` output.
- It avoids `=` characters in route segments, which would otherwise be percent-encoded.
- It allows a client-generated ID to compare byte-for-byte with a server-provided GraphQL `node.id`.
- It keeps lookups such as notification-store access keyed by the same string on both sides.

The colon is the first delimiter found during decoding. Consequently, a raw ID may contain additional colons; everything after the first colon remains part of `rawId`.

## Component Relationships

```mermaid
flowchart LR
    Browser["Browser runtime"] --> BrowserCodec["window.btoa / window.atob"]
    Server["Server runtime"] --> NodeCodec["Buffer Base64 codec"]
    BrowserCodec --> Encode["btoaUtf8"]
    NodeCodec --> Encode
    BrowserCodec --> Decode["atobUtf8"]
    NodeCodec --> Decode
    Encode --> ToGlobal["toGlobalId"]
    Decode --> DecodeGlobal["decodeGlobalId"]
    DecodeGlobal --> Ensure["ensureGlobalIdForType"]
    DecodeGlobal --> Raw["rawIdOf"]
    DecodeGlobal --> RawTyped["rawIdOfType"]
    Ensure --> Notification["notificationGlobalId"]
```

## Core Data Contract

### DecodedGlobalId

`DecodedGlobalId` is the module's exported result shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `typename` | `string` | The entity type before the first colon. |
| `rawId` | `string` | The identifier after the first colon. |

The interface is returned only for values that decode successfully and contain both non-empty fields. Invalid input produces `null` rather than an exception.

## Encoding And Decoding

### `toGlobalId`

`toGlobalId(typename, rawId)` builds `${typename}:${rawId}`, encodes it as Base64, and removes all trailing padding characters. It is the canonical constructor for a client-side global ID.

The implementation chooses the codec according to runtime:

1. In a browser with `window.btoa`, it uses the browser codec.
2. Otherwise, it uses Node's `Buffer` with UTF-8 input and Base64 output.

The browser path expects values compatible with `btoa`; normal GraphQL type names and identifier values are generally ASCII. The server-side path explicitly passes UTF-8 to `Buffer`.

### `decodeGlobalId`

`decodeGlobalId(value)` performs the inverse operation:

1. Restore enough trailing `=` characters for the Base64 length to be divisible by four.
2. Decode with `window.atob` in a browser or `Buffer` on the server.
3. Find the first colon.
4. Return the type and raw ID when both are non-empty.
5. Return `null` for malformed Base64, missing delimiters, or empty segments.

The decoding adapter catches codec errors, so malformed external or URL-derived values do not escape as exceptions.

```mermaid
flowchart TD
    Value["Input value"] --> Padding["Restore Base64 padding"]
    Padding --> Decode["Decode Base64"]
    Decode --> Valid["Decoded text"]
    Decode --> Invalid["Decode failure"]
    Valid --> Colon["Find first colon"]
    Colon --> Fields["Extract typename and rawId"]
    Fields --> NonEmpty{{"Both fields non-empty?"}}
    NonEmpty -->|"Yes"| Result["DecodedGlobalId"]
    NonEmpty -->|"No"| Null["null"]
    Invalid --> Null
```

## Normalization Helpers

### `ensureGlobalIdForType`

`ensureGlobalIdForType(typename, value)` is idempotent for a correctly typed global ID:

- If `value` decodes and its type equals `typename`, it returns `value` unchanged.
- Otherwise, it treats `value` as a raw ID and returns `toGlobalId(typename, value)`.

This makes the function suitable at boundaries where callers may receive either raw IDs or Relay IDs. A valid global ID for a different type is intentionally re-encoded as the requested type rather than passed through.

### `rawIdOf`

`rawIdOf(value)` returns the decoded `rawId` whenever `value` looks like a valid global ID. If decoding fails, it returns the original value unchanged. This fallback makes the helper safe for inputs that may already be raw identifiers.

Because it accepts any decodable type, it should be used when the caller does not need to enforce an entity type.

### `rawIdOfType`

`rawIdOfType(typename, value)` is the type-constrained variant:

- It returns the raw part only when the decoded global ID has the requested type.
- It returns `value` unchanged for a raw ID, a malformed value, or a valid global ID belonging to another type.

The type check prevents accidental conversion of raw values that happen to be valid Base64 and decode to text containing a colon.

### `notificationGlobalId`

`notificationGlobalId(rawId)` specializes normalization for the `Notification` type by calling `ensureGlobalIdForType('Notification', rawId)`. It accepts either a raw notification ID or an already encoded notification global ID and returns the canonical form.

## Runtime And Data Flow

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Relay as Relay Id
    participant Codec as Runtime codec
    participant Store as GraphQL or UI state
    Caller->>Relay: Provide typename and value
    Relay->>Codec: Encode or decode Base64
    Codec-->>Relay: Encoded text or decoded text
    Relay->>Relay: Validate first colon and non-empty fields
    Relay-->>Caller: Global ID, raw ID, or null
    Caller->>Store: Use normalized identifier for lookup or request
```

## Integration Points

The code graph shows Relay Id used across several feature areas:

- Device, script, and schedule relay-item construction in Mingo context code.
- Knowledge-base, organization, incident, and user identity handling.
- Remote-access policy and account/profile operations that need canonical IDs.
- Notification unread-count refreshes and notification store lookups.
- Ticket and organization time-tracker helpers.
- Assignment, manual-entry, mention-chip, and dialog normalization flows.
- Email-to-ticket status selection and ticket detail routing.

These callers use the module as an identifier boundary rather than duplicating Base64 or type-prefix logic. The graph snapshot is partial, so the list is representative of indexed consumers rather than a guarantee that no other callers exist.

## Error Handling And Edge Cases

- Invalid Base64 returns `null` from `decodeGlobalId`.
- An unpadded value is accepted because the decoder restores the required padding.
- A decoded value without a colon returns `null`.
- An empty type or raw ID returns `null`.
- Additional colons belong to the raw ID because parsing stops at the first colon.
- `rawIdOf` and `rawIdOfType` preserve unrecognized values instead of throwing.
- `ensureGlobalIdForType` treats malformed or differently typed values as raw input and encodes them under the requested type.
- The helpers do not validate identifier semantics, database formats, UUID structure, or authorization. They only transform and minimally validate the global-ID envelope.

## Testing And Maintenance

The indexed code graph identifies [`apps/web/src/lib/relay-id.test.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/relay-id.test.ts) as a test file importing this module. Changes should preserve at least these behavioral contracts:

1. Encoding is unpadded and compatible with the backend.
2. Encoding followed by decoding recovers the type and raw ID.
3. Decoding accepts both padded and unpadded Base64.
4. Malformed values return `null` without throwing.
5. Type-aware normalization does not rewrite an already-correct global ID.
6. `rawIdOfType` does not unwrap a global ID for the wrong type.
7. Raw-value fallbacks remain unchanged.
8. Notification IDs use the `Notification` type prefix.

When changing the wire format, update both the backend compatibility assumptions and all consumers that compare, route, or store IDs. In particular, do not reintroduce Base64 padding without checking route safety and exact server-ID comparisons.

## Summary

Relay Id centralizes a small but system-wide identifier protocol: `typename:rawId` encoded as unpadded Base64. `toGlobalId` and `decodeGlobalId` implement the wire format, while the normalization and extraction helpers make mixed raw/global inputs safe at feature boundaries. Its stateless design keeps the behavior predictable across browser and server runtimes while preserving compatibility with backend-generated Relay IDs.
