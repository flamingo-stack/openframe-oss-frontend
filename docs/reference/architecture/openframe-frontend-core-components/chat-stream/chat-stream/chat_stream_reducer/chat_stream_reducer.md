# Chat Stream Reducer

The Chat Stream Reducer is the framework-free state machine that converts `ChatStreamEntry` values into chat messages and stream metadata. It is the single accumulation path for live SSE or NATS entries, participant events, optimistic sends, and hydrated history.

## State

`ChatReducerState` contains messages, streaming phase, the active writing message ID, token usage, live model metadata, and known approval statuses. Snapshots are cached and retain their identity between mutations. Transport bookkeeping such as `lastAppliedSeq`, pending echoes, and replay markers is exposed through dedicated methods for eviction recovery rather than included in render state.

## Applying Entries

`apply` first gates numeric sequences. Entries at or below the last applied sequence are dropped, matching the module's at-least-once and in-order transport contract. Accepted chunks are dispatched in order to the shared protocol accumulator. Starts open or adopt an assistant row, deltas write content and coverage stamps, terminal chunks close turns, metadata emits `onMetadata`, participant chunks create or deduplicate rows, and usage updates token state.

The reducer does not buffer out-of-order sequences. A transport that can reorder events must change this boundary rather than relying on downstream rendering.

## Echoes and Replay

`pushOptimisticSend` creates a user row when text or attachments are present, adds an empty assistant placeholder, and arms a bounded echo record. A later message request consumes that record once instead of rendering a duplicate. `ownEchoIncludesAdmin` and `selfUserId` prevent a technician's message from consuming another user's echo. Echo records expire, are purged at safe turn boundaries, and are parked across store eviction.

History replay supports trailing-prompt matching, incomplete assistant-tail adoption, backlog windows, parked placeholders, and stream coverage stamps. These mechanisms distinguish a replay from a new repeated prompt and prevent refetches from removing an assistant response that is still streaming.

## Approvals and Direct Mode

Approval status merges monotonically: resolved states win over `pending`. `knownApprovalAnswer` is applied to approval requests reappearing during replay. `projectApprovalResolution` and `projectToolChunk` support dialog-store cross-side projections without changing the peer sequence cursor.

Once direct mode is enabled or a direct participant message is observed, only participant, dialog-closed, and ticket-event chunks are accepted. The first blocked assistant chunk closes the activity and returns the phase to idle, preventing AI output after technician takeover.

## Public Commands

Thread commands include `setMessages`, `prependMessages`, `pushOptimisticSend`, `retractOptimisticSend`, `clearThread`, and `resetForDialogSwitch`. Turn commands include `beginSseSend`, `continueMessage`, and `endSseTurn`. Host controls include phase, approval, direct-mode, token-usage, catch-up suppression, tail-replay, and backlog controls. `initializeWithState` restores messages and parked bookkeeping after eviction.

## Source

The implementation is supplied by the OpenFrame OSS Library: [chat-stream-reducer.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/chat-stream-reducer.ts).
