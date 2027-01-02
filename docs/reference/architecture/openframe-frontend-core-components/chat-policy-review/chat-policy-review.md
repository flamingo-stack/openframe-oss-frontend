# Chat Policy Review

The Chat Policy Review module presents guardrail-policy decisions inside chat command output. It is implemented in the shared OpenFrame frontend library and consumed by this application's web chat surfaces. The module has two responsibilities:

- Determine whether a command was escalated by a matched guardrail rule.
- Render the policy level, observed operations, and escalation explanation in the command body.

The implementation is provided by [`policy-review.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/policy-review.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact. This repository consumes that artifact through the pinned package reference recorded in the repository ecosystem metadata.

## Purpose And Scope

Chat Policy Review is a presentation and interpretation layer for policy-review metadata attached to a chat command. It does not evaluate policies, execute operations, persist decisions, or communicate with the backend. Instead, it converts an already-produced `PolicyReviewData` value into:

1. A boolean escalation decision used consistently by the alert and row components.
2. Optional key-value rows describing the effective policy level and operations.
3. An in-thread warning note when a guardrail rule raised the command's approval level.

The module is intentionally narrow. Policy evaluation remains upstream, while command and tool-call presentation remains in the surrounding chat message components.

## Architecture Overview

```mermaid
flowchart LR
    Backend["Policy Review Metadata"] --> Review["PolicyReviewData"]
    Review --> Decision["isPolicyEscalated"]
    Review --> Presence["hasPolicyReviewRows"]
    Review --> Rows["PolicyReviewRows"]
    Review --> Alert["PolicyEscalationAlert"]
    Decision --> Alert
    Presence --> Rows
    Rows --> ArgRow["ArgRow Key-Value Rows"]
    Alert --> Warning["Warning Note In Chat Thread"]
    Review --> Level["Approval Level Metadata"]
    Level --> Rows
```

The module sits between chat message data and the visual command detail. `PolicyReviewData` supplies the review state, `APPROVAL_LEVEL_META` supplies user-facing approval-level labels, and `ArgRow` provides the same row presentation used for command arguments. The warning uses the shared `Alert` component with warning styling.

## Core Components And Functions

### `isPolicyEscalated`

`isPolicyEscalated(review)` answers whether a guardrail rule, rather than the policy itself, determined the command level.

Its behavior is:

- Return `false` when the review is absent.
- If `review.decision` exists, return `true` only for `DENY`, `SOFT_DENY`, or `HARD_DENY`.
- If no decision exists, treat a non-empty `matchedRules` collection as evidence of escalation.
- Prefer the explicit decision over `matchedRules` when both are present.

This function is the shared source of truth for the escalation alert and the policy-level fallback logic. Keeping those paths aligned prevents the interface from showing a warning while simultaneously describing the decision as an ordinary policy level.

### `hasPolicyReviewRows`

`hasPolicyReviewRows(review)` determines whether the policy-review body has anything to display.

It returns `false` when:

- The review is absent.
- No policy level can be resolved.
- No operation codes are present.

It returns the original review value as a type guard when rows exist. The type-guard behavior lets callers safely continue with a narrowed `PolicyReviewData` value after checking the result.

### `PolicyReviewRows`

`PolicyReviewRows` renders the review details as command-style argument rows. It currently supports two row types:

| Row Key | Value | Source |
| --- | --- | --- |
| `Guardrail Policy` | The resolved approval-level label | `policyLevelText` and `APPROVAL_LEVEL_META` |
| `Operations` | Operation codes joined with `, ` | `review.operationCodes` |

The component returns nothing when `hasPolicyReviewRows` is false. When rows exist, it renders a full-width plain block rather than an additional nested flex column. The implementation comment documents this as a WebKit layout optimization for embedded or constrained web views.

### `PolicyEscalationAlert`

`PolicyEscalationAlert` renders the escalation band under an escalated command. It returns nothing when:

- The review is absent.
- `isPolicyEscalated(review)` is false.

For an escalated review, the alert displays:

- A warning triangle icon marked as decorative.
- The heading `Mingo Escalated`.
- The review's explicit `reason`, when supplied.
- Otherwise, the labels of all matched rules, joined with `, `.

The component uses `role="note"` rather than a live alert role. The escalation is part of the already-rendered conversation and should be read in place; announcing every escalated command again during history replay would unnecessarily interrupt users of assistive technology.

## Policy-Level Resolution

The internal `policyLevelText` function determines the label shown in the `Guardrail Policy` row.

```mermaid
flowchart TD
    Start["Policy Review"] --> DecisionPresent{{"Decision Present?"}}
    DecisionPresent -->|"Yes"| EscalatedDecision["Check Decision Against Rule Decisions"]
    DecisionPresent -->|"No"| MatchedRules["Check Matched Rules"]
    EscalatedDecision --> Escalated{{"Escalated?"}}
    MatchedRules --> Escalated
    Escalated -->|"Yes"| NoPolicyLevel["Do Not Use Policy Level"]
    Escalated -->|"No"| ApprovalLevel["Use Approval Level"]
    NoPolicyLevel --> NoRow["No Policy Level Row"]
    ApprovalLevel --> PolicyLevel["Use Policy Level Or Approval Level"]
    PolicyLevel --> Fallback{{"Decision Is FALLBACK?"}}
    Fallback -->|"Yes"| Unmatched["Append Unmatched Actions"]
    Fallback -->|"No"| Label["Use Approval-Level Label"]
    Unmatched --> Row["Guardrail Policy Row"]
    Label --> Row
```

The resolution rules are:

1. Use `review.policyLevel` when a policy level is available and no rule escalation is active.
2. If no policy level is available, use `review.approvalLevel` only when the review is not escalated.
3. Suppress the policy-level row for an escalated review when the rule, rather than the policy, set the level.
4. Resolve the human-readable label through `APPROVAL_LEVEL_META`.
5. When `review.decision` is `FALLBACK`, append `(Unmatched Actions)` to the label.
6. Return no level when there is no usable level or when escalation makes the policy level inapplicable.

This distinction is important: an escalated command can still have approval metadata, but displaying that metadata as the governing policy would misrepresent the source of the decision.

## Escalation Decision Flow

```mermaid
sequenceDiagram
    participant Review as PolicyReviewData
    participant Decision as isPolicyEscalated
    participant Rows as PolicyReviewRows
    participant Alert as PolicyEscalationAlert
    Review->>Decision: Evaluate decision and matched rules
    Decision-->>Rows: Escalated or not escalated
    Decision-->>Alert: Escalated or not escalated
    Rows->>Rows: Resolve policy level and operations
    alt Rows exist
        Rows-->>Alert: Render command detail rows
    else No rows
        Rows-->>Alert: Render no policy detail block
    end
    alt Escalated
        Alert->>Alert: Select reason or matched-rule labels
        Alert-->>Review: Render Mingo Escalated note
    else Not escalated
        Alert-->>Review: Render no escalation note
    end
```

The explicit decision is authoritative. The matched-rule fallback exists for payloads that do not contain a decision, which allows the UI to remain informative while remaining compatible with incomplete or older review messages.

## Data Contract Expectations

The module consumes `PolicyReviewData` from the chat types layer. The implementation relies on these fields:

| Field | Expected Use |
| --- | --- |
| `decision` | Determines whether a rule escalation occurred and identifies the `FALLBACK` label case. |
| `policyLevel` | Supplies the policy's configured approval level when no rule raised the level. |
| `approvalLevel` | Supplies the fallback level for an otherwise non-escalated review. |
| `matchedRules` | Provides rule evidence when `decision` is absent and supplies fallback alert text. |
| `operationCodes` | Supplies the operations displayed in the review rows. |
| `reason` | Supplies the preferred human-readable escalation explanation. |

The code assumes that `matchedRules` and `operationCodes` are arrays. It also assumes that approval-level values present in a review are keys understood by `APPROVAL_LEVEL_META`; an unknown level would be a data-contract problem outside this component's handling.

## Rendering Behavior

### Normal Policy Review

A non-escalated review with a usable level renders a `Guardrail Policy` row. If operation codes are also present, an `Operations` row follows it.

### Unmatched Actions

A review with decision `FALLBACK` uses the resolved approval-level label followed by `(Unmatched Actions)`. This preserves the settings terminology while making the fallback condition visible in the command body.

### Escalated Review

An escalated review renders the `Mingo Escalated` warning note. Its policy-level row is suppressed because the matched rule, not the policy, set the effective level. Operation codes can still be shown when present.

### Empty Review

An absent review, a review with no usable level, and a review with no operation codes produce no policy-review rows. An absent or non-escalated review also produces no escalation note.

### Missing Reason

When no explicit reason is supplied, the warning uses the labels from `matchedRules`. If both the reason and matched-rule labels are unavailable, the warning still shows its `Mingo Escalated` heading without a description.

## Component Interaction

```mermaid
flowchart TD
    Command["Chat Command Body"] --> Arguments["Command Arguments"]
    Arguments --> ReviewRows["PolicyReviewRows"]
    ReviewRows --> Guardrail["Guardrail Policy Row"]
    ReviewRows --> Operations["Operations Row"]
    Command --> Escalation["PolicyEscalationAlert"]
    Escalation --> Note["Mingo Escalated Note"]
    Note --> Reason["Reason Or Matched-Rule Labels"]
    ReviewRows --> PolicyTypes["PolicyReviewData"]
    Escalation --> PolicyTypes
```

The rows belong with the command arguments, while the escalation note is a separate in-thread band beneath the command. This separation lets the interface distinguish descriptive policy metadata from an important warning about how the decision was raised.

## Accessibility And Presentation

The module includes several deliberate presentation and accessibility choices:

- The escalation container uses `role="note"` because it is contextual thread content, not an interruptive live notification.
- The warning icon is hidden from assistive technology with `aria-hidden`; the text conveys the meaning.
- Long policy reasons and rule labels use word breaking so they do not overflow narrow chat panels.
- The warning layout keeps the icon from shrinking and allows the explanation area to occupy remaining width.
- Policy details reuse `ArgRow`, keeping review rows visually consistent with command arguments.
- The escalation heading and description are separate paragraphs, providing a clear reading structure.

## Dependency Boundaries

The module has a small dependency surface:

| Dependency | Responsibility |
| --- | --- |
| `cn` | Combines base and caller-provided class names. |
| `APPROVAL_LEVEL_META` | Maps approval-level identifiers to settings-facing labels. |
| `AlertTriangleIcon` | Supplies the decorative escalation icon. |
| `Alert` | Provides the warning note container and variant styling. |
| `ArgRow` | Renders policy details as key-value rows. |
| `PolicyReviewData` | Defines the review payload consumed by the module. |

No dependency performs policy evaluation in this file. The module only interprets the review fields needed for display.

## Operational And Maintenance Guidance

When changing this module:

1. Preserve `isPolicyEscalated` as the single escalation predicate used by both major UI paths.
2. Keep explicit `decision` values authoritative over inferred `matchedRules` evidence.
3. Update the approval-level metadata source rather than duplicating labels here when a new level is introduced.
4. Keep fallback terminology aligned with the settings experience, especially the `FALLBACK` and `Unmatched Actions` behavior.
5. Preserve the no-op behavior for absent or empty reviews so callers can safely render the components conditionally.
6. Review narrow-screen and WebKit layouts when changing the row container or warning classes.
7. Reconsider the accessibility role only if the product changes from contextual history rendering to an actively interruptive notification model.

## Testing Scenarios

Tests or manual verification should cover at least these cases:

| Scenario | Expected Result |
| --- | --- |
| Review is `undefined` | No rows and no alert. |
| Decision is `DENY` | Escalated; show the warning and suppress the policy-level row. |
| Decision is `SOFT_DENY` | Escalated; show the warning and suppress the policy-level row. |
| Decision is `HARD_DENY` | Escalated; show the warning and suppress the policy-level row. |
| Decision is another value with matched rules | Not escalated because the explicit decision is authoritative. |
| Decision is absent and matched rules are present | Escalated using the inferred-rule fallback. |
| Non-escalated review with `policyLevel` | Show the policy label. |
| Non-escalated review without `policyLevel` but with `approvalLevel` | Show the approval-level label. |
| Decision is `FALLBACK` | Append `(Unmatched Actions)` to the level label. |
| Operation codes are present | Show them in one comma-separated `Operations` row. |
| Explicit reason is present | Show the reason in the escalation note. |
| Reason is absent and matched rules are present | Show matched-rule labels in the escalation note. |
| Escalated review has no level | Do not invent a policy-level row. |

## Source And Ownership Boundary

The implementation documented here belongs to the shared library source file, not to an application-local duplicate. Changes to behavior should therefore be made in the library component and then consumed through the frontend artifact update process. The application is responsible for integrating the resulting component into its chat command rendering path; policy evaluation and backend review generation remain outside this module.
