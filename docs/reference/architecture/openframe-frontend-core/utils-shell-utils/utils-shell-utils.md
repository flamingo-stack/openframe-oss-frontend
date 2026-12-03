# Utils Shell Utils

The Utils Shell Utils module provides the presentation boundary for shell types in OpenFrame frontend applications. It converts shell-type identifiers into human-readable labels and resolves the icon component associated with a shell definition.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. The source of truth is [shell-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/shell-utils.ts).

## Module Scope

Utils Shell Utils contains two small, pure lookup helpers:

- `getShellLabel` normalizes a shell identifier and returns its display label.
- `getShellIcon` normalizes a shell identifier and returns the icon component registered for that shell.

The module does not fetch data, mutate state, access browser storage, or render UI directly. It delegates shell identity and presentation metadata to the shared Shell Types definitions: `ShellType`, `SHELL_TYPES`, and `shellLabels`.

## Architecture Overview

The module sits between feature code that receives shell identifiers and the shared shell metadata maintained by the frontend core library.

```mermaid
flowchart LR
    Feature["Feature Or Screen"] --> Utils["Utils Shell Utils"]
    Utils --> Types["Shell Types Definitions"]
    Types --> Labels["Shell Labels"]
    Types --> Definitions["Shell Definitions And Icons"]
    Utils --> Output["Label Or Icon Component"]
```

### Runtime Boundaries

| Boundary | Responsibility |
| --- | --- |
| Calling feature | Supplies an optional shell identifier and uses the returned presentation value. |
| Utils Shell Utils | Normalizes the identifier and performs label or icon lookup. |
| Shell Types definitions | Defines the supported shell identifiers, labels, and icon metadata. |
| React rendering layer | Renders the icon component returned by `getShellIcon`, when one exists. |

## Dependencies And Data Sources

The module has one runtime dependency and one type-level dependency:

1. It imports `SHELL_TYPES` and `shellLabels` from the shared Shell Types definitions.
2. It imports the `ShellType` type and React's component type for the icon return signature.

```mermaid
flowchart TD
    Caller["Caller With Shell Identifier"] --> Normalize["Uppercase Identifier"]
    Normalize --> LabelLookup["Lookup In Shell Labels"]
    Normalize --> DefinitionLookup["Find Matching Shell Definition"]
    LabelLookup --> LabelResult["Display Label"]
    DefinitionLookup --> IconResult["Icon Component Or Undefined"]
```

The module does not define the supported shell catalog itself. This separation keeps shell metadata centralized and allows consumers to use the same identifiers and presentation rules across device, script, and software-related interfaces.

## Public API

### `getShellLabel`

```typescript
function getShellLabel(shellType?: string): string
```

Returns a display label for a shell identifier.

#### Processing Rules

1. If `shellType` is absent or otherwise falsy, return `Unknown`.
2. Convert the supplied identifier to uppercase.
3. Treat the normalized value as a `ShellType` key for lookup.
4. Return the matching value from `shellLabels` when present.
5. If no label is registered, return the original input unchanged.

The fallback preserves useful information for newly introduced or unrecognized shell identifiers instead of hiding them behind a generic label.

#### Examples

| Input | Result Behavior |
| --- | --- |
| No value | Returns `Unknown`. |
| A supported identifier in lowercase | Resolves through its uppercase shell key and returns the registered label. |
| A supported identifier in uppercase | Returns the registered label. |
| An unrecognized non-empty identifier | Returns the original identifier. |

### `getShellIcon`

```typescript
function getShellIcon(
  shellType?: string,
): React.ComponentType<{ className?: string }> | undefined
```

Returns the icon component registered for a shell identifier.

#### Processing Rules

1. If `shellType` is absent or otherwise falsy, return `undefined`.
2. Convert the supplied identifier to uppercase.
3. Search `SHELL_TYPES` for a definition whose `id` equals the normalized identifier.
4. Return that definition's `icon` property when a matching definition exists.
5. Return `undefined` when no matching definition exists or the definition has no icon.

The returned component accepts an optional `className`, allowing callers to apply local sizing and styling without the utility needing to know the rendering context.

## Data Flow

The two helpers share normalization behavior but intentionally have different fallback contracts. Labels always produce a string, while icons remain optional because an unknown shell cannot be mapped safely to a visual asset.

