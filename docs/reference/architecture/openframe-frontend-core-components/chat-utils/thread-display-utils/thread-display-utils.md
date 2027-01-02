# Thread Display Utils

## Purpose

The Thread Display Utils module provides the shared presentation rules used when chat threads are rendered across OpenFrame web experiences. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module answers three related questions:

- Which message parts should appear in a displayed thread, including deduplication between historical and live copies.
- Whether a thread is waiting for a user decision or for another approval tier.
- Which author identity, name, and avatar should be shown when a message does not contain complete author metadata.

The module also contains two reusable presentation components: a paginated results-count row and a vertical event timeline. These components preserve layout during loading and provide consistent visual behavior across the application.

## Source And Ownership

The chat-specific utilities originate in the OpenFrame OSS Library:

- [Thread display source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/thread-display.ts)
- [Results count source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/results-count.tsx)
- [Timeline source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/timeline.tsx)

The repository ecosystem records the frontend-core dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

Thread Display Utils sits between normalized chat protocol data and view components. The chat stream reducer and incomplete-message processing prepare the thread; this module applies display-specific filtering, pending-state interpretation, and author fallback rules. Results Count and Timeline then expose consistent loading-aware UI primitives for list and history views.

```mermaid
flowchart TD
    ChatTransport["Chat transport and history"] --> ChatReducer["Chat stream reducer"]
    ChatReducer --> ThreadState["Chat messages and parts"]
    ThreadState --> DisplayRules["Thread display rules"]
    DisplayRules --> Dedupe["Deduplicate display blocks"]
    DisplayRules --> Pending["Resolve pending decisions"]
    DisplayRules --> Authors["Resolve message authors"]
    Dedupe --> ChatBubbles["Rendered chat bubbles"]
    Pending --> ChatBubbles
    Authors --> ChatBubbles
    ResultsData["Paginated result data"] --> ResultsCount["Results Count"]
    TimelineData["History events"] --> Timeline["Timeline"]
    ResultsCount --> ListView["List and search views"]
    Timeline --> HistoryView["Activity and history views"]
```

## Component Inventory

| Component | Responsibility | Main input or output |
| --- | --- | --- |
| `pendingApprovalIdOf` | Finds the identifier of a pending tool approval part. | A `ChatPart`, or `undefined` |
| `pendingOfferIdOf` | Finds a pending escalation-offer identifier. | A `ChatPart`, or `undefined` |
| `findLatestPendingId` | Searches newest messages and parts first for an unresolved identifier. | Messages and an identifier selector |
| `awaitsDecision` | Determines whether the current chat can continue only after a user-visible decision. | Messages and displayed approval types |
| `awaitsOtherTier` | Determines whether a pending approval belongs to another approval tier. | Messages and displayed approval types |
| `threadForDisplay` | Removes duplicate approval or escalation blocks and empty assistant messages. | Messages and a part-visibility predicate |
| `withThreadAuthor` | Supplies assistant, viewer, or other-person author metadata. | A message, assistant identity, and names |
| `isForeignReply` | Identifies messages counted as replies from the assistant or another person. | A message |
| `withEmbeddedChatAuthor` | Applies author defaults for embedded chat rows. | A message and embedded-chat viewer identity |
| `ResultsCount` | Renders a paginated result range or a loading-preserving skeleton. | Page, size, total, and result type |
| `Timeline` | Renders actor or event markers, rails, relative times, badges, and children. | Timeline events and loading options |

## Thread Display Processing

### Pending Approvals And Escalation Offers

Tool parts can carry an approval descriptor and status. `pendingApprovalIdOf` returns an approval identifier only when the part is a tool part whose approval status is `pending`. The approval identifier is sourced through the chat-protocol helpers, allowing approval batches to share the identifier that represents the whole card.

Escalation offers use a separate rule. `pendingOfferIdOf` returns the offer part's own identifier when its status is `pending`. An offer is superseded by a newer message rather than treated as a rejected approval, so approval and escalation state remain independently observable.

`findLatestPendingId` performs a reverse traversal: newest message first, then newest part within that message. Callers provide the selector, which allows the same search algorithm to be used for pending approvals and pending escalation offers.

