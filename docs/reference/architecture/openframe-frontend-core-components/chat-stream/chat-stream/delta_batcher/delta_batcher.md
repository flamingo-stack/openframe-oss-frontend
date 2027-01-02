# Delta Batcher

The Delta Batcher is a framework-free utility that queues single `text-delta` and `reasoning-delta` entries, coalesces safe adjacent updates, and applies them on a frame or timer boundary.

## Acceptance and Coalescing

`isDeltaEntry` accepts only an entry with exactly one supported delta chunk. `push` returns `false` for multi-chunk or non-delta events so the caller can flush pending work and apply the event synchronously. This prevents completion and control events from overtaking queued content.

Adjacent entries merge only when the chunk type and wire message ID match and the sequence safely advances. Sequence-less entries merge only with a sequence-less tail. Unsafe duplicates remain separate so the reducer's sequence gate can discard them.

## Routing and Scheduling

The optional routing key is opaque. A key change flushes the previous key before queuing the new entry, preventing deltas from reaching the wrong dialog or side. A flush is scheduled with `requestAnimationFrame` when available and always has a timer fallback, which keeps hidden tabs current. The default fallback is `50` milliseconds.

`flush` applies pending entries synchronously and invokes `onFlushed`. `dispose` flushes before releasing scheduled callbacks, ensuring teardown does not lose the tail of a stream. `pendingCount` reports post-coalescing queued entries.

## Source

The implementation is supplied by the OpenFrame OSS Library: [delta-batcher.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/stream/delta-batcher.ts).
