# Tool Utils

The Tool Utils module provides the canonicalization boundary for tool identifiers used by OpenFrame. It accepts common spellings, casing styles, separators, and agent-specific suffixes, then maps them to the platform's canonical `ToolType` values. It also provides validation, display-label lookup, and reverse alias discovery.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

**Source:** [OpenFrame OSS Library `tool-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/tool-utils.ts)

## Purpose and Scope

Tool identifiers can arrive from APIs, configuration, agent metadata, URL state, or user-facing forms. Those sources do not necessarily use the same spelling. Tool Utils centralizes the conversion rules so callers do not need to duplicate case handling or alias tables.

The module has four indexed core components:

- `normalizeToolType` converts an optional string into a canonical `ToolType` or `undefined`.
- `isValidToolType` tests whether an input is recognized.
- `getToolTypeAliases` returns every registered alias for a canonical tool type.
- `getToolLabel` returns the display label for a canonical tool type.

The source file also exports two closely related helpers used by the same implementation:

- `normalizeToolTypeWithFallback` converts an unrecognized or missing value to `SYSTEM`.
- `toToolLabel` accepts any variant, normalizes it, and preserves unknown input when no match exists.

## Architecture Overview

Tool Utils is a small, deterministic utility layer. Its only domain dependency is the `ToolType` definition and the `toolLabels` record. The alias map is local and immutable by convention; all public operations derive their results from that map and the label record.

```mermaid
flowchart LR
    Input["External tool identifier"] --> Normalize["normalizeToolType"]
    AliasMap["toolAliasMap"] --> Normalize
    Normalize --> Canonical["Canonical ToolType"]
    Canonical --> Labels["toolLabels"]
    Labels --> Display["Display label"]
    Normalize --> Validation["isValidToolType"]
    Canonical --> Reverse["getToolTypeAliases"]
```

## Canonical Tool Types

The current label registry defines these canonical values and labels:

| Canonical value | Display label | Representative aliases |
| --- | --- | --- |
| `FLEET_MDM` | Fleet | `FLEET`, `FLEET-MDM`, `fleetmdm-agent` |
| `MESHCENTRAL` | MeshCentral | `MESH`, `MESH_CENTRAL`, `meshcentral-agent` |
| `AUTHENTIK` | Authentik | `AUTHENTIK`, `authentik` |
| `OPENFRAME` | OpenFrame | `OPEN_FRAME`, `open-frame` |
| `OPENFRAME_CHAT` | OpenFrame Chat | `OPENFRAME-CHAT`, `openframechat` |
| `OPENFRAME_CLIENT` | OpenFrame Client | `OPENFRAME-CLIENT`, `openframeclient` |
| `OPENFRAME_RMM` | RMM | `RMM`, `OPENFRAME-RMM`, `openframe-rmm-agent` |
| `OSQUERY` | Osquery | `OSQUERY` |
| `SYSTEM` | System | `SYSTEM`, `system` |
| `MICROSOFT_365` | Microsoft 365 | `MICROSOFT-365`, `MICROSOFT365`, `M365` |
| `GOOGLE_WORKSPACE` | Google Workspace | `GOOGLE-WORKSPACE`, `GOOGLEWORKSPACE` |

Aliases are matched as strings. The implementation includes both uppercase and lowercase entries for many values and additionally performs case normalization as a fallback.

## Normalization Behavior

### Exact, Uppercase, and Lowercase Matching

`normalizeToolType` evaluates an input in three stages:

1. It checks the input exactly against `toolAliasMap`.
2. If no exact entry exists, it checks `input.toUpperCase()`.
3. If that also fails, it checks `input.toLowerCase()`.
4. If no entry matches, it returns `undefined`.

This makes common case variants equivalent without changing the original input. The function does not trim whitespace, remove arbitrary punctuation, or perform fuzzy matching. Callers should provide a clean string when values may contain surrounding whitespace.

```mermaid
flowchart TD
    Start["Input string"] --> Present{"Input present?"}
    Present -->|"No"| Unknown["Return undefined"]
    Present -->|"Yes"| Exact["Try exact alias"]
    Exact -->|"Match"| Result["Return canonical ToolType"]
    Exact -->|"No match"| Upper["Try uppercase alias"]
    Upper -->|"Match"| Result
    Upper -->|"No match"| Lower["Try lowercase alias"]
    Lower -->|"Match"| Result
    Lower -->|"No match"| Unknown
```

### Missing and Unknown Values

The normalization functions intentionally distinguish between strict and fallback behavior:

- `normalizeToolType(undefined)` and `normalizeToolType('')` return `undefined`.
- An unknown non-empty value also returns `undefined`.
- `normalizeToolTypeWithFallback` returns `SYSTEM` for either missing or unknown input.
- `toToolLabel` returns an empty string for missing input and returns the original unknown string when normalization fails.

Use strict normalization when invalid data must be rejected or handled explicitly. Use the fallback helper only when the application semantics treat an unrecognized tool as a system-level tool.

## API Reference

### `normalizeToolType`

```typescript
function normalizeToolType(input?: string): ToolType | undefined
```

Returns the canonical tool type for a recognized alias. Examples include `rmm` to `OPENFRAME_RMM` and `FLEET-MDM` to `FLEET_MDM`. It returns `undefined` for missing or unrecognized input.

### `normalizeToolTypeWithFallback`

```typescript
function normalizeToolTypeWithFallback(input?: string): ToolType
```

Wraps strict normalization and uses `SYSTEM` when no canonical value can be found. This is useful at boundaries that require a total `ToolType` result.

### `toToolLabel`

```typescript
function toToolLabel(input?: string): string
```

Normalizes an arbitrary tool name and looks up its human-readable label. Recognized values use `toolLabels`; unknown non-empty values are returned unchanged, and missing values produce an empty string.

### `isValidToolType`

```typescript
function isValidToolType(input?: string): boolean
```

Returns `true` when strict normalization succeeds and `false` otherwise. It validates aliases as well as canonical values, so a value such as `m365` is valid even though its canonical result is `MICROSOFT_365`.

### `getToolTypeAliases`

```typescript
function getToolTypeAliases(toolType: ToolType): string[]
```

Scans the alias map and returns every key whose value equals the supplied canonical type. The result is useful for documentation, migration checks, or generating accepted-value hints. The order follows the insertion order of the alias map.

### `getToolLabel`

```typescript
function getToolLabel(toolType: ToolType): string
```

Looks up the display label for a canonical type. If the label record has no entry, it falls back to the supplied type string. Unlike `toToolLabel`, this helper expects a canonical `ToolType` rather than an arbitrary alias.

## Data Flow Through a Typical Boundary

A caller should normalize once when external data enters the application, then pass the canonical value to downstream logic. Display conversion should happen at the presentation boundary rather than being used as a storage identifier.

```mermaid
sequenceDiagram
    participant Source as External source
    participant Boundary as Application boundary
    participant Utils as Tool Utils
    participant Domain as Domain logic
    participant View as User interface
    Source->>Boundary: Raw tool name
    Boundary->>Utils: normalizeToolType(raw name)
    Utils-->>Boundary: Canonical ToolType or undefined
    Boundary->>Domain: Validated canonical value
    Domain->>Utils: getToolLabel(canonical value)
    Utils-->>View: Human-readable label
```

## Alias Groups and Design Intent

The alias map groups identifiers by product or integration family:

- Fleet MDM accepts product names, underscore and hyphen forms, compact forms, and the `fleetmdm-agent` identifier.
- MeshCentral accepts the short `MESH` name, separated forms, compact forms, and the agent suffix.
- OpenFrame products distinguish the base product, chat, client, and RMM variants.
- Directory tenants accept both expanded names and compact shorthand such as `M365`.
- `SYSTEM` provides the explicit system category and the fallback category for callers that opt into fallback semantics.

The map is deliberately explicit. Adding an alias should not silently broaden matching to unrelated strings, and normalization should remain predictable across API payloads and UI state.

## Error Handling and Edge Cases

Tool Utils does not throw for ordinary invalid input. Instead, it uses return values to communicate status:

- Check for `undefined` after strict normalization.
- Use `isValidToolType` for boolean guards.
- Do not assume an unknown input becomes `SYSTEM` unless `normalizeToolTypeWithFallback` was called.
- Do not use a display label as a canonical identifier; labels are presentation values and may contain spaces.
- Empty input is treated as absent rather than as an alias.
- Whitespace is not normalized. If input can come from free text, trim it before calling the module.

## Integration Guidance

### Selecting a Helper

| Requirement | Recommended helper |
| --- | --- |
| Convert external data to a canonical value | `normalizeToolType` |
| Require a total value with a system default | `normalizeToolTypeWithFallback` |
| Validate a form or API field | `isValidToolType` |
| Render a canonical value | `getToolLabel` |
| Render an arbitrary external value safely | `toToolLabel` |
| Enumerate accepted spellings | `getToolTypeAliases` |

### Recommended Boundary Pattern

```typescript
const toolType = normalizeToolType(payload.tool);

if (!toolType) {
  return { ok: false, reason: 'Unsupported tool type' };
}

return {
  ok: true,
  toolType,
  label: getToolLabel(toolType),
};
```

This pattern keeps persistence and domain decisions based on canonical values while reserving labels for UI and messages.

## Dependency and Runtime Context

Tool Utils is part of the `openframe-frontend-core` utilities surface in the OpenFrame OSS Library. This repository consumes that library through the pinned package artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

At runtime, the utility is pure and synchronous: it reads from in-memory maps, performs string comparisons, and returns a value without network access, storage access, or side effects. That makes it suitable for API adapters, form validation, selectors, and rendering code.

```mermaid
flowchart TD
    Frontend["OpenFrame web application"] --> Package["openframe-frontend-core artifact"]
    Package --> ToolUtils["Tool Utils"]
    ToolUtils --> Types["ToolType and toolLabels"]
    ToolUtils --> Consumers["Adapters, validation, and UI"]
```

## Testing Considerations

Tests for this module should cover behavior rather than the internal map layout:

- Canonical values resolve to themselves.
- Representative uppercase, lowercase, hyphenated, underscored, compact, and agent-suffixed aliases resolve correctly.
- Missing and unknown values return `undefined` under strict normalization.
- The fallback helper returns `SYSTEM` only when strict normalization fails.
- `isValidToolType` agrees with strict normalization.
- Known values return the configured label, while `toToolLabel` preserves unknown non-empty input.
- `getToolTypeAliases` contains all expected aliases for each canonical type.
- Inputs with whitespace remain unrecognized unless the caller trims them first.

## Maintenance Notes

When introducing a new tool type:

1. Add the canonical `ToolType` value to the shared type definition.
2. Add its display label to `toolLabels`.
3. Add explicit aliases to `toolAliasMap`.
4. Add normalization, validation, label, fallback, and reverse-alias tests.
5. Review callers that use fallback behavior so the new type is not accidentally displayed or stored as `SYSTEM`.

The alias map and label registry must evolve together. A canonical value without a label can fall back to its identifier through `getToolLabel`, but that is a signal that the presentation registry is incomplete.
