/**
 * The assign picker in a board card's slot is the card's only assignee avatar, so it draws the assignee's own
 * picture from the URL the board resolved, not just their initials. Without Manage on Tickets (RBAC) it is drawn
 * disabled, with the reason in its tooltip.
 */

import type { BoardTicket } from '@flamingo-stack/openframe-frontend-core/components/features';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardAssigneePicker } from './board-assignee-picker';

vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: () => ({ isPending: false, mutate: vi.fn() }) }));
vi.mock('../hooks/use-assignee-options', () => ({
  useAssigneeOptionsWith: () => ({ options: [], isLoading: false, onSearchChange: vi.fn() }),
}));

const AVATAR_URL = 'https://tenant.test/api/images/user/u1?v=h1';

const TICKET: BoardTicket = {
  id: 't-1',
  title: 'Printer down',
  ticketNumber: '1',
  status: 's-tech',
  assignees: [{ id: 'u1', name: 'Ann Lee', initials: 'AL', avatarUrl: AVATAR_URL }],
};

const MET = { met: true, reason: 'Needs Manage on Tickets' };
const PEOPLE = { gate: 'allowed' as const, requires: MET };
const UNMET = { met: false, reason: 'Needs Manage on Tickets' };

const imageByAltText = (alt: string) => [...document.images].find(image => image.alt === alt);

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('BoardAssigneePicker', () => {
  it("draws the assignee's picture from their avatar URL", () => {
    act(() => root.render(<BoardAssigneePicker ticket={TICKET} requires={MET} people={PEOPLE} />));

    expect(imageByAltText('Ann Lee')?.getAttribute('src')).toBe(AVATAR_URL);
    expect(container.querySelector('button')?.matches(':disabled')).toBe(false);
  });

  it('is drawn disabled with the reason without Manage on Tickets', () => {
    act(() =>
      root.render(<BoardAssigneePicker ticket={{ ...TICKET, assignees: [] }} requires={UNMET} people={PEOPLE} />),
    );

    const trigger = container.querySelector('button[aria-label="Assign user"]');
    expect(trigger?.matches(':disabled')).toBe(true);
    expect(trigger?.closest('span[tabindex="0"]')).not.toBeNull();
  });
});
