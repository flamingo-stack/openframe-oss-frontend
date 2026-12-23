'use client';

import type { UseChatLiveTail } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useRef } from 'react';
import { featureFlags, waitForFeatureFlags } from '@/lib/feature-flags';
import { rawIdOfType } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { fetchMessageAppliedRules } from '../api/memory-attribution-api';

const APPLIED_RULES = 'APPLIED_RULES';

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
        if (!validMessageId || !read || read.dialogId !== dialogId) return;
        if (useFeatureFlagsStore.getState().isLoaded && !featureFlags.mingoMemory.enabled()) return;

        const { signal } = read.controller;
        const rowId = rawIdOfType('Message', messageId);
        // Bind now, before another chunk updates the turn's last sequence.
        onEvent({ type: APPLIED_RULES, messageId: rowId, streamSeq }, topic);
        void waitForFeatureFlags()
          .then(() => {
            if (signal.aborted || !featureFlags.mingoMemory.enabled()) return null;
            return fetchMessageAppliedRules(messageId, signal);
          })
          .then(
            message => {
              if (signal.aborted || message?.lastChunkStreamSeq == null) return;
              if (!featureFlags.mingoMemory.enabled()) return;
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
            },
            () => {},
          );
      },
    });
  };
}
