'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { rawMemoryEntryId } from '../api/memory-api';
import { memoryChatQueryKeys, type SessionMemoryEntry, setChatSessionNoteExcluded } from '../api/memory-chat-api';
import { excludedSessionNoteIds } from './chat-memory-summary';
import { KeepSessionMemoryAction } from './keep-session-memory-action';
import { KeepSessionMemoryDialog } from './keep-session-memory-dialog';
import { useChatMemoryContext } from './use-chat-memory-context';

export function AppliedSessionNoteActions({ dialogId, entryId }: { dialogId: string; entryId: string }) {
  const [keeping, setKeeping] = useState<SessionMemoryEntry | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const manage = usePermissionRequirement('MINGO_MANAGE');
  const contextQuery = useChatMemoryContext(dialogId);
  const queryKey = memoryChatQueryKeys.context(dialogId);
  const noteId = rawMemoryEntryId(entryId);
  const exclusion = useMutation({
    mutationFn: (excluded: boolean) => setChatSessionNoteExcluded({ dialogId, entryId: noteId, excluded }),
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: (updated, excluded) => {
      queryClient.setQueryData(queryKey, updated);
      toast({ title: excluded ? 'Left out of this chat' : 'Back in this chat', variant: 'success' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onError: (error: Error) =>
      toast({ title: "Couldn't update chat memory", description: error.message, variant: 'destructive' }),
  });

  const context = contextQuery.isError ? null : contextQuery.data;
  const entry = context?.sessionEntries.find(item => item.kind === 'NOTE' && rawMemoryEntryId(item.id) === noteId);
  const excluded = context != null && excludedSessionNoteIds(context).has(noteId);

  return (
    <>
      {entry && (
        <div className="flex flex-wrap gap-[var(--spacing-system-xxs)]">
          <KeepSessionMemoryAction entry={entry} onKeep={() => setKeeping(entry)} requires={manage} />
          <RequirementTooltip requires={manage}>
            <Button
              type="button"
              variant="outline"
              size="compact"
              disabled={isUnmet(manage)}
              loading={exclusion.isPending}
              onClick={() => exclusion.mutate(!excluded)}
            >
              {excluded ? 'Use in this chat' : 'Leave out of this chat'}
            </Button>
          </RequirementTooltip>
        </div>
      )}
      {/* Outside the entry's check: a failed background read must not close the dialog and lose what was picked. */}
      {keeping && <KeepSessionMemoryDialog dialogId={dialogId} entry={keeping} onClose={() => setKeeping(null)} />}
    </>
  );
}
