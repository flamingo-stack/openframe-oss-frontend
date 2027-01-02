# Logs Page Audit Event

## Purpose

The Logs Page Audit Event module renders the detail view for one audit event. It explains what happened, where it happened, which customer or device was affected, how the event relates to neighboring events, and whether the event is still connected to live records.

The module is a client-side React and Relay feature under the logs page. It is intentionally defensive: optional blocks read independently, historical records remain understandable after their customer or device has been deleted, and a failure to read an audit chain does not prevent the rest of the event page from rendering.

## Module Scope

The module contains five primary component files:

- `audit-chain-row-frame.tsx` provides the row frame and navigation behavior for chain events.
- `audit-chain-total-sessions.tsx` calculates the chain caption when the chain includes remote sessions.
- `audit-chain.tsx` walks from the open event toward its root and renders the chain section.
- `audit-read-block.tsx` supplies isolated loading and error handling for independently loaded sections.
- `audit-target-block.tsx` renders target, origin, identifiers, customer, device, and user-agent fields.

The module also composes shared audit-page contracts from the audit list area. In particular, `AuditChainRow` supplies the normalized event shape, `auditOutcomeTag` maps outcomes to labels and visual variants, `originToolLabel` presents origin-tool codes, and the audit sentence helpers select the best available customer and device names.

## Architecture Overview

The event detail page is organized around two kinds of content:

1. **Stable event fields**, such as target, origin, identifiers, and user agent. These are read through a Relay fragment and rendered by `AuditTargetBlock`.
2. **Optional relationship data**, especially the audit chain. This data is read inside `AuditReadBlock`, which gives the section its own loading state and error boundary.

```mermaid
flowchart TD
    EventPage["Audit Event Detail Page"] --> TargetBlock["Target, Origin and IDs"]
    EventPage --> ChainSection["Audit Chain Section"]
    TargetBlock --> TargetFragment["Relay Target Fragment"]
    TargetFragment --> LiveRecords["Live Customer and Device Records"]
    TargetFragment --> StoredFields["Stored Historical Fields"]
    ChainSection --> ReadBlock["Isolated Read Block"]
    ReadBlock --> ChainWalk["Ancestor Walk"]
    ChainWalk --> AncestorQuery["Root-Scoped Ancestor Query"]
    ChainWalk --> RootQuery["Root Event Query"]
    ChainWalk --> ChainTree["Chain Tree"]
    ChainTree --> RowFrame["Chain Row Frame"]
    RowFrame --> EventRoute["Audit Event Route"]
```

## Component Responsibilities

### Audit Target Block

`AuditTargetBlock` accepts a Relay fragment reference for an `AuditEventDetails` object. The fragment requests:

- the event ID and correlation ID
- target type, target label, target ID, and target name
- organization identifiers, names, and the live organization record
- device identifiers, names, and the live device record
- origin tool and user-agent data

The block presents the following fields:

| Field | Behavior |
| --- | --- |
| Target | Uses the target name, falling back to the target ID. |
| Target type | Uses the human-readable target type label, falling back to the wire value. |
| Customer | Links to the current customer when it exists. Otherwise, shows the stored historical name or ID and marks it as deleted. |
| Device | Links to the current device when it exists. Otherwise, shows the stored historical name or ID and marks it as deleted. |
| Tool | Converts a known origin-tool code to a display label and preserves unknown codes. |
| User agent | Displays the recorded user-agent value. |
| Event ID | Provides a copyable event identifier. |
| Request ID | Provides a copyable correlation identifier when one exists. |

The live-versus-stored distinction is important for audit integrity. A historical event must remain useful even when the related customer or device no longer exists. The component therefore never invents a live link from an old identifier.

### Audit Read Block

`AuditReadBlock` is the module's isolation boundary for independently fetched content. It wraps a section in `ContentErrorBoundary` and `LoadingSuspense`:

- `eventId` is used as the reset key, so navigating to another event resets the section.
- `label` identifies the section in error reporting.
- `loadingLabel` gives assistive technology a meaningful loading announcement.
- `skeletonLines` controls the expected visual size of the loading state.
- The fallback uses `SectionLoadError`, preserving the rest of the page when this section fails.

While the loading scope is active, the block renders a caption skeleton and a configurable number of row skeletons. It does not start its own data read during that fallback render.

This boundary is used for the chain because chain queries can fail independently, including when a backend does not accept the required ascending direction. The page can still show the event's core fields if the chain cannot be loaded.

