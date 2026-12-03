# Utils Presentation For

The Utils Presentation For module provides a small, defensive lookup helper for converting values received from an external source into presentation-ready values. Its single exported function, `presentationFor`, performs an own-property lookup against a caller-supplied read-only map and returns `undefined` when the key is absent, nullish, or inherited rather than explicitly defined.

The implementation belongs to the OpenFrame Frontend Core library and is consumed at runtime by applications in the OpenFrame OSS Frontend ecosystem. The source file is [presentation-for.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/presentation-for.ts) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Utils Presentation For centralizes a common presentation-layer operation:

- Accept a mapping from wire-level keys to display-oriented values.
- Accept a key that may be a string, `null`, or `undefined`.
- Return the mapped value only when the map explicitly owns the key.
- Return `undefined` for nullish keys, unknown keys, and prototype properties.

The helper does not mutate the map, coerce the key, provide a fallback, or transform the returned value. Those policies remain with the caller.

## Architecture Overview

Utils Presentation For is a leaf utility. It has no child modules and no internal service, store, network, or UI dependency. The application supplies both the presentation table and the wire-level key, while the utility applies the lookup boundary.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame Frontend Core"]
    Core --> Utility["presentationFor"]
    App --> Table["Read-only presentation map"]
    App --> Wire["Wire-level key"]
    Table --> Utility
    Wire --> Utility
    Utility --> Result["Mapped presentation value or undefined"]
```

### Library Boundary

The function is defined in the external OpenFrame Frontend Core library rather than in this application's local source tree. This distinction matters when debugging or changing behavior: application code supplies inputs, while the library owns the property-safety rule and return contract.

The repository ecosystem records `@flamingo-stack/openframe-frontend-core` as an npm dependency resolved from the OpenFrame OSS Library preview artifact. The module therefore participates in the frontend through the shared library's published API surface.

## Public API

### `presentationFor`

```typescript
export function presentationFor<K extends string, V>(
  map: Readonly<Record<K, V>>,
  key: string | null | undefined,
): V | undefined
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `map` | `Readonly<Record<K, V>>` | A read-only table whose string keys map to presentation values of type `V`. |
| `key` | `string \| null \| undefined` | The incoming key to resolve. Nullish values are treated as unresolved. |

#### Return Value

The function returns the value stored under `key` when `map` explicitly owns that key. Otherwise, it returns `undefined`.

The return type is `V | undefined` even when the map's value type is non-optional. This makes the unknown-key case explicit for callers and requires them to decide how an unresolved presentation value should be displayed or handled.

## Lookup Semantics

The lookup has three meaningful branches:

1. **Nullish key**: `null` and `undefined` are rejected without attempting a property lookup.
2. **Own key**: an explicitly defined key is returned from the map.
3. **Unknown or inherited key**: the function returns `undefined`.

The implementation uses `Object.prototype.hasOwnProperty.call(map, key)` instead of the `in` operator or a direct truthiness check. This avoids treating inherited members such as `toString` and `constructor` as entries in the presentation table.

```mermaid
flowchart TD
    Start["Receive map and key"] --> NullCheck{"Key is nullish?"}
    NullCheck -->|"Yes"| Unknown["Return undefined"]
    NullCheck -->|"No"| OwnCheck{"Map owns the key?"}
    OwnCheck -->|"Yes"| Mapped["Return map[key]"]
    OwnCheck -->|"No"| Unknown
```

### Why Own-Property Checking Matters

A JavaScript object has a prototype chain. A lookup strategy based on `in` can report names supplied by that chain, even though the application did not configure them as presentation entries. For example, a map that contains only application statuses should not accidentally resolve `constructor` to a function inherited from `Object.prototype`.

The own-property check establishes a strict boundary: only data intentionally placed in the supplied map is eligible for presentation.

## Data Flow

The utility sits between external data and UI-facing presentation values. It does not know the domain represented by the key. A caller can use it for statuses, categories, labels, icons, or other mapped values without changing the helper.

```mermaid
sequenceDiagram
    participant Source as Wire data source
    participant Caller as Application caller
    participant Helper as presentationFor
    participant View as Presentation layer
    Source-->>Caller: Provide optional string key
    Caller->>Helper: Pass read-only map and key
    Helper->>Helper: Reject nullish key
    Helper->>Helper: Check explicit ownership
    Helper-->>Caller: Mapped value or undefined
    Caller->>View: Render value or apply fallback policy
```

