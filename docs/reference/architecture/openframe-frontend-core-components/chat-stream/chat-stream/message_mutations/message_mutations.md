# Message Mutations

Message Mutations provides framework-free helpers used by the Chat Stream Reducer for IDs, bounded replay checks, approval interpretation, and normalized resolution chunks.

## Helpers

- `nextId` creates role-prefixed client IDs using a timestamp and random suffix.
- `hasRecentMessage` scans only a caller-selected trailing window, avoiding unbounded replay searches.
- `isAnsweredStatus` treats every defined non-`pending` approval status as answered.
- `knownApprovalAnswer` prefers an answered batch status over an individual approval status.
- `resolutionChunks` converts an externally learned status into protocol-shaped escalation, approval-response, and denied-output chunks.

The standard content and system windows are four and ten rows respectively. These are fallback policies for sequence-less transports; sequence-aware deduplication remains the reducer's responsibility.

## Resolution Semantics

A pending resolution emits only an escalation offer. An approved resolution emits an offer and an approved tool response, preserving resolver metadata and an optional approved rule scope. A rejected or cancelled resolution emits an offer, a denied response, and `tool-output-denied`; cancelled responses additionally use the canonical cancellation reason.

The helpers are pure with respect to chat state and do not render, schedule, or access the network. Their discriminated-union output is consumed by the shared chat protocol accumulator.

## Source

The implementation is supplied by the OpenFrame OSS Library: [message-mutations.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/message-mutations.ts).
