# Design Doc Types

The Design Doc Types module defines the shared TypeScript contracts for product-hub design documents. It models hydrated design-document records, department-owned participant sections, review comments, linked work, media, lifecycle and readiness projections, phase relationships, list filters, statistics, and create/update payloads.

The module is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and is consumed by the OpenFrame OSS Frontend web application. The canonical implementation is [`design-doc.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/design-doc.ts).

## Purpose and Scope

Design Doc Types is a contract-only module. It does not calculate readiness, perform authorization, persist records, call ClickUp, or render pages. Instead, it gives server and client code a common vocabulary for exchanging design-document data.

The contracts cover five related concerns:

- **Document identity and content:** title, slug, tier, specification mode, summary, markdown content, DRI, feature leads, timestamps, and lifecycle state.
- **Readiness work:** department sections, assignees, sign-off status, blocking comments, completion totals, and work assigned to the signed-in viewer.
- **Supporting artifacts:** ClickUp task mirrors, roadmap links, arbitrary links, and media.
- **Navigation and reporting:** one-level parent/phase relationships, list filters, facets, and active-document statistics.
- **Mutation boundaries:** separate payloads for document edits, participant edits, participant additions, comments, links, tasks, and media.

## Position in the System

The module sits in the shared frontend type layer rather than in a page or feature implementation. It composes types from other shared domains, while keeping design-document-specific policy data and payload shapes together.

```mermaid
flowchart LR
    App["OpenFrame Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Types["Design Doc Types"]
    Types --> Employee["Employee Directory Types"]
    Types --> Department["Department Types"]
    Types --> Author["Entity Author Types"]
    Types --> Delivery["Delivery Item Types"]
    Types --> Roadmap["Roadmap Item Types"]
    Hub["Product Hub DAL and API"] --> Types
    Gate["Design Doc Gate Logic"] --> Hub
    Gate --> Types
```

The source file explicitly distinguishes shared projections from design-document contracts. For example, participant and comment identities reuse `EmployeeDirectoryRow`, department ownership uses `DepartmentRef`, DRI data uses `EntityAuthor`, section tasks use `DeliveryItem`, and roadmap links use `RoadmapItem`.

## Core Domain Model

A `DesignDoc` is the aggregate root. It owns participants, document-level links, document-level comments, completion state, lifecycle projections, and optional phase navigation. Participants represent department sections and own their own tasks, media, and section-scoped comment threads.

```mermaid
classDiagram
    class DesignDoc {
        number id
        string title
        string slug
        DesignDocTier tier
        DesignDocSpecMode spec_mode
        string summary
        string content
        DesignDocPerson[] feature_leads
        DesignDocParticipant[] participants
        DesignDocLink[] links
        DesignDocComment[] comments
        DesignDocCompletion completion
        DesignDocLifecycleStatus lifecycle_status
        DesignDocVocabularyDisplay readiness
        DesignDocPhaseSummary[] phases
    }
    class DesignDocParticipant {
        number id
        string department_id
        DepartmentRef department
        string assignee_id
        DesignDocParticipantStatus status
        string content
        DesignDocClickUpTask[] tasks
        DesignDocMedia[] media
        DesignDocComment[] comments
    }
    class DesignDocComment {
        number id
        number parent_comment_id
        DesignDocCommentType comment_type
        DesignDocCommentStatus status
        string body
        DesignDocComment[] replies
    }
    class DesignDocCompletion {
        number total
        number completed
        number blocked
        number openBlocking
        boolean isComplete
    }
    class DesignDocLink {
        DesignDocLinkType link_type
        string url
        string clickup_task_id
        RoadmapItem roadmap
    }
    class DesignDocClickUpTask {
        string clickup_task_id
        DeliveryItem task
    }
    DesignDoc "1" --> "many" DesignDocParticipant
    DesignDoc "1" --> "many" DesignDocComment
    DesignDoc "1" --> "many" DesignDocLink
    DesignDocParticipant "1" --> "many" DesignDocComment
    DesignDocParticipant "1" --> "many" DesignDocClickUpTask
    DesignDocComment "1" --> "many" DesignDocComment
    DesignDoc --> DesignDocCompletion
```

## Vocabulary-Driven Values

Enumerable design-document values are deliberately not encoded as literal unions. The following aliases remain strings:

- `DesignDocTier`
- `DesignDocSpecMode`
- `DesignDocParticipantStatus`
- `DesignDocCommentType`
- `DesignDocCommentStatus`
- `DesignDocLinkType`
- `DesignDocMediaType`
- `DesignDocLifecycleStatus`
- `DesignDocReadiness`

The live `design_doc_vocabulary` table supplies the allowed values, labels, badge color schemes, descriptions, ordering, activation state, semantic roles, and link rendering metadata. `DesignDocVocabularyKind` is the structural union that identifies which value column a row belongs to; it is not a list of members for those columns.

`DesignDocVocabularyOption` is the full vocabulary row. Its `roles` identify capabilities understood by the product-hub gate, such as completion or blocking behavior, while `render`, `embed_shortcode`, `embed_with_title`, `source`, and `placeholder` support link-type presentation. `DesignDocVocabularyDisplay` is the reduced, already-resolved `{ value, label, color_scheme }` projection used when a surface needs to render lifecycle or readiness without separately loading the full vocabulary.

```mermaid
flowchart TD
    Value["Incoming Design Doc Value"] --> Edge["DAL Membership Check"]
    Edge --> Database["Composite Foreign Key"]
    Database --> Row["Vocabulary Row"]
    Row --> Label["Label and Badge Display"]
    Row --> Roles["Gate Capabilities"]
    Row --> Renderer["Link Renderer Metadata"]
```

The capability vocabulary is the exception: renderer names and gate role names are code-level capabilities. Database rows claim those capabilities; engine rules do not hard-code individual business values.

## Readiness and Lifecycle Semantics

Readiness is derived rather than manually approved. A document is ready only when all participant sections are signed off and no blocking root comment remains open. `DesignDocCompletion` exposes the server-computed summary, including the sections still waiting for completion.

Lifecycle status is separate. A person can set a vocabulary-backed `lifecycle_status`, such as postponed, shipped, or archived. When it is non-null, surfaces use the lifecycle status in place of readiness. Clearing it returns the document to its active state, where derived readiness is shown.

Feature leads are display-only attribution. Listing a person in `feature_leads` does not grant rights and does not affect readiness. The DRI is represented by `author_id` and the hydrated `author` projection.

```mermaid
flowchart TD
    Sections["Participant Sign Offs"] --> Gate["Derived Readiness Gate"]
    Comments["Open Blocking Root Comments"] --> Gate
    Gate --> Readiness["Readiness Projection"]
    Lifecycle["Person-Set Lifecycle Status"] --> Display["Surface Status"]
    Readiness --> Display
    Leads["Feature Leads"] --> Attribution["Display Attribution Only"]
    Dri["DRI"] --> Ownership["Document Ownership"]
```

`DesignDocMyOpenWork` narrows this model to the signed-in viewer: it reports the viewer's participant sections and open `DeliveryItem` tasks. One person may own several department sections on the same document.

## Participants and Comment Threads

A participant is keyed by a department foreign key, not by a function enum. The participant carries:

- the department projection and optional assignee;
- the section status, content, completion timestamp, and ordering;
- section-owned ClickUp task mirrors;
- section media;
- section-scoped root comments with their replies.

Comments use single-level threads. Root comments have `parent_comment_id === null`, carry `comment_type` and `status`, and can block readiness when their type and status represent an open blocking issue. Replies do not carry those root-only fields. The DAL re-parents a reply to a reply back to the root, and replies expose an empty `replies` array.

```mermaid
sequenceDiagram
    participant Editor as Editor
    participant Api as Design Doc API
    participant Dal as Hub DAL
    participant Gate as Readiness Gate
    Editor->>Api: Add root comment or reply
    Api->>Dal: Validate parent and vocabulary values
    Dal->>Dal: Re-parent reply-of-reply to root
    Dal->>Gate: Recompute completion and readiness
    Gate-->>Api: Updated document projection
    Api-->>Editor: Comment thread and readiness
```

## Supporting Artifacts

### ClickUp Tasks

`DesignDocClickUpTask` stores a mirrored ClickUp task identifier, optional participant ownership, ordering, and timestamps. Its optional `task` field is hydrated from the local `clickup_tasks` mirror as a `DeliveryItem`; it is not a live ClickUp API response. `DesignDocClickUpTaskInput` is the smaller write shape used when replacing a participant's task list.

### Links and Roadmap Items

`DesignDocLink` supports URL-based links and ClickUp task references. A roadmap-task link may be hydrated as a `RoadmapItem`, allowing the same roadmap card used elsewhere in the application. This differs from a participant section task, which hydrates as a `DeliveryItem`.

`DesignDocLinkInput` is the mutation form. It keeps the link type required and makes URL, ClickUp identifier, title, and ordering optional.

### Media

`DesignDocMedia` represents media attached to a document or participant. It records a vocabulary-backed media type, URL, optional title and description, ordering, creation time, and creator. `DesignDocMediaInput` omits server-owned identifiers and timestamps.

## Phases

A design document can be a phase of another document, but phase nesting is limited to one level. `parent_id` identifies the parent and `phase_order` determines position. A phase cannot itself have phases.

The hydrated model provides navigation-oriented projections:

- `DesignDocPhaseParent` names the parent and can include all phases for previous/next navigation.
- `DesignDocPhaseSummary` supplies the compact status, readiness, completion, and author data used in parent lists.
- `phases` lists a parent's phases in order.
- `current_phase` identifies the first phase that has not shipped for parent-row display.
- `phase_count` supports badges and list summaries.

```mermaid
flowchart LR
    Parent["Parent Design Doc"] --> PhaseOne["Phase 1"]
    Parent --> PhaseTwo["Phase 2"]
    Parent --> PhaseThree["Phase 3"]
    PhaseOne --> Order["Ordered Phase Summaries"]
    PhaseTwo --> Order
    PhaseThree --> Order
    Order --> Current["First Phase Not Shipped"]
```

## Read Models and List Contracts

`DesignDocListResponse` returns the document rows, total count, and server-computed facets. Facets are calculated over the current scope while excluding the corresponding filter, so a filtered view can still show counts for the other options.

`DesignDocFilters` supports:

- `lifecycle`: `active` or one lifecycle vocabulary value;
- `ready`: one readiness vocabulary value;
- `spec_mode`: one or more comma-separated specification-mode values;
- `search`: text search;
- `mine: 'open'`: work assigned to the viewer;
- `parent`: the parent whose phases should be listed in phase order;
- `limit` and `offset`: pagination.

The default lifecycle scope is `active`, meaning documents with a person-set lifecycle status are excluded unless that status is selected. `DesignDocStats` is also counted over active documents only. It includes readiness totals and counts of documents and tasks waiting on the signed-in viewer.

```mermaid
flowchart TD
    Query["Design Doc Filters"] --> Scope["Active Scope and Search"]
    Scope --> Rows["Document Rows"]
    Scope --> Facets["Facet Counts"]
    Scope --> Stats["Active Document Stats"]
    Rows --> List["List Response"]
    Facets --> List
```

## Write Contracts and Mutation Boundaries

The write shapes intentionally separate aggregate-level edits from participant-level work:

| Contract | Responsibility |
|---|---|
| `CreateDesignDocData` | Creates a document, participants, links, and optional phase relationship. |
| `UpdateDesignDocData` | Updates document fields, links, lifecycle, feature leads, and phase relationship. |
| `UpdateDesignDocParticipantData` | Updates section content, status, assignee, department, tasks, and media. |
| `AddDesignDocParticipantData` | Adds an assignee-backed department section. |
| `AddDesignDocCommentData` | Adds a root comment or reply. |
| `DesignDocLinkInput` | Describes a document link for create/update operations. |
| `DesignDocClickUpTaskInput` | Describes a mirrored participant task reference. |
| `DesignDocMediaInput` | Describes participant media for writes. |

Creating a participant defaults its department to the assignee's profile department when no department is supplied. Creating a document can default `spec_mode` to the vocabulary row claiming `default`, and `author_id` to the caller. Update payloads are allowlists: omitted properties remain unchanged, while explicit `null` values clear nullable fields.

The document update payload carries `expected_updated_at`, an optimistic-concurrency token seeded by the editor. A timestamp mismatch produces a conflict rather than silently overwriting newer data. Participant updates have the same concurrency pattern.

```mermaid
flowchart TD
    Create["Create Document Payload"] --> Aggregate["Document Aggregate"]
    Update["Document Update Payload"] --> Conflict["Expected Updated At Check"]
    Participant["Participant Update Payload"] --> ParticipantStore["Participant-Owned Data"]
    Comment["Comment Payload"] --> Thread["Root or Reply Thread"]
    Link["Link and Media Inputs"] --> Aggregate
    Conflict -->|"Match"| Aggregate
    Conflict -->|"Mismatch"| Rejected["Conflict Response"]
```

The source comments identify the documented document creation route as `POST /api/admin/design-docs`. Participant operations are intentionally modeled through their own routes rather than being embedded in `UpdateDesignDocData`; the type boundary prevents callers from treating participant updates as ordinary document-field updates.

## Migration and Compatibility Notes

The current contract no longer exposes the former `status`, `DesignDocStatus`, `DesignDocStatusTransition`, `approved_at`, `dri_vacated_by`, `by_status`, or `facets.status` fields. It adds `spec_mode` and separates person-set lifecycle status from derived readiness.

The migration is designed as a lockstep change: the product hub is the consumer of these names, and the hub must move its references when it updates its dependency pin. The removed `dri_vacated_by` field was vestigial and was not backed by a database column. No approval seat remains to be protected because readiness is derived from department sign-offs and blocking comments.

## Consumer Guidance

When consuming this module:

1. Treat vocabulary aliases as opaque strings and obtain labels, colors, ordering, and semantic roles from vocabulary data.
2. Use `readiness` and `completion` as server projections; do not duplicate the gate calculation in a page component.
3. Keep lifecycle status distinct from readiness. A non-null lifecycle value controls the status shown on surfaces.
4. Treat `feature_leads` as attribution only, not authorization or readiness input.
5. Render section tasks from `DeliveryItem` and roadmap links from `RoadmapItem`; they are different hydrated entities.
6. Preserve root/reply comment semantics and do not create nested reply trees.
7. Send `expected_updated_at` from the editor's initial read when using update payloads.
8. Respect the one-level phase invariant and keep phase ordering stable.
9. Use list facets as server-computed counts with the selected facet excluded from its own calculation.
10. Avoid importing the removed status-era names; use lifecycle and readiness contracts instead.

## Summary

Design Doc Types is the shared boundary between the product-hub design-document domain and frontend consumers. Its central design choices are vocabulary-backed values, derived readiness, explicit lifecycle state, department-keyed participant sections, single-level comment threads, mirror-backed artifact hydration, one-level phases, and optimistic concurrency. Keeping those rules in the contracts makes list views, detail pages, editors, dashboards, and shared services agree on the same data shape without duplicating domain policy.