```mermaid
flowchart LR
    Messages["Messages ordered oldest to newest"] --> Reverse["Scan newest message and part first"]
    Reverse --> ApprovalSelector["Select pending approval id"]
    Reverse --> OfferSelector["Select pending offer id"]
    ApprovalSelector --> LatestApproval["Latest pending approval"]
    OfferSelector --> LatestOffer["Latest pending offer"]
```

### Approval Tiers

`awaitsDecision` returns `true` when a thread contains either:

- A pending escalation offer.
- A pending approval without a tier descriptor.
- A pending approval whose tier is configured to display inline in the current chat.

`awaitsOtherTier` is the complementary view for pending approvals that have a tier descriptor but are not displayed by the current chat. This distinguishes a thread blocked on the current viewer from a thread waiting for a technician, administrator, or another approval surface.

Approval display policy is delegated to `approvalDisplaysInline`, keeping tier policy outside the thread traversal logic.

### Dedupe And Message Selection

`threadForDisplay` creates the message sequence shown by a chat view. Its behavior is deliberately asymmetric:

1. It scans the full input for answered id-bearing blocks and records the first message containing each answered identifier that passes `keepPart`.
2. It scans the messages again in original order.
3. It keeps ordinary parts without a dedupe identifier.
4. It removes an older copy when a later message contains the answered version of the same block.
5. It keeps only the first holder of an id when duplicate pending or answered copies occur in multiple messages.
6. It removes assistant messages whose parts become empty after filtering.
7. It returns an original message object when no filtering changed its parts, preserving memoization opportunities.

The optional `keepPart` predicate lets a caller apply a view-specific filter before deduplication. This is important because an answered block is recorded only when the caller actually intends to render that part.

```mermaid
flowchart TD
    Input["Incoming message history"] --> AnsweredPass["Record first answered id-bearing message"]
    AnsweredPass --> DisplayPass["Filter each message and part"]
    DisplayPass --> HasId{{"Has dedupe id?"}}
    HasId -->|"No"| KeepPart["Keep visible part"]
    HasId -->|"Yes"| AnsweredCopy{{"Answered copy exists in another message?"}}
    AnsweredCopy -->|"Yes"| DropCopy["Drop older copy"]
    AnsweredCopy -->|"No"| HolderCopy{{"Another message already holds id?"}}
    HolderCopy -->|"Yes"| DropCopy
    HolderCopy -->|"No"| KeepId["Keep first holder"]
    KeepPart --> MessageCheck["Build displayed message"]
    KeepId --> MessageCheck
    DropCopy --> MessageCheck
    MessageCheck --> EmptyAssistant{{"Assistant has no parts?"}}
    EmptyAssistant -->|"Yes"| DropMessage["Drop message"]
    EmptyAssistant -->|"No"| Output["Displayed thread"]
```

## Author Resolution

### Standard Thread Authors

`withThreadAuthor` fills missing author information without overwriting an existing author name. System messages are returned unchanged. Assistant messages receive the configured assistant name and avatar. Non-assistant messages use the configured viewer name unless their author type is `admin`, in which case they receive the configured `other` name.

This supports optimistic rows created by the reducer, which may not yet have persisted author metadata, while preserving names already supplied by stored history.

`ThreadAuthorNames` contains the two fallback names:

- `own`: the viewer's name.
- `other`: the name used for another person, such as a technician or administrator.

### Embedded Chat Authors

`withEmbeddedChatAuthor` applies a more constrained policy for embedded experiences:

- Existing author names and avatars always win.
- Assistant rows use `assistantName` when configured, otherwise the consumer's normal assistant fallback applies.
- User rows use the viewer's name and avatar only when `everyUserRow` is enabled or the row has no author metadata.
- Other user rows fall back to `You` without borrowing the viewer's avatar.
- Assistant rows are marked with `assistantType: 'mingo'`.

The distinction between an un-authored optimistic row and a persisted row is intentional. Applying the viewer's identity to every user row in a shared thread would incorrectly attribute other participants' messages.

### Reply Counting

`isForeignReply` defines the unread-counter-style interpretation of a reply:

- A user message counts when its author type is `admin`.
- An assistant message counts when it contains at least one part other than `data-error`.
- Failed sends and other user messages do not count as foreign replies.

## Results Count

