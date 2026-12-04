# Clickup Task Type Utils

The Clickup Task Type Utils module provides a small, deterministic translation layer for ClickUp task type identifiers. It converts ClickUp `custom_item_id` values into human-readable labels for chat-inline cards and activity feeds.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its implementation is intentionally narrower than the corresponding hub utility: it exposes task-type labeling only, while delivery and workspace-slug helpers remain outside this library module.

## Module Scope

Clickup Task Type Utils contains two public exports:

- `CUSTOM_ITEM_ID`: an immutable mapping of supported ClickUp task type names to numeric identifiers.
- `getTaskTypeLabel`: a resolver that returns a display label for a supported identifier or `null` for an unsupported value.

The resolver accepts `number`, `null`, or `undefined`. It does not perform network access, configuration lookup, persistence, localization, or mutation.

## Architecture Overview

```mermaid
flowchart LR
    ClickupPayload["ClickUp task payload"] --> Resolver["getTaskTypeLabel"]
    Constants["CUSTOM_ITEM_ID constants"] --> Resolver
    Resolver --> ChatCard["Chat-inline card"]
    Resolver --> ActivityFeed["Activity feed"]
    Resolver --> Fallback["Generic Task fallback"]
```

The application or a shared chat component supplies the task's `custom_item_id`. The resolver compares that value with the supported constants. A recognized value becomes a human-readable label; an unrecognized, missing, or null value is represented by `null`, allowing the caller to choose a generic presentation.

## Package And Source Location

The implementation is supplied by the OpenFrame frontend library rather than being defined in the application repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed version:** `0.0.977` via the package preview URL recorded for this repository
- **Source file:** `openframe-frontend-core/src/components/chat/utils/clickup-task-type-utils.ts`
- **Verified source:** [Clickup Task Type Utils source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/clickup-task-type-utils.ts)

This source is an upstream library file, so changes to the resolver should be coordinated with the library artifact release consumed by the application.

## Public API

### `CUSTOM_ITEM_ID`

`CUSTOM_ITEM_ID` is a readonly object containing the supported standard ClickUp task type identifiers:

| Key | Identifier | Label |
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

The mapping intentionally has no entry for `1005`. The implementation also documents ClickUp's `null` and `1000` task convention, but `null` is handled by the resolver's fallback path and does not return the `Task` label.

### `getTaskTypeLabel`

```typescript
getTaskTypeLabel(customItemId: number | null | undefined): string | null
```

The function uses an exact `switch` comparison:

- Supported identifiers return their corresponding title-cased label.
- `null` returns `null`.
- `undefined` returns `null`.
- Unknown numeric identifiers return `null`.
- Numeric strings are not coerced and therefore return `null`.
- Decimal, negative, or otherwise unsupported numbers return `null`.

Returning `null` is deliberate. It prevents the UI from displaying an implementation-oriented identifier such as `task-1100` and lets the calling surface supply a generic `Task` affordance instead.

## Resolution Flow

```mermaid
flowchart TD
    Start["Receive custom_item_id"] --> Compare{"Supported identifier?"}
    Compare -->|"Yes"| Label["Return human-readable label"]
    Compare -->|"No"| Unknown["Return null"]
    Unknown --> CallerFallback["Caller chooses generic Task presentation"]
    Label --> Render["Render chat or activity UI"]
    CallerFallback --> Render
```

The resolver is total over its declared input type: every accepted input reaches either a known label or the `null` result. There is no exception path for missing or unknown task types.

## Component Interaction

```mermaid
sequenceDiagram
    participant Source as ClickUp data source
    participant Caller as Chat or activity caller
    participant Utils as Clickup Task Type Utils
    participant UI as Presentation surface
    Source->>Caller: Provide custom_item_id
    Caller->>Utils: Call getTaskTypeLabel(id)
    Utils->>Utils: Compare with CUSTOM_ITEM_ID
    Utils-->>Caller: Label or null
    Caller->>UI: Render label or generic Task fallback
```

The module does not own rendering. Consumers are responsible for deciding where the returned label appears, how `null` is handled, and whether a generic label or another visual treatment is appropriate.

## Data And Dependency Flow

