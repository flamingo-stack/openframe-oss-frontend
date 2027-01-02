# Clickup Task Type Utils

The Clickup Task Type Utils module translates ClickUp `custom_item_id` values into human-readable task-type labels. It is a small, pure TypeScript utility from the OpenFrame frontend core library, consumed by chat-inline cards and activity feeds in applications built on the frontend core package.

The implementation is defined in the OpenFrame OSS Library source file [`clickup-task-type-utils.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/clickup-task-type-utils.ts).

## Purpose and Scope

ClickUp task records expose their type through a numeric `custom_item_id`. Showing that number directly in a user interface would produce an opaque badge such as `task-1100`. Clickup Task Type Utils provides two related capabilities:

- A single source of truth for ClickUp's standard task-type identifiers through `CUSTOM_ITEM_ID`.
- A safe resolver, `getTaskTypeLabel`, that converts a known identifier into a display label and returns `null` for values the module does not recognize.

The module intentionally covers only presentation-oriented label resolution. The source comments distinguish it from broader ClickUp helpers used by synchronization code, such as delivery and workspace-slug helpers. Those concerns are outside this module's scope.

## Architecture Overview

Clickup Task Type Utils has no internal sub-modules and no runtime state. Its architecture is a constant lookup domain represented as a `switch`-based resolver.

```mermaid
flowchart LR
    Record["ClickUp task record"] --> ItemId["custom_item_id"]
    ItemId --> Resolver["getTaskTypeLabel"]
    Constants["CUSTOM_ITEM_ID constants"] --> Resolver
    Resolver -->|"known identifier"| Label["Human-readable label"]
    Resolver -->|"unknown, null, or undefined"| Fallback["null for caller fallback"]
    Label --> Surface["Chat-inline cards and activity feeds"]
    Fallback --> Surface
```

### Runtime Boundary

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The current application uses that library as an upstream dependency. The frontend application does not need to know how ClickUp identifiers are represented internally; it passes the record's optional numeric value to the resolver and handles the result for presentation.

## Core Components

### `CUSTOM_ITEM_ID`

`CUSTOM_ITEM_ID` is an `as const` object containing the supported standard ClickUp task-type identifiers:

| Constant | Identifier | Label |
| --- | ---: | --- |
| `TASK` | `1000` | Task |
| `MILESTONE` | `1001` | Milestone |
| `RECURRING` | `1002` | Recurring |
| `SUBTASK` | `1003` | Subtask |
| `FORM` | `1004` | Form |
| `PLAN` | `1006` | Plan |
| `STRATEGY` | `1007` | Strategy |
| `BUG` | `1008` | Bug |
| `REQUEST` | `1009` | Request |
| `FEATURE` | `1010` | Feature |
| `STORY` | `1011` | Story |
| `EPIC` | `1012` | Epic |
| `COMPONENT` | `1013` | Component |
| `INITIATIVE` | `1014` | Initiative |

The standard ClickUp task representation also treats `null` and `1000` as the ordinary Task type. This module explicitly maps `1000` to `Task`; `null` and `undefined` reach the resolver's default branch and produce `null`, allowing the caller to choose its own generic-task behavior.

### `getTaskTypeLabel`

`getTaskTypeLabel(customItemId: number | null | undefined): string | null` performs an exact match against the supported constants.

Its behavior is deterministic:

1. A known numeric identifier returns its corresponding title-cased label.
2. `null` or `undefined` returns `null`.
3. An unknown numeric identifier returns `null`.
4. The function does not throw, mutate input, perform I/O, or make network requests.

Returning `null` is deliberate. Callers can render a generic `Task` affordance when the identifier is absent or belongs to a newer or custom ClickUp type, rather than exposing an implementation-specific numeric value to users.

## Data Flow

```mermaid
flowchart TD
    Start["Receive task custom_item_id"] --> Check{"Known standard identifier?"}
    Check -->|"Yes"| Lookup["Select matching CUSTOM_ITEM_ID case"]
    Lookup --> ReturnLabel["Return display label"]
    Check -->|"No, null, or undefined"| ReturnNull["Return null"]
    ReturnLabel --> Consumer["Caller renders task type"]
    ReturnNull --> Consumer
    Consumer --> End["Chat or activity-feed presentation"]
```

## Integration Guidance

Consumers should treat the return value as optional because the resolver intentionally returns `string | null`:

```typescript
const label = getTaskTypeLabel(task.custom_item_id);
const visibleLabel = label ?? 'Task';
```

Use the resolver when a task type is being displayed in a chat card, activity feed, badge, or similar user-facing surface. Do not duplicate the numeric mapping in a component. Keeping the mapping in `CUSTOM_ITEM_ID` and `getTaskTypeLabel` prevents labels from drifting between surfaces.

When a new ClickUp standard type is introduced, update both the constant object and the resolver's switch cases. Also review any consumer fallback behavior so an unrecognized identifier remains understandable while the library is being updated.

## Error Handling and Compatibility

The module uses a non-throwing fallback rather than treating unknown values as errors. This makes it compatible with:

- Older records that lack a task-type value.
- Future ClickUp task types not yet represented by the library.
- Custom workspace-specific identifiers.
- Partial or malformed data received by a presentation component.

The fallback does not imply that an unknown identifier is a standard Task. It signals that the caller must decide how to present missing or unsupported type information.

## Testing Considerations

Tests for this module should verify the public behavior rather than implementation details:

- Every entry in `CUSTOM_ITEM_ID` resolves to the expected label.
- `null` resolves to `null`.
- `undefined` resolves to `null`.
- An unsupported numeric value, such as `1100`, resolves to `null`.
- The resolver remains side-effect free and does not alter the input value.

A table-driven test is appropriate because the mapping is a finite set of identifier-label pairs. Any future identifier should be added to the table and to the implementation's supported mapping together.

## Relationship to the Frontend Application

OpenFrame OSS Frontend consumes the frontend core library, where this module executes as part of the application's chat and activity-feed presentation paths. The module does not publish an API endpoint, store data, or control navigation. It is a leaf-level formatting utility that standardizes how external ClickUp task metadata is exposed to users.

## Source Reference

- [Clickup Task Type Utils source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/clickup-task-type-utils.ts)
