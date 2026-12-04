# Types Delivery

The Types Delivery module defines the shared wire contract for ClickUp bug fixes and enhancements. It gives the application and the `@flamingo-stack/openframe-frontend-core` library one canonical representation for delivery items, assignee display identities, task-type labels, and task-type badge colors.

The module is implemented in the upstream OpenFrame OSS Library and consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The source file is [delivery.ts in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/delivery.ts).

## Module Scope

Types Delivery covers the data boundary between delivery-producing API routes and delivery-presenting UI surfaces. The source documentation identifies these consumers:

- `/api/delivery*` route shapes.
- The library's `DeliveryTable`, `DeliveryLists`, and `DeliverySection` components.
- The library's `ReleaseDetailPage`, which renders related delivery items.
- Chat compact cards, which can use `customItemId` to select a task-type icon.
- Card avatar stacks, which consume the optional assignee display identities.

The module is intentionally presentation-aware at the boundary: it carries status colors, display-ready assignee names, avatar URLs, task-type labels, and task-type text-color tokens. It does not contain API calls, state management, or rendering components.

## Architecture Overview

```mermaid
flowchart LR
    ApiRoutes["Delivery API Routes"] --> DeliveryItem["DeliveryItem Wire Shape"]
    DeliveryItem --> DeliveryLists["Delivery Lists"]
    DeliveryItem --> DeliveryTable["Delivery Table"]
    DeliveryItem --> ReleaseDetail["Release Detail Page"]
    DeliveryItem --> ChatCards["Chat Compact Cards"]
    Assignee["Task Assignee Display"] --> DeliveryItem
    Labels["Task Type Labels"] --> DeliveryLists
    Colors["Task Type Text Colors"] --> DeliveryLists
```

The API boundary supplies delivery records. The shared types preserve the shape while downstream library components interpret the fields for tables, lists, release details, chat cards, and avatar stacks.

## Dependency And Ownership Model

Types Delivery belongs to the OpenFrame OSS Library rather than defining a separate application-local model. The frontend consumes the library artifact at the pinned package location recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CoreArtifact["openframe-frontend-core"]
    CoreArtifact --> DeliveryTypes["Types Delivery"]
    DeliveryTypes --> ApiContract["Delivery API Contract"]
    DeliveryTypes --> Presentation["Delivery Presentation Surfaces"]
```

This ownership model prevents the API route shape and shared delivery UI from drifting apart. Changes to the upstream type definitions should therefore be reviewed as contract changes, even when the visible change is limited to a card or table.

## Core Data Model

### Delivery Item

`DeliveryItem` is the primary wire-safe record. It represents one ClickUp task associated with product delivery work.

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable task identifier. |
| `title` | `string` | Task title shown to users. |
| `description` | `string` | Task description or explanatory content. |
| `status` | `string` | Current ClickUp status. |
| `statusColor` | `string` | ClickUp-provided status color for status presentation. |
| `taskType` | `'Request' \| 'Bug' \| string` | ClickUp task type. The open string branch permits additional task types. |
| `customItemId` | `number \| null` | Canonical ClickUp custom item identifier, when available. |
| `assignees` | `TaskAssigneeDisplay[] \| undefined` | Optional display identities for assigned members. |
| `listNames` | `string[]` | ClickUp lists associated with the task. |
| `dateOpened` | `number` | Opening time as a Unix timestamp. |
| `dateUpdated` | `number` | Last update time as a Unix timestamp. |
| `dateClosed` | `number \| null` | Closing time, or `null` while open. |
| `clickupUrl` | `string` | Link to the ClickUp task. |

The timestamp fields are numeric Unix timestamps rather than formatted strings. Consumers are responsible for applying the appropriate locale, timezone, and date formatting policy.

### Task Assignee Display

`TaskAssigneeDisplay` is the deliberately minimized assignee shape exposed on the wire:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `number` | Stable ClickUp member identifier and render key. |
| `name` | `string \| null` | Display name, when available. |
| `avatarUrl` | `string \| null` | Avatar URL, when available. |

The type intentionally excludes email addresses. Delivery and roadmap boards are public surfaces, so the server resolves the ClickUp assignee and profile data into only the display fields required by the UI. This is both a privacy boundary and a useful constraint for consumers: presentation code should not expect an email to be present.

### Delivery Response Grouping

The source file also defines `DeliveryResponse`, which groups items into two collections:

- `completed: DeliveryItem[]`
- `inProgress: DeliveryItem[]`

This grouping is suitable for list or section views that separate completed delivery work from currently active work. It does not add a third state; individual item status remains available through `DeliveryItem.status`.

## Task Type Presentation

### Task Type Labels

`TASK_TYPE_LABELS` is an immutable mapping for badge copy:

| Task Type | Label |
| --- | --- |
| `Request` | `ENHANCEMENT` |
| `Bug` | `BUG-FIX` |

The mapping separates the ClickUp wire value from the user-facing label. Consumers should use the mapping rather than duplicating these strings in components.

### Task Type Text Colors

`TASK_TYPE_TEXT_COLORS` is an immutable mapping for badge text classes:

| Task Type | Text Color Class |
| --- | --- |
| `Request` | Empty string, which selects the default white or grey treatment. |
| `Bug` | `text-[var(--ods-attention-red-error)]`, using the ODS attention-red token. |

The color mapping is intentionally narrower than the task type union. Unknown task types should use the consumer's default presentation behavior unless a future mapping adds explicit treatment.

## Data Flow

```mermaid
flowchart TD
    ClickUp["ClickUp Task"] --> Resolver["Server-Side Resolver"]
    Resolver --> Identity["Name And Avatar Identity"]
    Resolver --> Item["DeliveryItem"]
    Resolver --> Grouped["DeliveryResponse Groups"]
    Item --> TypeIcon["Task Type Icon Selection"]
    Item --> StatusView["Status And Date Presentation"]
    Identity --> AvatarStack["Avatar Stack"]
    Grouped --> DeliveryView["Delivery Lists Or Table"]
    Item --> ReleaseView["Related Release Delivery"]
