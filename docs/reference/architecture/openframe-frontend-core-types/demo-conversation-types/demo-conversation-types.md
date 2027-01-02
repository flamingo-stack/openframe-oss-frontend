# Demo Conversation Types

The Demo Conversation Types module defines the server-safe data contracts used to describe a scripted conversation between a person and an AI agent. A conversation contains an optional greeting, an initial request and reply, an ordered playbook run, at most one approval checkpoint, an outcome, and optional follow-up exchanges.

The types are provided by the OpenFrame Frontend Core library and consumed by this repository's web application. They describe the conversation data; the visual `DemoConversation` player is responsible for drawing that data through the product's chat experience.

## Module Purpose

Demo Conversation Types provide a small, serializable model for product demonstrations and story-specific playbooks. The model separates conversation content from presentation and execution concerns:

- `DemoConversationData` is the aggregate conversation contract.
- `DemoConversationPerson` identifies the person whose messages are displayed.
- `DemoConversationStep` describes one agent action in an ordered run.
- `DemoConversationFollowUp` describes a post-run question and answer.
- `DemoConversationResult` constrains the supported result categories to `fixed`, `not_affected`, and `scheduled`.

The module does not define network calls, persistence, rendering components, timers, or an execution engine. Those concerns belong to the application code that supplies and plays the data.

## Ownership And Source

The definitions live in the `openframe-oss-lib` repository, in the OpenFrame Frontend Core artifact. This frontend repository consumes the artifact at the pinned package version recorded in the repository ecosystem metadata.

Source file: [Demo Conversation Types in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/demo-conversation.ts)

## Architecture Overview

The module is a contract layer between conversation content and the chat-based demonstration experience. The aggregate carries the complete scenario, while the smaller types model the repeated or nested parts of that scenario.

```mermaid
flowchart LR
    Authoring["Scenario authoring"] --> Data["DemoConversationData"]
    Data --> Person["DemoConversationPerson"]
    Data --> Run["Ordered run"]
    Run --> Step["DemoConversationStep"]
    Data --> Approval["Approval checkpoint"]
    Data --> FollowUp["DemoConversationFollowUp"]
    Data --> Player["DemoConversation player"]
    Player --> Chat["Product chat experience"]
    Library["OpenFrame Frontend Core library"] --> Data
```

## Type Relationships

`DemoConversationData` is the root object. It owns the conversation identity and all optional or nullable content needed to play the scenario.

```mermaid
classDiagram
    class DemoConversationData {
        +string id
        +string greeting
        +string request
        +string reply
        +Run run
        +string findings
        +Approval approval
        +string outcome
        +DemoConversationFollowUp[] followUps
        +boolean scheduled
    }
    class DemoConversationPerson {
        +string name
        +string role
        +string business
        +string avatarUrl
        +boolean staff
    }
    class DemoConversationStep {
        +string text
        +boolean waitsForOk
    }
    class DemoConversationFollowUp {
        +string request
        +string reply
    }
    class DemoConversationResult {
        <<union>>
        fixed
        not_affected
        scheduled
    }
    DemoConversationData --> DemoConversationStep : contains ordered steps
    DemoConversationData --> DemoConversationFollowUp : may contain follow ups
    DemoConversationData ..> DemoConversationResult : outcome category
    DemoConversationPerson ..> DemoConversationData : signs messages
```

The `run` and `approval` structures are inline object types rather than exported named interfaces. Consumers should treat their shapes as part of the `DemoConversationData` contract and should not assume that either object exists for every scenario.

## Core Contracts

### Demo Conversation Result

The module exports a constant list of valid result values and derives the result type from that list:

```typescript
const DEMO_CONVERSATION_RESULTS = ['fixed', 'not_affected', 'scheduled'] as const

type DemoConversationResult =
  (typeof DEMO_CONVERSATION_RESULTS)[number]
```

This creates a closed set of result categories:

| Value | Meaning |
| --- | --- |
| `fixed` | The demonstrated issue or condition was resolved. |
| `not_affected` | The checks determined that the person or environment was not affected. |
| `scheduled` | The approved change is deferred for a later time. |

`DemoConversationResult` is a category type. The human-readable text shown to the user is carried separately by `outcome`.

### Demo Conversation Person

`DemoConversationPerson` identifies the person associated with messages in the scenario.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Display name used to sign messages. |
| `role` | `string \| null` | No | Job role, such as an office manager. |
| `business` | `string \| null` | No | Kind of business, such as a winery. It is not the business name. |
| `avatarUrl` | `string \| null` | No | Optional avatar source. |
| `staff` | `boolean` | No | Indicates that the person looks after computers, for example an administrator or technician. |