### Audit Chain Section

`AuditChainSection` decides whether a chain is meaningful before mounting the read block. It omits the section when:

- the event has no parent and no children, meaning it is not part of a chain; or
- the event started a session and its children are only the session's own events, which are represented elsewhere.

For other events, the section starts `AuditChainWalk` with the open event and no ancestors. The walk reads the chain upward one parent at a time because the backend contract does not expose an ancestors collection.

The chain uses two Relay queries:

- `auditChainAncestorQuery` searches for a specific ancestor within the known root event's chain. Because the result is narrowed to one chain, it does not create an additional view event.
- `auditChainRootQuery` reads the root separately. The root is omitted by the chain filter, so this query is necessary and intentionally represents the root event view.

The walk stops in one of three situations:

1. The next parent is a chain member and can be read, so the walk continues.
2. The next parent is the root and can be read, so the root is added to the path.
3. The parent is unavailable, outside the retained history window, or cannot be associated with a root. The already-read path is rendered, optionally with an archive boundary.

The root query uses GraphQL error catching. A not-found response is treated as historical or missing data and results in a quiet stop. Other read failures are thrown so the local chain error boundary can show its retry state.

### Audit Chain Row Frame

`AuditChainRowFrame` wraps the cells for one `AuditChainRow` and applies the row's navigation state:

- The open event is rendered as the current page, marked with an `Open` tag, and is not a link.
- Every other event links to the audit-event route for its event ID.
- Every row receives an outcome tag from `auditOutcomeTag`.
- Non-open rows receive a chevron indicating that they can be opened.
- `pinned` marks a path row that was loaded after the main page and is rendered ahead of rows that were not loaded yet.

`ChainContext` supplies the open event ID, the reference timestamp used for cross-day display, and the path from the root to the open event. The component's layout constants keep nested levels aligned on a left rail and reserve space for the open-row marker.

### Audit Chain Total Sessions

`AuditChainTotalSessions` is used only when a chain started remote sessions. It issues a filtered-count query using the chain root and the session IDs. The result is passed through `auditChainLeftToSessions`, which removes session events already represented by the session lists. The resulting count is rendered through `AuditChainCaption` as the number of chain descendants that remain relevant to the chain summary.

The query uses `useRetryKey`, so retrying the enclosing section causes a fresh request without changing the component's inputs.

## Data Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Page as "Audit Event Page"
    participant Target as "Audit Target Block"
    participant Chain as "Audit Chain Section"
    participant Relay as "Relay Environment"
    participant API as "Audit API"

    User->>Page: Open audit event
    Page->>Target: Render fragment reference
    Target->>Relay: Read target fragment
    Relay->>API: Fetch event details and live records
    API-->>Relay: Event fields and optional live entities
    Relay-->>Target: Resolve target presentation
    Page->>Chain: Decide whether a chain is needed
    Chain->>Relay: Read chain ancestor or root
    Relay->>API: Fetch one chain level
    API-->>Relay: Event row or typed read error
    Relay-->>Chain: Continue walk or stop at archive boundary
    Chain-->>Page: Render isolated chain state
    Page-->>User: Show event details and navigable chain
```

## Chain Traversal Model

The chain is represented as a path ordered from the earliest event read toward the open event. `AuditChainWalk` keeps ancestors nearest-first while recursively reading upward. At the stopping point, `auditChainPath` converts the open event and collected ancestors into the display order consumed by `AuditChainTree`.

The traversal deliberately favors partial, truthful data over an all-or-nothing chain:

- A parent outside the retained history window does not prevent the visible portion from rendering.
- A missing root can produce an archive boundary or a quiet stop, depending on the error classification.
- A non-missing query error escapes to the chain block's local boundary and exposes retry behavior.
- The chain section is omitted entirely when the event has no meaningful chain relationship.

```mermaid
flowchart TD
    Start["Open Event"] --> Decide["Find Next Ancestor"]
    Decide --> Member{{"Ancestor Is Chain Member?"}}
    Member -->|"Yes"| ReadMember["Read Root-Scoped Ancestor"]
    ReadMember --> Found{{"Ancestor Found?"}}
    Found -->|"Yes"| Continue["Add Ancestor and Continue"]
    Found -->|"No"| Partial["Render Partial Path"]
    Member -->|"No"| Root{{"Next Ancestor Is Root?"}}
    Root -->|"Yes"| ReadRoot["Read Root Event"]
    ReadRoot --> RootState{{"Root Read Result"}}
    RootState -->|"Present"| ContinueRoot["Add Root and Continue"]
    RootState -->|"Missing or Historical"| Archive["Render Archive Boundary"]
    RootState -->|"Other Error"| Retry["Show Chain Retry State"]
    Root -->|"No"| Stop["Render Current Path"]
    Continue --> Decide
    ContinueRoot --> Decide
