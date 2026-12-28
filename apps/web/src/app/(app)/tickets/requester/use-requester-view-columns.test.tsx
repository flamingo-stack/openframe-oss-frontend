/** How We Know on the tickets a person raised (Figma "IAM 20261225", 3.3): a bar until it is read, then the answer. */
import type { ColumnDef } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dialog } from '../types/dialog.types';
import { useRequesterViewColumns } from './use-requester-view-columns';

const read = vi.hoisted(() => ({ requesters: new Map<string, object>(), isLoading: false }));
vi.mock('./use-ticket-requester', () => ({ useTicketRowRequesters: () => read }));

const TICKET = { id: 't-1', title: 'Printer', createdAt: '2026-12-01T10:00:00Z' } as Dialog;

function HowWeKnow({ ticket }: { ticket: Dialog }) {
  const column = useRequesterViewColumns([ticket]).find(({ id }) => id === 'howWeKnow') as ColumnDef<Dialog>;
  return (column.cell as (context: object) => ReactNode)({ row: { original: ticket } });
}

function textFor(ticket: Dialog): string {
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<HowWeKnow ticket={ticket} />));
  const text = container.textContent ?? '';
  act(() => root.unmount());
  return text;
}

beforeEach(() => {
  read.requesters = new Map();
  read.isLoading = false;
});

describe('How We Know', () => {
  it('says how, or that nothing is known', () => {
    expect(textFor(TICKET)).toBe('—');
    read.requesters = new Map([['t-1', { ticketId: 't-1', requesterSource: 'EMAIL_SENDER' }]]);
    expect(textFor(TICKET)).toBe('Email sender');
  });

  it('is a bar while the ticket or its requester is read, never "—"', () => {
    // A placeholder row: no ticket is read yet, so nobody asks for its requester.
    expect(textFor({ id: 'loading-1' } as Dialog)).not.toContain('—');
    read.isLoading = true;
    expect(textFor(TICKET)).not.toContain('—');
  });
});