The optional properties distinguish missing metadata from the required identity. A consumer should not infer a default role, business, avatar, or staff status when those values are absent.

### Demo Conversation Step

`DemoConversationStep` is the smallest unit of an agent run.

| Property | Type | Description |
| --- | --- | --- |
| `text` | `string` | The action or instruction presented for the step. |
| `waitsForOk` | `boolean` | Whether the agent asks for approval before performing this step. |

Steps are ordered by their position in the `run.steps` readonly array. The type does not assign identifiers to steps, so consumers should use the array position as the local order and avoid treating it as a durable step ID.

### Demo Conversation Follow-Up

`DemoConversationFollowUp` represents one additional exchange after the main run.

| Property | Type | Description |
| --- | --- | --- |
| `request` | `string` | The person's additional question or request. |
| `reply` | `string` | The agent's answer to that follow-up. |

The `followUps` collection is optional and readonly. An absent collection means that no follow-up content was supplied; an empty collection is also valid and means that the scenario intentionally has no follow-ups.

### Demo Conversation Data

`DemoConversationData` contains the complete scenario.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the demo conversation. |
| `greeting` | `string \| null` | No | Agent message shown before a person asks anything. |
| `request` | `string \| null` | Yes | Person's initial request. `null` means the agent found the issue itself. |
| `reply` | `string \| null` | Yes | Agent's first answer. |
| `run` | `{ title: string; steps: readonly DemoConversationStep[] } \| null` | Yes | Playbook title and ordered steps. `null` means the run shows no steps. |
| `findings` | `string \| null` | No | Check results shown before an approval question, or after the last step when no step waits. |
| `approval` | `{ question: string; approvedBy: string \| null; approved?: string \| null } \| null` | Yes | The one approval checkpoint, if a step waits for approval. |
| `outcome` | `string \| null` | Yes | Agent's final message. |
| `followUps` | `readonly DemoConversationFollowUp[]` | No | Additional exchanges after the run. |
| `scheduled` | `boolean` | No | Indicates that an approved change remains to be performed later. |

## Optional And Nullable Values

The module uses two different absence conventions:

- **Optional properties** may be omitted entirely. This is used for content that a producer may not provide, such as `greeting`, `findings`, `followUps`, and `scheduled`.
- **Nullable properties** are present in the contract but may contain `null`. This is used when the scenario explicitly has no value, such as a missing `request`, `reply`, `run`, `approval`, or `outcome`.

Consumers should preserve this distinction when normalizing or serializing data. In particular, `run: null` means that no run steps are displayed, while an existing run with `steps: []` represents a run container with no steps.

## Conversation Flow

The fields describe a mostly linear playback. The exact presentation is outside this module, but the data semantics establish the following order.

```mermaid
sequenceDiagram
    participant Player as Demo Conversation Player
    participant Agent as AI Agent
    participant Person as Person
    Player->>Agent: Read greeting and initial request
    Agent-->>Player: Render first reply
    Player->>Agent: Iterate run steps in order
    Agent-->>Player: Render findings when supplied
    alt A step waits for approval
        Agent->>Person: Render approval question once
        Person-->>Agent: Provide approval identity
        Agent-->>Player: Render approved message when supplied
        Player->>Agent: Continue the run
    else No step waits for approval
        Player->>Agent: Continue without asking
    end
    Agent-->>Player: Render outcome
    Player->>Person: Render follow-up exchanges when supplied
```

The source comments define one important behavioral constraint: the step that waits asks a person once. The type itself does not enforce that there is only one `waitsForOk: true` step, so scenario authors and playback code must maintain that invariant.

## Approval Semantics

The inline `approval` object has three fields:

- `question` is the text shown before the waiting step proceeds.
- `approvedBy` identifies the person who approved the action. It may be `null` when the approval identity is not available.
- `approved` is an optional message shown immediately after approval.

An approval object is not the same as a boolean approval flag. The presence of `approval` describes an approval checkpoint and its presentation data; `approvedBy` may still be `null`. A consumer should therefore avoid using `approvedBy !== null` as the only test for whether the scenario contains an approval checkpoint.

## Findings, Outcome, And Scheduling

These fields describe different phases of the scenario:

1. `findings` communicates what checks discovered. It appears before the approval question when approval is needed, or after the final step when no step waits.
2. `outcome` is the agent's final word after the run.
3. `scheduled` indicates that an approved change is deferred. The step remains to be performed later, and the final message states when it will happen.

