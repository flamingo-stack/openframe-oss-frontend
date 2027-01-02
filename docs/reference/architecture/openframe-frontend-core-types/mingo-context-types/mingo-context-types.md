# Mingo Context Types

Mingo Context Types defines the TypeScript contracts and small policy constants used to represent records selected as conversational context. It is the boundary between the Mingo context picker and store, the open-view tracker, and the `sendMessage` wire payload.

The module deliberately separates transport data from presentation metadata. A context reference sent to the backend contains only a kind and an identifier, while the client-side representation may also retain a label, description, and the page from which a record was opened.

## Purpose and Scope

Mingo Context Types provides:

- `ContextRef`, the minimal `{ type, id }` wire shape.
- `ContextRefWithLabel`, the client-side display and recent-view shape.
- `ViewPage`, the page metadata associated with an open view.
- Context-kind policy for Windows MDM profiles.
- The Fleet record-kind allowlist used by the context UI.
- Relay typename metadata needed when a raw database identifier must be converted into a GraphQL global identifier for a client-side fetch.
- Maximum sizes for selected context items and recent views.

The module does not fetch records, render chips, manage state, or construct the final message mutation. Those responsibilities belong to the picker, context store, context source fetchers, and message-sending code that consume these contracts.

## Architectural Role

Mingo Context Types sits at the type boundary of several client flows. OpenFrame record kinds are sourced from the shared frontend core chat protocol, while Mingo-specific context behavior adds the MDM profile kind and client-only metadata.

```mermaid
flowchart LR
    Protocol["Shared Chat Protocol"] -->|"OpenFrameRecordKind"| Types["Mingo Context Types"]
    Types -->|"ContextRef"| Payload["Message Payload"]
    Types -->|"ContextRefWithLabel"| Picker["Context Picker"]
    Types -->|"ContextRefWithLabel"| Recent["Recent Views Store"]
    Types -->|"ContextRefWithLabel"| Chips["Context Chips"]
    Types -->|"ViewPage"| Tracker["Open View Tracker"]
    Types -->|"Relay Typenames"| Fetch["GraphQL Chip Fetches"]
```

The shared protocol remains the source of truth for ordinary OpenFrame record kinds. Mingo Context Types extends that union only for the MDM profile case, whose availability is feature-gated.

## Core Data Model

### ContextRef

`ContextRef` is the minimal transport-compatible reference:

- `type`: a `ContextEntityKind`, which is either a shared `OpenFrameRecordKind` or the Mingo-specific `MDM_PROFILE` kind.
- `id`: the identifier expected by the relevant backend context resolver.

The module comments establish an important invariant: the backend context payload uses raw `{ type, id }` pairs. The identifier is therefore not automatically a Relay global identifier, even when a GraphQL read path later requires one.

### ContextRefWithLabel

`ContextRefWithLabel` extends `ContextRef` with client-side metadata:

| Field | Required | Meaning |
| --- | --- | --- |
| `type` | Yes | Context entity kind. |
| `id` | Yes | Stored entity identifier. |
| `label` | Yes | Display name used by chips and the development window. |
| `description` | No | Optional secondary display line. |
| `page` | No | The `ViewPage` from which the open view was created. |

`label`, `description`, and `page` are not part of the backend context reference. In particular, `page` is explicitly client-only and is never sent in the message payload.

### ViewPage

`ViewPage` records the page associated with an open view:

- `path` is the path without a trailing slash.
- `id` is the page's `?id=` value, or `null` when the page has no record identifier.

The open-view metadata lets a chat page identify the record that was visible when the user opened the chat. It preserves the opener page independently of the tab or filter that happened to be active at that time.

## Context-Kind Policy

### Shared And Mingo-Specific Kinds

`ContextEntityKind` is defined as:

```typescript
type ContextEntityKind = OpenFrameRecordKind | typeof MDM_PROFILE_CONTEXT_KIND;
```

The MDM profile constants are:

```typescript
const MDM_PROFILE_CONTEXT_KIND = 'MDM_PROFILE';
const MDM_PROFILE_RECORD_TYPE = 'mdm-profile';
```

The context kind and record type are intentionally distinct concepts. The kind identifies the context entity in the client and wire contract, while the record type is the link-oriented value used for the MDM profile record.

### Feature-Gated Availability

`isContextKindAvailable(type, windowsMdmProfiles)` is the module's only policy function. It returns `false` only when both conditions hold:

1. `type` is `MDM_PROFILE`.
2. `windowsMdmProfiles` is `false`.

All other kinds remain available regardless of the flag. This makes the feature gate narrow and prevents unrelated context types from being hidden when Windows MDM profiles are disabled.

```mermaid
flowchart TD
    Start["Candidate Context Kind"] --> Check["Is the kind MDM_PROFILE?"]
    Check -->|"No"| Allow["Available"]
    Check -->|"Yes"| Flag["Are Windows MDM profiles enabled?"]
    Flag -->|"Yes"| Allow
    Flag -->|"No"| Reject["Unavailable"]
```

### Fleet Record Kinds

`FLEET_RECORD_KINDS` contains the two shared record kinds read from Fleet:

- `POLICY`
- `QUERY`

The picker and chip behavior use this allowlist because the Fleet gateway proxy currently permits these records only for the roles supported by that path. The module keeps the list typed as a readonly array of `OpenFrameRecordKind` values.

## Identifier And Relay Handling

The module documents a temporary identifier boundary:

1. Context records are stored and sent with raw database identifiers.
2. GraphQL Relay storage is keyed by global identifiers.
3. A chip that needs a GraphQL `node(id:)` lookup re-encodes the raw identifier using the typename in `CONTEXT_RELAY_TYPENAME`.
4. When a picker receives a GraphQL node, the global identifier is decoded before the raw identifier is stored.

