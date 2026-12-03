# Chat Policy Review

The Chat Policy Review module presents the policy evaluation attached to an AI command in the chat thread. It translates a `PolicyReviewData` value into two related pieces of UI:

- `PolicyReviewRows`, which shows the effective guardrail-policy level and the operations considered by the review.
- `PolicyEscalationAlert`, which explains when a guardrail rule raised the command's level above the policy's ordinary outcome.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's web application.

## Module Location

The implementation is maintained in the OpenFrame OSS Library:

[View the policy-review source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/policy-review.tsx)

The current frontend consumes the library through the pinned package snapshot `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Responsibilities

The module has three responsibilities:

1. Determine whether the chat command was escalated by a guardrail rule.
2. Decide whether the policy review has enough information to render rows.
3. Render policy metadata and escalation context in the command's existing chat layout.

It does not evaluate policies, submit approvals, change command state, or fetch review data. Those responsibilities belong to the backend and the surrounding chat stream and message components.

## Architecture Overview

```mermaid
flowchart TD
    ReviewData["PolicyReviewData"] --> EscalationCheck["isPolicyEscalated"]
    ReviewData --> RowCheck["hasPolicyReviewRows"]
    EscalationCheck --> EscalationAlert["PolicyEscalationAlert"]
    RowCheck --> ReviewRows["PolicyReviewRows"]
    ReviewRows --> ArgRow["ArgRow"]
    EscalationAlert --> WarningAlert["Warning Alert"]
    ApprovalMeta["Approval Level Metadata"] --> ReviewRows
```

`PolicyReviewData` is the input boundary. The pure helpers derive display state, while the two React components render that state. `ArgRow`, `Alert`, the approval-level metadata, and the generated warning icon provide the presentation primitives.

## Component Inventory

| Component | Kind | Purpose |
| --- | --- | --- |
| `isPolicyEscalated` | Function | Identifies a rule-driven escalation from the review decision or matched rules. |
| `hasPolicyReviewRows` | Type guard | Determines whether the review contains a policy-level row, an operations row, or both. |
| `PolicyReviewRows` | React component | Renders the effective policy level and operation codes as argument-style rows. |
| `PolicyEscalationAlert` | React component | Renders an in-thread warning note for escalated commands. |
| `policyLevelText` | Internal function | Resolves the display label for the effective policy or approval level. |
| `RULE_DECISIONS` | Internal constant | Defines the decision values treated as guardrail-rule decisions. |

## Policy Review Data Flow

The review is already attached to a command or message when this module receives it. The module derives display state without mutating the input.

```mermaid
flowchart LR
    Command["Chat Command"] --> Review["Policy Review Data"]
    Review --> Decision["Decision"]
    Review --> Rules["Matched Rules"]
    Review --> Levels["Policy And Approval Levels"]
    Review --> Operations["Operation Codes"]
    Review --> Reason["Escalation Reason"]
    Decision --> Escalated["Escalation Decision"]
    Rules --> Escalated
    Levels --> LevelText["Policy Level Text"]
    Operations --> RowValues["Operations Row"]
    Reason --> AlertText["Alert Description"]
    Escalated --> AlertText
    LevelText --> Rows["Policy Review Rows"]
    RowValues --> Rows
    AlertText --> Alert["Escalation Note"]
```

### Input Fields Used

The implementation reads the following review properties:

- `decision`: Determines whether one of the rule-driven decisions applies. If absent, matched rules provide the escalation fallback.
- `matchedRules`: Supplies fallback evidence for escalation and, when no explicit reason exists, the labels shown in the warning note.
- `policyLevel`: Supplies the policy's effective level when one is available.
- `approvalLevel`: Supplies the fallback level when the policy did not escalate the command.
- `operationCodes`: Supplies the comma-separated operations displayed below the policy level.
- `reason`: Supplies the preferred explanation for an escalation.

The exact type definition is owned by the library's chat message types. This module relies only on the fields shown above.

## Escalation Detection

`isPolicyEscalated` follows a two-stage rule:

1. If the review has a `decision`, the decision is considered authoritative.
2. If no decision is present, any matched rule indicates escalation.

The recognized rule-driven decisions are `DENY`, `SOFT_DENY`, and `HARD_DENY`. A missing review is never considered escalated.

```mermaid
flowchart TD
    Start["Review Provided?"] -->|"No"| NotEscalated["Not Escalated"]
    Start -->|"Yes"| HasDecision["Decision Present?"]
    HasDecision -->|"Yes"| RuleDecision["Decision Is DENY, SOFT_DENY, Or HARD_DENY?"]
    RuleDecision -->|"Yes"| Escalated["Escalated"]
    RuleDecision -->|"No"| NotEscalated
    HasDecision -->|"No"| HasRules["Matched Rules Present?"]
    HasRules -->|"Yes"| Escalated
    HasRules -->|"No"| NotEscalated
