# Agent Status And Approval Utils

The Agent Status And Approval Utils module is a small, shared utility boundary for chat-adjacent presentation decisions in OpenFrame. It contains two pure functions supplied by the OpenFrame Frontend Core library:

- `getStatusColorScheme` normalizes operational, task, review, and log statuses into abstract badge color schemes.
- `approvalDisplaysInline` determines whether an approval card remains in the current chat turn or is handled by the consumer's escalation treatment.

The module does not render UI, perform network requests, mutate state, or choose concrete CSS classes. It provides deterministic decisions that can be reused by chat components and host applications.

## Module Location And Ownership

The module is consumed by this repository's web application but is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact. The source files are maintained in the OpenFrame OSS Library repository:

- [Status color scheme source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/agent-status-message.ts)
- [Approval display source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/approval-display.ts)

The frontend consumes the pinned package preview published from that library at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Architecture Overview

The module sits between chat or status data and presentation components. The status utility produces an abstract semantic value, while the consuming badge maps that value to concrete colors. The approval utility centralizes the tier gate so live and historical rendering use the same rule.

```mermaid
flowchart LR
    InputStatus["Status string"] --> StatusResolver["getStatusColorScheme"]
    StatusResolver --> ColorScheme["Abstract color scheme"]
    ColorScheme --> StatusBadge["StatusBadge presentation"]
    ApprovalData["Approval type and display policy"] --> ApprovalResolver["approvalDisplaysInline"]
    ApprovalResolver --> InlinePath["Inline approval card"]
    ApprovalResolver --> EscalationPath["Consumer escalation treatment"]
```

## Core Responsibilities

### Status Color Resolution

`getStatusColorScheme(status: string): ColorScheme` maps a status to one of five semantic schemes:

- `success` for successful or active states.
- `error` for failed, cancelled, blocked, or error states.
- `warning` for pending, warning, working, or in-progress states.
- `cyan` for running, processing, review, or closed states.
- `default` for draft, informational, or unrecognized states.

The returned value is intentionally abstract. Concrete color tokens and badge styling remain the responsibility of the consuming `StatusBadge` component. This keeps the library utility independent of host-specific design-system class names.

### Approval Placement Resolution

`approvalDisplaysInline(approvalType: string, displayApprovalTypes?: readonly string[]): boolean` answers one question: should an approval render inline in its turn?

- If `displayApprovalTypes` is omitted or `undefined`, the function returns `true`; no tier gate is configured.
- If a display list is provided, the function returns `true` only when the approval type is included.
- A nonmatching approval type returns `false`, allowing the consumer to apply its escalation treatment.

The function does not inspect approval payloads, infer tiers, or perform fallback matching. The approval descriptor's type is passed through as the authoritative value.

## Status Resolution Behavior

### Exact Matches

The implementation first checks the original `status` value against exact, case-sensitive names. The following mappings are defined:

| Input status | Result |
| --- | --- |
| `completed`, `success`, `active` | `success` |
| `failed`, `failure`, `cancelled`, `error` | `error` |
| `running`, `processing`, `closed` | `cyan` |
| `pending`, `warning` | `warning` |
| `draft`, `info` | `default` |

The function also creates a lowercase value before exact matching. That normalized value is used for partial matching and for the empty-status fallback. As a result, callers should use the documented lowercase exact values when they need the explicit exact-match behavior.

### Partial Matches

When an input is not an exact match, the function uses lowercase substring checks in this order:

1. A value containing `complete` or `done` returns `success`.
2. A value containing `review` returns `cyan`.
3. A value containing `working` or `progress` returns `warning`.
4. A value containing `blocked` or `failed` returns `error`.
5. Everything else returns `default`.

This supports common ClickUp-style labels such as `Complete`, `Done`, and `Working`, while preserving a safe default for unknown values.

```mermaid
flowchart TD
    Start["Receive status"] --> Normalize["Create lowercase comparison value"]
    Normalize --> Exact["Check documented exact values"]
    Exact -->|"Matched"| ExactResult["Return mapped scheme"]
    Exact -->|"Not matched"| CompleteCheck{{"Contains complete or done?"}}
    CompleteCheck -->|"Yes"| Success["Return success"]
    CompleteCheck -->|"No"| ReviewCheck{{"Contains review?"}}
    ReviewCheck -->|"Yes"| Cyan["Return cyan"]
    ReviewCheck -->|"No"| ProgressCheck{{"Contains working or progress?"}}
    ProgressCheck -->|"Yes"| Warning["Return warning"]
    ProgressCheck -->|"No"| ErrorCheck{{"Contains blocked or failed?"}}
    ErrorCheck -->|"Yes"| Error["Return error"]
    ErrorCheck -->|"No"| Default["Return default"]
```

### Normalization And Fallbacks

The function safely handles an empty or falsy status by comparing an empty string. Unknown values do not throw and resolve to `default`. The implementation's declared parameter is a string, so callers should provide a string and normalize nullable external data before invoking it if their source model permits null values.

One important implementation detail is that exact matching uses the original input while partial matching uses the lowercase value. Therefore, casing is reliable for partial matches, but exact uppercase variants do not enter the exact-match cases. For example, a mixed-case value containing `complete` still receives `success` through partial matching, while a mixed-case value that has no recognized substring receives `default`.

