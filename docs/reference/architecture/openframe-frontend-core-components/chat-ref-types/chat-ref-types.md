# Chat Ref Types

The Chat Ref Types module defines the `ChatRef` contract used to describe a chat-linked record before the record row or card is available. It gives host applications a stable, renderer-independent description of an entity referenced by the `chat-protocol/record-link` URI.

The module is intentionally small and declarative. It does not know the set of supported entity types, resolve records, render cards, or compose URLs. The OpenFrame OSS Frontend host supplies those policies and provides the renderer used by chat message components.

## Module Source and Ownership

`ChatRef` is defined by the OpenFrame OSS Library and consumed at runtime by applications in OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` package.

Source: [chat-ref.types.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-ref.types.ts)

The dependency is published as `@flamingo-stack/openframe-frontend-core`, pinned for this repository to the package preview version recorded in the repository ecosystem metadata.

## Purpose and Design Boundaries

`ChatRef` represents the information that a record card or chip can draw while a referenced record is being resolved or before its complete row arrives. The contract separates portable record identity from host-specific presentation policy:

- **Identity** is carried by `type` and `id`.
- **Source information** is carried by the optional `sourceRepo` field.
- **Presentation fallbacks** are carried by `title`, `url`, and optional `preview` data.
- **Navigation ownership** is represented by `targetPlatform` and `clickupUrl` when applicable.
- **Host-specific enrichment** is carried by the open-ended `metadata` map.
- **Entity vocabulary and rendering** remain the responsibility of the host application.

This boundary allows the shared library to support new record types without embedding a list of entity kinds or importing host-specific card implementations.

## Architecture Overview

```mermaid
flowchart LR
    Protocol["chat-protocol/record-link"] --> Composer["Host composer"]
    Composer --> Ref["ChatRef"]
    Ref --> Renderer["Host entity renderer"]
    Renderer --> Card["Record card or chip"]
    Ref --> Fallback["Title and URL fallback"]
    Fallback --> Card
```

The protocol identifies a record URI. The host composer turns the protocol information and any available source-part data into a `ChatRef`. A host-provided renderer then decides whether and how to display the entity. If the renderer cannot handle the entity, the title and URL remain available for fallback rendering.

## Data Model

### Required Identity Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | `string` | Opaque document type from the host's RAG configuration, such as `webinar` or `customer_interview`. The shared library does not validate or interpret the vocabulary. |
| `id` | `string` | Opaque primary-key value for the referenced record. |
| `title` | `string` | Display title and fallback label when the host renderer returns no entity-specific view. |
| `url` | `string \| null` | Resolved external URL, or `null` when the entity has no public link. |

### Optional Source and Navigation Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `sourceRepo` | `string` | Optional `RagTableConfig.id` associated with the source row. It drives host-side icon and label lookup. It is derived in memory and is not carried on the wire. |
| `targetPlatform` | `string \| null` | Platform owning `url`, as answered by the host composer. It is derived in memory and is not carried on the wire. |
| `clickupUrl` | `string \| null` | The ClickUp task address supplied by the record row. It is used by record menus and is never composed by the shared library. |

### Optional Display and Enrichment Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `date` | `string` | Optional ISO date for the entity's canonical time. |
| `preview` | `string` | Optional PII-sanitized hover-preview text. |
| `metadata` | `Record<string, unknown>` | Optional keyed map of type-specific values that the host renderer may use. |

## Type Contract

The interface has four required properties and six optional properties. `url` is required even when no public URL exists, so callers must explicitly represent the unavailable-link case with `null` rather than omitting the property.

```typescript
export interface ChatRef {
  type: string;
  sourceRepo?: string;
  id: string;
  title: string;
  url: string | null;
  targetPlatform?: string | null;
  clickupUrl?: string | null;
  date?: string;
  preview?: string;
  metadata?: Record<string, unknown>;
}
```

The complete inline documentation for each property is maintained in the [source definition](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-ref.types.ts).

## Data Flow

```mermaid
flowchart TD
    Link["Record-link URI"] --> Match["Match source message part by URI"]
    Match --> Known["Collect known record fields"]
    Known --> Build["Build in-memory ChatRef"]
    Build --> Decide{{"Host renderer supports type?"}}
    Decide -->|"Yes"| Entity["Render entity-specific card or chip"]
    Decide -->|"No"| Fallback["Render title and available URL"]
    Build --> Hover["Use sanitized preview when present"]
```

The source contract documents that the title and URL should come from the message's source part with the same URI when available; otherwise, the link label supplies the fallback title. The interface itself does not implement that matching or fallback algorithm. It only carries the result for downstream consumers.

## Component Interaction

```mermaid
sequenceDiagram
    participant Protocol as Chat protocol
    participant Host as Host composer
    participant Ref as ChatRef value
    participant Renderer as Host renderer
    participant UI as Card or chip
    Protocol->>Host: Provide record-link reference
    Host->>Host: Resolve matching source-part data
    Host->>Ref: Assemble identity and display fields
    Host->>Renderer: Pass ChatRef to entity renderer
    Renderer-->>UI: Return entity-specific view or no view
    alt Renderer returns a view
        UI-->>Ref: Display resolved entity
    else Renderer returns no view
        Host-->>UI: Use title and URL fallback
    end
