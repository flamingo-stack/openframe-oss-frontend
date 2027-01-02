# Auto Continuation Directive Utils

The Auto Continuation Directive Utils module coordinates the client-side follow-up that occurs after a user approves a ticket operation. It builds a hidden synthetic user message that tells the model what conversational response to produce next, while preventing the model from immediately repeating an approved tool call.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its implementation is maintained in the OpenFrame OSS Library source file [auto-continuation-directive.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/auto-continuation-directive.ts). The visual companion is maintained in [analyzing-state.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/analyzing-state.tsx).

## Purpose and Scope

Auto Continuation Directive Utils has two closely related responsibilities:

- Construct a stable, cross-process directive for the post-approval chat turn.
- Provide an accessible analyzing state for chat or feed surfaces that have work in progress but no user-visible result yet.

The directive builder is the behavioral core. It encodes the approved operation, optional ticket identity, and—when relevant—the ticket status. The resulting text is intended to be sent as a hidden user message. The chat shell can filter that message from rendered history while the server can recognize its exact prefix before normal query rewriting.

The analyzing state is a reusable presentation component. It communicates that an agent is actively working rather than showing an inert loading skeleton.

## Architecture Overview

The module sits at the boundary between approval handling, chat orchestration, server routing, and user-facing status presentation.

```mermaid
flowchart LR
    Approval["Approved Ticket Operation"] --> Builder["buildAutoContinuationDirective"]
    Builder --> HiddenMessage["Hidden Synthetic User Message"]
    HiddenMessage --> RawQuery["Server Raw Query Routing"]
    RawQuery --> ToolGuard["Tools Disabled for Directive Turn"]
    ToolGuard --> FollowUp["Prose Follow-Up Response"]
    FollowUp --> ChatShell["Chat Shell Filters Directive from Rendered History"]
    ChatShell --> Analyzing["AnalyzingState for Active Work"]
```

The directive and its prefix form a contract shared by the client and server. The client must emit the exact prefix, and the server must match that prefix against the raw user query. If either side changes independently, the duplicate-tool-call guard can stop working.

## Core Components

### Build Auto Continuation Options

`BuildAutoContinuationOptions` is the input contract for the directive builder:

- `ticketId`, when present, supplies the ticket reference used in the generated prose.
- `status`, when present, is read from the approved tool call's `args.status` value. It determines whether an `update_ticket` operation represents closing a ticket.

The interface deliberately keeps tool names and status values as strings. This allows host applications with narrower tool-name types to pass values without coupling the shared library to one deployment's complete tool registry.

### Build Auto Continuation Directive

`buildAutoContinuationDirective(toolName, opts)` returns a string beginning with `AUTO_CONTINUATION_DIRECTIVE_PREFIX`. It supports three behavioral branches:

1. **Ticket creation** — for `create_ticket`, it asks the model to produce two to four short, issue-specific diagnostic questions. It also instructs the model to propose a later `update_ticket` with a clean question-and-answer digest after the user responds.
2. **Ticket closure** — for `update_ticket` with a case-insensitive `CLOSED` status, it asks one short, kind resolution question and directs the later response toward an `update_ticket` containing a `[Resolution]` content addendum.
3. **Other ticket updates** — for all remaining operations, it asks for one short acknowledgement and optionally an additional question if something else needs attention.

Every branch explicitly says not to call a tool during the directive turn. This preserves the separation between the already-approved operation and the conversational follow-up.

### Auto Continuation Directive Prefix

`AUTO_CONTINUATION_DIRECTIVE_PREFIX` is the literal `[internal-auto-continuation]`. It is the protocol discriminator for the server's route decision. The prefix must remain identical in the client and server implementations because the server matches it before query rewriting.

## Directive Construction Flow

```mermaid
flowchart TD
    Start["Approval Succeeds"] --> Inputs["Read Tool Name, Ticket ID, and Status"]
    Inputs --> CreateCheck{{"Tool is create_ticket?"}}
    CreateCheck -->|"Yes"| CreateDirective["Build Diagnostic Questions Directive"]
    CreateCheck -->|"No"| CloseCheck{{"Update Status is CLOSED?"}}
    CloseCheck -->|"Yes"| CloseDirective["Build Resolution Question Directive"]
    CloseCheck -->|"No"| UpdateDirective["Build Acknowledgement Directive"]
    CreateDirective --> Prefix["Prepend Internal Directive Prefix"]
    CloseDirective --> Prefix
    UpdateDirective --> Prefix
    Prefix --> Hidden["Send as Hidden User Message"]
```

The builder uses two ticket-reference formats:

- Creation uses ` (ticket #<id>)` as part of the approved-operation sentence.
- Closure and ordinary updates use ` #<id>` after the ticket reference.

