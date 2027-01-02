# Clickup Drop Down

The Clickup Drop Down module is a small, pure TypeScript utility for reading a selected option from a ClickUp task custom-field payload. It normalizes ClickUp's two supported representations of a selected value—stable option identifiers and numeric option positions—into a consistent `{ id, name }` result.

The module is supplied by the OpenFrame Frontend Core library and is consumed by applications in this repository through that library. Its implementation is server-safe and has no browser, network, storage, or framework dependency.

## Module Purpose

ClickUp custom fields include the field definition and its current option list in the task payload. For a drop-down field, the selected `value` can be either:

- The selected option's stable `id`.
- The selected option's numeric `orderindex`, represented as a number or numeric string.

The Clickup Drop Down module resolves either representation against the field's own option list. It prefers the stable identifier when both interpretations could match, then returns the option identifier and the current option name.

This local option lookup is important because an option name can change without its identifier changing. Consumers therefore receive the current name owned by the field definition instead of relying on a stale hard-coded label.

## Ownership And Source

The module is implemented in the OpenFrame Frontend Core library, published as `@flamingo-stack/openframe-frontend-core`. This repository consumes that library through the pinned package version shown in the repository ecosystem metadata.

- **Source file:** [`clickup-drop-down.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/clickup-drop-down.ts)
- **Runtime role:** Pure payload reader used by applications in OpenFrame OSS Frontend
- **Side effects:** None
- **External calls:** None

## Architecture Overview

The module has three layers: public data contracts, defensive field and option extraction, and the public resolver. The two extraction helpers remain internal implementation details, while `clickUpDropDownOption` is the consumer-facing operation.

```mermaid
flowchart TD
    TaskPayload["ClickUp Task Custom Fields"] --> Resolver["clickUpDropDownOption"]
    Resolver --> FieldLookup["Find Field By Identifier"]
    FieldLookup --> ValueRead["Read Selected Value"]
    ValueRead --> OptionList["Read Field Options"]
    OptionList --> IdentifierMatch["Match Option Identifier"]
    OptionList --> PositionMatch["Match Option Position"]
    IdentifierMatch --> Result["Return Identifier And Current Name"]
    PositionMatch --> Result
    ValueRead --> EmptyResult["Return Null For Missing Value"]
    FieldLookup --> EmptyResult
```

### Component Responsibilities

| Component | Responsibility |
|---|---|
| `ClickUpDropDownOption` | Describes an option from the ClickUp field configuration. |
| `ClickUpCustomFieldValue` | Describes the subset of a custom field required for lookup. |
| `optionsOf` | Safely extracts an option array from `type_config.options`. |
| `fieldOf` | Safely finds a field by its identifier when the input is an array. |
| `clickUpDropDownOption` | Resolves the selected option and produces the normalized result. |

## Data Contracts

### `ClickUpDropDownOption`

The option contract models the fields needed for resolution:

```typescript
export interface ClickUpDropDownOption {
  id?: string;
  name?: string;
  orderindex?: number | string;
}
```

All properties are optional because the utility accepts external task payloads and must tolerate incomplete option objects. The `id` is the stable identity used in the returned result. The `name` is the display label. The `orderindex` is the position representation that older or alternate ClickUp payloads may use for the selected value.

### `ClickUpCustomFieldValue`

The field contract contains the field identifier, selected value, and field-local option configuration:

```typescript
export interface ClickUpCustomFieldValue {
  id?: string;
  value?: unknown;
  type_config?: { options?: ClickUpDropDownOption[] };
}
```

`value` is intentionally `unknown`. ClickUp may encode the selected value as a string, number, empty string, `null`, or `undefined`, so the resolver performs explicit runtime checks rather than trusting a single static representation.

### Resolver Result

The public function returns either a normalized selection or `null`:

```typescript
type ClickUpDropDownSelection = {
  id: string;
  name: string | null;
};

function clickUpDropDownOption(
  fields: unknown,
  fieldId: string,
): ClickUpDropDownSelection | null;
```

A successful result always has a non-empty option identifier. The name is trimmed and returned as `null` when the option has no usable name.

## Resolution Algorithm

The resolver follows a deterministic sequence:

1. Confirm that `fields` is an array and find the field whose `id` equals `fieldId`.
2. Read the field's `value`.
3. Return `null` when the value is `null`, `undefined`, or an empty string.
4. Confirm that `type_config.options` is an array. Otherwise, use an empty option list.
5. When the value is a string, first look for an option whose `id` equals the value.
6. Convert the value to a number and, when finite, look for an option whose numeric `orderindex` equals that number.
7. Prefer the identifier match over the position match.
8. Return `null` if no matching option exists or the matching option has no identifier.
9. Return the option identifier and its trimmed name, or `null` for a missing or whitespace-only name.

```mermaid
flowchart TD
    Start["Receive Fields And Field Identifier"] --> IsFieldArray{{"Fields Is An Array?"}}
    IsFieldArray -->|"No"| NoField["No Matching Field"]
    IsFieldArray -->|"Yes"| FindField["Find Field By Identifier"]
    FindField --> HasField{{"Field Found?"}}
    HasField -->|"No"| NoField
    HasField -->|"Yes"| ReadValue["Read Field Value"]
    ReadValue --> HasValue{{"Value Is Present?"}}
    HasValue -->|"No"| NullResult["Return Null"]
    HasValue -->|"Yes"| ReadOptions["Read Option Array"]
    ReadOptions --> IdLookup["Try Identifier Match For String Values"]
    IdLookup --> PositionLookup["Try Numeric Position Match"]
    PositionLookup --> HasOption{{"Option Has An Identifier?"}}
    HasOption -->|"No"| NullResult
    HasOption -->|"Yes"| Normalize["Trim Name And Normalize Missing Name"]
    Normalize --> Success["Return Identifier And Name"]
    NoField --> NullResult
```

## Identifier And Position Matching

The two lookup modes address ClickUp payload evolution:

- **Identifier matching:** Used first for string values. This preserves the stable option identity when the selected value is already an option identifier.
- **Position matching:** Used as a fallback after numeric conversion. This supports values such as `0`, `1`, or `"1"` when ClickUp sends the option's `orderindex`.

Both the selected value and each option position are passed through `Number(...)` for position comparison. The result is accepted only when `Number.isFinite(...)` is true. This prevents non-numeric values from accidentally selecting an option.

```mermaid
sequenceDiagram
    participant Consumer as "Consumer"
    participant Resolver as "Resolver"
    participant Field as "Field Data"
    participant Options as "Option List"
    Consumer->>Resolver: "fields, fieldId"
    Resolver->>Field: "Find matching field"
    Field-->>Resolver: "field or no field"
    Resolver->>Field: "Read value"
    Field-->>Resolver: "identifier, position, or empty value"
    Resolver->>Options: "Read field-local options"
    Options-->>Resolver: "Option definitions"
    Resolver->>Options: "Try identifier match"
    Options-->>Resolver: "Identifier match or none"
    Resolver->>Options: "Try numeric position match"
    Options-->>Resolver: "Position match or none"
    Resolver-->>Consumer: "Normalized selection or null"
```

## Input And Output Examples

The examples below describe behavior without requiring a network request or a ClickUp client.

### Identifier Value

```typescript
const fields = [
  {
    id: 'priority-field',
    value: 'option-product',
    type_config: {
      options: [
        { id: 'option-design', name: 'Design', orderindex: 0 },
        { id: 'option-product', name: 'Product', orderindex: 1 },
      ],
    },
  },
];

clickUpDropDownOption(fields, 'priority-field');
// { id: 'option-product', name: 'Product' }
```

### Numeric Position Value

```typescript
const fields = [
  {
    id: 'team-field',
    value: '1',
    type_config: {
      options: [
        { id: 'option-design', name: 'Design', orderindex: 0 },
        { id: 'option-product', name: 'Product', orderindex: 1 },
      ],
    },
  },
];

clickUpDropDownOption(fields, 'team-field');
// { id: 'option-product', name: 'Product' }
```

### Missing Or Unresolvable Values

The resolver returns `null` for all of the following conditions:

- The input is not an array.
- No field has the requested identifier.
- The field has a `null`, `undefined`, or empty-string value.
- The field has no usable option array.
- No option matches either the identifier or numeric position.
- The matching option has no identifier.

A matching option with a blank or whitespace-only name is still valid when it has an identifier. Its result uses `name: null`.

```typescript
clickUpDropDownOption(undefined, 'team-field');
// null

clickUpDropDownOption(
  [{ id: 'team-field', value: '', type_config: { options: [] } }],
  'team-field',
);
// null
```

## Integration Flow

The module is a boundary utility between untrusted or version-variable ClickUp task data and application logic that needs a stable selection. Callers should pass the custom-field collection and the exact ClickUp field identifier, then branch on the nullable result.

```mermaid
flowchart LR
    ClickUp["ClickUp Task Payload"] --> AppBoundary["Application Data Boundary"]
    AppBoundary --> Utility["Clickup Drop Down Resolver"]
    Utility -->|"Resolved Selection"| DomainLogic["Application Logic"]
    Utility -->|"Null"| MissingState["Missing Or Unknown Selection"]
    DomainLogic --> Presentation["Display Or Persist Selection"]
    MissingState --> Presentation
```

The utility does not fetch, mutate, cache, or validate a complete ClickUp schema. Those responsibilities remain with the integration or application layer. This keeps the resolver reusable in browser and server contexts and makes it suitable for tests with plain object fixtures.

## Error Handling And Data Safety

The implementation is deliberately non-throwing for the malformed shapes it explicitly guards:

- `fields` is checked with `Array.isArray` before searching.
- `type_config.options` is checked with `Array.isArray` before iteration.
- Missing fields and values become `null` results.
- Numeric conversion is guarded by `Number.isFinite`.
- Missing option identifiers are rejected before constructing a successful result.

The function does not mutate the input array, field objects, or option objects. It only reads values and constructs a new result object. Consumers should treat `null` as a normal absence state rather than an exceptional failure.

## Maintenance Considerations

When changing this module, preserve the following behavioral contracts:

1. Keep identifier matching ahead of position matching.
2. Resolve names from the selected field's current options rather than from a separate label map.
3. Preserve nullable output for missing, empty, and unresolvable values.
4. Keep numeric position matching finite and tolerant of numeric strings.
5. Avoid adding browser-only or network-dependent behavior to this pure utility.
6. Update callers and fixtures if ClickUp introduces a new selected-value representation.

The most important compatibility property is the distinction between an option's stable `id` and its mutable `name`. The identifier should be used for persistence and comparisons, while the returned name is appropriate for current display.

## Summary

Clickup Drop Down provides one focused operation: resolve a selected ClickUp custom-field option into a stable identifier and current display name. It accepts variable external payload shapes, prefers stable identifiers, supports numeric option positions, trims display names, and represents all missing or invalid selections as `null`. The implementation is part of the OpenFrame Frontend Core library and is available to this repository's applications without introducing runtime side effects.