```mermaid
sequenceDiagram
    participant Feature as Feature
    participant Utils as Utils Shell Utils
    participant Catalog as Shell Types Catalog
    Feature->>Utils: Provide optional shell identifier
    Utils->>Utils: Normalize identifier to uppercase
    alt Label request
        Utils->>Catalog: Read label by normalized key
        Catalog-->>Utils: Registered label or no match
        Utils-->>Feature: Label or original identifier
    else Icon request
        Utils->>Catalog: Find definition by normalized id
        Catalog-->>Utils: Icon component or no match
        Utils-->>Feature: Icon component or undefined
    end
```

## Component Interaction Patterns

### Text Presentation

Use `getShellLabel` when the shell value is displayed as text, such as a table cell, badge, filter option, or detail field. The function is appropriate at the presentation boundary because callers do not need to duplicate case normalization or fallback behavior.

```typescript
const label = getShellLabel(device.shellType);
```

### Icon Presentation

Use `getShellIcon` when a shell-specific visual is optional and the caller can render a fallback when no icon is available.

```typescript
const ShellIcon = getShellIcon(device.shellType);
```

The returned value should be checked before rendering. A missing icon is an expected result for absent or unsupported identifiers, not an exception condition.

```mermaid
flowchart TD
    Start["Receive Shell Identifier"] --> Label["Resolve Shell Label"]
    Start --> Icon["Resolve Shell Icon"]
    Label --> Text["Render Text Presentation"]
    Icon --> HasIcon{{"Icon Available?"}}
    HasIcon -->|"Yes"| RenderIcon["Render Shell Icon"]
    HasIcon -->|"No"| Fallback["Render Text Or Generic Visual"]
```

## Normalization And Fallback Semantics

Normalization is deliberately limited to uppercasing. The helpers do not trim whitespace, remove punctuation, translate aliases, or mutate the supplied value.

This has several consequences:

- Case differences do not prevent lookup when the identifier otherwise matches a registered shell.
- Leading or trailing whitespace is not removed and may cause lookup to fail.
- Unknown labels remain visible through the original input, which aids diagnostics and forward compatibility.
- Unknown icons resolve to `undefined`, allowing the caller to choose an appropriate visual fallback.
- Empty strings follow the same path as other falsy values and are treated as absent.

## Error Handling And Defensive Use

The helpers do not throw for missing or unknown shell values under their documented input shape. Callers should still account for the following cases:

- The shell field may be omitted from an API response.
- A backend may introduce a shell identifier before the shared catalog is updated.
- A shell definition may exist without an icon component.
- A value may contain unexpected casing or formatting.

For labels, render the returned string directly. For icons, branch on the returned component before attempting to render it.

## Performance Characteristics

Both functions are synchronous and side-effect free.

- `getShellLabel` performs an uppercase conversion and a property lookup.
- `getShellIcon` performs an uppercase conversion and a linear search through `SHELL_TYPES`.
- Neither function performs network or storage I/O.
- Neither function requires memoization for ordinary UI usage because the work is small and deterministic.

If the shell catalog grows substantially, lookup optimization belongs in the shared shell metadata layer rather than in individual consumers. The current utility preserves the catalog's array-based definition model.

## Testing Considerations

Tests for Utils Shell Utils should focus on observable lookup behavior rather than implementation details.

### Label Cases

- Missing input returns `Unknown`.
- Supported identifiers resolve regardless of letter casing.
- Unknown non-empty identifiers are returned unchanged.
- The original unknown value is preserved rather than replaced by an uppercase fallback.

### Icon Cases

- Missing input returns `undefined`.
- Supported identifiers resolve to the icon registered by the matching shell definition.
- Case variants resolve to the same icon.
- Unknown identifiers return `undefined`.
- A definition without an icon also results in `undefined`.

### Integration Cases

- A caller can render a label without knowing the catalog's internal key format.
- A caller can safely omit an icon when the lookup returns `undefined`.
- Shell values from device or script records can be passed directly to both helpers.

## Maintenance Guidance

When adding or changing a shell type, update the shared Shell Types definitions first. The utility automatically uses the updated label map and shell definition list; no additional branching should be added to `getShellLabel` or `getShellIcon` for individual shell names.

When changing icon components, preserve the icon component contract of an optional `className` property. Consumers rely on that contract to control presentation locally.

When changing fallback behavior, review both text and icon consumers together. A label can safely fall back to a string, while an icon must remain optional unless a generic visual is explicitly part of the caller's design.

## Module Summary

Utils Shell Utils is a narrow, reusable presentation adapter for shell metadata. It centralizes case normalization, keeps labels readable for unknown values, and exposes shell icons without coupling feature code to the shared catalog's internal structure. Its behavior is deterministic, dependency-light, and suitable for use anywhere shell identifiers cross from domain data into the user interface.
