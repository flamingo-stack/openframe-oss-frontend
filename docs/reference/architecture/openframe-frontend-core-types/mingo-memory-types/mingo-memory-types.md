# Mingo Memory Types

The Mingo Memory Types module defines the shared TypeScript contracts for representing, filtering, paginating, and auditing memories used by Mingo. It is a domain-model layer rather than a data-access implementation: the interfaces describe the shape of memory records and the lifecycle metadata exchanged by memory APIs, hooks, and user interfaces.

The source is [`memory-types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-types.ts).

## Purpose and Responsibilities

Mingo Memory Types provides a stable vocabulary for four related concerns:

- **Memory identity and content**: `MemoryEntry` describes the current, user-visible memory.
- **Scope and ownership**: `MemoryScope`, `MemoryOrganization`, and `MemoryActor` express where a memory applies and who created or changed it.
- **Lifecycle and audit history**: `MemoryStatus`, `MemoryAction`, `MemoryChange`, and `MemoryRevision` describe state, permitted operations, and historical versions.
- **API query results**: `MemoryFilter`, `MemoryScopeInput`, `MemoryPageInfo`, `MemoryEntriesPage`, and `MemoryHistoryPage` define filtering, scope selection, and cursor-based pagination.

The module intentionally contains no network calls, persistence logic, UI components, or state management. Consumers are responsible for validating external data and implementing the operations represented by these contracts.

## Module Architecture

The model is organized around a memory entry. Supporting types describe its scope, author, source attribution, targets, and revisions. Query types wrap entries and revisions for API responses.

```mermaid
flowchart TD
    Entry["MemoryEntry"] --> Scope["MemoryScope"]
    Entry --> Actor["MemoryActor"]
    Entry --> Source["MemorySource"]
    Entry --> Target["MemoryTarget"]
    Entry --> Candidate["Candidate Suggestion"]
    Scope --> Organization["MemoryOrganization"]
    Source --> Actor
    Entry --> Revision["MemoryRevision"]
    Filter["MemoryFilter"] --> EntryPage["MemoryEntriesPage"]
    EntryPage --> PageInfo["MemoryPageInfo"]
    HistoryPage["MemoryHistoryPage"] --> Revision
    HistoryPage --> PageInfo
```

`MemoryEntry` is the aggregate consumed by memory lists and detail views. `MemoryRevision` is the historical representation of a change and is returned separately through `MemoryHistoryPage`, allowing current memory display and audit history to evolve independently.

## Domain Vocabulary

### Memory Kinds

`MemoryKind` distinguishes the two supported semantic forms:

- `RULE`: a behavioral instruction or durable constraint for future interactions.
- `NOTE`: informational context that can be recalled without necessarily prescribing behavior.

A note may also expose a `candidate` suggestion when the analyzer believes its text reads like a rule. The candidate contains the analyzer's suggested replacement text but does not itself change the memory kind.

### Scopes

`MemoryScopeKind` identifies the reach of a memory:

| Scope | Meaning | Organization data |
| --- | --- | --- |
| `PERSONAL` | Applies to an individual context. | May be empty. |
| `CUSTOMER` | Applies within a customer context. | Identifies the relevant organizations. |
| `TENANT` | Applies across a tenant context. | Identifies organizations in the tenant scope. |
| `SESSION` | Applies only to the current session. | May be empty. |

`MemoryScope` pairs the scope kind with zero or more `MemoryOrganization` records. Each organization has a stable `id` and display `name`. The input counterpart, `MemoryScopeInput`, accepts the kind and optional organization identifiers, making it suitable for create, move, or scope-selection requests.

```mermaid
flowchart LR
    ScopeInput["MemoryScopeInput"] --> Kind["Scope Kind"]
    ScopeInput --> OrganizationIds["Organization IDs"]
    Kind --> Personal["PERSONAL"]
    Kind --> Customer["CUSTOMER"]
    Kind --> Tenant["TENANT"]
    Kind --> Session["SESSION"]
    Scope["MemoryScope"] --> Organization["MemoryOrganization"]
    OrganizationIds --> Scope
```

### Actors and Attribution

`MemoryActorKind` identifies whether an action was performed by:

- `TECHNICIAN`: a human technician represented by the optional `user` object.
- `ANALYZER`: an automated analyzer, for which `user` may be `null`.

`MemoryActor` is reused for the entry author, source contributor, and revision actor. A technician user includes an identifier and nullable first and last names, so consumers must support incomplete display names.

### Sources and Targets

`MemorySource` records how a memory was derived:

- `dialog`: an optional dialog identifier and nullable title.
- `quote`: an optional source excerpt.
- `contributor`: the actor who contributed the source, if known.
- `recordedAt`: the timestamp at which the source was recorded.

`MemoryTarget` identifies an entity associated with a memory through a generic `{ type, id }` pair. The type is intentionally open-ended, allowing memory associations to refer to different entity categories without coupling this module to those entity models.

## Memory Entry Contract

`MemoryEntry` is the primary current-state record. Its fields fall into several groups:

| Group | Fields | Role |
| --- | --- | --- |
| Identity | `id`, `currentRevision` | Identifies the memory and its current revision. |
| Semantics | `kind`, `text`, `candidate` | Describes the memory and any analyzer suggestion. |
| Lifecycle | `status`, `expiresAt`, `lastRecalledAt` | Describes availability, expiry, and recent recall. |
| Scope | `scope`, `targets` | Defines where the memory applies and what it references. |
| Attribution | `author`, `source` | Identifies authorship and provenance. |
| Time | `createdAt`, `updatedAt` | Tracks creation and latest update timestamps. |
| Capacity | `tokenEstimate` | Provides an optional estimated token cost. |
| Authorization | `allowedActions` | Lists operations the current consumer may offer. |

The `currentRevision` field contains the revision identifier rather than embedding the full revision. This keeps the current record compact while providing a stable link to history. `allowedActions` is also part of the server-shaped model, so clients should use it to control available actions rather than assuming every action is valid for every status or scope.

```mermaid
flowchart TD
    Memory["MemoryEntry"] --> Identity["Identity"]
    Memory --> Semantics["Kind, Status, Text"]
    Memory --> ScopeData["Scope and Targets"]
    Memory --> Attribution["Author and Source"]
    Memory --> Lifecycle["Dates and Recall"]
    Memory --> Permissions["Allowed Actions"]
    Identity --> RevisionId["Current Revision ID"]
    Semantics --> CandidateData["Optional Rule Candidate"]
    Lifecycle --> Expiry["Optional Expiry"]
    Lifecycle --> Recall["Optional Last Recall"]
```

## Lifecycle Model

`MemoryStatus` represents the current lifecycle state:

- `ACTIVE`: available for normal recall and use.
- `FORGOTTEN`: intentionally removed from active recall while retained as a record.
- `EXPIRED`: no longer active because its expiry condition has been reached.

`MemoryAction` describes operations a consumer may be allowed to perform: `EDIT`, `PROMOTE`, `FORGET`, `RESTORE`, and `DELETE`. The type is a capability vocabulary, not a state machine by itself. The server communicates the valid subset through `MemoryEntry.allowedActions`.

`MemoryChange` describes what a revision records: `CREATED`, `UPDATED`, `MOVED`, `PROMOTED`, `FORGOTTEN`, or `RESTORED`. A move records a scope transition, while promotion records a semantic transition such as elevating a note into a rule-oriented form.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> ACTIVE: EDIT, PROMOTE, or MOVE
    ACTIVE --> FORGOTTEN: FORGET
    ACTIVE --> EXPIRED: Expiry reached
    FORGOTTEN --> ACTIVE: RESTORE
    EXPIRED --> ACTIVE: RESTORE
    FORGOTTEN --> [*]: DELETE
    EXPIRED --> [*]: DELETE
```

The diagram expresses the intended lifecycle vocabulary, while the authoritative transition permissions remain the `allowedActions` returned for each entry.

## Revision and History Model

`MemoryRevision` is an immutable-looking audit snapshot containing:

- `id`: the revision identifier.
- `kind` and `text`: the semantic content at that point in history.
- `change`: the lifecycle event represented by the revision.
- `scope`: the scope at that point in time.
- `actor`: who or what made the change.
- `recordedAt`: when the revision was recorded.
- `validFrom`: when the revision became effective.
- `validTo`: when it stopped being effective, or `null` when it remains current.

`recordedAt` and the validity interval serve different purposes. The recorded timestamp describes the audit event, while `validFrom` and `validTo` describe the period during which the revision represented the effective memory state.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant MemoryApi as Memory API
    participant History as History View
    Consumer->>MemoryApi: Request current memory entry
    MemoryApi-->>Consumer: MemoryEntry with current revision ID
    Consumer->>MemoryApi: Request revision page
    MemoryApi-->>History: MemoryHistoryPage
    History->>History: Render revision change and validity interval
```

## Filtering and Pagination

`MemoryFilter` supports optional list and search criteria:

- `kinds`: restricts results to selected memory kinds.
- `statuses`: restricts results to selected lifecycle statuses.
- `isCandidate`: selects entries based on whether a candidate suggestion exists.
- `scope`: restricts results to a scope kind, or clears the scope constraint with `null`.
- `organizationId`: restricts results to an organization, or clears the organization constraint with `null`.
- `search`: applies an optional text search term.

The distinction between an omitted field and an explicit `null` matters for consumers that construct query variables. Omitted fields leave a filter unspecified, while nullable fields can explicitly represent an unset search, scope, or organization value.

`MemoryPageInfo` provides cursor pagination metadata through `hasNextPage`, `hasPreviousPage`, `startCursor`, and `endCursor`. `MemoryEntriesPage` combines entries with page metadata and a `filteredCount`. `MemoryHistoryPage` uses the same page metadata for revisions but does not include a filtered count.

```mermaid
flowchart TD
    Request["List Memories Request"] --> Filter["MemoryFilter"]
    Filter --> Query["Cursor Query"]
    Query --> Result["MemoryEntriesPage"]
    Result --> Entries["MemoryEntry List"]
    Result --> Info["MemoryPageInfo"]
    Info --> More["hasNextPage and endCursor"]
    More --> Next["Next Cursor Request"]
    Next --> Query
```

## Data Flow Through Consumers

The types support a typical read and action flow without prescribing a particular hook or component implementation:

1. A consumer constructs optional `MemoryFilter` criteria and cursor variables.
2. The memory API returns a `MemoryEntriesPage`.
3. The consumer renders each `MemoryEntry`, including scope, attribution, status, and allowed actions.
4. An action is selected from `allowedActions` and handled by an API layer.
5. The updated entry exposes a new `currentRevision` and timestamps.
6. A history consumer requests a `MemoryHistoryPage` to show the resulting `MemoryRevision` records.

This separation keeps transport response shapes, rendering models, and history records consistent across Mingo memory features.

## Type Relationships at a Glance

| Type | Main responsibility | Used by |
| --- | --- | --- |
| `MemoryOrganization` | Identifies an organization in a scope. | `MemoryScope` |
| `MemoryScope` | Describes memory reach. | `MemoryEntry`, `MemoryRevision` |
| `MemoryScopeInput` | Represents scope input for requests. | Memory mutation consumers |
| `MemoryActor` | Represents a technician or analyzer. | `MemoryEntry`, `MemorySource`, `MemoryRevision` |
| `MemorySource` | Captures provenance from a dialog or quote. | `MemoryEntry` |
| `MemoryTarget` | Associates a memory with a generic entity. | `MemoryEntry` |
| `MemoryEntry` | Represents the current memory state. | `MemoryEntriesPage` |
| `MemoryRevision` | Represents an audited historical state. | `MemoryHistoryPage` |
| `MemoryFilter` | Defines optional list criteria. | Memory list consumers |
| `MemoryPageInfo` | Defines cursor navigation metadata. | Both page types |
| `MemoryEntriesPage` | Wraps current memory results. | List consumers |
| `MemoryHistoryPage` | Wraps revision results. | History consumers |

## Implementation Guidance

### Treat Nullable Fields Explicitly

Several fields are nullable by design, including user names, dialog titles, quotes, contributors, candidate suggestions, token estimates, expiry dates, recall timestamps, and cursors. Display and query code should handle `null` without treating it as an empty string or a missing record.

### Use Capabilities for Actions

Use `allowedActions` as the source of truth for action affordances. Do not infer permissions only from `status`, `kind`, or the actor. The server may apply additional authorization, tenant, or policy rules that are not encoded in those fields.

### Preserve Timestamp Semantics

The module imports `Instant` from the repository's GraphQL scalar definitions for temporal fields. Consumers should preserve the scalar's expected representation at API boundaries and avoid treating timestamps as local, timezone-free calendar values.

### Keep Generic Targets Extensible

`MemoryTarget.type` is a string rather than a closed union. Consumers should preserve unknown target types when reading or forwarding data, and should avoid embedding assumptions about a single entity family in shared memory utilities.

### Keep Current State and History Separate

Use `MemoryEntry` for current-state operations and `MemoryRevision` for audit or timeline views. Do not reconstruct current state solely from a client-side revision list unless the owning API explicitly guarantees that behavior.

## Scope and Limitations

Mingo Memory Types does not define:

- API operation names or GraphQL documents.
- Mutation payloads for writing memory content.
- Approval or conflict models.
- Chat-specific memory context.
- React hooks, stores, or UI rendering behavior.
- Runtime validation or normalization.

Those concerns should remain in their respective API, hook, state, or component layers. This module should remain focused on the shared current-memory and history contracts.

## Summary

Mingo Memory Types is the shared contract layer for Mingo's memory domain. It models memory content, scope, provenance, actors, targets, lifecycle state, permitted actions, revision history, filtering, and cursor pagination. By centralizing these shapes, the module allows memory APIs and consumers to exchange consistent records while keeping transport logic and presentation behavior outside the type definitions.