## Type and Generic Design

`presentationFor` uses two generic parameters:

- `K extends string` represents the permitted map-key type.
- `V` represents the presentation value type.

This design preserves the value type of the supplied table while allowing the runtime key to originate from an untrusted or partially populated source. The cast `key as K` is limited to the property read after the runtime own-property check has established that the key exists in the map.

The `Readonly` wrapper communicates that lookup is observational. The helper does not add, remove, or replace entries, and callers can safely pass immutable configuration objects.

## Usage Pattern

A caller can define a domain-specific table and resolve a wire-level key without duplicating null and own-property checks.

```typescript
type TicketState = "open" | "closed"

const ticketStateLabels: Readonly<Record<TicketState, string>> = {
  open: "Open",
  closed: "Closed",
}

const stateFromWire: string | null = "open"
const label = presentationFor(ticketStateLabels, stateFromWire)

// label is "Open" for the example input.
// An unknown or nullish state produces undefined.
```

A caller should handle the unresolved result explicitly when a visible value is required.

```typescript
const label = presentationFor(ticketStateLabels, stateFromWire) ?? "Unknown status"
```

The fallback shown above is application policy, not behavior provided by Utils Presentation For.

## Component Interaction

The module's interaction model is intentionally small. The caller owns domain knowledge and fallback behavior. The helper owns only safe table access.

```mermaid
flowchart TD
    Domain["Domain-specific key type"] --> Mapping["Read-only key-to-presentation map"]
    WireInput["Optional wire key"] --> Lookup["presentationFor"]
    Mapping --> Lookup
    Lookup -->|"Known own key"| Value["Presentation value"]
    Lookup -->|"Nullish or unknown key"| Missing["undefined"]
    Value --> CallerPolicy["Caller rendering policy"]
    Missing --> CallerPolicy
```

## Error and Edge-Case Behavior

The function does not throw for the documented key cases. Its expected edge behavior is:

| Input condition | Result |
| --- | --- |
| `key` is `null` | `undefined` |
| `key` is `undefined` | `undefined` |
| `key` is an explicitly configured map key | The corresponding `V` value |
| `key` is an unknown string | `undefined` |
| `key` names an inherited property | `undefined` |
| The mapped value itself is `undefined` | `undefined`, indistinguishable from an unresolved lookup at the result level |

Because the result uses `undefined` for both an absent entry and an explicitly stored `undefined` value, callers that need to distinguish those states should avoid undefined map values or perform a separate domain-specific check.

## Performance and Mutation Characteristics

The operation performs a constant-time property ownership check followed by a property read for a known key. It does not clone the map, iterate over entries, serialize data, or allocate a derived table.

The helper is side-effect free with respect to the supplied map. It does not modify input state and does not retain references for later use.

## Integration Guidance

Use Utils Presentation For when:

- A value arrives from an API, event, URL, or other wire format.
- The application has a finite table of display values.
- Missing values should remain explicit as `undefined` until the caller decides how to present them.
- Prototype-chain names must never be interpreted as configured domain keys.

Do not use it as a replacement for:

- Validation of whether a key belongs to a business-domain union.
- Localization or pluralization logic.
- Formatting values that require computation rather than a direct table lookup.
- Network retrieval or asynchronous fallback resolution.

## Testing Considerations

Tests for consumers of this utility should cover the contract rather than implementation details:

- A known own key returns its configured value.
- An unknown string returns `undefined`.
- `null` and `undefined` return `undefined`.
- Prototype names such as `toString` and `constructor` do not resolve unless deliberately defined as own keys.
- The input map remains unchanged after the call.
- A caller's fallback behavior is applied only after the helper returns `undefined`.

The source implementation is compact, but the prototype-chain cases are important regression tests because replacing the own-property check with `in` or an unsafe direct lookup would change the security and correctness boundary.

## Summary

Utils Presentation For is a generic, read-only, own-property lookup utility. It converts an optional wire-level key into a caller-defined presentation value while preserving unresolved input as `undefined`. Its value comes from making a small operation predictable and safe: nullish keys are ignored, inherited properties are excluded, and all fallback or rendering decisions remain in the application layer.
