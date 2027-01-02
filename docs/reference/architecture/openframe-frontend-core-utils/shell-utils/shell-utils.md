# Shell Utils

The Shell Utils module provides the presentation boundary for shell types used by the OpenFrame frontend. It converts shell identifiers into user-facing labels and resolves the icon component associated with a shell definition. The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

The implementation is intentionally small and keeps shell metadata centralized in the shared shell-type definitions. Callers do not need to know how shell identifiers are normalized or how icon definitions are stored.

## Purpose and Scope

Shell Utils exposes two functions:

- `getShellLabel` returns a display label for a shell identifier.
- `getShellIcon` returns the React component associated with a shell identifier, when one is defined.

Both functions accept an optional string and normalize non-empty input to uppercase before consulting the shared shell metadata. This makes lookups case-insensitive for the supported shell identifiers while preserving a useful fallback for unknown values.

## Architecture Overview

Shell Utils is a thin adapter over the shared shell-type catalog. It does not define shell values or icon assets itself.

```mermaid
flowchart LR
    Caller["Frontend caller"] --> Utils["Shell Utils"]
    Utils --> Normalize["Normalize identifier to uppercase"]
    Normalize --> Labels["shellLabels"]
    Normalize --> Definitions["SHELL_TYPES"]
    Labels --> Label["Display label"]
    Definitions --> Icon["React icon component"]
    Label --> Caller
    Icon --> Caller
```

The shared catalog currently defines these shell entries:

| Identifier | Display Label | Icon Definition |
| --- | --- | --- |
| `POWERSHELL` | PowerShell | `PowershellLogoIcon` |
| `CMD` | Batch | `CmdIcon` |
| `BASH` | Bash | `BashIcon` |
| `PYTHON` | Python | `PythonLogoIcon` |
| `NUSHELL` | Nu | `NushellIcon` |
| `DENO` | Deno | `DenoIcon` |
| `SHELL` | Shell | `ShellIcon` |

The catalog is the source of truth for supported labels and icons. The utility functions only select from that catalog or apply their fallback behavior.

## Component Relationships

The module contains two independent lookup paths that share the same normalization step.

```mermaid
flowchart TD
    Input["Optional shell string"] --> Check["Is a value present?"]
    Check -->|"No"| LabelUnknown["getShellLabel returns Unknown"]
    Check -->|"No"| IconEmpty["getShellIcon returns undefined"]
    Check -->|"Yes"| Uppercase["Convert to uppercase"]
    Uppercase --> LabelLookup["Look up shellLabels"]
    Uppercase --> DefinitionLookup["Find matching SHELL_TYPES entry"]
    LabelLookup --> LabelResult["Known label or original input"]
    DefinitionLookup --> IconResult["Icon component or undefined"]
```

## Public Functions

### `getShellLabel`

```typescript
function getShellLabel(shellType?: string): string
```

`getShellLabel` produces a label suitable for visible UI text.

Behavior:

1. If `shellType` is missing or otherwise falsy, it returns `Unknown`.
2. Otherwise, it uppercases the value for the catalog lookup.
3. If the normalized value exists in `shellLabels`, it returns the catalog label.
4. If no label is registered, it returns the original input unchanged.

Returning the original input for an unrecognized non-empty value preserves information from newer or externally supplied shell types instead of replacing it with a generic value.

Examples:

```typescript
getShellLabel('bash');
// 'Bash'

getShellLabel('PoWeRsHeLl');
// 'PowerShell'

getShellLabel('custom-shell');
// 'custom-shell'

getShellLabel();
// 'Unknown'
```

### `getShellIcon`

```typescript
function getShellIcon(
  shellType?: string,
): React.ComponentType<{ className?: string }> | undefined
```

`getShellIcon` resolves the icon component for a shell type.

Behavior:

1. If `shellType` is missing or otherwise falsy, it returns `undefined`.
2. Otherwise, it uppercases the value.
3. It searches `SHELL_TYPES` for an entry whose `id` matches the normalized value.
4. It returns that entry's `icon`, or `undefined` when no entry matches.

The returned component accepts an optional `className`, allowing callers to apply the same styling mechanism used by other React icons.

```typescript
const ShellIcon = getShellIcon('bash');

if (ShellIcon) {
  return <ShellIcon className="h-4 w-4" />;
}

return null;
```

