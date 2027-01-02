# Agent Status Utils

The Agent Status Utils module provides the shared status-to-color interpretation used by chat-adjacent status badges. It is a focused utility within the `openframe-frontend-core` library and is consumed by applications in the OpenFrame OSS Frontend repository.

The module currently exposes one public resolver, `getStatusColorScheme`. The resolver converts job, processing, ClickUp task, review-cycle, and log-level status strings into an abstract `ColorScheme` value. Concrete visual colors remain the responsibility of the consuming `StatusBadge` component.

## Module Location

Agent Status Utils is a child of the Chat Utils area in the OpenFrame frontend component library:

```text
openframe-frontend-core
└── components
    └── chat
        └── utils
            └── agent-status-utils
```

The implementation is maintained in the OpenFrame OSS Library rather than duplicated in this frontend application:

[View `agent-status-message.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/agent-status-message.ts)

## Responsibilities

Agent Status Utils has four primary responsibilities:

- Normalize an incoming status for fallback and partial matching by lowercasing it.
- Recognize exact statuses with explicit precedence.
- Recognize broader status families such as `complete`, `done`, `review`, and `working`.
- Return a stable, presentation-independent color scheme for a `StatusBadge`.

It deliberately does not:

- Render a badge.
- Return CSS class names.
- Define concrete color tokens.
- Build an SSE status message.
- Perform asynchronous work or access application state.

## Architecture Overview

The module sits between status-producing features and the badge component that renders the result. The utility belongs to the shared library, while the application supplies status values through the relevant chat-adjacent UI.

```mermaid
flowchart LR
    StatusSource["Job, task, review, or log status"] --> Resolver["getStatusColorScheme"]
    Resolver --> Scheme["ColorScheme"]
    Scheme --> StatusBadge["StatusBadge component"]
    StatusBadge --> VisualUI["Rendered status badge"]
```

This separation keeps status semantics centralized while allowing the badge implementation to choose the actual visual representation for each abstract scheme.

## Public API

### `ColorScheme`

`ColorScheme` is a string union containing the five values that the resolver may return:

| Value | Semantic use |
| --- | --- |
| `success` | Completed, successful, or active states |
| `error` | Failed, cancelled, blocked, or error states |
| `warning` | Pending, warning, working, or progress states |
| `cyan` | Running, processing, review, or closed states |
| `default` | Draft, informational, unknown, or unmatched states |

### `getStatusColorScheme`

```typescript
function getStatusColorScheme(status: string): ColorScheme
```

The function accepts a status string and returns one of the `ColorScheme` values. It is synchronous, deterministic, and side-effect free.

## Resolution Algorithm

The resolver evaluates statuses in two stages:

1. **Exact matching** checks the original status value against known case-sensitive literals.
2. **Partial matching** checks a lowercased copy of the status for recognized substrings.

If neither stage matches, the resolver returns `default`.

```mermaid
flowchart TD
    Input["Status string"] --> Exact["Check exact status"]
    Exact -->|"Known exact value"| ExactScheme["Return mapped ColorScheme"]
    Exact -->|"No exact match"| Normalize["Lowercase for fallback matching"]
    Normalize --> Complete["Contains complete or done?"]
    Complete -->|"Yes"| Success["Return success"]
    Complete -->|"No"| Review["Contains review?"]
    Review -->|"Yes"| Cyan["Return cyan"]
    Review -->|"No"| Working["Contains working or progress?"]
    Working -->|"Yes"| Warning["Return warning"]
    Working -->|"No"| Blocked["Contains blocked or failed?"]
    Blocked -->|"Yes"| Error["Return error"]
    Blocked -->|"No"| Default["Return default"]
```

### Exact Status Mapping

Exact matching is performed before substring matching. The recognized mappings are:

| Exact status | Returned scheme |
| --- | --- |
| `completed` | `success` |
| `success` | `success` |
| `active` | `success` |
| `failed` | `error` |
| `failure` | `error` |
| `cancelled` | `error` |
| `error` | `error` |
| `running` | `cyan` |
| `processing` | `cyan` |
| `closed` | `cyan` |
| `pending` | `warning` |
| `warning` | `warning` |
| `draft` | `default` |
| `info` | `default` |

The source implementation preserves the original value for this exact-match switch. Consequently, callers should provide the canonical lowercase status values when they need an exact mapping. The lowercased copy is used by the fallback matching stage.

### Partial Status Mapping

When there is no exact match, the lowercased status is checked for these substrings, in order:

| Substring condition | Returned scheme | Example inputs |
| --- | --- | --- |
| Includes `complete` or `done` | `success` | `Complete`, `done by technician` |
| Includes `review` | `cyan` | `in review`, `review required` |
| Includes `working` or `progress` | `warning` | `working`, `in progress` |
| Includes `blocked` or `failed` | `error` | `blocked`, `execution failed` |
| No condition matches | `default` | `queued`, `unknown`, `archived` |

The ordering is significant. For example, a status containing more than one recognized word is assigned according to the first matching partial condition.

## Data Flow

The utility does not transform or retain status data. Each invocation follows the same short-lived path:

```mermaid
sequenceDiagram
    participant Producer as Status producer
    participant Resolver as Agent Status Utils
    participant Badge as StatusBadge
    Producer->>Resolver: Pass status string
    Resolver->>Resolver: Check exact mappings
    Resolver->>Resolver: Check lowercase partial mappings
    Resolver-->>Badge: Return ColorScheme
    Badge->>Badge: Map scheme to concrete badge colors
    Badge-->>Producer: Render status presentation
```

## Behavioral Examples

```typescript
getStatusColorScheme('completed') // 'success'
getStatusColorScheme('running') // 'cyan'
getStatusColorScheme('pending') // 'warning'
getStatusColorScheme('failed') // 'error'
getStatusColorScheme('draft') // 'default'
getStatusColorScheme('Done by automation') // 'success'
getStatusColorScheme('in review') // 'cyan'
getStatusColorScheme('in progress') // 'warning'
getStatusColorScheme('blocked by policy') // 'error'
getStatusColorScheme('queued') // 'default'
```

The function's declared parameter is `string`, but the implementation defensively handles a nullish runtime value by treating it as an empty string during lowercase normalization. Because the exact-match switch uses the original value, this fallback behavior leads to `default` for such input rather than throwing during normalization.

## Integration Contract

Consumers should treat the returned scheme as an abstract semantic value rather than a CSS or design-system token. A typical integration has three steps:

1. Obtain a status from a job, processing event, task record, review cycle, or log entry.
2. Pass the status to `getStatusColorScheme`.
3. Provide the returned scheme to the badge component that owns visual styling.

```mermaid
flowchart TD
    Event["Status-bearing event"] --> Status["Extract status string"]
    Status --> Map["getStatusColorScheme(status)"]
    Map --> Abstract["Abstract ColorScheme"]
    Abstract --> Badge["StatusBadge styling layer"]
    Badge --> Output["Accessible visual status"]
```

This contract prevents callers from depending on library-internal class names and permits the presentation layer to evolve independently of the status taxonomy.

## Boundary With Hub-Side Status Utilities

The source comments identify a related hub-side utility with a broader responsibility. That hub-side implementation includes CSS-class resolvers and an `AgentStatusMessage` builder for the SSE-status surface. Agent Status Utils intentionally contains only the abstract color-scheme resolver because the shared library must not depend on hub-only ODS class names.

The boundary can be summarized as follows:

| Concern | Agent Status Utils | Hub-side status utility |
| --- | --- | --- |
| Abstract status-to-scheme mapping | Yes | May also use related logic |
| Concrete CSS-class resolution | No | Yes |
| `AgentStatusMessage` construction | No | Yes |
| SSE-status surface behavior | No | Yes |
| Shared `StatusBadge` compatibility | Yes | Not the ownership boundary |

## Operational Characteristics

- **Complexity:** Constant time for each call; the resolver performs a fixed number of comparisons and substring checks.
- **State:** Stateless; no cache, mutation, network access, or storage is used.
- **Determinism:** The same input produces the same scheme.
- **Failure behavior:** Unknown or unmatched statuses return `default`.
- **Case behavior:** Exact mappings expect canonical lowercase literals, while partial mappings are case-insensitive because they use a lowercased copy.
- **Extensibility:** New exact statuses should be added to the switch when their semantics are distinct. New families should be added to the partial checks with deliberate attention to precedence.

## Maintenance Guidance

When extending the resolver:

- Prefer an exact mapping for a stable, well-defined status value.
- Add broader substring rules only when the status family is shared across producers.
- Preserve the existing partial-match order unless the semantic precedence is intentionally changing.
- Return an existing `ColorScheme` value rather than introducing a concrete color or CSS class.
- Keep rendering decisions in the consuming `StatusBadge` layer.
- Update behavioral tests or fixtures in the owning library when adding a new status family.

## Summary

Agent Status Utils is a small but central normalization boundary for status presentation. Its single public function, `getStatusColorScheme`, turns heterogeneous status strings into five stable semantic color schemes. By keeping classification in the shared OpenFrame frontend library and concrete styling in `StatusBadge`, the module provides consistent status presentation without coupling shared code to hub-specific CSS or SSE rendering concerns.
