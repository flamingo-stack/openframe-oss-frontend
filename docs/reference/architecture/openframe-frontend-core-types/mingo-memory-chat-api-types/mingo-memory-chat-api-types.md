# Mingo Memory Chat Api Types

The Mingo Memory Chat Api Types module defines the TypeScript contracts and GraphQL operations that connect a Mingo conversation to its memory context. It covers the memory rules and session notes displayed beside a chat, the approval previews used by remember and forget tools, and the write operations that update memory state.

The module is located in [`apps/web/src/app/(app)/mingo/memory/api/memory-chat-api.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-chat-api.ts). It is a frontend API boundary rather than a standalone server. The operations are sent through the shared `memoryGraphql` client to the chat GraphQL endpoint.

## Responsibilities

Mingo Memory Chat Api Types has five closely related responsibilities:

- Describe the memory context available to a dialog, including active rules, excluded rules, session entries, organizations, and token limits.
- Fetch the context associated with a dialog and resolve the most specific memory-management destination available to the viewer.
- Apply chat-specific exclusions and keep a session entry as a durable memory entry.
- Fetch approval previews for forgetting facts or remembering a rule before a user confirms an AI tool call.
- Provide stable query-key factories for cache entries associated with contexts and approval previews.

It also centralizes tool names and preview-staleness handling so chat UI code does not duplicate protocol strings.

## Module Position

The module belongs to the Mingo memory API area of the web application. It consumes the neighboring memory API contracts for shared memory concepts and GraphQL helpers, and it is consumed by chat and Mingo UI flows that render memory context or handle approval actions.

The source imports the following shared concepts from the memory API layer:

- `MemoryActor`, `MemoryKind`, `MemoryOrganization`, `MemoryScope`, and `MemoryScopeInput` for identity, classification, organization, and scope data.
- `ACTOR_FIELDS` and `SCOPE_FIELDS` for consistent GraphQL selections.
- `memoryGraphql` for sending GraphQL requests.
- `memoryQueryKeys` and `memoryScopeInput` for cache-key composition and scope serialization.
- `MemoryWriteError` for converting GraphQL user errors into a write failure.

It also uses the application relay-ID and route utilities to normalize dialog identifiers and construct memory-management links.

```mermaid
flowchart LR
    ChatUi["Mingo Chat UI"] --> ChatApi["Mingo Memory Chat Api Types"]
    ChatApi --> MemoryApi["Memory API Helpers"]
    ChatApi --> Relay["Relay ID Utilities"]
    ChatApi --> Routes["Application Routes"]
    ChatApi --> Graphql["Chat GraphQL Endpoint"]
    MemoryApi --> Graphql
    Graphql --> MemoryState["Memory Context and Approval State"]
```

## Core Data Model

### Chat Memory Rules

`ChatMemoryRule` represents a memory rule that influenced a chat response or was excluded from that response.

| Field | Type | Meaning |
| --- | --- | --- |
| `entry` | object | The underlying memory entry and its author, scope, text, and update time. |
| `entry.id` | `string` | The memory entry identifier. |
| `entry.text` | `string` | The rule or fact text. |
| `entry.scope` | `MemoryScope` | The scope at which the rule applies. |
| `entry.author` | `MemoryActor` | The actor that authored the entry. |
| `entry.updatedAt` | `Instant` | The most recent update time. |
| `tokenEstimate` | `number` | Estimated context-token cost of the rule. |

`ChatMemoryContext.activeRules` contains rules included in the conversation context. `excludedRules` contains rules deliberately left out, allowing the UI to explain or change the exclusion state.

### Session Memory Entries

`SessionMemoryEntry` represents a memory candidate produced during the current conversation. It includes:

- `id`, the session entry identifier.
- `currentRevision.id`, the revision expected by a keep operation.
- `kind`, the memory classification.
- `text`, the candidate text shown to the user.
- `createdAt`, the creation timestamp.
- `savedCopy`, either `null` or a `KeptMemoryEntry` describing the durable entry created from the candidate.

The `savedCopy` field is intentionally nullable. A null value means the viewer has not yet kept a readable copy of that revision. `KeptMemoryEntry` contains the resulting durable entry `id` and its `kind`.

### Chat Memory Context

`ChatMemoryContext` is the aggregate returned for a dialog:

| Field | Type | Purpose |
| --- | --- | --- |
| `version` | `number` | Identifies the version of the context snapshot. |
| `activeRules` | `ChatMemoryRule[]` | Rules currently applied to the chat context. |
| `excludedRules` | `ChatMemoryRule[]` | Rules available to the viewer but excluded from the context. |
| `sessionEntries` | `SessionMemoryEntry[]` | Memory candidates created during the session. |
| `excludedSessionNoteIds` | `string[]` | Session-note identifiers excluded from the context. |
| `organizations` | `MemoryOrganization[]` | Organizations represented in the context. |
| `totalEstimatedTokens` | `number` | Estimated tokens used by the selected memory context. |
| `maxTokens` | `number` | Maximum token budget for the context. |

The context is nullable at the GraphQL boundary. A dialog may not have a memory context, or the dialog may no longer be available to the viewer.

## Tool Protocol Constants

The module exports the tool identifiers used by Mingo approval flows:

| Constant | Value | Use |
| --- | --- | --- |
| `FORGET_MEMORY_TOOL` | `forgetConversationMemory` | Identifies the tool that proposes forgetting saved facts. |
| `REMEMBER_MEMORY_TOOL` | `rememberConversationMemoryRule` | Identifies the tool that proposes saving a rule or note. |
| `SEARCH_MEMORY_TOOLS` | `searchChatMemory`, `searchConversationMemoryTopics` | Supports the current and renamed historical search tool names. |
| `READ_MEMORY_FACTS_TOOL` | `readConversationMemoryFacts` | Identifies the tool that reads facts for a discovered topic. |
| `MEMORY_REMEMBER_PREVIEW_STALE` | `MEMORY_REMEMBER_PREVIEW_STALE` | Error code used when a remember preview is no longer valid. |

`isStaleRememberPreview` performs a narrow runtime check. It returns true only when the value is an `Error` with a `code` property equal to `MEMORY_REMEMBER_PREVIEW_STALE`. This lets approval UI distinguish a stale optimistic preview from a general request failure.

## Query Operations

### Fetching a Chat Memory Context

`fetchChatMemoryContext(id, signal?)` executes `MingoChatMemory` with a dialog identifier. It requests the complete `mingoMemoryContext` selection and returns either a `ChatMemoryContext` or `null`.

The optional `AbortSignal` is passed to `memoryGraphql`, allowing a caller to cancel a request when a dialog is closed or replaced.

```typescript
const context = await fetchChatMemoryContext(dialogId, abortController.signal)

if (context) {
  const remainingTokens = context.maxTokens - context.totalEstimatedTokens
  // Render active rules and session entries.
}
```

The GraphQL response is unwrapped defensively:

- A missing dialog produces `null`.
- A dialog without `mingoMemoryContext` produces `null`.
- A present context is returned unchanged, including excluded rules and session notes.

### Resolving the Memory Management Destination

`resolveManageMemoryHref(dialogId)` selects the most specific route for a manage-memory action:

1. If no dialog ID is supplied, it returns the general Mingo memory route.
2. If the dialog has exactly one distinct organization, it removes the Relay `Organization` wrapper and returns that customer’s memory tab route.
3. If there are no organizations, multiple organizations, or an unexpected response, it returns the general Mingo memory route.
4. If the lookup throws, it also falls back to the general Mingo memory route.

The organization IDs are deduplicated before deciding whether there is exactly one. This prevents repeated GraphQL organization records from incorrectly forcing the general route.

```mermaid
flowchart TD
    Start["Resolve Manage Memory Link"] --> HasDialog{"Dialog ID present?"}
    HasDialog -->|"No"| General["Use General Mingo Memory Route"]
    HasDialog -->|"Yes"| LoadOrganizations["Load Dialog Organizations"]
    LoadOrganizations --> OneOrganization{"Exactly one distinct organization?"}
    OneOrganization -->|"Yes"| CustomerMemory["Use Customer Memory Tab Route"]
    OneOrganization -->|"No"| General
    LoadOrganizations --> RequestError{"Request failed?"}
    RequestError -->|"Yes"| General
    RequestError -->|"No"| OneOrganization
```

## Write Operations

All write mutations return a GraphQL `userErrors` array. The private `checkWrite` helper inspects the first error and throws `MemoryWriteError` with its message and optional code. Successful writes return the updated domain value.

### Excluding or Including a Rule

`setChatRuleExcluded` accepts:

| Input | Type | Description |
| --- | --- | --- |
| `dialogId` | `string` | Local or global dialog identifier. |
| `entryId` | `string` | Rule entry to change. |
| `excluded` | `boolean` | Whether the rule should be excluded. |

Before sending `SetMingoChatRuleExcluded`, it converts `dialogId` with `ensureGlobalIdForType('Dialog', dialogId)`. The mutation returns the refreshed `ChatMemoryContext`, which may be `null` when the server does not return a context.

### Excluding or Including a Session Note

`setChatSessionNoteExcluded` has the same exclusion shape, but targets a session note. It always promises a `ChatMemoryContext`. After checking user errors, it throws `Chat memory was not updated.` if the mutation succeeds without returning a context.

This stricter contract makes the caller safe to replace its cached context immediately after the operation.

### Keeping a Session Entry

`keepSessionMemoryEntry` turns a session candidate into a durable memory entry. It requires:

| Input | Type | Purpose |
| --- | --- | --- |
| `dialogId` | `string` | Dialog containing the candidate. |
| `entryId` | `string` | Candidate session entry. |
| `expectedRevisionId` | `string` | Revision used for optimistic concurrency. |
| `requestId` | `string` | Request or approval correlation identifier. |
| `kind` | `MemoryKind` | Memory classification to preserve. |
| `scope` | `MemoryScopeInput` | Destination scope for the saved memory. |

The operation serializes `scope` with `memoryScopeInput`, normalizes the dialog ID, checks server errors, and requires a non-null returned entry. If no entry is returned, it throws `Memory entry was not kept.`.

```mermaid
sequenceDiagram
    participant User as User
    participant Chat as Mingo Chat UI
    participant Api as Memory Chat API
    participant Server as Chat GraphQL Endpoint

    User->>Chat: Choose a memory action
    Chat->>Api: Submit dialog and entry identifiers
    Api->>Server: Send exclusion or keep mutation
    Server-->>Api: Return value and userErrors
    Api->>Api: Check first user error
    Api-->>Chat: Return updated context or kept entry
    Chat-->>User: Refresh memory state
```

## Forget Approval Previews

`ForgetCandidate` describes one fact proposed by a forget tool call:

| Field | Type | Meaning |
| --- | --- | --- |
| `entry` | `{ id: string } | null` | Saved memory entry targeted by the candidate, when still identifiable. |
| `revision` | object or `null` | Text, kind, actor, timestamp, and revision ID shown for approval. |
| `suggested` | `boolean` | Whether the candidate was suggested by the tool. |
| `status` | `ForgetCandidateStatus` | Whether the candidate is ready, stale, or unavailable. |
| `reason` | `string | null` | Explanation for a non-ready candidate or other server decision. |

`ForgetCallPreview` groups candidates by `toolExecutionRequestId`. A single approval request can contain multiple tool calls, so `fetchForgetApprovalPreview` returns an array rather than a single preview.

The `MingoForgetApprovalPreview` query accepts `approvalRequestId` and returns an empty array when the preview is absent. The status values are:

- `READY`: the candidate can still be forgotten.
- `STALE`: the candidate was changed after the tool proposed it.
- `UNAVAILABLE`: the viewer or server can no longer resolve it.

The UI should display the candidate status and reason rather than assuming every proposed fact is still actionable.

## Remember Approval Previews

### Drafts and Conflicts

`RememberApprovalDraft` is the editable approval payload. It contains the proposed `text`, `kind`, and destination `scope`.

`RememberRuleConflict` identifies a rule that conflicts with the draft. Its `effectiveRule` value describes which text would win:

- `PROPOSED`: the draft would take effect.
- `EXISTING`: an existing rule remains effective.
- `UNDETERMINED`: the server cannot determine the effective rule.

`RememberConflictStatus` provides the overall decision state:

- `CLEAR`: no conflict blocks the draft.
- `CONFLICT`: a conflicting rule exists.
- `REPLACEMENT`: the draft replaces an existing rule.
- `BLOCKED`: the operation cannot proceed.
- `LIMIT_EXCEEDED`: the memory budget would be exceeded.
- `UNAVAILABLE`: the preview cannot be evaluated.

### Preview Contract

`RememberApprovalPreview` contains the server’s checked result:

| Field | Type | Description |
| --- | --- | --- |
| `previousText` | `string | null` | Existing rule text, when the draft replaces a visible rule. |
| `ruleCount` | `number` | Number of resulting or considered rules. |
| `estimatedTokens` | `number` | Estimated token usage after the proposal. |
| `maxTokens` | `number` | Applicable memory token limit. |
| `conflictStatus` | `RememberConflictStatus | null` | Overall conflict result. |
| `conflicts` | `RememberRuleConflict[]` | Rules that conflict with the draft. |
| `previewId` | `string | null` | Checked preview identifier used to validate approval. |
| `checkedRuleCount` | `number | null` | Number of rules checked, when available. |
| `checkedRuleCounts` | object or `null` | Counts by personal, customer, workspace, and session scope. |

`fetchRememberApprovalPreview` accepts an approval request ID, a tool execution request ID, and an optional draft. The draft is used when the user edits the proposed memory before rechecking it. The function returns `null` when the approval has already been answered or when the viewer cannot see the rule being replaced.

A stale-preview response is not equivalent to a generic network error. The caller can use `isStaleRememberPreview` to prompt for a fresh preview before retrying.

## Query-Key Design

`memoryChatQueryKeys` creates stable keys for cache management:

| Key factory | Shape | Intended cache entry |
| --- | --- | --- |
| `rememberPreviewForCall` | Shared memory keys plus `remember-preview`, approval ID, and tool call ID | All drafts for one remember call. |
| `rememberPreview` | A remember-call key plus the draft | One exact draft preview. |
| `contexts` | Shared memory keys plus `chat-context` | The chat-context namespace. |
| `context` | Chat-context namespace plus dialog ID | One dialog’s memory context. |
| `forgetPreview` | Shared memory keys plus `forget-preview` and approval ID | Forget preview for one approval. |

The draft is included in the remember-preview key. Consequently, changing the text, kind, or scope produces a distinct cache entry instead of reusing a preview calculated for an earlier draft.

```mermaid
flowchart TD
    MemoryKeys["Shared Memory Query Keys"] --> ContextNamespace["chat-context Namespace"]
    ContextNamespace --> DialogContext["Dialog Context Key"]
    MemoryKeys --> RememberNamespace["remember-preview Namespace"]
    RememberNamespace --> RememberCall["Approval and Tool Call Key"]
    RememberCall --> RememberDraft["Draft-Specific Preview Key"]
    MemoryKeys --> ForgetNamespace["forget-preview Namespace"]
    ForgetNamespace --> ForgetApproval["Approval-Specific Preview Key"]
```

## Request and Error Semantics

The module follows a consistent boundary pattern:

1. Build a GraphQL document with the smallest operation-specific input.
2. Normalize IDs and scope values before transmission.
3. Pass an optional abort signal for read operations.
4. Unwrap nullable GraphQL envelopes into domain values.
5. Inspect mutation `userErrors` before returning data.
6. Throw a meaningful error when a successful response lacks a required value.

This means callers should handle three classes of outcomes:

- **Value returned:** render or cache the context, kept entry, or preview.
- **Nullable result:** treat the context or approval preview as unavailable or no longer applicable.
- **Thrown error:** show or log a write failure, stale preview, invalid response, or transport failure.

The chat memory GraphQL schema is queried directly by this module and is not represented by the application `schema.graphql` file, as noted in the source comments. Consumers should therefore treat the exported TypeScript interfaces and operation behavior as the local contract and avoid assuming generated schema types are available.

## Typical Approval Flow

```mermaid
flowchart TD
    ToolCall["Mingo Tool Call"] --> Approval["Pending User Approval"]
    Approval --> Kind{"Remember or Forget?"}
    Kind -->|"Remember"| RememberPreview["Fetch Remember Preview"]
    RememberPreview --> RememberDecision{"Preview Valid?"}
    RememberDecision -->|"No"| Refresh["Request Fresh Preview"]
    RememberDecision -->|"Yes"| RememberWrite["Keep or Remember Entry"]
    Kind -->|"Forget"| ForgetPreview["Fetch Forget Preview"]
    ForgetPreview --> CandidateStatus{"Candidates Ready?"}
    CandidateStatus -->|"No"| Explain["Show Stale or Unavailable Reason"]
    CandidateStatus -->|"Yes"| ForgetWrite["Execute Forget Action"]
    RememberWrite --> Updated["Update Chat Memory Context"]
    ForgetWrite --> Updated
    Refresh --> RememberPreview
```

## Implementation Guidance

- Use `fetchChatMemoryContext` for the complete dialog context rather than reconstructing the GraphQL selection in a component.
- Use `memoryChatQueryKeys.context(dialogId)` for dialog-scoped cache entries so reads and invalidations share the same namespace.
- Treat `savedCopy` as nullable and render a keep action only when a session entry has not already been saved.
- Preserve `expectedRevisionId` when keeping a session entry. It protects the operation against saving a revision different from the one the user approved.
- Do not interpret a `STALE` forget candidate as ready merely because it has an entry ID.
- Include the current `RememberApprovalDraft` in preview cache keys and refetch after a stale-preview error.
- Handle `MemoryWriteError` separately from a missing returned context or entry so the UI can distinguish server validation from an inconsistent response.
- Use `resolveManageMemoryHref` instead of assembling customer or Mingo memory URLs in chat components.

## Source Reference

- [Mingo Memory Chat Api Types source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-chat-api.ts)
