# Auto Continuation Directive

The Auto Continuation Directive module defines the shared client and server contract for continuing a chat interaction after a user approves a ticket tool call. It builds a hidden synthetic user message that tells the language model what conversational follow-up to produce, while explicitly preventing another tool call in the same turn.

The implementation is provided by the OpenFrame Frontend Core library and is consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Module Location

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/auto-continuation-directive.ts)
- **Source module:** `openframe-frontend-core/src/components/chat/utils/auto-continuation-directive.ts`
- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Package version used by this application:** `0.0.977` through the configured package preview URL
- **Application role:** Supplies a reusable protocol builder to the chat approval flow

## Purpose And Scope

An approval flow can create, update, or close a ticket. After a successful approval, the chat experience should continue naturally without repeating the approved operation. This module centralizes the directive prefix and message construction so that the client-side emitter and server-side route decision use the same literal and semantics.

The directive has three responsibilities:

1. Identify the message as an internal auto-continuation event.
2. Select the appropriate post-approval conversational behavior.
3. Instruct the model not to invoke a tool during the directive turn.

The chat shell treats the generated message as hidden synthetic input. The model receives it as if it were a user message, while the rendered conversation filters it from the visible transcript.

## Architecture Overview

The module is a small protocol boundary rather than a UI component or a network client. It is shared across the approval-producing client flow and the server routing flow.

```mermaid
flowchart LR
    Approval["Successful Ticket Approval"] --> Builder["buildAutoContinuationDirective"]
    Builder --> Directive["Hidden Synthetic User Message"]
    Directive --> ChatShell["Chat Shell"]
    ChatShell --> Router["Server decideRoute"]
    Router --> Model["Language Model"]
    Prefix["AUTO_CONTINUATION_DIRECTIVE_PREFIX"] --> Builder
    Prefix --> Router
    Model --> Prose["Prose Follow-Up"]
    Model -.->|"Tools disabled"| Tool["Ticket Tool"]
```

The prefix is the critical interoperability point. The client uses it when constructing the message, and the server recognizes it on the raw user query before rewriting. If either side uses a different literal, the request can be routed as an ordinary tool-enabled turn and the model may duplicate the operation that was just approved.

## Exported Components

### `AUTO_CONTINUATION_DIRECTIVE_PREFIX`

```typescript
export const AUTO_CONTINUATION_DIRECTIVE_PREFIX = '[internal-auto-continuation]';
```

This constant identifies an internal auto-continuation directive. It is intentionally exported as the single source of truth for both sides of the cross-process contract.

The server route decision is expected to match this prefix against the raw user query. Matching before any query rewriter runs preserves the protocol marker and allows the server to disable tools for the directive turn.

### `BuildAutoContinuationOptions`

```typescript
export interface BuildAutoContinuationOptions {
  ticketId?: string;
  status?: string;
}
```

The options are optional because not every branch needs both values:

| Field | Purpose | Used By |
| --- | --- | --- |
| `ticketId` | Adds a ticket reference to the generated instruction | Ticket creation and update or close branches |
| `status` | Reads the approved update status | Determines whether an `update_ticket` operation closed the ticket |

The `status` field remains a plain string instead of a const union. This keeps the library generic across hub deployments while allowing host applications to pass narrower tool-name or status types.

### `buildAutoContinuationDirective`

```typescript
buildAutoContinuationDirective(
  toolName: string,
  opts: BuildAutoContinuationOptions = {},
): string
```

The builder accepts the approved tool name and optional context, then returns a complete directive string. It does not perform I/O, mutate state, call a model, or validate ticket identifiers. Its output is deterministic for a given tool name and options object.

## Branching Behavior

The builder evaluates the branches in this order:

1. `create_ticket`
2. `update_ticket` with a case-insensitive `CLOSED` status
3. Every other tool name, including non-closed `update_ticket` operations

```mermaid
flowchart TD
    Start["Approved Tool Call"] --> Create{{"toolName is create_ticket?"}}
    Create -->|"Yes"| CreateQuestions["Ask 2-4 short diagnostic questions"]
    Create -->|"No"| Closed{{"update_ticket and status is CLOSED?"}}
    Closed -->|"Yes"| Resolution["Ask one resolution question"]
    Closed -->|"No"| UpdateAck["Acknowledge the update in one sentence"]
    CreateQuestions --> NoTools["Disable tools for this turn"]
    Resolution --> NoTools
    UpdateAck --> NoTools
```

### Create Ticket

When `toolName` is `create_ticket`, the directive instructs the model to:

- Ask two to four short, issue-specific diagnostic questions.
- Tailor those questions to the symptom in the original user message.
- Wait for the user's answers.
- Later propose an `update_ticket` containing a clean question-and-answer digest in `content_addendum`.
- Produce questions as prose only during the directive turn.

If `ticketId` is present, the message includes a parenthetical ticket reference such as `ticket #123`. If it is absent, the instruction omits that reference.

### Closed Ticket Update

When `toolName` is `update_ticket` and `status` uppercases to `CLOSED`, the directive instructs the model to ask one short question:

> How was this resolved? I'll add it to the ticket as a closing note.

The model is also told to phrase the question kindly, even when the user was curt. After the user answers, the intended follow-up is an `update_ticket` with a `content_addendum` formatted as `[Resolution] <their words>`.

The status comparison uses `toUpperCase()`, so values such as `closed`, `Closed`, and `CLOSED` select the same branch. Other status values do not.

### Other Ticket Updates

All remaining inputs use the acknowledgement branch. This includes ordinary `update_ticket` operations and any tool name other than `create_ticket` or a closed `update_ticket`.

The directive asks the model to:

