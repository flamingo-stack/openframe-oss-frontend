# Types Tool

The Types Tool module is the shared type-definition boundary for tool identities in OpenFrame. It provides one immutable value map for the supported tool identifiers and one display-label map for presenting those identifiers in user interfaces.

The module is implemented by the OpenFrame Frontend Core library and is consumed at runtime by applications in the OpenFrame OSS Frontend repository. Its definitions are intentionally small, but they establish a platform-wide contract used by tool badges, tool icons, log presentation, tenant-directory integrations, and other features that need to classify or name a tool.

## Module Scope

The Types Tool module contains two exported components:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ToolTypeValues` | Constant object | Defines the canonical string identifiers for supported tools. |
| `toolLabels` | Record | Maps every canonical tool identifier to its human-readable label. |

The source of truth is [`tool.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/tool.types.ts) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Architectural Role

The module sits between tool-producing integrations and tool-presenting UI components. Producers should exchange the canonical values from `ToolTypeValues`; presentation code should use `toolLabels` instead of duplicating label strings.

```mermaid
flowchart LR
    Sources["Tool sources and integrations"] --> Values["ToolTypeValues"]
    Values --> Contract["Canonical ToolType contract"]
    Contract --> Presentation["Tool presentation and classification"]
    Labels["toolLabels"] --> Presentation
    Presentation --> UI["Badges, icons, logs, and tenant views"]
```

This separation keeps identifiers stable for data exchange while allowing display wording to remain a presentation concern.

## Canonical Tool Identifiers

`ToolTypeValues` is declared with `as const`. Each property therefore retains its literal string type, and the resulting `ToolType` union is derived from the object values rather than maintained separately.

The current identifiers are:

| Identifier | Display Label | Typical Meaning |
| --- | --- | --- |
| `FLEET_MDM` | Fleet | Fleet device-management integration. |
| `MESHCENTRAL` | MeshCentral | MeshCentral remote-management integration. |
| `AUTHENTIK` | Authentik | Authentik identity integration. |
| `OPENFRAME` | OpenFrame | Core OpenFrame platform tooling. |
| `OPENFRAME_CHAT` | OpenFrame Chat | OpenFrame chat functionality. |
| `OPENFRAME_CLIENT` | OpenFrame Client | OpenFrame client-facing tooling. |
| `OPENFRAME_RMM` | RMM | OpenFrame remote-management functionality. |
| `OSQUERY` | Osquery | Osquery system-query tooling. |
| `SYSTEM` | System | System-generated or platform-level activity. |
| `MICROSOFT_365` | Microsoft 365 | Microsoft 365 directory tenant integration. |
| `GOOGLE_WORKSPACE` | Google Workspace | Google Workspace directory tenant integration. |

The final two identifiers align with the directory-provider identifiers used by tenant management. This allows directory synchronization log rows to resolve to the same shared tool taxonomy as other platform events.

## Type Contract

The module derives the `ToolType` union from `ToolTypeValues`:

```typescript
type ToolType = (typeof ToolTypeValues)[keyof typeof ToolTypeValues]
```

Conceptually, the union is equivalent to:

```typescript
type ToolType =
  | 'FLEET_MDM'
  | 'MESHCENTRAL'
  | 'AUTHENTIK'
  | 'OPENFRAME'
  | 'OPENFRAME_CHAT'
  | 'OPENFRAME_CLIENT'
  | 'OPENFRAME_RMM'
  | 'OSQUERY'
  | 'SYSTEM'
  | 'MICROSOFT_365'
  | 'GOOGLE_WORKSPACE'
```

Because the union is derived, adding or removing an identifier in `ToolTypeValues` automatically changes the accepted `ToolType` values. The `toolLabels` declaration is typed as `Record<ToolType, string>`, so TypeScript requires a label for every supported value and rejects labels for unknown values.

## Label Resolution Flow

Consumers should preserve the canonical value through data and state layers, then resolve a label at the presentation boundary.

```mermaid
flowchart TD
    Input["Tool identifier"] --> Validate["Constrain to ToolType"]
    Validate --> Lookup["Read toolLabels"]
    Lookup --> Render["Render human-readable label"]
    Render --> User["User-facing tool name"]
```

This flow avoids coupling API or storage values to localized or product-facing wording. For example, `OPENFRAME_RMM` remains stable as an identifier while the UI presents it as `RMM`.

## Component Interaction

```mermaid
sequenceDiagram
    participant Producer as Tool producer
    participant Values as ToolTypeValues
    participant Consumer as Tool consumer
    participant Labels as toolLabels
    participant View as UI view
    Producer->>Values: Select canonical identifier
    Values-->>Consumer: Provide ToolType-compatible value
    Consumer->>Labels: Resolve display label
    Labels-->>Consumer: Return human-readable string
    Consumer->>View: Render label and tool-specific presentation
```