```

## Field Semantics and Invariants

### Opaque Entity Types

`type` is a host-owned string. The shared library must treat it as opaque: it must not assume that all hosts support the same entity types, and it must not use a hard-coded type-to-renderer table. A host may add or rename document types without changing this interface.

### Stable Record Identity

`id` is also opaque to the shared library. Consumers should preserve it as a string, including values that look numeric, contain prefixes, or originate from an external system. Combining `type` and `id` gives the host enough information to distinguish records across entity vocabularies.

### URL Nullability

A `null` `url` means that the entity has no resolved public link. Consumers should avoid manufacturing a URL from `type` or `id`. When `url` is present, `targetPlatform` can identify the platform that owns it.

### Derived In-Memory Properties

`sourceRepo`, `targetPlatform`, and `clickupUrl` describe information useful to the in-memory UI model. The source contract explicitly identifies these values as derived or row-provided rather than wire fields. Serialization code should not assume that they are present in protocol payloads.

### Metadata Extensibility

`metadata` is deliberately typed as `Record<string, unknown>`. This preserves type-specific data without coupling the shared contract to every host entity schema. Renderers should narrow or validate values before using them, and should tolerate absent or unfamiliar keys.

### Safe Preview Content

`preview` is intended for hover display and must contain PII-sanitized text. Producers are responsible for sanitization; renderers should not treat this field as an authorization boundary or as a substitute for source-level access control.

## Runtime Process

```mermaid
flowchart TD
    Start["Chat message contains record link"] --> Uri["Read record-link URI"]
    Uri --> Source["Look for source part with same URI"]
    Source --> Identity["Set type and id"]
    Identity --> Display["Set title and nullable URL"]
    Display --> Extras["Attach derived fields and metadata when known"]
    Extras --> Ref["Expose ChatRef to host renderer"]
    Ref --> Supported{{"Known entity type?"}}
    Supported -->|"Yes"| Specific["Render host-specific entity"]
    Supported -->|"No"| Generic["Render generic fallback"]
```

The process is a host responsibility around the `ChatRef` value. The module does not perform network requests, record lookup, URL resolution, or rendering.

## Integration Guidance

### Creating a Reference

A producer should populate the required fields even when only partial information is available. In particular, use `null` for an unresolved or unavailable URL and keep the record identifier as an opaque string.

```typescript
const reference: ChatRef = {
  type: "webinar",
  id: "event-42",
  title: "Customer Operations Webinar",
  url: "https://example.invalid/events/event-42",
  sourceRepo: "events",
  targetPlatform: "events",
  preview: "Agenda and speaker details",
  metadata: {
    status: "scheduled",
  },
};
```

The URL in this example is illustrative only. Production code must use a URL resolved by the host's record and navigation policies.

### Rendering a Reference

Host renderers should follow this order:

1. Use `type` to select host-owned rendering behavior.
2. Use `id` to identify the record within that type.
3. Read only the metadata keys supported by that renderer.
4. Use `title`, `url`, and optionally `preview` for fallback presentation.
5. Treat unknown types and missing optional fields as normal states rather than errors.

The chat component that accepts the renderer is outside this module's implementation boundary. The source contract identifies the host renderer as the integration point.

### Handling Unknown Types

Unknown `type` values are expected because the host owns the type vocabulary. A renderer should return no entity-specific view, or use a generic record presentation, instead of rejecting the entire chat message. The required `title` and nullable `url` fields make that fallback possible.

## Dependency and Ownership Boundaries

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend app"] --> Package["@flamingo-stack/openframe-frontend-core"]
    Package --> Contract["ChatRef interface"]
    App --> HostPolicy["Host entity vocabulary and renderer"]
    HostPolicy --> Contract
    Contract --> ChatUI["Cards, chips, and message views"]
```

- The shared package owns the structural contract.
- The application owns entity vocabulary, record resolution, source configuration, and rendering policy.
- Chat UI components consume the resulting value but should not infer unsupported entity semantics.
- Protocol data and derived UI data should remain distinguishable when values are serialized or hydrated.

## Failure Modes and Defensive Behavior

| Situation | Recommended behavior |
| --- | --- |
| The entity type is unknown | Use a generic fallback based on `title` and `url`, or omit the specialized card. |
| The URL is unavailable | Render a non-navigable title or chip; do not synthesize a URL. |
| Optional source information is absent | Use default icon and label behavior supplied by the host. |
| Metadata contains unfamiliar keys | Ignore unsupported keys and preserve the rest of the reference. |
| Preview text is absent | Omit hover preview rather than deriving unsanitized content. |
| A source row has not arrived | Render from the available link label and other known fields. |
| A value is present with an unexpected shape in `metadata` | Validate or narrow it at the renderer boundary before use. |

## Testing Considerations

Tests for code that produces or consumes `ChatRef` should cover:

- Every required field is present, including `url: null` for records without public links.
- Entity types remain opaque and are passed through unchanged.
- String identifiers are not coerced into numbers.
- Unknown entity types reach fallback rendering.
- Missing optional fields do not prevent card or chip rendering.
- `sourceRepo`, `targetPlatform`, and `clickupUrl` are treated as derived or row-provided data.
- Preview text is sanitized before it is placed in a `ChatRef`.
- Renderer-specific metadata is narrowed before access.

Because `ChatRef` is an interface with no runtime implementation, runtime validation belongs at boundaries that receive untrusted data, such as protocol adapters, API responses, or persisted state hydration.

## Maintenance Notes

When extending `ChatRef`, preserve the module's separation between shared structure and host policy. Prefer adding optional fields only when they represent broadly useful, renderer-independent information. Avoid adding a union of entity types, platform-specific URL construction, or component references to this contract; those changes would make the shared library dependent on host vocabulary and presentation.

For the authoritative field comments and current definition, refer to [chat-ref.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-ref.types.ts).