```mermaid
flowchart TD
    Input["Task custom_item_id"] --> TypeBoundary["number, null, or undefined"]
    TypeBoundary --> Lookup["Exact switch lookup"]
    Constants["CUSTOM_ITEM_ID readonly map"] --> Lookup
    Lookup --> Known["Known label"]
    Lookup --> Missing["null"]
    Known --> Consumer["Chat/activity consumer"]
    Missing --> Consumer
```

The module has no runtime dependency on ClickUp APIs. Its only functional dependency is the identifier contract represented by `CUSTOM_ITEM_ID`. This makes the resolver suitable for already-fetched records and for UI code that needs stable behavior during loading or partial-data states.

## Behavior Matrix

| Input | Result | Interpretation |
| --- | --- | --- |
| `1000` | `Task` | Standard task |
| `1001` | `Milestone` | Milestone task |
| `1002` | `Recurring` | Recurring task |
| `1003` | `Subtask` | Subtask |
| `1004` | `Form` | Form |
| `1006` | `Plan` | Plan |
| `1007` | `Strategy` | Strategy |
| `1008` | `Bug` | Bug |
| `1009` | `Request` | Request |
| `1010` | `Feature` | Feature |
| `1011` | `Story` | Story |
| `1012` | `Epic` | Epic |
| `1013` | `Component` | Component |
| `1014` | `Initiative` | Initiative |
| `null` | `null` | No task type supplied |
| `undefined` | `null` | Task type unavailable |
| Any other number | `null` | Unknown or unsupported type |

## Design Decisions

### Explicit Allowlist

The resolver uses an explicit allowlist rather than deriving labels from numeric ranges. This avoids presenting unsupported or future ClickUp identifiers as if they were known task types.

### Null For Unknown Values

Unknown values are expected at integration boundaries. Returning `null` keeps the utility non-throwing and gives the caller control over fallback wording and visual treatment.

### Shared Constants

The resolver references `CUSTOM_ITEM_ID` instead of duplicating numeric literals throughout the switch. This keeps the identifier vocabulary visible in one place and reduces the risk of a mapping drift between names and values.

### Library-Side Subset

The file is a library-side subset of the hub's ClickUp utility. Only the label resolver is migrated here because chat-inline cards and activity feeds need display labels; synchronization-specific delivery and workspace-slug helpers are outside this module's responsibility.

## Usage Pattern

A consumer should resolve the identifier before rendering the task type. The consumer should also define the fallback because the utility intentionally returns no presentation-specific default.

```typescript
const label = getTaskTypeLabel(task.custom_item_id);
const displayLabel = label ?? 'Task';
```

This pattern preserves the distinction between a recognized ClickUp type and an unknown or missing type while maintaining a stable user-facing experience.

## Testing Considerations

Tests for this module should verify the public contract rather than implementation details:

1. Every key in `CUSTOM_ITEM_ID` resolves to the expected label.
2. `null` and `undefined` resolve to `null`.
3. The unassigned gap at `1005` resolves to `null`.
4. Unknown values such as `1100`, `-1`, and `NaN` resolve to `null`.
5. A numeric string such as `'1000'` is not accepted as a number.
6. The resolver does not throw for any declared input.

Because the function is pure and synchronous, these checks can be implemented as small unit tests without API mocks, browser setup, or asynchronous fixtures.

## Operational Considerations

- **Adding a task type:** Add a named constant and a matching resolver branch together, then update the behavior matrix and tests.
- **Changing a label:** Treat the label as user-facing copy. Review all chat and activity surfaces that may display it.
- **Handling new ClickUp identifiers:** Keep unknown identifiers returning `null` until their semantics are verified.
- **Version coordination:** Since this module is supplied by `@flamingo-stack/openframe-frontend-core`, publish and consume a library version containing the change before expecting application behavior to change.
- **Fallback ownership:** Keep generic fallback wording in the caller or presentation layer, not in this low-level resolver.

## Summary

Clickup Task Type Utils is a focused normalization boundary between ClickUp's numeric task-type identifiers and OpenFrame's user-facing chat and activity surfaces. `CUSTOM_ITEM_ID` defines the supported vocabulary, while `getTaskTypeLabel` performs a pure exact lookup and returns `null` for values the module cannot safely identify. This design is small, predictable, and resilient to incomplete or evolving ClickUp data.