```

This precedence prevents stale or incidental matched-rule data from overriding an explicit backend decision.

## Policy Level Presentation

The internal `policyLevelText` function resolves the label shown as `Guardrail Policy`:

- When the review has a `policyLevel` and is not escalated, that level is used.
- When the review is not escalated and has no `policyLevel`, `approvalLevel` is used as a fallback.
- When the review is escalated, the policy-level fallback is suppressed because the rule, rather than the policy, set the level.
- When `decision` is `FALLBACK`, the approval-level label receives the suffix `(Unmatched Actions)`.
- Approval-level labels come from `APPROVAL_LEVEL_META`, keeping this module aligned with the settings terminology.

The function can return no display value. That is intentional: a review without a level does not produce an empty policy row.

## Rendering Policy Review Rows

`PolicyReviewRows` renders nothing when `hasPolicyReviewRows` returns false. Otherwise, it renders a plain full-width block containing only the rows supported by the data:

1. `Guardrail Policy` with the resolved policy-level text, when available.
2. `Operations` with `operationCodes` joined by `, `, when at least one operation exists.

Each row uses `ArgRow`, matching the key-value presentation of the command arguments above it. Matched rules are not rendered as separate rows; their presence is communicated through the escalation note when they cause escalation.

```mermaid
flowchart TD
    Review["Review"] --> RowsExist["Policy Level Or Operations Present?"]
    RowsExist -->|"No"| Empty["Render Nothing"]
    RowsExist -->|"Yes"| Block["Render Review Block"]
    Block --> HasLevel["Policy Level Available?"]
    HasLevel -->|"Yes"| PolicyRow["Guardrail Policy Row"]
    HasLevel -->|"No"| HasOperations["Operations Available?"]
    PolicyRow --> HasOperations
    HasOperations -->|"Yes"| OperationsRow["Operations Row"]
    HasOperations -->|"No"| Complete["Complete"]
    OperationsRow --> Complete
```

The component accepts an optional `className`, which is merged with the required `w-full` class. The implementation deliberately uses a plain block instead of an additional flex-column wrapper to avoid an extra WebKit layout pass in embedded web views.

## Rendering Escalation Alerts

`PolicyEscalationAlert` renders only when a review exists and `isPolicyEscalated` returns true. The alert is an in-thread note rather than a live alert:

- It uses the `Alert` component with `variant="warning"`.
- It sets `role="note"` so replaying chat history does not interrupt the reader for every escalated command.
- It displays the title `Mingo Escalated`.
- It prefers `review.reason` as the description.
- If no reason exists, it joins the matched-rule labels with `, `.
- It uses `AlertTriangleIcon` as a decorative icon with `aria-hidden`.
- It accepts an optional `className` for host-level styling.

```mermaid
flowchart TD
    Review["Review"] --> Escalated["isPolicyEscalated"]
    Escalated -->|"False"| NoAlert["Render Nothing"]
    Escalated -->|"True"| Reason["Reason Present?"]
    Reason -->|"Yes"| ExplicitReason["Use Review Reason"]
    Reason -->|"No"| RuleLabels["Join Matched Rule Labels"]
    ExplicitReason --> Note["Mingo Escalated Note"]
    RuleLabels --> Note
    Note --> Icon["Warning Icon"]
    Note --> Description["Escalation Description"]