## Data Flow

The normal lookup path is deterministic and side-effect free. No network request, storage access, mutation, or asynchronous operation occurs.

```mermaid
sequenceDiagram
    participant View as "UI component"
    participant Utils as "Shell Utils"
    participant Catalog as "Shared shell catalog"
    View->>Utils: getShellLabel(shellType)
    Utils->>Utils: Normalize identifier
    Utils->>Catalog: Read shellLabels[normalized]
    Catalog-->>Utils: Label or no match
    Utils-->>View: Display label
    View->>Utils: getShellIcon(shellType)
    Utils->>Utils: Normalize identifier
    Utils->>Catalog: Find matching SHELL_TYPES entry
    Catalog-->>Utils: Icon or no match
    Utils-->>View: React component or undefined
```

## Fallback and Compatibility Behavior

The two functions deliberately use different fallback values because they serve different presentation needs:

| Input Condition | `getShellLabel` | `getShellIcon` |
| --- | --- | --- |
| Missing or falsy input | `Unknown` | `undefined` |
| Known identifier, any letter case | Catalog label | Catalog icon |
| Unknown non-empty identifier | Original input | `undefined` |

This asymmetry is useful in UI code. A label can still communicate an unfamiliar value, while an absent icon can be handled by conditional rendering without inventing an inappropriate visual representation.

Because normalization uses `toUpperCase()` but unknown labels return the original input, supported values are case-insensitive and unknown values retain the spelling supplied by the caller.

## Integration Guidance

Use the label utility whenever a shell identifier crosses into visible text. Avoid duplicating the shell-label map in components.

```typescript
const label = getShellLabel(shellType);
return <span>{label}</span>;
```

Use the icon utility when the icon is optional and the caller can render a fallback or omit the icon.

```typescript
const Icon = getShellIcon(shellType);

return (
  <div className="flex items-center gap-2">
    {Icon ? <Icon className="h-4 w-4" /> : null}
    <span>{getShellLabel(shellType)}</span>
  </div>
);
```

For a consistent presentation, call both utilities with the same source value. The functions independently normalize the value, so callers do not need to pre-normalize it.

## Error Handling and Edge Cases

- **Absent input:** A missing value is treated as unknown for text and as unavailable for icons.
- **Empty input:** Empty strings are falsy and follow the same behavior as absent input.
- **Case differences:** Supported values are resolved without regard to letter case.
- **Unknown values:** Labels fall back to the original string; icons remain unavailable.
- **Icon availability:** A matching shell definition is expected to contain an icon, but the optional return type allows the catalog to omit one safely.
- **Non-string runtime values:** The TypeScript signature accepts strings only. Callers should validate external data before passing it to these functions; arbitrary runtime values are not part of the supported contract.

## Testing Considerations

Tests for this module should cover the public behavior rather than the internal array traversal:

1. Each supported shell identifier resolves to the expected label.
2. Supported identifiers resolve consistently across lower-case, upper-case, and mixed-case input.
3. Missing and empty values return `Unknown` from `getShellLabel`.
4. Missing and empty values return `undefined` from `getShellIcon`.
5. An unknown non-empty value is returned unchanged by `getShellLabel`.
6. An unknown non-empty value produces `undefined` from `getShellIcon`.
7. A returned icon component accepts a `className` prop.

## Dependency and Ownership

The implementation is defined in the OpenFrame OSS Library rather than in this frontend repository. This application consumes it through the `@flamingo-stack/openframe-frontend-core` artifact.

- **Implementation source:** [`shell-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/shell-utils.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Role in this application:** Shared UI formatting and icon lookup for shell-related views

Changes to shell identifiers, labels, or icon assignments belong in the shared shell-type catalog. Changes to fallback behavior or lookup semantics belong in Shell Utils and may affect every consuming application.

## Maintenance Notes

Keep Shell Utils as a presentation adapter rather than expanding it into a second shell registry. When adding a supported shell:

1. Add the shell identifier, label, and icon to the shared shell catalog.
2. Confirm that both `shellLabels` and `SHELL_TYPES` use the same identifier.
3. Verify lower-case and mixed-case inputs through the utility functions.
4. Confirm that consuming views handle an unavailable icon safely.

This separation prevents label and icon lookups from drifting apart and keeps shell metadata reusable across the frontend.