The `scheduled` flag is optional and is not itself the result union. When a scenario is scheduled, its display text remains in `outcome`, while `scheduled` provides a machine-readable signal for playback or presentation logic.

## Representative Data Shape

The following example illustrates a complete scenario without prescribing a particular UI or backend format. It uses only the fields defined by the module.

```typescript
const conversation: DemoConversationData = {
  id: 'printer-outage-demo',
  greeting: 'I can help investigate the printing problem.',
  request: 'The office printer is unavailable.',
  reply: 'I will check the printer connection and recent errors.',
  run: {
    title: 'Printer Recovery',
    steps: [
      { text: 'Check the printer connection', waitsForOk: false },
      { text: 'Restart the print service', waitsForOk: true },
    ],
  },
  findings: 'The printer service is stopped on the affected device.',
  approval: {
    question: 'May I restart the print service?',
    approvedBy: 'Alex Morgan',
    approved: 'Thanks. I will restart it now.',
  },
  outcome: 'The print service has been scheduled to restart during the next maintenance window.',
  followUps: [
    {
      request: 'When will printing be available?',
      reply: 'It is scheduled for the next maintenance window.',
    },
  ],
  scheduled: true,
}
```

A minimal scenario can omit optional content and use `null` for unavailable sections:

```typescript
const minimalConversation: DemoConversationData = {
  id: 'not-affected-demo',
  request: null,
  reply: 'The agent found no affected devices.',
  run: null,
  approval: null,
  outcome: 'No devices were affected.',
}
```

## Data Flow And Consumer Responsibilities

```mermaid
flowchart TD
    Source["Scenario source"] --> Validate["Validate required fields and invariants"]
    Validate --> Normalize["Preserve optional and nullable semantics"]
    Normalize --> Playback["Play greeting, request, reply, run, approval, and outcome"]
    Playback --> FollowUps["Play optional follow-up exchanges"]
    Playback --> Display["Render through product chat"]
    Playback --> Analytics["Optional application analytics"]
```

The module's consumers are responsible for:

- Validating that required properties are present.
- Preserving the `readonly` intent of step and follow-up collections during playback.
- Keeping steps in their declared order.
- Ensuring the approval interaction occurs at most once when a waiting step is present.
- Deciding how to handle `null` messages without inventing content.
- Mapping `scheduled` and outcome text consistently.
- Rendering person metadata without exposing a business name when the `business` field is used.

The module does not validate URLs, enforce message length, identify the waiting step, or guarantee that an outcome agrees with the `scheduled` flag.

## Invariants And Edge Cases

The following rules are implied by the contracts and source comments rather than enforced by TypeScript:

1. `id` should identify one scenario consistently across playback and storage.
2. `run` may be `null`; playback must not dereference `run.title` or `run.steps` without checking it.
3. `request`, `reply`, and `outcome` may be `null`; a player must define how absent messages affect the visible sequence.
4. `approval` may be `null`; no approval UI should be shown in that case.
5. The waiting step asks once. Multiple waiting steps would conflict with the documented behavior and should be rejected or handled explicitly by the consumer.
6. `approved` is optional, so approval can proceed without a dedicated post-approval message.
7. `followUps` is optional and readonly; playback should handle both an omitted collection and an empty collection.
8. `scheduled` is optional. Consumers should distinguish `false` from an omitted value only if their application semantics require that distinction.
9. `business` describes a business category, not its name.
10. `DemoConversationResult` is a closed category union, while `outcome` remains free-form display text.

## Integration Notes

Because these definitions come from OpenFrame Frontend Core, application code should import the public types from the installed library entry point used by the repository rather than copying the interfaces locally. Keeping the contract centralized allows the demo player, story playbooks, and other frontend consumers to share the same shape.

The source comments describe the module as server-safe and data-only. That means scenario data can be transferred or prepared independently of the chat renderer, but it does not mean that all values are automatically trusted. Producers should still validate content and consumers should treat user-visible text and avatar URLs according to their normal application security policies.

## Summary

Demo Conversation Types provide a compact, presentation-independent model for demonstrating an AI agent's work:

- A root `DemoConversationData` object describes the scenario.
- Person, step, and follow-up interfaces keep repeated concepts explicit.
- Nullable fields represent intentionally absent conversation stages.
- A run preserves ordered agent actions and can contain one approval checkpoint.
- Findings, outcome, and scheduling communicate the result of the run.
- The OpenFrame chat player supplies rendering and playback behavior; this module supplies the data contract.