```

The important boundary is the server-side resolver. It produces the public-safe assignee shape and preserves ClickUp identifiers and timestamps. UI consumers then derive icons, labels, colors, and formatted text without needing direct access to ClickUp member records.

## Component Interaction

```mermaid
sequenceDiagram
    participant Route as Delivery API Route
    participant Model as Shared Delivery Model
    participant View as Delivery Surface
    participant Card as Compact Card
    Route->>Model: Return delivery records
    Model-->>View: Provide DeliveryItem values
    View->>Model: Read status, type, lists, and timestamps
    Model-->>View: Provide label and color mappings
    View->>Card: Pass customItemId and optional assignees
    Card-->>View: Render task icon and avatar stack
```

`DeliveryItem` is passive data. It does not perform enrichment or formatting itself. Presentation surfaces decide how to render the stable identifiers, status data, list memberships, and timestamps.

## Processing And Rendering Flow

```mermaid
flowchart TD
    Start["Receive Delivery Data"] --> Validate["Read Required Fields"]
    Validate --> Type["Resolve Task Type"]
    Type --> Known{{"Known Task Type?"}}
    Known -->|"Yes"| Mapping["Use Label And Color Mapping"]
    Known -->|"No"| Default["Use Default Presentation"]
    Mapping --> Assignees["Render Optional Assignees"]
    Default --> Assignees
    Assignees --> Status["Render Status And Dates"]
    Status --> Link["Render ClickUp Link"]
    Link --> Finish["Display Delivery Item"]
```

A consumer should treat `assignees` and `dateClosed` as nullable or absent data, respectively. An item can be open without a closing timestamp, and producers that do not enrich assignees can omit the `assignees` property.

## Consumer Guidance

### Rendering Task Types

Use `taskType` for semantic classification and `customItemId` when the UI needs the canonical ClickUp custom item identity. In particular, chat compact cards can use `customItemId` for type-specific icons rather than relying on two-letter initials.

For badge copy and text styling, use `TASK_TYPE_LABELS` and `TASK_TYPE_TEXT_COLORS`. Keep fallback behavior for values outside the currently mapped `Request` and `Bug` cases because `taskType` deliberately allows additional strings.

### Rendering Assignees

When `assignees` is present, pass each `TaskAssigneeDisplay` to the avatar-stack presentation layer. Use `id` as the stable key and handle `name` and `avatarUrl` independently because either value may be `null`.

Do not add email-dependent rendering to this contract. Email is intentionally excluded from the public wire shape.

### Rendering Dates And Status

Treat `dateOpened` and `dateUpdated` as required Unix timestamps. Treat `dateClosed` as optional in value: `null` indicates that the item has not closed. `statusColor` is supplied by ClickUp and should be preserved when a status indicator or status badge needs the source color.

### Rendering List Membership

`listNames` can contain the task's home list and additional ClickUp list locations. Render all available names when the surface supports multiple associations. Producers are expected to provide a single-element fallback containing the home list when there are no additional locations.

## Compatibility And Privacy Considerations

- The `taskType` union is open-ended. Do not assume that `Request` and `Bug` are the only future values.
- The task-type mappings are narrower than the wire type, so unknown values need a safe default.
- `customItemId` can be `null`; icon selection must retain a fallback.
- `assignees` is optional because some producers, including activity-cache recent-task data, may not enrich it.
- Assignee `name` and `avatarUrl` can each be `null`.
- `dateClosed` is nullable for active tasks.
- Assignee emails are excluded by design and must not be reintroduced into public delivery payloads.
- The type is shared by API shapes and UI components, so field renames or semantic changes require coordinated updates across both sides.

## Testing And Maintenance Focus

Changes to Types Delivery should be checked against these contract cases:

1. A completed item has a non-null `dateClosed` and appears in `DeliveryResponse.completed`.
2. An active item has a null `dateClosed` and appears in `DeliveryResponse.inProgress`.
3. A `Request` renders `ENHANCEMENT` with the default text color.
4. A `Bug` renders `BUG-FIX` with the ODS attention-red text class.
5. An unknown task type remains renderable through default presentation behavior.
6. An item with no enriched assignees remains valid when `assignees` is omitted.
7. An item with null assignee names or avatar URLs does not break avatar rendering.
8. A task associated with multiple ClickUp lists preserves every value in `listNames`.
9. A missing `customItemId` uses the task-type icon fallback.

## Source And Artifact Reference

- [Delivery type definitions in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/delivery.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core@0.0.977` from the repository's pinned package source