## Approval Placement Behavior

The approval rule is deliberately independent of the event source. A card can arrive through a live stream or from a persisted row, but both paths should call the same utility before choosing a presentation treatment.

```mermaid
sequenceDiagram
    participant Thread as "Chat thread"
    participant Utility as "Approval utility"
    participant View as "Approval view"
    Thread->>Utility: Provide approval type and optional display tiers
    Utility->>Utility: Check whether policy is absent or type is included
    Utility-->>Thread: Return inline decision
    alt Inline decision is true
        Thread->>View: Render approval in current turn
    else Inline decision is false
        Thread->>View: Apply escalation treatment
    end
```

This centralization prevents a live approval from rendering inline and then changing placement after a page reload merely because the live path and historical path applied different rules.

## Component Reference

### `getStatusColorScheme`

**Source:** `agent-status-message.ts` in OpenFrame Frontend Core.

**Input:** A status string representing a job, processing state, ClickUp-style task status, review-cycle state, feature-flag state, or log level.

**Output:** The `ColorScheme` union: `success`, `error`, `warning`, `cyan`, or `default`.

**Side effects:** None.

**Primary consumer responsibility:** Map the semantic scheme to the host application's concrete badge colors and accessibility treatment.

### `approvalDisplaysInline`

**Source:** `approval-display.ts` in OpenFrame Frontend Core.

**Inputs:** An approval type and an optional readonly list of approval types allowed to display inline.

**Output:** A boolean placement decision.

**Side effects:** None.

**Primary consumer responsibility:** Render inline when the result is `true`; otherwise route the approval to the consumer's escalation presentation.

## Data And Control Flow

The two utilities are independent at the function level, but they serve the same presentation boundary: converting domain values into stable UI decisions.

```mermaid
flowchart TD
    DomainEvents["Chat, task, job, or log data"] --> StatusData["Status field"]
    DomainEvents --> ApprovalData["Approval descriptor"]
    StatusData --> StatusUtility["Status scheme resolver"]
    ApprovalData --> ApprovalUtility["Approval placement resolver"]
    StatusUtility --> BadgeProps["Badge semantic props"]
    ApprovalUtility --> ThreadProps["Thread placement decision"]
    BadgeProps --> Badge["Status badge"]
    ThreadProps --> ApprovalCard["Approval card or escalation view"]
```

## Integration Guidance

1. Treat `getStatusColorScheme` as a semantic mapping, not a CSS API. Do not duplicate color-token logic in callers.
2. Pass the approval descriptor's actual tier or type to `approvalDisplaysInline`. Do not derive a replacement value from the card's visual state.
3. Use the approval utility in both streaming and persisted-thread rendering paths.
4. Preserve unknown status values rather than rejecting them. The `default` scheme is the intended forward-compatible fallback.
5. Keep the optional approval list absent when the product configuration means all approval tiers should display inline.
6. When the product configuration is restrictive, pass a readonly list containing the exact approval types permitted for inline rendering.

## Examples

### Status Examples

```typescript
getStatusColorScheme('completed') // 'success'
getStatusColorScheme('Complete') // 'success' through partial matching
getStatusColorScheme('running') // 'cyan'
getStatusColorScheme('in progress') // 'warning'
getStatusColorScheme('blocked') // 'error'
getStatusColorScheme('unrecognized') // 'default'
```

### Approval Examples

```typescript
approvalDisplaysInline('technician') // true, no gate configured
approvalDisplaysInline('technician', ['technician', 'manager']) // true
approvalDisplaysInline('administrator', ['technician', 'manager']) // false
```

## Testing Considerations

Tests for this module should remain table-driven and focus on observable decisions.

For status resolution, cover:

- Every exact mapping.
- Case-insensitive partial matches such as `Complete` and `In Progress`.
- Precedence where a value could contain more than one recognized fragment.
- Unknown, empty, and whitespace-bearing values.
- The `failed` substring rule and its placement after the other partial checks.

For approval placement, cover:

- An omitted display list.
- An explicitly empty display list, which should reject every approval type.
- A matching type.
- A nonmatching type.
- Exact matching of approval type strings.

The functions are pure, so unit tests do not require a browser, network mock, chat stream, or rendering harness.

## Design Constraints And Extension Points

The module intentionally has a narrow scope:

- It does not know which badge component is used.
- It does not define design-system class names.
- It does not fetch approval policy.
- It does not mutate thread state.
- It does not decide how escalation cards are rendered.

If a new status family is introduced, add its semantic mapping here only when it is shared across consumers. If a new visual treatment is needed, extend the consuming badge rather than exposing host-specific styling from this utility. If approval policy gains richer rules than exact type inclusion, evolve the policy input deliberately while keeping live and historical consumers on the same decision path.

## Dependency And Delivery Context

Agent Status And Approval Utils is part of the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend. It is not a standalone application service and does not publish an independent runtime artifact. Its behavior is delivered with the frontend-core package version used by the application.

The surrounding frontend also uses NATS Rust Client functionality elsewhere in the repository, but these two utilities have no direct NATS, network, storage, or runtime-configuration dependency.
