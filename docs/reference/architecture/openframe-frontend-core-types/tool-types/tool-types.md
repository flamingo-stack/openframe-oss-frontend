# Tool Types

The Tool Types module is the shared vocabulary for identifying platform tools. It defines the canonical tool identifiers used by the OpenFrame frontend ecosystem and pairs each identifier with the human-readable label shown in the interface. Keeping these values in one module prevents badges, icons, directory-sync records, and other tool-aware components from drifting apart.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by this repository's web application.

## Module Location and Ownership

The implementation lives in the OpenFrame OSS Library rather than this repository:

- **Source file:** `openframe-frontend-core/src/types/tool.types.ts`
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source:** [Tool Types implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/tool.types.ts)
- **Primary consumers named by the source:** `ToolBadge`, `ToolIcon`, and any component that needs tool type information

This repository consumes the package through the pinned package-preview dependency recorded for the frontend application. The module therefore acts as a library-owned contract shared by the application's UI and data integrations.

## Responsibilities

The Tool Types module has two responsibilities:

1. **Define the accepted identifiers.** `ToolTypeValues` is a `const` object whose values are string literals. The derived `ToolType` union contains exactly those values.
2. **Define presentation labels.** `toolLabels` maps every `ToolType` to the label intended for display.

It deliberately does not contain rendering logic, icons, connection behavior, API calls, or tool configuration. Those concerns remain in the components and utilities that consume this contract.

## Architecture Overview

```mermaid
flowchart LR
    Source["Tool Types Source"] --> Values["ToolTypeValues"]
    Values --> Union["ToolType Union"]
    Values --> Labels["toolLabels"]
    Union --> Consumers["TypeScript Consumers"]
    Labels --> Consumers
    Consumers --> Badge["Tool Badge"]
    Consumers --> Icon["Tool Icon"]
    Consumers --> Records["Tool-Aware Records"]
```

The object is the runtime source of truth, while the derived union is the compile-time source of truth. The label map is a second runtime export constrained by the union, so adding an identifier requires a corresponding display label.

## Canonical Tool Identifiers

`ToolTypeValues` contains the following identifiers:

| Identifier | Display Label | Typical Meaning |
| --- | --- | --- |
| `FLEET_MDM` | Fleet | Fleet device-management integration |
| `MESHCENTRAL` | MeshCentral | MeshCentral remote-management integration |
| `AUTHENTIK` | Authentik | Authentik identity provider |
| `OPENFRAME` | OpenFrame | Core OpenFrame platform integration |
| `OPENFRAME_CHAT` | OpenFrame Chat | OpenFrame chat experience |
| `OPENFRAME_CLIENT` | OpenFrame Client | OpenFrame client application |
| `OPENFRAME_RMM` | RMM | OpenFrame remote-monitoring and management surface |
| `OSQUERY` | Osquery | Osquery system-query integration |
| `SYSTEM` | System | System-generated or platform-level records |
| `MICROSOFT_365` | Microsoft 365 | Microsoft 365 directory tenant |
| `GOOGLE_WORKSPACE` | Google Workspace | Google Workspace directory tenant |

The last two identifiers are explicitly aligned with the gateway's `DirectoryProvider` identifiers. This allows directory-sync log rows to resolve through the same tool vocabulary as other tool-aware records.

## Type Contract

The implementation derives the public union from the values object:

```typescript
export const ToolTypeValues = {
  FLEET_MDM: 'FLEET_MDM',
  MESHCENTRAL: 'MESHCENTRAL',
  AUTHENTIK: 'AUTHENTIK',
  OPENFRAME: 'OPENFRAME',
  OPENFRAME_CHAT: 'OPENFRAME_CHAT',
  OPENFRAME_CLIENT: 'OPENFRAME_CLIENT',
  OPENFRAME_RMM: 'OPENFRAME_RMM',
  OSQUERY: 'OSQUERY',
  SYSTEM: 'SYSTEM',
  MICROSOFT_365: 'MICROSOFT_365',
  GOOGLE_WORKSPACE: 'GOOGLE_WORKSPACE',
} as const;

export type ToolType = (typeof ToolTypeValues)[keyof typeof ToolTypeValues];
```

The `as const` assertion preserves each property value as a string literal instead of widening it to `string`. The indexed access expression then produces a union equivalent to:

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
  | 'GOOGLE_WORKSPACE';
```

This pattern provides both safe runtime values and strict compile-time checking. Consumers should reference `ToolTypeValues` instead of repeating string literals, and should use `ToolType` for function parameters, component properties, and stored tool identifiers.

## Label Contract

`toolLabels` is declared as `Record<ToolType, string>`:

```typescript
export const toolLabels: Record<ToolType, string> = {
  FLEET_MDM: 'Fleet',
  MESHCENTRAL: 'MeshCentral',
  AUTHENTIK: 'Authentik',
  OPENFRAME: 'OpenFrame',
  OPENFRAME_CHAT: 'OpenFrame Chat',
  OPENFRAME_CLIENT: 'OpenFrame Client',
  OPENFRAME_RMM: 'RMM',
  OSQUERY: 'Osquery',
  SYSTEM: 'System',
  MICROSOFT_365: 'Microsoft 365',
  GOOGLE_WORKSPACE: 'Google Workspace',
};
```

The record type makes the identifier set exhaustive at compile time. If a new value is added to `ToolTypeValues` but omitted from `toolLabels`, TypeScript reports the incomplete mapping. Conversely, labels may change independently of identifiers when product terminology changes.

## Data and Presentation Flow

```mermaid
flowchart TD
    Input["Tool Identifier"] --> Validate["ToolType Check"]
    Validate --> Lookup["toolLabels Lookup"]
    Lookup --> Display["Human-Readable Label"]
    Validate --> Classification["Tool-Aware Classification"]
    Classification --> Badge["Badge or Icon Selection"]
    Classification --> Log["Directory or System Log Row"]