```mermaid
sequenceDiagram
    participant Picker as Context Picker
    participant Store as Context Store
    participant Wire as Message Payload
    participant Chip as Context Chip
    participant GraphQL as GraphQL Node Query
    Picker->>Picker: Decode global id to raw id
    Picker->>Store: Save ContextRefWithLabel with raw id
    Store->>Wire: Strip display metadata
    Wire->>Wire: Send type and raw id
    Chip->>Chip: Read raw id and context kind
    Chip->>Chip: Re-encode using relay typename
    Chip->>GraphQL: Fetch node with global id
```

### Relay Typename Map

`CONTEXT_RELAY_TYPENAME` is a partial map because not every context kind uses this GraphQL path. Its entries are:

| Context kind | Relay typename |
| --- | --- |
| `DEVICE` | `Machine` |
| `ORGANIZATION` | `Organization` |
| `KB_ARTICLE` | `KnowledgeBaseItem` |
| `KB_FOLDER` | `KnowledgeBaseItem` |
| `SCRIPT` | `Script` |
| `SCHEDULED_SCRIPT` | `ScriptSchedule` |
| `USER` | `User` |
| `INSIGHT` | `Insight` |

The absence of an entry is meaningful. REST-resolved kinds such as `POLICY`, `QUERY`, and `TICKET` use their own fetchers. `SOFTWARE` and `VULNERABILITY` also do not need an entry because their stored identifiers already match the identifier accepted by their query path.

The `INSIGHT` entry has a specific nuance: the stored value is the identifier used by the AI-agent resolver, and the chip re-encodes it as an `Insight` global handle only for the `insight(id:)` query.

## Data And Control Flows

### Selecting Context

```mermaid
flowchart TD
    Candidate["Picker Candidate"] --> Kind["Determine Context Kind"]
    Kind --> Availability["Apply Availability Policy"]
    Availability -->|"Unavailable"| Hidden["Do Not Offer or Keep"]
    Availability -->|"Available"| Ref["Build ContextRefWithLabel"]
    Ref --> Label["Attach Label and Optional Description"]
    Label --> Store["Persist in Context Store or Recent Views"]
```

The type layer supplies the shape and policy decision. The picker remains responsible for obtaining the candidate and its display metadata.

### Building A Wire Payload

```mermaid
flowchart LR
    Enriched["ContextRefWithLabel"] --> Select["Select type and id"]
    Select --> Minimal["ContextRef"]
    Minimal --> Send["sendMessage Context Payload"]
    Enriched -.->|"label, description, page stay client-side"| Client["Client Presentation State"]
```

A consumer should construct the wire shape explicitly rather than passing the enriched object through unchanged. This preserves the contract that labels, descriptions, and opener-page metadata are not sent to the backend.

### Open-View Association

`ViewPage` is attached when an open view is tracked. A recent-view entry can therefore answer two related questions without conflating them:

- Which entity is represented by the context reference?
- Which page and page-level identifier caused the view to be opened?

That distinction is useful when the same entity can appear under different tabs, filters, or route states.

## Limits And Invariants

The module exports two size limits:

| Constant | Value | Applies to |
| --- | ---: | --- |
| `CONTEXT_ITEMS_MAX` | `10` | The maximum number of context items. |
| `RECENT_VIEWS_MAX` | `5` | The maximum number of recent open views. |

Consumers should enforce these limits at the state-management or UI boundary. The type definitions themselves do not truncate arrays or throw when a limit is exceeded.

Key invariants are:

- Every `ContextRef` has both a kind and an identifier.
- Every displayable enriched reference has a non-empty-shaped `label` field according to the TypeScript contract.
- `page` is optional and never belongs in the wire payload.
- Context identifiers are raw IDs at the storage and message boundary unless a consumer explicitly converts them for Relay.
- MDM profile availability is controlled only by the Windows MDM feature flag.
- The shared chat protocol owns the ordinary OpenFrame record-kind vocabulary.

## Extension Guidance

Adding a new ordinary context kind should begin in the shared chat protocol's OpenFrame record-kind table. The context source configuration should then provide the kind's label, icon, and fetcher. The typed fetcher registry uses `Record<OpenFrameRecordKind, ...>`, so a missing source entry is intended to become a compile-time error.

For a new kind, decide separately whether it needs a Relay typename entry:

1. Add it to `CONTEXT_RELAY_TYPENAME` only if its chip fetch uses a Relay global identifier.
2. Leave it out when the kind is resolved through a REST fetcher or already uses the query's required identifier format.
3. Preserve raw-ID storage and wire behavior until the backend supports global IDs end to end.

A new Mingo-only kind should follow the MDM profile pattern only when it is genuinely outside the shared OpenFrame record-kind vocabulary. It must also be included in availability policy and in the relevant context source configuration.

## Operational Example

The following example shows the intended distinction between a display object and a message reference:

```typescript
const selected: ContextRefWithLabel = {
  type: 'DEVICE',
  id: 'device-raw-id',
  label: 'Office MacBook',
  description: 'macOS device',
  page: {
    path: '/devices/detail',
    id: 'device-raw-id',
  },
};

const wireReference: ContextRef = {
  type: selected.type,
  id: selected.id,
};
```

The example keeps presentation fields for the picker and recent-view experience while producing the minimal `{ type, id }` shape expected by the message payload.

## Source Reference

The implementation is in [`context-types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/context-types.ts) in the OpenFrame OSS Frontend repository.
