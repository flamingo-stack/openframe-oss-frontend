'use client';

import type { UseChatLiveTail } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useRef } from 'react';
import { featureFlags, waitForFeatureFlags } from '@/lib/feature-flags';
import { fetchMessageAppliedRules } from '../api/memory-chat-api';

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
        const marker = event as { type?: unknown; messageId?: unknown } | null;
        if (marker?.type !== APPLIED_RULES) {
          onEvent(event, topic);
          return;
        }

        const { messageId } = marker;
        const read = reads.current;
        const validMessageId = typeof messageId === 'string' && messageId.length > 0;
        if (!validMessageId || !read || read.dialogId !== dialogId) return;

        const { signal } = read.controller;
        void waitForFeatureFlags()
          .then(() => {
            if (signal.aborted || !featureFlags.mingoMemory.enabled()) return null;
            return fetchMessageAppliedRules(messageId, signal);
          })
          .then(
            message => {
              if (signal.aborted || message?.lastChunkStreamSeq == null) return;
              if (!featureFlags.mingoMemory.enabled()) return;
              // The read can finish after later stream events. The content sequence still targets the original answer.
              onEvent(
                {
                  type: APPLIED_RULES,
                  messageId,
                  lastChunkStreamSeq: message.lastChunkStreamSeq,
                  appliedMingoRules: message.appliedMingoRules,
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