`ResultsCount` displays a compact range such as `Showing 11-20 of 42 posts`. It supports the result types `vendors` and `posts`, including singular labels when there is exactly one result. A non-empty sorting message is shown after the count.

When the loading scope is active, the component renders a same-sized skeleton instead of omitting the row. When the total is zero, it renders nothing. The range is calculated from a one-based page number:

- Start index: `(currentPage - 1) * pageSize + 1`
- End index: the smaller of `currentPage * pageSize` and `totalResults`

The component imports the shared loading scope and text-line skeleton, so its loading state follows the surrounding list's loading context.

## Timeline

`Timeline` renders a vertical history as an ordered list. Each `TimelineEvent` can provide:

- An `id` used as the stable list key.
- An ISO timestamp rendered as relative time with the exact localized time on hover after hydration.
- An actor with a name, optional avatar, and optional caller-provided link.
- A marker for events without an actor, or a default dot when no marker is supplied.
- A title, status badge, attention styling, and arbitrary child content.

The rail is drawn from each marker toward the next event. Actor events use a round square avatar; non-actor events use the supplied marker or a dot. Title color distinguishes attention events, actor-associated descriptions, and standalone event titles.

### Loading And Layout Stability

Timeline loading is active when either its `loading` prop or the shared loading scope is active. `loadingRows` controls the number of skeleton events, while `loadingMarker` selects avatar or dot placeholders.

`reserveRows` prevents content below a short page from moving. When fewer real events are available than the reserved count, invisible skeleton rows occupy the remaining space. This allows a paginated history to maintain a stable height while more events are expected.

Relative time is withheld until hydration. The server and browser can otherwise calculate different relative values, so the component reserves the time line with a non-breaking space on the first render and adds the exact hover time only after hydration.

```mermaid
flowchart TD
    TimelineInput["Timeline props and events"] --> LoadingCheck{{"Loading scope or loading prop?"}}
    LoadingCheck -->|"Yes"| SkeletonRows["Render loading rows"]
    LoadingCheck -->|"No"| EventRows["Render event rows"]
    EventRows --> MarkerChoice{{"Actor supplied?"}}
    MarkerChoice -->|"Yes"| AvatarMarker["Actor avatar marker"]
    MarkerChoice -->|"No"| EventMarker["Custom marker or dot"]
    EventRows --> Hydration["Hydration-aware relative time"]
    EventRows --> ReserveCheck{{"Events below reserve count?"}}
    ReserveCheck -->|"Yes"| ReservedRows["Reserve invisible skeleton rows"]
    ReserveCheck -->|"No"| StableTimeline["Stable timeline layout"]
    SkeletonRows --> StableTimeline
    AvatarMarker --> StableTimeline
    EventMarker --> StableTimeline
    Hydration --> StableTimeline
    ReservedRows --> StableTimeline
```

## Integration Boundaries

Thread Display Utils relies on the following neighboring contracts:

- The chat protocol supplies `ChatMessage`, `ChatPart`, tool-part detection, approval identifiers, and approval status interpretation.
- The approval-display policy decides which approval tiers are inline for a given chat surface.
- The stream reducer creates and updates message rows but does not decide how duplicate or incomplete display blocks should be presented.
- Loading scope and skeleton primitives provide consistent loading behavior for Results Count and Timeline.
- Shared date, class-name, avatar, and status-badge utilities support Timeline rendering.

The module therefore should remain presentation-oriented. Transport mutation, stream reduction, approval submission, and history fetching belong to their respective layers rather than being added to these helpers.

## Operational Invariants

When changing this module, preserve these invariants:

1. Approval ids and escalation-offer ids remain separate namespaces and separate pending gates.
2. Newest answered copies supersede older pending copies during display filtering.
3. A deduplicated assistant message with no remaining parts is not rendered.
4. Existing author metadata is not replaced merely because a fallback identity is available.
5. Embedded chat must not stamp the viewer's identity onto another participant's persisted row.
6. Loading placeholders should preserve the occupied layout where practical.
7. Timeline relative times must remain hydration-safe to avoid server and browser text mismatches.
8. The shared source remains the OpenFrame Frontend Core library so hubs, Mingo, tickets, and embedded chat do not implement divergent rules.
