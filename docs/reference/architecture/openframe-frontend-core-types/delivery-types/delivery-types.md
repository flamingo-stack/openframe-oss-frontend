# Delivery Types

The Delivery Types module defines the shared wire contracts used by OpenFrame delivery surfaces. It models ClickUp bug-fix and enhancement tasks, their display-safe assignee identities, task-type presentation metadata, and the grouped response returned by delivery APIs.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by the web application. Its canonical implementation is [`delivery.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/delivery.ts).

## Purpose and Scope

Delivery Types provides a stable boundary between delivery-task producers and presentation components such as delivery tables, lists, sections, compact chat cards, and release-detail views. It centralizes the following concerns:

- The shape of an individual delivery task.
- The display-safe identity of each task assignee.
- The mapping from ClickUp task types to user-facing badge labels.
- The mapping from task types to badge text-color classes.
- The grouping of delivery tasks into completed and in-progress collections.

The module is deliberately focused on contracts and presentation metadata. It does not fetch tasks, resolve ClickUp identities, perform sorting, or render UI components.

## Architectural Position

Delivery Types sits in the shared frontend-core library rather than in a page-specific application module. This lets the hub API route shapes, reusable delivery components, and release-detail consumers use one canonical representation.

```mermaid
flowchart LR
    Producer["Delivery API or Activity Cache"] --> Contract["Delivery Types Contracts"]
    Contract --> Tables["Delivery Table and Lists"]
    Contract --> Section["Delivery Section"]
    Contract --> Cards["Compact Chat Cards"]
    Contract --> Release["Release Detail Views"]
    Contract --> Metadata["Task Type Presentation Metadata"]
```

The implementation source belongs to the OpenFrame OSS Library, while the OpenFrame OSS Frontend consumes the published frontend-core artifact. The source file header describes the contracts as shared between `/api/delivery*` route shapes and the library's delivery surfaces.

## Contract Inventory

| Export | Kind | Responsibility |
| --- | --- | --- |
| `TaskAssigneeDisplay` | Interface | Wire-safe assignee identity containing an ID, name, and avatar URL. |
| `DeliveryItem` | Interface | Complete delivery-task representation used by delivery surfaces. |
| `DeliveryResponse` | Interface | Groups delivery items into completed and in-progress collections. |
| `TASK_TYPE_LABELS` | Constant | Converts supported task types into badge labels. |
| `TASK_TYPE_TEXT_COLORS` | Constant | Converts supported task types into badge text-color classes. |

## Delivery Item Model

`DeliveryItem` is the primary contract. It combines task identity, task classification, status information, list membership, timestamps, and a navigable ClickUp URL.

### Identity and Content

- `id` is the task identifier represented as a string.
- `title` is the task title shown by delivery surfaces.
- `description` contains the task description.
- `clickupUrl` points to the corresponding ClickUp task.

### Status and Classification

- `status` contains the ClickUp status value.
- `statusColor` contains the ClickUp status color.
- `taskType` accepts the known values `Request` and `Bug`, while also allowing other string task types for forward compatibility.
- `customItemId` carries the canonical ClickUp custom item ID when available. It is nullable because some producers may not provide one.

The custom item ID is intended to let compact cards select a task-specific icon through `TaskTypeIcon`, instead of relying on a two-letter initials fallback. The source comments identify `1008` as the ClickUp ID for `Bug` and `1009` as the ID for `Request`.

### Assignees

- `assignees` is optional because some producers do not enrich tasks with assignee data.
- When present, it is an array of `TaskAssigneeDisplay` values.
- The contract intentionally exposes names and avatar URLs, but never email addresses.

This is a wire-safety rule for public roadmap and delivery surfaces. Assignee identities are resolved server-side from ClickUp assignees and profiles before being placed on the wire.

### List Membership

`listNames` contains every ClickUp list associated with the task, including the home list and any additional locations created through ClickUp's multiple-list association feature. Consumers can display all associated lists without making a second lookup.

The producer is expected to provide a single-element array containing the home list when no additional locations exist. This keeps the consumer contract uniform: consumers can always iterate over `listNames` rather than handling a separate single-list field.

### Time Fields

The three time fields use Unix timestamps:

- `dateOpened` is the task's opening time.
- `dateUpdated` is the most recent update time.
- `dateClosed` is the closing time, or `null` when the task is not closed.

The contract does not prescribe a display timezone or date format. Those decisions belong to the consuming UI or formatting utilities.

## Assignee Display Contract

`TaskAssigneeDisplay` is intentionally smaller than a full ClickUp member or user profile:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Stable ClickUp member identifier and render key. |
| `name` | `string \| null` | Display name, when available. |
| `avatarUrl` | `string \| null` | Avatar URL, when available. |

The nullable fields allow the wire contract to represent partially available profile data without inventing placeholder values. The shape is designed to feed an `AvatarStack` directly.

```mermaid
flowchart TD
    ClickUp["ClickUp Assignee"] --> Resolver["Server-Side Identity Resolver"]
    Profile["Profile Data"] --> Resolver
    Resolver --> SafeIdentity["TaskAssigneeDisplay"]
    SafeIdentity --> AvatarStack["Avatar Stack"]
    Resolver -.->|"Email excluded"| PublicWire["Public Delivery Wire"]
```

## Response Grouping

The source file also defines `DeliveryResponse`, which groups `DeliveryItem` values by lifecycle state:

- `completed` contains completed delivery items.
- `inProgress` contains delivery items that are still in progress.

Both properties are arrays and may be empty. The grouping is a response-level convention; the `DeliveryItem.status` field remains available for consumers that need the underlying ClickUp status.

## Task Type Presentation Metadata

### Badge Labels

`TASK_TYPE_LABELS` maps supported task types to the labels shown in badges:

| Task Type | Badge Label |
| --- | --- |
| `Request` | `ENHANCEMENT` |
| `Bug` | `BUG-FIX` |

The mapping is declared with `as const`, so TypeScript preserves the literal key and value types for consumers that derive types from the object.

### Badge Text Colors

`TASK_TYPE_TEXT_COLORS` maps task types to text-color classes:

| Task Type | Text-Color Value |
| --- | --- |
| `Request` | Empty string, meaning the default white or grey styling. |
| `Bug` | `text-[var(--ods-attention-red-error)]`, using the ODS attention-red token. |

The constants separate semantic task classification from component markup. A badge component can look up the label and color without duplicating task-type conditionals.

## Data Flow

```mermaid
sequenceDiagram
    participant Source as Delivery Producer
    participant Wire as Delivery Types Contract
    participant Surface as Delivery Surface
    participant User as User
    Source->>Wire: Provide DeliveryItem values
    Wire-->>Surface: Expose task fields and optional assignees
    Surface->>Surface: Resolve badge label and text color
    Surface->>Surface: Render lists, status, timestamps, and avatars
    Surface-->>User: Present delivery task information
```

A typical flow is:

1. A delivery producer obtains ClickUp task data and, where supported, resolves safe assignee display data.
2. The producer emits `DeliveryItem` values and may group them in a `DeliveryResponse`.
3. A delivery surface reads task content, status, list names, timestamps, and the ClickUp URL.
4. The surface uses `TASK_TYPE_LABELS` and `TASK_TYPE_TEXT_COLORS` for consistent task-type badges.
5. If `assignees` is present, the surface passes the display identities to an avatar stack.
6. If `assignees` is absent, the surface must tolerate the missing enrichment and render the rest of the task.

## Component Interaction Model

```mermaid
flowchart TD
    Response["DeliveryResponse"] --> Completed["Completed Items"]
    Response --> Progress["In-Progress Items"]
    Completed --> Item["DeliveryItem"]
    Progress --> Item
    Item --> CoreFields["Title, Description, Status, Dates"]
    Item --> Classification["Task Type and Custom Item ID"]
    Item --> Lists["Associated List Names"]
    Item --> AssigneeData["Optional Assignees"]
    Classification --> Labels["Task Type Labels"]
    Classification --> Colors["Task Type Text Colors"]
    AssigneeData --> Avatars["Avatar Stack"]
```

This model keeps responsibilities distinct:

- `DeliveryItem` carries task data.
- `TaskAssigneeDisplay` carries only the identity data required for display.
- The constants carry reusable presentation policy.
- Components decide layout, interaction, and formatting.

## TypeScript Shape

The following abbreviated example shows how a consumer can use the contracts without duplicating the wire shape:

```typescript
import {
  TASK_TYPE_LABELS,
  TASK_TYPE_TEXT_COLORS,
  type DeliveryItem,
} from '@flamingo-stack/openframe-frontend-core'

function getTaskBadge(item: DeliveryItem) {
  const knownType = item.taskType === 'Bug' || item.taskType === 'Request'
    ? item.taskType
    : 'Request'

  return {
    label: TASK_TYPE_LABELS[knownType],
    textColor: TASK_TYPE_TEXT_COLORS[knownType],
  }
}
```

The fallback in this example is consumer policy for an unknown task type. The contract itself preserves unknown string values through the `taskType` type and does not force them into one of the two known categories.

## Invariants and Compatibility Rules

1. **Assignee privacy:** Delivery wire data must not include assignee email addresses.
2. **Optional enrichment:** Consumers must handle `assignees` being omitted.
3. **Nullable profile fields:** Consumers must handle `name` and `avatarUrl` being `null`.
4. **Nullable closure time:** `dateClosed` is `null` for tasks that are not closed.
5. **Stable list iteration:** `listNames` is always an array, including tasks with only one list.
6. **Unknown task types:** `taskType` can contain values beyond `Request` and `Bug`; consumers should provide an intentional fallback when rendering unknown types.
7. **Separate status and classification:** `status` describes lifecycle state, while `taskType` and `customItemId` describe task classification.
8. **Unix timestamps:** Date fields are numeric timestamps and require formatting at the presentation boundary.

## Extension Guidance

When adding a field to `DeliveryItem`, consider whether it is needed by multiple delivery surfaces and whether it is safe for public wire responses. Prefer a nullable or optional field when older producers may not provide the value.

When adding a new task type:

1. Extend the task-type handling in the consuming components.
2. Add a corresponding entry to `TASK_TYPE_LABELS` if it needs a dedicated badge label.
3. Add a corresponding entry to `TASK_TYPE_TEXT_COLORS` if it needs non-default styling.
4. Confirm whether a ClickUp custom item ID is available for icon selection.
5. Preserve fallback behavior for producers and consumers that do not yet understand the new type.

Avoid moving identity resolution into presentation components. The existing contract intentionally expects server-side enrichment so public delivery surfaces receive only the display identity they require.

## Source Reference

- [Delivery Types source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/delivery.ts)