`ToolTypeValues` and `toolLabels` are independent exports, but they are coupled by the `ToolType` key space. The canonical values define the valid keys; the label record defines how those keys are presented.

## Integration Boundaries

The Types Tool module is a library-provided contract rather than a page, route, or state store. It has no network calls, persistence, side effects, or runtime initialization. Its consumers are expected to provide any required validation of untrusted input before treating a value as `ToolType`.

The module supports several integration boundaries:

- **Tool badges and icons:** use the canonical type to select a visual representation and the label map for accessible or visible text.
- **Log presentation:** resolve tool identifiers on log rows without rewriting source data.
- **Tenant directory management:** use `MICROSOFT_365` and `GOOGLE_WORKSPACE` consistently with directory-provider identifiers.
- **Cross-feature contracts:** share one union across components instead of recreating tool-specific string unions.

```mermaid
flowchart TD
    Event["Tool event or directory row"] --> Identifier["Canonical tool identifier"]
    Identifier --> Badge["Tool badge or icon"]
    Identifier --> Log["Log presentation"]
    Identifier --> Tenant["Tenant management presentation"]
    Badge --> Label["toolLabels lookup"]
    Log --> Label
    Tenant --> Label
```

## Usage Guidance

### Selecting A Tool Type

Use `ToolTypeValues` when constructing a value in application code. This prevents spelling differences between producers and consumers.

```typescript
const toolType = ToolTypeValues.OPENFRAME_RMM
```

### Rendering A Label

Use `toolLabels` at the presentation boundary.

```typescript
const label = toolLabels[toolType]
```

### Handling External Input

Values received from an API, log payload, URL, or directory provider should not be assumed to be valid merely because they are strings. Validate or normalize external input before using it as a `ToolType` key. If the input may be unknown, provide an explicit fallback rather than indexing the label map with an unchecked value.

```typescript
function labelForToolType(value: string): string {
  if (value in toolLabels) {
    return toolLabels[value as ToolType]
  }

  return 'Unknown tool'
}
```

The exact fallback policy belongs to the consuming feature. The Types Tool module only defines the supported values and their standard labels.

## Invariants

The following invariants are central to the module:

1. Every value in `ToolTypeValues` is a canonical tool identifier.
2. Every canonical identifier has exactly one entry in `toolLabels`.
3. Display labels are not used as protocol identifiers.
4. The key space of `toolLabels` is the `ToolType` union.
5. Directory-provider identifiers must remain aligned with the corresponding tenant-management contract.
6. Consumers should not duplicate the identifier list or label map locally.

## Extension Procedure

When introducing a new tool type:

1. Add a new uppercase identifier to `ToolTypeValues`.
2. Confirm that the value is the canonical identifier expected by the producing integration.
3. Add the matching human-readable entry to `toolLabels`.
4. Update tool badges, icons, log renderers, tenant views, or other consumers that need tool-specific behavior.
5. Add or update tests in the consuming feature for the new identifier and label.
6. Check that serialized data, directory-provider values, and visual labels remain distinct and compatible.

Because `toolLabels` is a complete `Record<ToolType, string>`, omitting the label should produce a compile-time error. That type-level check is an important safeguard when extending the taxonomy.

## Testing Considerations

Tests for consumers of this module should verify both contract and presentation behavior:

- A supported identifier selects the expected tool-specific icon or badge.
- Each supported identifier resolves to its expected label.
- Unknown external values follow the consumer's fallback behavior.
- Directory log rows using Microsoft 365 or Google Workspace identifiers resolve correctly.
- The canonical identifier, rather than the display label, is used in requests, state, and event payloads.

The module itself is data-only and does not require lifecycle or integration setup. Most behavioral coverage should therefore live with the components that consume the type and label maps.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes the Types Tool implementation through the `@flamingo-stack/openframe-frontend-core` package. The repository ecosystem records this dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

At runtime, the consuming application assembles the library's shared type and presentation contracts with its own feature modules. The Types Tool module does not publish an endpoint or an executable service; it contributes compile-time constraints and shared display metadata to those applications.

## Summary

The Types Tool module is the single source of truth for tool classification in the OpenFrame frontend ecosystem. `ToolTypeValues` defines stable identifiers, the derived `ToolType` union constrains usage, and `toolLabels` translates those identifiers into user-facing names. Together they prevent taxonomy drift across tool badges, icons, logs, tenant management, and other platform surfaces.