```

## Dependency Relationships

```mermaid
flowchart LR
    App["Frontend Web App"] --> Package["OpenFrame Frontend Core"]
    Package --> PolicyReview["Chat Policy Review"]
    PolicyReview --> MessageTypes["PolicyReviewData"]
    PolicyReview --> ApprovalMetadata["Approval Level Metadata"]
    PolicyReview --> ToolRows["Tool Call Argument Rows"]
    PolicyReview --> AlertUi["Warning Alert UI"]
    PolicyReview --> Icon["Alert Triangle Icon"]
```

The module's direct implementation dependencies are:

- `cn` for merging optional classes with component classes.
- `APPROVAL_LEVEL_META` for user-facing approval-level labels.
- `AlertTriangleIcon` for the escalation indicator.
- `Alert` for the warning-note surface.
- `ArgRow` for policy and operations key-value rows.
- `PolicyReviewData` for the review input contract.

The library is an upstream dependency of this application, rather than code published by this repository. The application therefore receives the module's behavior through the pinned frontend-core package version.

## Component Interaction

```mermaid
sequenceDiagram
    participant Stream as Chat Stream
    participant Message as Command Message
    participant Rows as Policy Review Rows
    participant Alert as Policy Escalation Alert
    Stream->>Message: Attach policy review data
    Message->>Rows: Pass review to row renderer
    Rows->>Rows: Resolve level and operation rows
    Rows-->>Message: Render policy metadata when present
    Message->>Alert: Pass review to escalation renderer
    Alert->>Alert: Check decision and matched rules
    Alert-->>Message: Render warning note when escalated
```

Both renderers are projections of the same review object. They do not communicate with each other and do not maintain shared state. This keeps row visibility and escalation visibility independently testable while ensuring both derive escalation through the same exported helper.

## Behavior Matrix

| Review state | `isPolicyEscalated` | Policy row | Operations row | Escalation note |
| --- | ---: | ---: | ---: | ---: |
| No review | `false` | No | No | No |
| Explicit `DENY`, `SOFT_DENY`, or `HARD_DENY` | `true` | Suppressed by escalation logic | If present | Yes |
| No decision, matched rules present | `true` | Suppressed by escalation logic | If present | Yes |
| Explicit non-rule decision, no matched rules | `false` | Uses policy level or approval level | If present | No |
| `FALLBACK` with a usable level | `false` | Level plus `(Unmatched Actions)` | If present | No |
| Review with neither a usable level nor operations | Depends on decision and rules | No | No | Only if escalated |

## Accessibility And Layout

The module includes several deliberate presentation choices:

- The escalation icon is hidden from assistive technology because the adjacent text communicates the warning.
- The escalation surface uses `role="note"`, avoiding live-region announcements during history replay.
- Descriptions use word breaking so long backend-provided reasons or rule labels remain inside the thread layout.
- The review rows use a full-width block and preserve the visual relationship with the command's argument rows.
- The warning surface removes its default border and rounds, allowing it to read as part of the message thread rather than as a detached modal alert.

## Testing And Maintenance Guidance

When changing this module, preserve the following invariants:

1. An explicit decision takes precedence over matched rules for escalation detection.
2. Only `DENY`, `SOFT_DENY`, and `HARD_DENY` are treated as rule-driven decisions by the current implementation.
3. Escalated reviews do not display the ordinary policy level as though it were the effective level.
4. `FALLBACK` keeps the settings terminology visible through `(Unmatched Actions)`.
5. Empty review data does not create empty rows or an empty alert.
6. An explicit escalation reason takes precedence over matched-rule labels.
7. Escalation remains a note, not a live region.

Useful focused test cases include:

- Missing review.
- Each recognized rule-driven decision.
- A non-rule decision with and without matched rules.
- A review with no decision and matched rules.
- `FALLBACK` with a policy level or approval level.
- A review with operations only.
- A review with a reason and a review without a reason.
- Long operation lists and long escalation descriptions.

## Operational Boundaries

The Chat Policy Review module is presentation logic. It does not establish the policy itself and should not be treated as an authorization boundary. Backend policy evaluation and command execution must remain authoritative. UI changes should preserve the distinction between:

- the policy or approval level displayed for an ordinary action, and
- a guardrail rule that escalated the action.

That distinction is the core contract exposed to chat users and operators.
