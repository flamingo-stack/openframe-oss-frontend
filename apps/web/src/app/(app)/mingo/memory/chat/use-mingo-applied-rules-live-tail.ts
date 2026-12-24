'use client';

import type { UseChatLiveTail } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useRef } from 'react';
import { isAccessRefusal } from '@/lib/access';
import { featureFlags, waitForFeatureFlags } from '@/lib/feature-flags';
import { rawIdOfType } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { fetchMessageMemoryAttribution, type MessageMemoryAttribution } from '../api/memory-attribution-api';

const APPLIED_RULES = 'APPLIED_RULES';

function emptyAttribution(markerSequence: unknown): MessageMemoryAttribution | undefined {
  if (typeof markerSequence !== 'number') return undefined;
  return { lastChunkStreamSeq: markerSequence, appliedMingoRules: [], appliedMingoSessionNotes: [] };
}

/** Resolves each live marker through GraphQL and joins the result to the exact answer, including during replay. */
export function withMingoAppliedRules(useLiveTail: UseChatLiveTail): UseChatLiveTail {
  return function useMingoAppliedRulesLiveTail(options) {
    const reads = useRef<{ dialogId: string; controller: AbortController } | null>(null);
    const { dialogId, enabled, onEvent, onCatchUpStart } = options;
    useEffect(() => {
      reads.current = enabled && dialogId ? { dialogId, controller: new AbortController() } : null;
      return () => {
        reads.current?.controller.abort();
        reads.current = null;
      };
    }, [dialogId, enabled]);

    useLiveTail({
      ...options,
      onCatchUpStart: () => {
        if (reads.current && reads.current.dialogId === dialogId) {
          reads.current.controller.abort();
          reads.current = { dialogId, controller: new AbortController() };
        }
        onCatchUpStart?.();
      },
      onEvent: (event, topic) => {
        const marker = event as { type?: unknown; messageId?: unknown; streamSeq?: unknown } | null;
        if (marker?.type !== APPLIED_RULES) {
          onEvent(event, topic);
          return;
        }

        const { messageId, streamSeq } = marker;
        const read = reads.current;
        const validMessageId = typeof messageId === 'string' && messageId.length > 0;
        if (!validMessageId) return;
        const readsCurrentDialog = read !== null && read.dialogId === dialogId;
        if (!readsCurrentDialog) return;
        const memoryDisabled = useFeatureFlagsStore.getState().isLoaded && !featureFlags.mingoMemory.enabled();
        if (memoryDisabled) return;

        const { signal } = read.controller;
        const rowId = rawIdOfType('Message', messageId);
        // Bind now, before another chunk updates the turn's last sequence.
        onEvent({ type: APPLIED_RULES, messageId: rowId, streamSeq }, topic);
        const canApplyAttribution = () => !signal.aborted && featureFlags.mingoMemory.enabled();
        const publishAttribution = (message?: MessageMemoryAttribution) => {
          if (!canApplyAttribution()) return;
          if (message?.lastChunkStreamSeq == null) return;
          onEvent(
            {
              type: APPLIED_RULES,
              messageId: rowId,
              lastChunkStreamSeq: message.lastChunkStreamSeq,
              appliedMingoRules: message.appliedMingoRules,
              appliedMingoSessionNotes: message.appliedMingoSessionNotes,
            },
            topic,
          );
        };
        void waitForFeatureFlags()
          .then(() => {
            if (!canApplyAttribution()) return undefined;
            return fetchMessageMemoryAttribution(messageId, signal);
          })
          .then(
            message => publishAttribution(message === null ? emptyAttribution(streamSeq) : message),
            error => {
              if (isAccessRefusal(error)) publishAttribution(emptyAttribution(streamSeq));
            },
          );
      },
    });
  };
}