When no ticket ID is supplied, both forms are omitted. The operation-specific instruction remains intact.

## Cross-Process Contract

The directive is not merely display copy. It is a coordination message between the client and server:

1. The approval flow calls the builder after a successful approval.
2. The client emits the returned text as a hidden synthetic user message.
3. The server examines the raw query and recognizes the internal prefix.
4. The server hard-disables tools for that turn.
5. The language model produces prose rather than attempting the just-approved operation again.
6. The chat shell hides the synthetic message from normal conversation rendering.

This sequence protects against duplicate ticket creation, duplicate closure, or an unnecessary repeated update. The branch text also keeps the model aligned with the ticket-tool protocol sections for creation and closure follow-ups.

## Analyzing State

`AnalyzingState` is the module's presentation companion. It accepts `AnalyzingStateProps`:

- `label` is the sentence describing current work, such as `Mingo is analyzing your logs`. The intended label has no closing punctuation because the component appends animated typing dots.
- `className` optionally adds caller-specific styling through the shared `cn` utility.

The component renders an accessible status region with three decorative rows. Each row contains a pulsing dot and two pulsing bars. The rows use descending opacity and a 200 millisecond stagger so the visual reads as a scan. A `ChatTypingIndicator` appears beside the caller-provided label.

The component is intentionally a live state rather than a loading state:

- The root has `role="status"` so assistive technology receives a status announcement.
- Decorative rows are hidden from assistive technology with `aria-hidden`.
- Motion is provided by the shared live-pulse styling and respects reduced-motion behavior.
- The indicator supplies the conversational cue that the agent is actively working.

## Analyzing State Rendering Flow

```mermaid
flowchart TD
    Props["AnalyzingStateProps"] --> Status["Accessible Status Region"]
    Status --> Rows["Three Decorative Scan Rows"]
    Rows --> Dot["Live Pulse Dot"]
    Rows --> Bars["Two Live Pulse Bars"]
    Status --> Label["Caller Label"]
    Label --> Typing["Chat Typing Indicator"]
    Motion["Reduced Motion Preference"] --> Rows
    Motion --> Typing
```

## Behavioral Details and Edge Cases

### Tool Name Matching

The builder uses exact string equality for `create_ticket` and `update_ticket`. A differently named or namespaced operation falls through to the ordinary update acknowledgement branch. This is intentional: the shared library remains generic and does not require a deployment-specific union of write-tool names.

### Close Status Matching

The close branch applies only when the tool name is `update_ticket` and `status`, after conversion to uppercase, equals `CLOSED`. Undefined, empty, or other status values use the ordinary update branch.

### Optional Ticket Identity

A missing `ticketId` does not prevent directive generation. It only removes the ticket reference from the prose. This supports approval flows where the operation itself is known but the resulting ticket identifier is not available to the client.

### Tool Suppression

All generated branches include an explicit no-tool instruction. The client-side text alone is not the enforcement boundary; the server's prefix match and route behavior are the safety mechanism that prevents duplicate tool execution.

## Integration Guidance

When integrating this module into an approval flow:

1. Call `buildAutoContinuationDirective` only after the approval has succeeded.
2. Pass the approved operation's exact tool name.
3. Pass the resulting ticket ID when available.
4. Pass the approved call's status for `update_ticket` operations.
5. Send the returned string through the hidden-message path, not as ordinary visible user text.
6. Preserve the prefix unchanged across client and server implementations.
7. Keep directive wording synchronized with the ticket-tool protocol, especially the creation and closure branches.

For active work surfaces, render `AnalyzingState` with a concise, sentence-like label. Do not use the decorative rows as the only status communication; the component's label is the meaningful status exposed to assistive technology.

## Dependencies and Ownership

The module is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The directive builder depends only on TypeScript primitives. `AnalyzingState` composes shared frontend-core utilities and components, including the component-size tokens, class-name helper, chat typing indicator, and live-pulse styling.

The source implementation belongs to the OpenFrame OSS Library rather than this application repository. Changes to the directive prefix, branch semantics, or visual contract should therefore be reviewed as library-level changes and validated against every client and server integration that imports the shared contract.

## Operational Invariants

- The generated directive always begins with `[internal-auto-continuation]`.
- A successful `create_ticket` approval produces diagnostic-question guidance.
- A successful closed `update_ticket` approval produces a single resolution question.
- Other `update_ticket` approvals produce a short acknowledgement request.
- Every directive branch prohibits tool calls during the directive turn.
- The server must match the prefix on the raw query before rewriting.
- The synthetic directive message is hidden from normal chat rendering.
- `AnalyzingState` exposes a status while treating its animated rows as decoration.
