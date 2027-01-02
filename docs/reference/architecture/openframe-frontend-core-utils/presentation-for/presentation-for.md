# Presentation For

The Presentation For module provides a small, defensive lookup helper for converting values received from an external boundary into presentation-ready values. It is implemented in the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` dependency.

The module contains one public function, `presentationFor`. It performs an own-property lookup and returns either the mapped value or `undefined` when the input key is absent, nullish, or not represented in the supplied table.

## Purpose

Presentation code frequently needs to translate a wire value into a label, badge configuration, icon name, or another UI-specific value. A plain object lookup can accidentally expose inherited properties such as `constructor` or `toString`. Presentation For centralizes the safe lookup behavior so callers do not need to repeat that guard.

The helper is intentionally narrow:

- It accepts a read-only record as the presentation table.
- It accepts a string, `null`, or `undefined` as the lookup key.
- It returns the table value for an own key.
- It returns `undefined` for nullish keys and unknown keys.
- It does not mutate the table, normalize the key, or provide a fallback value.

## Module Location and Ownership

The implementation belongs to the OpenFrame Frontend Core library rather than this repository's application source:

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Library version consumed by this repository:** `0.0.1124` from the configured package preview source
- **Source file:** [presentation-for.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/presentation-for.ts)
- **Repository role:** OpenFrame OSS Frontend uses the helper as part of its shared frontend utility layer.

## Architecture Overview

Presentation For sits at the boundary between wire data and UI presentation. Callers own the table and decide what each recognized value means. The helper only determines whether the key is an explicitly defined entry.

```mermaid
flowchart LR
    WireValue["Wire Value"] --> Caller["Application Caller"]
    PresentationTable["Read-only Presentation Table"] --> Caller
    Caller --> Lookup["presentationFor"]
    Lookup -->|"Own Key"| PresentedValue["Presentation Value"]
    Lookup -->|"Missing or Nullish Key"| UndefinedValue["undefined"]
```

This separation keeps domain-specific presentation decisions outside the utility. For example, a caller can define a status-to-label table, while Presentation For remains unaware of the status vocabulary or the component that will render the result.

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
|---|---|---|
| `map` | `Readonly<Record<K, V>>` | A table whose string keys identify presentation values. The function does not modify it. |
| `key` | `string \| null \| undefined` | The value to resolve. Nullish values are treated as absent. |

#### Return Value

The function returns the value associated with `key` when `key` is an own property of `map`. Otherwise, it returns `undefined`.

The return type is `V | undefined`, so callers must handle an unresolved result before rendering or passing it to an API that requires a concrete value.

## Lookup Semantics

The lookup has three important behaviors:

1. **Nullish input is rejected early.** A `null` or `undefined` key returns `undefined` without attempting a table lookup.
2. **Only own properties are accepted.** The implementation uses `Object.prototype.hasOwnProperty.call`, so inherited members are not treated as presentation entries.
3. **The table value is returned unchanged.** The helper does not clone, format, coerce, or validate the stored value.

```mermaid
flowchart TD
    Start["Receive Table and Key"] --> HasKey{{"Key Is Present?"}}
    HasKey -->|"No"| ReturnUndefined["Return undefined"]
    HasKey -->|"Yes"| OwnProperty{{"Table Has Own Key?"}}
    OwnProperty -->|"No"| ReturnUndefined
    OwnProperty -->|"Yes"| ReturnValue["Return map[key]"]
```

The own-property check is significant for ordinary objects. A bare property access or an `in` check can observe members inherited from the object prototype. Presentation For intentionally limits results to entries explicitly supplied by the caller.

## Type Behavior

The generic parameters preserve the relationship between the table and the result:

- `K` represents the table's permitted string-key union.
- `V` represents the value type stored in the table.
- A successful lookup returns `V`.
- Any unresolved lookup returns `undefined`.

For a table with literal keys, TypeScript can retain the value type while the runtime still accepts any string as the lookup input. This reflects the actual boundary condition: wire data may contain a value that is not represented in the local presentation table.

```typescript
const statusLabels = {
  open: "Open",
  closed: "Closed",
} as const

const label = presentationFor(statusLabels, wireStatus)

