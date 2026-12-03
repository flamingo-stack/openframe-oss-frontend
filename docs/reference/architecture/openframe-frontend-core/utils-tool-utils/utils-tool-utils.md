# Utils Tool Utils

The Utils Tool Utils module provides the canonicalization boundary for tool identifiers in OpenFrame. It accepts tool names from APIs, persisted records, URLs, forms, and integrations, then resolves aliases and case variations to a stable `ToolType`. It also supplies display labels and validation helpers for consumers that need consistent presentation or input checks.

The module is implemented by the OpenFrame Frontend Core artifact consumed by this application. The source file is [`tool-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/tool-utils.ts).

## Module Scope

Utils Tool Utils is a small, pure utility layer with four documented core components:

- `normalizeToolType` resolves an optional string to a canonical `ToolType` or `undefined`.
- `isValidToolType` checks whether an input resolves to a canonical tool type.
- `getToolTypeAliases` lists every configured alias for a canonical tool type.
- `getToolLabel` returns the display label associated with a canonical tool type.

The source also contains two closely related helpers that participate in the same behavior:

- `normalizeToolTypeWithFallback` resolves an input and falls back to `SYSTEM`.
- `toToolLabel` accepts an arbitrary string, normalizes it, and returns the original input when no mapping exists.

The canonical tool definitions and display labels come from the sibling `types-tool` area of the same OpenFrame Frontend Core artifact. Utils Tool Utils owns alias resolution; it does not define the canonical `ToolType` union or the label table.

## Architectural Role

The module sits between untrusted or inconsistent tool identifiers and application-facing tool metadata. Callers can submit aliases such as `rmm`, `FLEET-MDM`, or `openframe-chat` without duplicating normalization rules throughout feature code.

```mermaid
flowchart LR
    Input["External Tool Identifier"] --> Resolver["Utils Tool Utils"]
    Resolver --> Canonical["Canonical ToolType"]
    Resolver --> Validity["Validation Result"]
    Resolver --> Label["Display Label"]
    Types["Tool Types And Labels"] --> Resolver
    Canonical --> Features["Feature Components And Services"]
    Label --> UI["User Interface"]
```

### Dependency Boundary

Utils Tool Utils has one functional dependency: the `ToolType` type and `toolLabels` map imported from the artifact's tool type definitions. The alias map is local to the module.

```mermaid
flowchart TD
    AliasMap["Local Alias Map"] --> Normalizer["normalizeToolType"]
    ToolTypes["ToolType And toolLabels"] --> Normalizer
    Normalizer --> WithFallback["normalizeToolTypeWithFallback"]
    Normalizer --> Validator["isValidToolType"]
    Normalizer --> LabelResolver["toToolLabel"]
    ToolTypes --> DirectLabel["getToolLabel"]
    AliasMap --> AliasQuery["getToolTypeAliases"]
```

## Canonical Tool Types

The configured aliases resolve to these canonical values:

| Canonical Type | Representative Aliases | Domain Meaning |
| --- | --- | --- |
| `FLEET_MDM` | `FLEET`, `fleet`, `FLEET-MDM`, `fleetmdm-agent` | Fleet MDM integration and agent identifiers |
| `MESHCENTRAL` | `MESH`, `meshcentral`, `MESH-CENTRAL`, `meshcentral-agent` | MeshCentral integration and agent identifiers |
| `AUTHENTIK` | `AUTHENTIK`, `authentik` | Authentik integration |
| `OPENFRAME` | `OPENFRAME`, `OPEN_FRAME`, `open-frame` | OpenFrame platform identifier |
| `OPENFRAME_CHAT` | `OPENFRAME_CHAT`, `OPENFRAME-CHAT`, `openframechat` | OpenFrame Chat identifier |
| `OPENFRAME_CLIENT` | `OPENFRAME_CLIENT`, `OPENFRAME-CLIENT`, `openframeclient` | OpenFrame Client identifier |
| `OPENFRAME_RMM` | `RMM`, `OPENFRAME_RMM`, `openframe-rmm-agent` | OpenFrame RMM identifier |
| `OSQUERY` | `OSQUERY` | OSQuery integration |
| `GOOGLE_WORKSPACE` | `GOOGLE_WORKSPACE`, `GOOGLE-WORKSPACE`, `googleworkspace` | Google Workspace directory tenant |
| `MICROSOFT_365` | `MICROSOFT_365`, `MICROSOFT-365`, `M365`, `m365` | Microsoft 365 directory tenant |
| `SYSTEM` | `SYSTEM`, `system` | System-owned or fallback tool |

The full display text is delegated to `toolLabels`, so label wording remains centralized with the type definitions.

## Normalization Pipeline

`normalizeToolType` follows a deterministic three-stage lookup:

1. Return `undefined` immediately for a missing or empty input.
2. Try the input exactly as supplied.
3. Try an uppercase version, then a lowercase version.
4. Return `undefined` when none of those keys exists in the alias map.

This handles case variations and the explicitly configured separators, but it is not a general-purpose punctuation normalizer. For example, an arbitrary new separator or whitespace pattern is not accepted unless it is added to the alias map.

```mermaid
flowchart TD
    Start["Input String"] --> Present{{"Input Present?"}}
    Present -->|"No"| Unknown["Return undefined"]
    Present -->|"Yes"| Exact["Look Up Exact Key"]
    Exact --> FoundExact{{"Match Found?"}}
    FoundExact -->|"Yes"| Result["Return Canonical ToolType"]
    FoundExact -->|"No"| Upper["Look Up Uppercase Key"]
    Upper --> FoundUpper{{"Match Found?"}}
    FoundUpper -->|"Yes"| Result
    FoundUpper -->|"No"| Lower["Look Up Lowercase Key"]
    Lower --> FoundLower{{"Match Found?"}}
    FoundLower -->|"Yes"| Result
    FoundLower -->|"No"| Unknown
```

### Normalization Examples

```typescript
normalizeToolType('rmm')
// 'OPENFRAME_RMM'

normalizeToolType('FLEET-MDM')
// 'FLEET_MDM'

normalizeToolType('openframechat')
// 'OPENFRAME_CHAT'

normalizeToolType('unknown')
// undefined
```

## Core API

### `normalizeToolType`

Resolves a string alias to a canonical `ToolType`.

- **Input:** optional string.
- **Output:** canonical `ToolType` or `undefined`.
- **Use when:** unknown input must remain distinguishable from the system fallback.
- **Behavior:** exact, uppercase, and lowercase lookups are attempted.

```typescript
const toolType = normalizeToolType(rawToolName);

if (toolType) {
  // Use the canonical value for comparisons, storage, or routing.
}
```

### `normalizeToolTypeWithFallback`

Resolves an alias and returns `SYSTEM` when no mapping exists.

- **Input:** optional string.
- **Output:** always a canonical `ToolType`.
- **Use when:** downstream code requires a safe, non-optional value.
- **Caution:** an unknown value is intentionally converted to `SYSTEM`, so callers that need to report invalid input should use `normalizeToolType` or `isValidToolType` first.

```typescript
const effectiveToolType = normalizeToolTypeWithFallback(rawToolName);
// Unknown or absent input becomes 'SYSTEM'.
```

### `toToolLabel`

Converts any recognized alias to its configured display label. If the input is not recognized, it returns the original input. Missing input produces an empty string.

```typescript
toToolLabel('rmm')
// 'RMM'

toToolLabel('FLEET-MDM')
// 'Fleet'

toToolLabel('unknown')
// 'unknown'
```

The supplied core-component inventory names the label capability as `getToolLabel`, while the source also exposes `toToolLabel` for alias-aware conversion. The two helpers have different intended inputs: `toToolLabel` normalizes arbitrary strings, whereas `getToolLabel` expects a canonical `ToolType`.

### `isValidToolType`

Returns `true` when the input can be normalized to a known canonical type.

- Missing, empty, or unknown inputs return `false`.
- Aliases and case variations return `true`.
- The function performs no mutation and does not throw for an absent input.

```typescript
if (!isValidToolType(formValue)) {
  return showInvalidToolMessage();
}
```

### `getToolTypeAliases`

Returns all keys in the alias map that point to a supplied canonical type. The result is useful for documentation, diagnostics, migration checks, and test fixtures.

```typescript
getToolTypeAliases('OPENFRAME_RMM')
// ['RMM', 'rmm', 'OPENFRAME_RMM', ...]
```

The returned order follows the declaration order of the local alias map. Consumers should treat it as a collection of accepted values rather than as a priority list.

### `getToolLabel`

Looks up a display label directly from `toolLabels` using a canonical `ToolType`. If the table has no label for the supplied value, it returns the canonical value itself.

```typescript
const label = getToolLabel('OPENFRAME_RMM');
// Configured label, typically 'RMM'
```

Use `getToolLabel` when the value is already canonical. Use `toToolLabel` when the value may still be an alias.

## Component Interaction

The following sequence shows the usual path from an external value to a rendered label.

```mermaid
sequenceDiagram
    participant Consumer as "Feature Consumer"
    participant Utils as "Utils Tool Utils"
    participant Types as "Tool Types"
    Consumer->>Utils: Provide raw tool identifier
    Utils->>Utils: Try exact, uppercase, and lowercase aliases
    Utils->>Types: Read canonical label when requested
    Types-->>Utils: Return configured display label
    Utils-->>Consumer: Return ToolType, label, or validation result
```

## Data Flow Through Application Features

Tool identifiers can enter from several boundaries. Utils Tool Utils should be applied before comparison, display, or persistence logic so those boundaries converge on one representation.

```mermaid
flowchart LR
    Api["API Payload"] --> Normalize["normalizeToolType"]
    Form["Form Input"] --> Normalize
    Record["Persisted Record"] --> Normalize
    Integration["Integration Alias"] --> Normalize
    Normalize --> Canonical["Canonical ToolType"]
    Canonical --> Compare["Feature Comparison"]
    Canonical --> Store["Canonical Storage"]
    Canonical --> Label["getToolLabel"]
    Label --> Render["Rendered Tool Name"]
```

## Usage Guidance

### Normalize At Boundaries

Normalize values immediately after receiving them from an API, integration, URL, or persisted record. This prevents each feature from maintaining its own alias checks.

### Preserve Unknown Values When Needed

Use `normalizeToolType` when invalid input must be surfaced, logged, or handled separately. Use `normalizeToolTypeWithFallback` only when treating unknown input as `SYSTEM` is semantically correct.

### Separate Identity From Presentation

Use the canonical `ToolType` for equality checks and routing. Use `getToolLabel` or `toToolLabel` only at presentation boundaries. Do not compare display labels to determine tool identity.

### Validate Before Persisting

For user-entered tool types, call `isValidToolType` before writing the value. Persist the canonical result rather than the alias so later consumers do not need to repeat the conversion.

### Keep Alias Changes Centralized

When an integration introduces a new spelling, add it to the module's alias map and update the type and label definitions as appropriate. Avoid adding one-off conversion logic in feature modules.

## Edge Cases And Failure Behavior

| Input | `normalizeToolType` | `normalizeToolTypeWithFallback` | `isValidToolType` | Label-Aware Behavior |
| --- | --- | --- | --- | --- |
| `undefined` | `undefined` | `SYSTEM` | `false` | `toToolLabel` returns an empty string |
| `''` | `undefined` | `SYSTEM` | `false` | `toToolLabel` returns an empty string |
| `'rmm'` | `OPENFRAME_RMM` | `OPENFRAME_RMM` | `true` | Resolves the configured RMM label |
| `'FLEET-MDM'` | `FLEET_MDM` | `FLEET_MDM` | `true` | Resolves the configured Fleet label |
| `'unknown'` | `undefined` | `SYSTEM` | `false` | `toToolLabel` returns `unknown` |
| `' openframe '` | `undefined` | `SYSTEM` | `false` | No trimming is performed by the shown implementation |

The last row is important: callers that receive whitespace-padded values must trim them before normalization if that behavior is desired.

## Testing Considerations

Tests for Utils Tool Utils should cover:

- Every canonical type has its expected representative aliases.
- Exact, uppercase, and lowercase lookup paths resolve correctly.
- Hyphenated, underscored, compact, and agent-suffixed aliases resolve where explicitly configured.
- Empty and missing inputs return the documented safe values.
- Unknown values remain distinguishable when using `normalizeToolType`.
- Unknown values fall back to `SYSTEM` only through the fallback helper.
- `toToolLabel` preserves unknown input and returns an empty string for missing input.
- `getToolTypeAliases` returns only aliases for the requested canonical value.
- `getToolLabel` falls back to the canonical value when a label is absent.

## Operational Summary

Utils Tool Utils is intentionally deterministic, side-effect free, and local to the frontend utility layer. Its primary contract is consistency: one canonical identifier for each supported tool, one centralized alias map for compatibility, and one label source for presentation. Changes to the alias map can affect validation, routing, display, and persisted data, so additions should be reviewed as compatibility changes rather than as cosmetic edits.
