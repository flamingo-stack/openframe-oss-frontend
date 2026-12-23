'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createMemoryRule,
  deleteMemoryEntry,
  forgetMemoryEntry,
  type MemoryContentInput,
  type MemoryEntry,
  type MemoryVersion,
  memoryQueryKeys,
  promoteMemoryNote,
  restoreMemoryEntry,
  updateMemoryEntry,
} from '../api/memory-api';
import { MemoryWriteError } from '../api/memory-write-error';

/** What the toast says when the entry changed under the person: the list is read again, so they see what changed. */
const CONFLICT_MESSAGE =
  'Someone changed this fact a moment ago. The list now shows the latest version: check it and try again.';

function versionOf(entry: MemoryEntry, dialogId?: string): MemoryVersion & { dialogId?: string } {
  const version = { entryId: entry.id, expectedRevisionId: entry.currentRevision.id };
  return dialogId && entry.scope.kind === 'SESSION' ? { ...version, dialogId } : version;
}

/**
 * Every write of Mingo Memory, with the toast each one owes and the lists read again afterwards. A write that lost a
 * race (`MEMORY_REVISION_CONFLICT`) reads the lists again too, so the next attempt starts from what is stored.
 */
export function useMemoryMutations(dialogId?: string) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const refresh = () => queryClient.invalidateQueries({ queryKey: memoryQueryKeys.all });

  const onError = (title: string) => (error: unknown) => {
    const conflict = error instanceof MemoryWriteError && error.isConflict;
    if (conflict) void refresh();
    toast({
      title,
      description: conflict ? CONFLICT_MESSAGE : error instanceof Error ? error.message : 'Please try again.',
      variant: 'destructive',
    });
  };

  const create = useMutation({
    mutationFn: ({ content, requestId }: { content: MemoryContentInput; requestId: string }) =>
      createMemoryRule(content, requestId),
    onSuccess: () => {
      void refresh();
      toast({ title: 'Rule added', description: 'Mingo uses it from the next message.', variant: 'success' });
    },
    onError: onError("Couldn't add the rule"),
  });

  const update = useMutation({
    mutationFn: ({ entry, content }: { entry: MemoryEntry; content: MemoryContentInput }) =>
      updateMemoryEntry(versionOf(entry, dialogId), content),
    onSuccess: (_, { entry }) => {
      void refresh();
      toast({
        title: 'Saved',
        description:
          entry.scope.kind === 'SESSION'
            ? 'Mingo uses the new wording in this chat from the next message.'
            : 'Everyone who recalls it gets the new wording from the next message.',
        variant: 'success',
      });
    },
    onError: onError("Couldn't save the change"),
  });

  const promote = useMutation({
    mutationFn: ({ entry, content }: { entry: MemoryEntry; content: MemoryContentInput }) =>
      promoteMemoryNote(versionOf(entry), content),
    onSuccess: () => {
      void refresh();
      toast({ title: 'Made a rule', description: 'Mingo loads it into every chat it belongs to.', variant: 'success' });
    },
    onError: onError("Couldn't make it a rule"),
  });

  const forget = useMutation({
    mutationFn: (entry: MemoryEntry) => forgetMemoryEntry(versionOf(entry, dialogId)),
    onSuccess: () => {
      void refresh();
      toast({
        title: 'Forgotten',
        description: 'Mingo stops recalling it and will not learn it again from older chats.',
        variant: 'success',
      });
    },
    onError: onError("Couldn't forget it"),
  });

  const restore = useMutation({
    mutationFn: (entry: MemoryEntry) => restoreMemoryEntry(versionOf(entry)),
    onSuccess: () => {
      void refresh();
      toast({ title: 'Restored', description: 'Mingo recalls it again from the next message.', variant: 'success' });
    },
    onError: onError("Couldn't restore it"),
  });

  const remove = useMutation({
    mutationFn: (entry: MemoryEntry) => deleteMemoryEntry(versionOf(entry)),
    onSuccess: () => {
      void refresh();
      toast({
        title: 'Deleted',
        description: 'The fact and its source quotes are removed for good.',
        variant: 'success',
      });
    },
    onError: onError("Couldn't delete it"),
  });

  return { create, update, promote, forget, restore, remove };
}
