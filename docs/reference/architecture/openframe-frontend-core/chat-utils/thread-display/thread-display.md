# Thread Display

The Thread Display module is the presentation-policy layer for OpenFrame chat threads. It converts reducer output and persisted history into a stable view model by removing duplicate approval or escalation blocks, identifying unresolved decision gates, and filling in authorship defaults for messages that do not carry complete identity metadata.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is used by the web chat surfaces that consume that library. The verified implementation source is [thread-display.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/thread-display.ts).

## Purpose And Scope

Thread Display answers four presentation questions:

1. Which approval or escalation block should remain visible when history and live updates contain copies?
2. Is the thread waiting for the current chat surface, or for another approval tier?
3. Who authored a message when the row itself does not contain a complete author record?
4. Which messages qualify as a foreign reply for unread-count purposes?

It deliberately does not reduce streaming chunks or decide whether a message tail is incomplete. Those responsibilities belong to the chat stream reducer and incomplete-message processing. Thread Display consumes their results and applies display-specific policy.

## Architecture Overview

```mermaid
flowchart LR
    Protocol["Chat Protocol Types"] --> Display["Thread Display"]
    Approval["Approval Display Policy"] --> Display
    History["Persisted And Live Messages"] --> Display
    Display --> Dedupe["Deduplicated Thread"]
    Display --> Gates["Pending Gate State"]
    Display --> Authors["Resolved Authors"]
    Display --> Unread["Foreign Reply Classification"]
```

The module has three functional areas:

- **Pending-gate inspection** identifies approval and escalation blocks that still require action.
- **Thread projection** filters and deduplicates parts while retaining the newest answered copy.
- **Author and unread metadata** supplies display identities and classifies replies for counters.

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ThreadAuthorNames` | Interface | Names used for the viewer and another participant in standard chat. |
| `EmbeddedChatAuthorDefaults` | Interface | Optional identity defaults for embedded and guide-mode chat. |
| `pendingApprovalIdOf` | Function | Returns the identifier of a pending tool approval. |
| `pendingOfferIdOf` | Function | Returns the identifier of a pending escalation offer. |
| `findLatestPendingId` | Function | Finds the newest pending identifier using a caller-provided selector. |
| `awaitsDecision` | Function | Reports whether the thread waits for the current chat surface. |
| `awaitsOtherTier` | Function | Reports whether another approval tier must decide. |
| `threadForDisplay` | Function | Filters, deduplicates, and compacts messages for rendering. |
| `withThreadAuthor` | Function | Adds standard assistant, viewer, or other-participant author defaults. |
| `isForeignReply` | Function | Identifies assistant answers and administrator replies for unread counts. |
| `withEmbeddedChatAuthor` | Function | Adds Mingo or embedded-chat author defaults. |

## Data And Dependency Model

The implementation depends on the shared chat protocol for message and part types and for approval-specific accessors. It also delegates the decision about whether an approval tier is rendered inline to `approvalDisplaysInline`.

```mermaid
flowchart TD
    Message["ChatMessage[]"] --> Parts["ChatPart[]"]
    Parts --> ApprovalParts["Tool Parts With Approval State"]
    Parts --> OfferParts["Escalation Offer Parts"]
    ApprovalParts --> ApprovalAccessors["Approval Status And Identifier Accessors"]
    ApprovalAccessors --> GateChecks["Pending Gate Checks"]
    OfferParts --> GateChecks
    GateChecks --> DisplayState["Display State"]
    Parts --> Projection["Display Projection"]
    Projection --> Renderable["Renderable Messages"]