```

## Error And Loading Behavior

The module separates user-visible correctness from optional relationship data:

- Target fields use Relay's fragment state. A null fragment reference produces field placeholders rather than fabricated values.
- The chain has its own `ContentErrorBoundary`; a chain failure does not replace the event page.
- Loading states are announced through `LoadingSuspense` and drawn with `TextLineSkeleton`.
- The chain's retry key is obtained from `useRetryKey` and passed to Relay queries as `fetchKey`.
- A root `not-found` result is interpreted as a historical or deleted ancestor rather than an application failure.
- Unexpected root errors become `AuditEventReadError`, allowing the enclosing chain block to present a retry action.

## Presentation And Accessibility

The components use shared OpenFrame UI primitives for tags, truncation, loading, and error states. Important interaction rules include:

- The open row uses `aria-current="page"` and is not keyboard-navigable as a redundant self-link.
- Other chain rows use Next.js links and expose a visible chevron to communicate navigation.
- The outcome label remains visible for every row, including unknown wire outcomes, which fall back to a readable code and a neutral visual variant.
- Customer and device values are truncated without losing the deleted-state indicator.
- Event and request IDs are presented through copyable controls rather than requiring manual selection.
- Narrow layouts stack chain cells; wider layouts align time, action, target, and reason columns.

## Dependency Relationships

The module depends on the following local contracts and runtime libraries:

- The audit list domain supplies `AuditChainRow`, chain traversal helpers, outcome presentation, origin-tool labels, and customer/device sentence helpers.
- The generated Relay types describe the result shapes for the ancestor, root, session-count, and target-fragment operations.
- React Relay supplies `graphql`, `useFragment`, and `useLazyLoadQuery`.
- OpenFrame frontend-core supplies loading primitives, UI tags, truncation, class-name composition, and skeletons. The repository consumes `@flamingo-stack/openframe-frontend-core` from the pinned package snapshot recorded for the frontend.
- Application route helpers supply customer, device, and audit-event destinations.

The repository also consumes `openframe_common` and `async_nats` at the versions recorded in the repository ecosystem metadata, but the provided audit-event components do not directly invoke those Rust-facing contracts. They belong to the broader application runtime rather than this view's component boundary.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between live entities and stored historical values. Audit records must remain readable after deletion or renaming.
2. Keep optional reads inside `AuditReadBlock` so a failure remains local to its section.
3. Treat unknown outcome and origin-tool codes as forward-compatible values. Display the wire value instead of dropping the row or label.
4. Maintain the root-query behavior separately from ancestor-query behavior. The chain filter omits the root, and the root read has different missing-data semantics.
5. Use the event ID as the reset identity for section state when adding another independently loaded block.
6. Keep route construction in the shared route helper rather than assembling paths inside presentation components.
7. Update generated Relay types whenever a GraphQL selection changes.

## Verification Scenarios

A focused test pass should cover at least these cases:

- An isolated event with no parent and no children omits the Chain section.
- A session-start event whose only descendants are session events omits the Chain section.
- A normal chain renders ancestors in order and links each non-open row to its event.
- The open row is marked current, shows the `Open` tag, and has no self-link.
- A chain whose root is outside retained history renders an archive boundary.
- A missing ancestor renders the visible partial path without fabricating the missing row.
- An unexpected ancestor or root failure shows the chain retry state without hiding target fields.
- A deleted customer or device renders its stored name or ID with a deleted marker and no stale link.
- A live customer or device links to the current detail page and uses the best available display name.
- Unknown outcome and origin-tool values remain readable.
- A session-count query subtracts events already represented by session lists.
- Loading skeletons and retry requests reset when the event ID changes.

## Runtime Context

The OpenFrame OSS Frontend application is an app repository. It publishes the `openframe_console` Cargo artifact and consumes the OpenFrame frontend core package, `openframe_common`, and the NATS Rust client as pinned in the repository ecosystem metadata. The Logs Page Audit Event module is a browser-facing slice of that application and does not publish a separate artifact.
