/**
 * The notes of a ticket or an incident (RBAC, CU-17tkuw6b73x): without the host area's Manage the notes stay readable
 * and "Add Note" is drawn disabled with the reason; with it, the section is as before.
 */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from './live-table.fixtures';
import { type NoteItem, NotesSection } from './notes-section';

afterEach(unmountAll);

const NOTE: NoteItem = {
  id: 'n1',
  text: 'Rebooted twice',
  authorName: 'Pat',
  createdAt: '2026-12-20T10:00:00Z',
  isOwn: true,
};

function addNote(container: HTMLElement) {
  return Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Add Note');
}

function renderNotes(requires?: { met: boolean; reason: string }) {
  return mount(
    <NotesSection notes={[NOTE]} onAddNote={vi.fn()} onEditNote={vi.fn()} onDeleteNote={vi.fn()} requires={requires} />,
  );
}

describe('NotesSection', () => {
  it('keeps the notes readable and draws Add Note disabled when the role lacks Manage', () => {
    const { container } = renderNotes({ met: false, reason: 'Needs Manage on Tickets' });
    expect(container.textContent).toContain('Rebooted twice');
    expect(addNote(container)?.disabled).toBe(true);
    expect(container.querySelector('span[tabindex="0"] > button')?.textContent).toBe('Add Note');
  });

  it('opens the editor from Add Note when the requirement is met', () => {
    const { container } = renderNotes({ met: true, reason: 'Needs Manage on Tickets' });
    const button = addNote(container);
    expect(button?.disabled).toBe(false);
    act(() => button?.click());
    expect(container.querySelector('textarea')).not.toBeNull();
  });
});