```

The module recognizes two id-bearing block families:

- Tool parts whose approval metadata supplies an approval identifier.
- `data-escalation-offer` parts whose pending offer identifier is the part identifier.

`data-ticket-escalated` is intentionally not treated as a deduplication key. Its identifier is dialog-scoped, so using it could incorrectly hide a later ticket receipt from the same dialog.

## Pending Approval And Escalation Gates

### Approval Identifiers

`pendingApprovalIdOf` returns an approval identifier only when all of the following are true:

- The part is a tool part.
- Its approval status is `pending`.
- The protocol can resolve an approval identifier for the part.

For every other part or status it returns `undefined`. This makes the function safe to use as a selector with `findLatestPendingId`.

### Escalation Offer Identifiers

`pendingOfferIdOf` handles `data-escalation-offer` independently from tool approvals. It returns the part identifier when the offer status is `pending`; answered or unrelated parts return `undefined`.

Approvals and escalation offers are intentionally separate channels. A thread can contain one pending approval and one pending escalation offer at the same time, and both are settled when the user interrupts with a new message.

### Finding The Latest Gate

`findLatestPendingId` scans messages from newest to oldest and scans each message's parts from newest to oldest. It accepts a selector rather than hard-coding approval or escalation semantics.

```mermaid
flowchart TD
    Start["Start With Last Message"] --> MessageScan{"Message Has More Parts?"}
    MessageScan -->|"Yes"| PartScan["Inspect Last Part"]
    MessageScan -->|"No"| Older["Move To Older Message"]
    PartScan --> Match{"Selector Returns An Id?"}
    Match -->|"Yes"| Return["Return Id"]
    Match -->|"No"| NextPart["Inspect Previous Part"]
    NextPart --> MessageScan
    Older --> MessageScan
    MessageScan -->|"No Messages"| Empty["Return Undefined"]
```

### Current-Tier And Other-Tier Decisions

`awaitsDecision` returns `true` when a thread contains either:

- A pending escalation offer.
- A pending approval with no declared tier.
- A pending approval whose tier is included by `approvalDisplaysInline` for the current surface.

`awaitsOtherTier` is narrower. It returns `true` only for pending tool approvals that declare a tier which is not displayed inline by the current surface. This allows a chat to show that work is blocked elsewhere without presenting the current surface as the decision-maker.

The two functions are not complements: a thread can have both a current-tier gate and an other-tier gate, and escalation offers are considered only by `awaitsDecision`.

## Thread Projection And Deduplication

`threadForDisplay` creates the message sequence used by a renderer. Its behavior is governed by four rules:

1. **Caller filtering happens first.** `keepPart` defaults to keeping every part and can remove parts that the current view does not render.
2. **Answered copies win.** The first answered occurrence for an identifier is recorded while scanning from oldest to newest. Later projection passes remove other copies when an answered copy exists.
3. **The first remaining holder wins.** If no answered copy exists, the first message that retains an id-bearing block owns that block. Later copies are removed.
4. **Empty assistant messages disappear.** An assistant message is omitted when filtering leaves it with no parts. User and system messages remain, even if their part list becomes empty.

The returned object preserves the original message object when no part changed. Otherwise, it creates a shallow message copy with the filtered parts. This preserves per-message memoization opportunities for callers.

```mermaid
flowchart TD
    Input["Messages"] --> AnsweredPass["Record First Answered Copy Per Id"]
    AnsweredPass --> ProjectionPass["Filter Parts In Original Order"]
    ProjectionPass --> KeepFilter["Apply keepPart"]
    KeepFilter --> IdCheck{"Part Has Deduplication Id?"}
    IdCheck -->|"No"| Retain["Retain Part"]
    IdCheck -->|"Yes"| AnswerCheck{"Answered Copy Exists Elsewhere?"}
    AnswerCheck -->|"Yes"| DropOlder["Drop Non-Winning Copy"]
    AnswerCheck -->|"No"| HolderCheck{"Another Message Already Holds Id?"}
    HolderCheck -->|"Yes"| DropDuplicate["Drop Duplicate"]
    HolderCheck -->|"No"| Claim["Claim Id And Retain"]
    Retain --> Compact["Drop Empty Assistant Messages"]
    DropOlder --> Compact
    DropDuplicate --> Compact
    Claim --> Compact
    Compact --> Output["Renderable Thread"]
