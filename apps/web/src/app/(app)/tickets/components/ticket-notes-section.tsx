'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { NotesSection } from '@/app/components/shared';
import { getFullImageUrl } from '@/lib/image-url';
import { useAuthStore } from '@/stores';
import { useAddTicketNote, useDeleteTicketNote, useUpdateTicketNote } from '../hooks/use-ticket-notes';
import type { Dialog } from '../types/dialog.types';

interface TicketNotesSectionProps {
  ticketId: string;
  notes: NonNullable<Dialog['notes']>;
  /** Manage on Tickets (RBAC): unmet, the notes stay readable, and adding, editing and deleting one are disabled. */
  requires: ActionRequirement;
}

/** The ticket's notes, for the technicians on it; only its author edits or deletes one. */
export function TicketNotesSection({ ticketId, notes, requires }: TicketNotesSectionProps) {
  const currentUserId = useAuthStore(state => state.user?.id);
  const addNote = useAddTicketNote(ticketId);
  const updateNote = useUpdateTicketNote(ticketId);
  const deleteNote = useDeleteTicketNote(ticketId);

  return (
    <NotesSection
      notes={notes.map(note => ({
        id: note.id,
        text: note.content,
        authorName: note.authorName || 'Unknown',
        authorAvatar: getFullImageUrl(note.authorImageUrl, note.authorImageHash),
        createdAt: note.createdAt,
        isOwn: currentUserId === note.authorId,
      }))}
      isAddingNote={addNote.isPending}
      onAddNote={text => addNote.mutate({ content: text })}
      onEditNote={(id, text) => updateNote.mutate({ id, content: text })}
      onDeleteNote={id => deleteNote.mutate(id)}
      requires={requires}
    />
  );
}
