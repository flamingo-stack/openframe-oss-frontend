'use client';

import { BrainIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { formatCount } from '@/lib/format-number';
import {
  type ChatMemoryContext,
  fetchChatMemoryContext,
  memoryChatQueryKeys,
  type SessionMemoryEntry,
  setChatRuleExcluded,
} from '../api/memory-chat-api';
import { scopeSubject } from '../utils/memory-presentation';
import { KeepSessionMemoryDialog } from './keep-session-memory-dialog';

function latestContext(previous: unknown, next: unknown): unknown {
  const current = previous as ChatMemoryContext | undefined;
  const updated = next as ChatMemoryContext | null;
  if (current && updated && current.version > updated.version) return current;
  return replaceEqualDeep(previous, next);
}

export function ChatMemoryStrip({ dialogId }: { dialogId: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [keeping, setKeeping] = useState<SessionMemoryEntry | null>(null);
  const queryKey = memoryChatQueryKeys.context(dialogId);
  const contextQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchChatMemoryContext(dialogId, signal),
    structuralSharing: latestContext,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const context = contextQuery.isError ? null : contextQuery.data;
  const exclusion = useMutation({
    mutationFn: ({ entryId, excluded }: { entryId: string; excluded: boolean }) =>
      setChatRuleExcluded({ dialogId, entryId, excluded }),
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: updated => {
      if (updated) {
        queryClient.setQueryData(queryKey, updated);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onError: (error: Error) =>
      toast({ title: "Couldn't update chat memory", description: error.message, variant: 'destructive' }),
  });

  if (!context) return null;
  const { activeRules, excludedRules, sessionEntries, totalEstimatedTokens, maxTokens } = context;
  const hasMemory = activeRules.length + excludedRules.length + sessionEntries.length > 0;
  if (!hasMemory) return null;

  return (
    <section aria-label="Memory in this chat" className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Button
        type="button"
        variant="link"
        noPaddingX
        size="compact"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(value => !value)}
        className="w-fit"
      >
        <BrainIcon className="h-4 w-4 shrink-0" />
        Memory in this chat · {activeRules.length} active · {excludedRules.length} excluded · {sessionEntries.length}{' '}
        session
      </Button>
      <div id={id} hidden={!expanded}>
        {expanded && (
          <div className="flex max-h-52 flex-col gap-[var(--spacing-system-xs)] overflow-y-auto">
            <p className="text-ods-text-secondary text-h6">
              About {formatCount(totalEstimatedTokens)} of {formatCount(maxTokens)} rule tokens
            </p>
            {activeRules.length > 0 && (
              <ul aria-label="Active rules" className="flex flex-col gap-[var(--spacing-system-xs)]">
                {activeRules.map(rule => (
                  <li key={rule.entry.id} className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
                    <div className="min-w-0 break-words text-h6">
                      <p>{rule.entry.text}</p>
                      <p className="text-ods-text-secondary">{scopeSubject(rule.entry.scope)}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      disabled={exclusion.isPending}
                      onClick={() => exclusion.mutate({ entryId: rule.entry.id, excluded: true })}
                    >
                      Exclude
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {excludedRules.length > 0 && (
              <ul aria-label="Excluded rules" className="flex flex-col gap-[var(--spacing-system-xs)]">
                {excludedRules.map(rule => (
                  <li key={rule.entry.id} className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
                    <div className="min-w-0 break-words text-h6">
                      <p>{rule.entry.text}</p>
                      <p className="text-ods-text-secondary">Excluded · {scopeSubject(rule.entry.scope)}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      disabled={exclusion.isPending}
                      onClick={() => exclusion.mutate({ entryId: rule.entry.id, excluded: false })}
                    >
                      Include
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {sessionEntries.length > 0 && (
              <ul aria-label="This chat only" className="flex flex-col gap-[var(--spacing-system-xs)]">
                {sessionEntries.map(entry => (
                  <li key={entry.id} className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
                    <div className="min-w-0 break-words text-h6">
                      <p>{entry.text}</p>
                      <p className="text-ods-text-secondary">
                        This chat only · {entry.kind === 'NOTE' ? 'Note' : 'Rule'}
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="compact" onClick={() => setKeeping(entry)}>
                      Keep
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {keeping && <KeepSessionMemoryDialog dialogId={dialogId} entry={keeping} onClose={() => setKeeping(null)} />}
    </section>
  );
}