- Acknowledge the change in one short sentence.
- Ask whether anything else needs attention when appropriate.
- Avoid calling a tool in the directive turn.

If `ticketId` is present, the ticket reference is appended as `#<id>` without parentheses.

## Directive Construction Flow

The generated text always starts with the shared prefix. The remainder is assembled from a fixed instruction template and, where applicable, a ticket reference.

```mermaid
sequenceDiagram
    participant Approval as Approval Flow
    participant Builder as Directive Builder
    participant Shell as Chat Shell
    participant Server as Server Router
    participant LLM as Language Model
    Approval->>Builder: Pass approved tool name and options
    Builder-->>Shell: Return prefixed hidden user message
    Shell->>Server: Send raw directive query
    Server->>Server: Match exact prefix before rewriting
    Server-->>LLM: Route with tools disabled
    LLM-->>Shell: Return prose follow-up
    Shell-->>Approval: Keep directive hidden from transcript
```

## Output Contract

Every branch includes the following safety instruction:

```text
Do NOT call any tool in this turn.
```

This instruction is intentionally present in the generated text even though the server also hard-disables tools for the directive turn. The two controls provide defense in depth:

- **Routing control:** The server recognizes the prefix and disables tools.
- **Prompt control:** The model receives an explicit prose-only instruction.

The resulting message is not a general-purpose prompt builder. It is a tightly scoped protocol message whose wording carries branch-specific state from the approved tool call to the next model turn.

## Data And State Transitions

The module does not persist data. It transforms approval context into a directive string.

| Input | Transformation | Output Effect |
| --- | --- | --- |
| `toolName = create_ticket` | Select create branch | Diagnostic questions |
| `toolName = update_ticket`, `status` resolves to `CLOSED` | Select close branch | Resolution question |
| Any other tool name or status | Select acknowledgement branch | Short acknowledgement and optional attention check |
| `ticketId` present | Format a ticket reference | Adds context to the directive |
| `ticketId` absent | Omit the reference | Keeps the directive generic |

The builder does not normalize `toolName`. Matching is exact for `create_ticket` and `update_ticket`. Only the `status` comparison is case-insensitive.

## Integration Guidance

Call the builder after a successful approval, not before approval and not for a failed or cancelled approval. Pass the approved tool name and any ticket identifier or status available from the approved call.

A conceptual integration looks like this:

```typescript
const directive = buildAutoContinuationDirective(approvedToolName, {
  ticketId,
  status: approvedArgs.status,
});

// Send as a hidden synthetic user message through the chat continuation flow.
```

The host integration should preserve these invariants:

- Do not hand-copy the prefix in application code.
- Do not expose the synthetic message as an ordinary visible user message.
- Do not rewrite or trim away the prefix before server routing.
- Do not invoke the builder for unsuccessful approvals.
- Keep ticket-protocol sections `§1a` and `§1b` aligned with the create and close wording.
- Preserve the server-side tool-disable behavior for recognized directive turns.

## Failure Modes And Diagnostics

### Duplicate Ticket Operation

**Symptom:** The model proposes or executes the same ticket operation again immediately after approval.

**Likely causes:**

- The client and server use different prefix literals.
- The server checks the rewritten query instead of the raw query.
- Tools were not disabled for the recognized directive turn.
- The synthetic message was sent through a normal user-message path that removed its marker.

### Wrong Follow-Up Branch

**Symptom:** A closed ticket receives a generic update acknowledgement, or a newly created ticket does not receive diagnostic questions.

**Likely causes:**

- The approved tool name was changed before reaching the builder.
- The close status was missing or not read from `args.status`.
- A close status was passed under a different field.
- A non-exact tool name was supplied.

### Visible Internal Message

**Symptom:** The directive text appears in the conversation transcript.

**Likely cause:** The chat shell did not classify the generated message as hidden synthetic input or failed to filter it at render time.

## Testing Considerations

Tests for this module should assert the protocol contract rather than only snapshots of complete strings. At minimum, cover:

1. The shared prefix is present for every branch.
2. `create_ticket` produces two-to-four diagnostic-question instructions.
3. A `create_ticket` directive includes the ticket reference when `ticketId` is provided.
4. A closed `update_ticket` is selected for lowercase, mixed-case, and uppercase `status` values.
5. A closed-ticket directive requests one resolution question and specifies the `[Resolution]` digest format.
6. A non-closed update produces the acknowledgement branch.
7. Every branch explicitly prohibits tool calls.
8. Missing options do not throw and produce valid directives.
9. Tool names are matched exactly rather than by a loose substring test.

The source file does not define a test suite in the provided component set. Test ownership therefore belongs to the consuming library or application test structure that exercises the approval continuation path.

## Maintenance Notes

This module is a cross-process contract. Changes to the prefix, branch wording, or ticket-protocol references should be reviewed together with the client auto-continuation emitter and the server `decideRoute` implementation. Updating only one side can silently turn a protected continuation into an ordinary tool-enabled chat request.

When adding another post-approval branch, update all of the following consistently:

- Branch selection in `buildAutoContinuationDirective`.
- The server's prefix-based routing and tool-disable policy if the protocol changes.
- The ticket-tool protocol documentation referenced by the directive.
- Tests for the new tool name, status condition, and output contract.
- Any host-specific tool-name types that pass values into the generic `string` parameter.

## Summary

Auto Continuation Directive is the single-source message builder for post-approval chat behavior. It converts approved ticket-operation context into a hidden, prefixed instruction, selects diagnostic, resolution, or acknowledgement prose, and prevents duplicate tool execution during the continuation turn. Its correctness depends on the client and server preserving the same prefix and honoring the associated tool-disable contract.
