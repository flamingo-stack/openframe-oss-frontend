# Types Design Doc

The Types Design Doc module defines the shared TypeScript contract for product-hub design documents. It models the hydrated design-document entity, department-owned participant sections, comments, links, media, ClickUp tasks, phases, vocabulary-driven labels, dashboard filters, statistics, and create/update request payloads.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. Its source of truth is [`src/types/design-doc.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/design-doc.ts).

## Purpose and Scope

Types Design Doc is a contract layer rather than a runtime service. It gives frontend surfaces and data-access code a common vocabulary for:

- Rendering a complete design document and its related records.
- Creating and editing document metadata, participants, links, and media.
- Representing derived readiness separately from person-selected lifecycle status.
- Hydrating references to employees, departments, delivery tasks, roadmap items, and authors.
- Supporting one-level document phases and phase navigation.
- Driving dashboard filters, facets, and active-document statistics.
- Allowing the database-backed vocabulary to evolve without duplicating literal value lists in application code.

The module does not define the readiness algorithm. Readiness is calculated by the consuming hub's design-document gate, which evaluates participant sign-offs and open blocking comments.

## Architectural Position

Types Design Doc sits between the frontend application and the shared OpenFrame frontend library. The frontend consumes the exported shapes, while the hub's data-access layer supplies hydrated records and the hub's gate supplies readiness semantics.

```mermaid
flowchart LR
    App["OpenFrame Frontend"] --> Contract["Types Design Doc"]
    Contract --> Library["OpenFrame Frontend Core"]
    Library --> Source["design-doc.ts"]
    Hub["Product Hub DAL"] --> Contract
    Hub --> Gate["Design Document Gate"]
    Gate --> Readiness["Derived Readiness"]
    Vocabulary["design_doc_vocabulary table"] --> Hub
    Contract --> Surfaces["Lists, editors, dashboards, detail pages"]
```

### External Type Dependencies

The module composes several shared projections rather than redefining them:

| Dependency | Role in Types Design Doc |
| --- | --- |
| `RoadmapItem` | Hydrated representation of a roadmap link. |
| `DeliveryItem` | Hydrated representation of a ClickUp delivery task and viewer-owned open tasks. |
| `DepartmentRef` | Department identity for participant sections and waiting-work displays. |
| `EmployeeDirectoryRow` | Shared person projection for participants, assignees, authors, and lifecycle actors. |
| `EntityAuthor` | Hydrated DRI or author representation on a document and phase summary. |

These dependencies keep identity and related-record shapes consistent with the rest of the frontend core package.

## Domain Model

A design document has document-level metadata and collections of related records. Participant sections are keyed by employee department, not by a hard-coded function enumeration. Each participant can own content, tasks, media, and section-scoped comment threads.

```mermaid
classDiagram
    class DesignDoc {
        +number id
        +string title
        +string slug
        +DesignDocTier tier
        +DesignDocSpecMode spec_mode
        +string summary
        +string content
        +DesignDocParticipant[] participants
        +DesignDocLink[] links
        +DesignDocComment[] comments
        +DesignDocCompletion completion
        +DesignDocLifecycleStatus lifecycle_status
        +DesignDocVocabularyDisplay readiness
        +DesignDocPhaseSummary[] phases
    }
    class DesignDocParticipant {
        +number id
        +string department_id
        +DepartmentRef department
        +string assignee_id
        +DesignDocParticipantStatus status
        +string content
        +DesignDocClickUpTask[] tasks
        +DesignDocMedia[] media
        +DesignDocComment[] comments
    }
    class DesignDocComment {
        +number id
        +number parent_comment_id
        +DesignDocCommentType comment_type
        +DesignDocCommentStatus status
        +string body
        +DesignDocComment[] replies
    }
    class DesignDocLink {
        +DesignDocLinkType link_type
        +string url
        +string clickup_task_id
        +RoadmapItem roadmap
    }
    class DesignDocMedia {
        +DesignDocMediaType media_type
        +string media_url
        +string title
    }
    class DesignDocCompletion {
        +number total
        +number completed
        +number blocked
        +number openBlocking
        +boolean isComplete
    }
    DesignDoc "1" --> "many" DesignDocParticipant
    DesignDoc "1" --> "many" DesignDocComment
    DesignDoc "1" --> "many" DesignDocLink
    DesignDocParticipant "1" --> "many" DesignDocComment
    DesignDocParticipant "1" --> "many" DesignDocMedia
    DesignDocParticipant "1" --> "many" DesignDocClickUpTask
    DesignDoc --> DesignDocCompletion
```

## Vocabulary-Driven Values

Most enumerable values are data, not TypeScript literal unions. The live `design_doc_vocabulary` table provides labels, badge colors, descriptions, ordering, active state, semantic roles, and link-rendering metadata.

`DesignDocVocabularyKind` is intentionally the structural vocabulary. It identifies the value column being described:

- `tier`
- `spec_mode`
- `participant_status`
- `comment_type`
- `comment_status`
- `link_type`
- `media_type`
- `lifecycle_status`
- `readiness`

The corresponding aliases, such as `DesignDocTier`, `DesignDocSpecMode`, and `DesignDocReadiness`, are strings. They document which vocabulary a value belongs to but do not freeze the table's members in source code. Validation occurs at the data-access boundary and in the database's composite foreign keys.

The exceptions are capability vocabularies that the readiness gate and renderers must understand. `DesignDocLinkRender` contains the supported renderer capabilities: `task`, `figma`, `claude`, and `link`.

```mermaid
flowchart TD
    Column["Design document value column"] --> Kind["Vocabulary kind"]
    Kind --> Row["Active vocabulary row"]
    Row --> Label["Label and badge color"]
    Row --> Roles["Gate capability roles"]
    Row --> Render["Optional link renderer"]
    Row --> Surface["Picker, badge, filter, or card"]
    Gate["Readiness gate"] --> Roles
```

`DesignDocVocabularyDisplay` is the compact resolved form used when a surface needs to render a value without separately loading the complete vocabulary option.

## Readiness and Lifecycle Semantics

The module deliberately separates two concepts:

1. **Readiness** is derived from department participant sign-offs and blocking comments. `DesignDocCompletion` exposes the computed counts and waiting sections, while `DesignDoc.readiness` carries the resolved vocabulary label and color.
2. **Lifecycle status** is selected by a person and may be `null` for an active document or a vocabulary-backed status such as postponed, shipped, or archived. `DesignDoc.lifecycle_status_changed_at` and `DesignDoc.lifecycle_status_changed_by` record the latest change.

A lifecycle status takes precedence over readiness on product surfaces while it is set. Clearing the lifecycle status returns the document to the active view, where its derived readiness is shown.

Feature leads are attribution only. They do not grant editing rights and do not participate in readiness. The document-level owner with operational authority is the DRI represented by `author_id` and the hydrated `author` field.

```mermaid
flowchart TD
    Sections["Participant sign-offs"] --> Gate["Readiness gate"]
    Comments["Open blocking root comments"] --> Gate
    Gate --> Derived["Derived readiness"]
    Person["Person sets lifecycle status"] --> Lifecycle["Lifecycle status"]
    Lifecycle --> ActiveCheck{{"Lifecycle set?"}}
    ActiveCheck -->|"yes"| LifecycleSurface["Surface lifecycle label"]
    ActiveCheck -->|"no"| ReadinessSurface["Surface readiness label"]
    Derived --> ReadinessSurface
```

### Completion and Viewer Work

`DesignDocCompletion` provides:

- `total`: total participant sections.
- `completed`: completed sections.
- `blocked`: blocked sections.
- `openBlocking`: unresolved blocking comments.
- `isComplete`: whether all required completion conditions are satisfied.
- `waitingOn`: participant sections still awaiting completion, including department, assignee name, and status.

`DesignDocMyOpenWork` is optional because it depends on the signed-in viewer. It reports sections and delivery tasks still owned by that person. A person may own more than one department section on a document.

## Comments and Threading

Comments can be attached to the document or to a participant section. Root comments have a `comment_type` and `status`; replies do not. Replies are represented in the root comment's `replies` array, and the data-access layer normalizes replies to replies-of-replies back to the root, preserving one-level threads.

A root comment is readiness-blocking when its type and status, interpreted by the hub gate, identify it as an open blocking comment. Replies alone do not independently establish readiness state.

## Links, Tasks, and Media

### Links

`DesignDocLink` supports ordinary URLs and ClickUp-backed references. A roadmap-task link may include a hydrated `RoadmapItem` from the mirror. This is distinct from section-scoped ClickUp tasks, which use `DesignDocClickUpTask` and hydrate to `DeliveryItem`.

`DesignDocLinkInput` is the write shape. It permits a link type, optional URL, optional ClickUp task identifier, title, and display order. The link vocabulary determines how a link is previewed and whether it supports an embedding shortcode.

### ClickUp Tasks

`DesignDocClickUpTask` stores the document and optional participant association, mirrored ClickUp identifier, ordering, and creation timestamp. The optional `task` field is intentionally mirror-backed; an absent value means the mirror has not observed the referenced task, not necessarily that the remote task is invalid.

`DesignDocClickUpTaskInput` is intentionally smaller and accepts only the ClickUp identifier and optional order. Participant updates replace or submit the task collection through the participant update payload.

### Media

`DesignDocMedia` represents participant or document-associated media with a vocabulary-backed media type, URL, title, description, order, creator, and timestamps. `DesignDocMediaInput` omits server-managed identifiers and audit fields for writes.

## Phases

Documents support one level of phases. A phase points to a parent through `parent_id`; a phase cannot itself have phases. The parent can expose ordered `phases`, a `phase_count`, and `current_phase`, which identifies the first phase that has not shipped.

`DesignDocPhaseParent` gives a phase enough parent context to render navigation. `DesignDocPhaseSummary` is a compact row containing title, order, lifecycle, readiness, completion, and optional author information.

```mermaid
flowchart LR
    Parent["Parent design document"] --> PhaseOne["Phase 1"]
    Parent --> PhaseTwo["Phase 2"]
    Parent --> PhaseThree["Phase 3"]
    PhaseOne --> Order["Ordered phase summaries"]
    PhaseTwo --> Order
    PhaseThree --> Order
    Order --> Current["Current phase: first phase not shipped"]
```

Creating or updating a phase may provide `parent_id` and `phase_order`. Removing `parent_id` turns the phase back into an independent document while retaining its sections and comments.

## Write Contracts

The write types separate document-level operations from participant-level operations.

### Creating a Document

`CreateDesignDocData` is the wizard payload used by `POST /api/admin/design-docs`. It requires title, slug, tier, participant inputs, and links. Spec mode, summary, content, DRI, feature leads, and phase information are optional. The documented defaults are:

- `spec_mode` uses the vocabulary row marked as the default when omitted.
- `author_id` defaults to the caller when omitted.
- A participant department defaults to the assignee's profile department.
- A phase order defaults to the parent's next phase number.

### Updating a Document

`UpdateDesignDocData` is an allowlist for document metadata, links, lifecycle status, phase placement, and feature leads. Participants are intentionally excluded and use their own route and payload.

`expected_updated_at` is an optimistic concurrency token. The editor seeds it from `updated_at`; a mismatch is expected to produce a conflict response rather than silently overwriting another edit.

Feature-lead updates replace the complete set. An empty array clears all feature leads, while omission leaves the current set unchanged. A `null` lifecycle status returns the document to the active state.

### Updating a Participant

`UpdateDesignDocParticipantData` supports section content, status, assignee, department, ClickUp tasks, media, and optimistic concurrency. `AddDesignDocParticipantData` and `CreateDesignDocParticipantInput` share the assignee-first model and allow department inference.

### Adding Comments

`AddDesignDocCommentData` accepts an optional participant, optional parent comment, root-only comment type, optional title, and required body. The data-access layer handles root/reply normalization.

## Dashboard Queries and Responses

`DesignDocFilters` models the dashboard query state:

- `lifecycle` defaults to `active`, excluding lifecycle-marked documents from the active view.
- `ready` selects one readiness value.
- `spec_mode` accepts one or more comma-separated values on the wire.
- `search` provides text filtering.
- `mine: 'open'` limits results to the viewer's open work.
- `parent` lists a parent's phases in phase order.
- `limit` and `offset` support pagination.

`DesignDocListResponse` returns documents, a total count, and server-computed facets. Each facet is calculated over the current scope while excluding its own filter, allowing a filter control to show useful counts even after that filter is selected.

`DesignDocStats` is calculated only over active documents. It reports total documents, readiness counts including zero-valued options, documents waiting on the viewer, and tasks waiting on the viewer. Postponed, shipped, and archived documents do not inflate open-work counts.

```mermaid
sequenceDiagram
    participant Browser as "Frontend surface"
    participant DAL as "Hub data access"
    participant Vocab as "Vocabulary table"
    participant Gate as "Readiness gate"
    Browser->>DAL: "Request filtered design-doc list"
    DAL->>Vocab: "Resolve labels, roles, and facet values"
    DAL->>Gate: "Evaluate participant and comment state"
    Gate-->>DAL: "Derived readiness and completion"
    DAL-->>Browser: "DesignDocListResponse"
    Browser->>DAL: "Submit create or update payload"
    DAL-->>Browser: "Hydrated DesignDoc or conflict"
```

## Consumer Guidance

When implementing a design-document surface:

1. Treat vocabulary-backed strings as opaque values and render their resolved display objects when available.
2. Do not recreate tier, status, comment, link, or media literal unions in the frontend.
3. Use `completion` and `readiness` for readiness presentation; do not infer readiness from a single participant status.
4. Keep lifecycle status visually distinct from derived readiness and honor lifecycle precedence on active surfaces.
5. Treat optional hydrated fields such as `task`, `roadmap`, `author`, and `my_open_work` as absent data, not as failed type validation.
6. Render root comments and their `replies` as one-level threads.
7. Send participant mutations through participant-specific contracts rather than adding participants to `UpdateDesignDocData`.
8. Send `expected_updated_at` when editing data loaded into an editor so stale writes can be rejected.
9. Preserve `display_order` for participant sections, tasks, links, media, and phases.
10. Use the source file in OpenFrame Frontend Core as the authoritative definition when this application updates its dependency.

## Invariants and Edge Cases

- A participant is identified by a department foreign key; there is no function enum.
- Feature-lead membership is attribution only and does not affect authorization or readiness.
- `lifecycle_status: null` means active, not an unknown status.
- A phase has at most one parent level and cannot contain nested phases.
- Root comments carry type and status; replies carry neither.
- A missing mirrored task or roadmap item is represented by an undefined optional field.
- `DesignDocListResponse.facets` exclude the facet's own filter when calculating counts.
- `DesignDocStats` excludes non-active lifecycle states.
- Vocabulary aliases are strings because adding a database vocabulary row should not require a frontend deployment.
- `DesignDocLinkRender` remains code-defined because it names renderer capabilities rather than business data.

## Change and Compatibility Notes

The current contract no longer includes the former status-transition fields, approval timestamp, DRI-vacation field, or status facet. The replacement model is vocabulary-backed lifecycle status plus derived readiness. Consumers should not reintroduce those removed fields locally; they should use `lifecycle_status`, `readiness`, `completion`, and the current filter facets.

Because the module is consumed from the shared OpenFrame frontend library, changes require coordinated dependency release and consumer updates. In particular, changes to field names, vocabulary semantics, phase structure, or write payloads should be reviewed with the hub data-access and gate implementations before the frontend dependency is bumped.