```

A consumer receives or derives a tool identifier, treats it as a `ToolType`, and uses the label map only at the presentation boundary. This keeps machine-facing identifiers stable while allowing display text to remain user-friendly.

## Component Interaction

```mermaid
sequenceDiagram
    participant Record as Tool-Aware Record
    participant Consumer as UI Consumer
    participant Types as Tool Types Module
    participant View as Rendered View
    Record->>Consumer: Provide tool identifier
    Consumer->>Types: Read ToolTypeValues or accept ToolType
    Consumer->>Types: Resolve toolLabels identifier
    Types-->>Consumer: Return display label
    Consumer->>View: Render label and tool-specific presentation
```

The module does not control the rendering lifecycle. It supplies the shared values and labels that consumers use while rendering their own UI.

## Integration Boundaries

### Tool Badges and Icons

Tool badges and icons can use the canonical identifiers to select consistent visual treatment. A component should compare against `ToolTypeValues` rather than embedding equivalent string literals. The label map supplies accessible or visible text when the visual treatment alone is insufficient.

### Directory Synchronization

`MICROSOFT_365` and `GOOGLE_WORKSPACE` use the same identifiers as the gateway directory-provider contract. This alignment is important for directory-sync log rows: a record produced by the gateway can be classified and labeled by the frontend without a translation table specific to the UI.

### System and OpenFrame Records

`SYSTEM`, `OPENFRAME`, `OPENFRAME_CHAT`, `OPENFRAME_CLIENT`, and `OPENFRAME_RMM` distinguish platform-generated records and OpenFrame surfaces from external integrations. Consumers can use these values for filtering, grouping, icon selection, or activity presentation without changing the underlying record shape.

### Device and Tool Data

The broader frontend type tree includes device and tool-related records, including tool connections and unsupported-tool representations. Those records should use this module's vocabulary when they expose a recognized tool type. Unknown or unsupported values should be handled at the consuming boundary rather than added to this module without an accompanying platform contract.

## Extension and Maintenance Flow

```mermaid
flowchart TD
    Requirement["New Tool or Provider"] --> Contract["Confirm Canonical Identifier"]
    Contract --> ValuesEdit["Add to ToolTypeValues"]
    ValuesEdit --> TypeCheck["ToolType Union Updates"]
    TypeCheck --> LabelEdit["Add toolLabels Entry"]
    LabelEdit --> ConsumersReview["Review Consumer Behavior"]
    ConsumersReview --> Tests["Run Type Checks and Tests"]
    Tests --> Release["Release Shared Library"]
```

When extending the module:

1. Confirm that the identifier belongs in the shared platform vocabulary and matches any upstream provider or gateway enum.
2. Add the identifier and value to `ToolTypeValues`.
3. Add the corresponding human-readable entry to `toolLabels`.
4. Search consumers for exhaustive switches, icon registries, filters, and serialization assumptions.
5. Update tests and release the library package before relying on the new value in application code.

Do not change an existing identifier merely to improve its display wording. Identifiers can be persisted, transmitted, or compared across services; change the label when only presentation needs to change.

## Usage Guidelines

- Import the shared values and type from the frontend-core package instead of duplicating a local union.
- Use `ToolTypeValues.FLEET_MDM`-style constants for runtime comparisons.
- Use `ToolType` in public TypeScript signatures.
- Use `toolLabels[toolType]` at the presentation boundary.
- Keep labels concise and suitable for badges, tables, logs, and accessible text.
- Treat identifier spelling and casing as part of the cross-service contract.
- Update all exhaustive mappings when a new tool type is introduced.
- Preserve a clear distinction between a tool identifier and its display label.

## Failure Modes and Diagnostics

| Situation | Likely Cause | Recommended Action |
| --- | --- | --- |
| TypeScript reports a missing `toolLabels` property | A new value was added without a label | Add the missing label entry |
| A tool renders as an unknown label | The consumer received an unrecognized or stale identifier | Verify package versions and upstream contracts |
| Directory-sync rows do not resolve to a label | Provider identifiers differ between gateway and frontend | Align the canonical identifier with the directory-provider contract |
| A switch does not handle a new tool | Consumer logic predates the vocabulary change | Update the switch, icon mapping, filter, or serializer |
| A label change breaks snapshots or visual tests | UI text is asserted downstream | Update affected expectations while preserving the identifier |

## Summary

Tool Types is a small but foundational contract module. `ToolTypeValues` centralizes runtime identifiers, `ToolType` provides a strict union for TypeScript APIs, and `toolLabels` converts those identifiers into stable presentation text. Together they give OpenFrame components a consistent way to classify, display, and extend tool-aware data across integrations, directory synchronization, logs, badges, and icons.