if (label !== undefined) {
  renderLabel(label)
}
```

The example deliberately checks the result before rendering. An unknown wire value is not silently converted into a label or fallback by the utility.

## Typical Usage Patterns

### Status or State Labels

Use a table to map a backend state to user-facing copy:

```typescript
const stateCopy = {
  pending: "Pending",
  active: "Active",
  resolved: "Resolved",
} as const

const copy = presentationFor(stateCopy, record.state)
```

### Badge or Icon Configuration

The value can be a structured presentation object rather than a string:

```typescript
type BadgePresentation = {
  label: string
  tone: "neutral" | "positive" | "warning"
}

const badgeByState: Readonly<Record<string, BadgePresentation>> = {
  pending: { label: "Pending", tone: "warning" },
  resolved: { label: "Resolved", tone: "positive" },
}

const badge = presentationFor(badgeByState, record.state)
```

The returned object is the same value stored in the table. Presentation For does not copy or alter it.

### Optional Presentation

A missing result can be used to omit optional UI treatment:

```typescript
const iconName = presentationFor(iconByType, entity.type)

if (iconName) {
  renderIcon(iconName)
}
```

When an unresolved key should produce a visible fallback, the caller should define that policy explicitly rather than expecting the utility to invent one.

## Edge Cases and Safety

| Input condition | Result | Reason |
|---|---|---|
| `key` is `null` | `undefined` | Null represents no lookup key. |
| `key` is `undefined` | `undefined` | Undefined represents no lookup key. |
| `key` is an own key in `map` | `map[key]` | The table explicitly defines the presentation. |
| `key` is absent from `map` | `undefined` | No presentation entry exists. |
| `key` is inherited from the table prototype | `undefined` | Only own properties are eligible. |
| The stored value is `undefined` | `undefined` | The function returns the stored value, which is indistinguishable from an unresolved lookup at the result level. |

The final case is a consequence of the API contract. If a caller must distinguish an explicitly stored `undefined` from a missing key, it should model that distinction in the table value, such as with a tagged object, or perform a separate presence check.

## Implementation Flow

The implementation is intentionally compact. Its behavior can be described as the following sequence:

1. Check whether `key` is not `null` and not `undefined`.
2. Call `Object.prototype.hasOwnProperty.call(map, key)`.
3. Return `map[key]` when the own-property check succeeds.
4. Return `undefined` for every other case.

This design avoids relying on methods that may be shadowed by table data and works with records that have unusual prototypes.

## Dependencies and Integration

Presentation For has no runtime dependency on other OpenFrame utilities. It uses only built-in JavaScript object behavior and TypeScript generics. Its broader integration is through the library package consumed by the frontend application.

```mermaid
flowchart TD
    FrontendApp["OpenFrame OSS Frontend Application"] --> CorePackage["OpenFrame Frontend Core Package"]
    CorePackage --> PresentationFor["Presentation For Utility"]
    PresentationFor --> NativeObjectApi["JavaScript Object Prototype API"]
```

The module should therefore remain easy to reuse across feature areas. Changes to its lookup semantics can affect every caller that relies on shared presentation tables, even though the implementation itself is small.

## Operational Considerations

- **Unknown wire values:** Treat `undefined` as an expected outcome when backend values can evolve independently of the frontend.
- **Fallbacks:** Apply fallback copy or styling at the call site, where the product context is known.
- **Table mutability:** Prefer `as const` or read-only table declarations for stable presentation metadata.
- **Prototype safety:** Continue using Presentation For rather than replacing it with an `in` check or an unguarded property lookup.
- **Stored undefined values:** Avoid storing `undefined` when callers need to distinguish an explicit entry from a missing entry.
- **Testing:** Include recognized keys, unknown keys, nullish keys, and prototype-named keys such as `constructor` in utility-level tests.

## Summary

Presentation For is a focused lookup boundary for frontend presentation metadata. It safely resolves a string key against an explicitly supplied table, preserves the table's value type, and returns `undefined` when no own entry exists. The utility intentionally leaves normalization, fallback selection, and rendering decisions to its callers, making it suitable for labels, badges, icons, and other presentation mappings throughout the OpenFrame frontend.