```

### Answer Semantics

For tool parts, a part is answered when its approval status is non-null and not `pending`. For escalation offers, it is answered when its status is not `pending`.

The deduplication algorithm therefore supports a common history-plus-live scenario: an earlier pending copy can coexist with a later answered copy, but only the answered copy is displayed. If no answer exists, the first copy remains the visual holder, which prevents retries or live/history overlap from rendering the same card repeatedly.

## Author Resolution

### Standard Chat

`withThreadAuthor` fills missing author information without overwriting an existing author name or system-message identity.

- An existing author name is preserved.
- System messages are returned unchanged.
- Assistant messages receive the supplied assistant name and avatar.
- A non-assistant message authored as an administrator receives `names.other`.
- Other non-assistant messages receive `names.own`.
- Existing author fields are spread into the resulting author object, so metadata such as `authorType` is retained.

This function is intended for messages where the reducer may omit author information but the surrounding chat knows the assistant identity and the viewer-facing names.

### Embedded And Guide Chat

`withEmbeddedChatAuthor` always returns a message with an author object, while preserving fields already present on that object.

Assistant rows default to:

- Name: `Mingo`.
- Avatar: `null` unless an existing assistant avatar is present.
- `assistantType`: `mingo`.

User rows default to:

- Guide mode: `guideName` and `guideAvatar`, when supplied.
- An own optimistic send with no author object: `ownName` and `ownAvatar`, when supplied.
- All other user rows: `You` and no avatar.

The distinction between a missing author object and an existing but incomplete author object is intentional. A user row with an author object may represent another participant, so the viewer's identity must not be stamped onto it merely because some author fields are missing.

```mermaid
flowchart TD
    Row["Chat Message"] --> Existing{"Author Name Exists?"}
    Existing -->|"Yes"| Preserve["Preserve Existing Identity"]
    Existing -->|"No"| Role{"Message Role"}
    Role -->|"Assistant"| Mingo["Use Mingo Defaults"]
    Role -->|"User"| Mode{"Guide Mode Or Own Optimistic Send?"}
    Mode -->|"Guide Mode"| Guide["Use Guide Identity"]
    Mode -->|"Own Send With No Author"| Own["Use Own Identity"]
    Mode -->|"Otherwise"| You["Use You Defaults"]
    Preserve --> Result["Message With Display Author"]
    Mingo --> Result
    Guide --> Result
    Own --> Result
    You --> Result
```

## Foreign Reply Classification

`isForeignReply` defines the message set counted as an unread reply:

- A user message is foreign when its author type is `admin`.
- An assistant message is foreign when it contains at least one part that is not `data-error`.
- Failed sends and all other roles are not foreign replies.

This mirrors the backend-facing unread convention: count an answer or another person's reply, but do not count a failed assistant send.

## Typical Processing Sequence

```mermaid
sequenceDiagram
    participant Source as "History And Live Source"
    participant Reducer as "Chat Stream Reducer"
    participant Display as "Thread Display"
    participant Surface as "Chat Surface"
    Source->>Reducer: "Apply chunks and optimistic sends"
    Reducer-->>Display: "Chat messages"
    Display->>Display: "Find pending gates"
    Display->>Display: "Deduplicate and filter parts"
    Display->>Display: "Resolve authors and reply status"
    Display-->>Surface: "Renderable thread and display state"
```

## Integration Guidance

Call the functions at the presentation boundary, after the stream reducer has assembled messages and before rendering bubbles, approval cards, or unread indicators.

Recommended responsibilities for callers:

- Pass the approval tiers rendered by the current surface to `awaitsDecision` and `awaitsOtherTier`.
- Use separate selectors with `findLatestPendingId` for approval identifiers and escalation-offer identifiers.
- Apply `threadForDisplay` once for the message list that will be rendered, using `keepPart` only for view-specific filtering.
- Resolve standard chat authors with `withThreadAuthor` when the chat surface supplies assistant and participant names.
- Resolve embedded or guide chat authors with `withEmbeddedChatAuthor` and provide guide or optimistic-send defaults only when they are known.
- Use `isForeignReply` for unread counts rather than inferring unread state from message roles alone.

## Edge Cases And Invariants

- Approval and escalation identifiers are tracked independently.
- A missing approval tier is treated as actionable by `awaitsDecision`.
- An approval tier not displayed by the current surface is treated as another-tier work by `awaitsOtherTier`.
- A newer answered copy suppresses an older pending copy with the same deduplication identifier.
- An unanswered duplicate keeps the first message as the holder.
- Filtering can remove every part from an assistant message, in which case that message is removed.
- System messages are not assigned standard thread authors.
- Existing author names are never replaced by defaults.
- A user message with an existing author object is not assumed to belong to the viewer.
- Assistant messages containing only `data-error` parts do not count as foreign replies.

## Maintenance Notes

When changing this module, preserve the separation between protocol interpretation and presentation policy. Approval status and identifiers should continue to come from the shared chat-protocol accessors, while inline-tier decisions should remain delegated to `approvalDisplaysInline`.

Changes to deduplication must be evaluated against both persisted history and live copies. In particular, do not use dialog-scoped ticket escalation identifiers as generic deduplication keys, and do not collapse approval and escalation pending state into a single identifier space.

## Source And Ownership

Thread Display is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file, commit, and implementation details documented here are verified at the upstream link below:

- [Thread Display implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/thread-display.ts)
