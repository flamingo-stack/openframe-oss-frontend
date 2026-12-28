import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { useInsightGroupTickets as groupTicketsRead } from '@/components/assignments/use-insight-group-tickets';
import {
  FINDING_TICKET,
  groupAnswered,
  groupFailed,
  groupLoading,
  ref,
  RULE_TICKET,
} from '@/components/assignments/use-insight-group-tickets.fixtures';
import type { Dialog } from '../../tickets/types/dialog.types';
import { IncidentAssignedTickets } from './incident-assigned-tickets';

const useAssignedItems = vi.hoisted(() => vi.fn());
const useInsightGroupTickets = vi.hoisted(() => vi.fn());

vi.mock('react-relay', () => ({ graphql: () => null, useFragment: (_: unknown, data: unknown) => data }));
vi.mock('@/components/assignments/use-assigned-items', async importOriginal => ({
  ...(await importOriginal<object>()),
  useAssignedItems,
}));
vi.mock('@/components/assignments/use-insight-group-tickets', async importOriginal => ({
  ...(await importOriginal<object>()),
  useInsightGroupTickets,
}));
// The rows the section hands the view, by title: the table itself is drawn in its own tests.
vi.mock('@/components/assignments/tables/tickets-assigned-table', () => ({
  TicketsAssignedTable: ({ tickets }: { tickets: Dialog[] }) => (
    <ul>
      {tickets.map(ticket => (
        <li key={ticket.id}>{ticket.title}</li>
      ))}
    </ul>
  ),
}));

const draw = (insightGroupId: string | null = null) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <IncidentAssignedTickets incidentId="i1" insightGroupId={insightGroupId} />
    </QueryClientProvider>,
  );

const read = (over: Record<string, unknown>) => ({
  value: {},
  isLoading: false,
  loadingTypes: {},
  isReady: true,
  isOffline: false,
  failedTypes: {},
  loadFailed: false,
  retry: () => undefined,
  ...over,
});

const findingRead = (...tickets: Dialog[]) =>
  read(tickets.length ? { value: { TICKET: tickets.map(t => ref(t.id, t.title)) }, tickets } : {});

const count = (html: string, text: string) => html.split(text).length - 1;

describe('IncidentAssignedTickets', () => {
  beforeEach(async () => {
    // The real read unless a case says otherwise: given no group it is disabled, as on a groupless incident.
    const actual = await vi.importActual<{ useInsightGroupTickets: typeof groupTicketsRead }>(
      '@/components/assignments/use-insight-group-tickets',
    );
    useAssignedItems.mockReset();
    useInsightGroupTickets.mockReset();
    useInsightGroupTickets.mockImplementation(actual.useInsightGroupTickets);
  });

  describe('an incident outside a group', () => {
    it('draws nothing while the read is on its way', () => {
      useAssignedItems.mockReturnValue(read({ isLoading: true }));
      expect(draw()).toBe('');
    });

    it('draws nothing for an incident with no tickets', () => {
      useAssignedItems.mockReturnValue(read({}));
      expect(draw()).toBe('');
    });

    it('draws nothing when only a kind the incident does not show failed', () => {
      useAssignedItems.mockReturnValue(read({ failedTypes: { ORGANIZATION: true }, loadFailed: true }));
      expect(draw()).toBe('');
    });

    it('draws the section with the reason when the read failed', () => {
      useAssignedItems.mockReturnValue(read({ failedTypes: { TICKET: true }, loadFailed: true }));
      const html = draw();
      expect(html).toContain('Assigned Ticket');
      expect(html).toContain('load assigned items');
    });
  });

  describe('an incident in a group', () => {
    it('reads the group by the id it was given', () => {
      useAssignedItems.mockReturnValue(findingRead());
      useInsightGroupTickets.mockReturnValue(groupAnswered());
      draw('group-1');
      expect(useInsightGroupTickets).toHaveBeenCalledWith('group-1');
    });

    it('draws a ticket linked to the group alone', () => {
      useAssignedItems.mockReturnValue(findingRead());
      useInsightGroupTickets.mockReturnValue(groupAnswered(RULE_TICKET));
      const html = draw('group-1');
      expect(html).toContain('Assigned Ticket');
      expect(html).toContain(RULE_TICKET.title);
    });

    it('draws a ticket linked to both the finding and the group once, beside the others', () => {
      useAssignedItems.mockReturnValue(findingRead(FINDING_TICKET));
      useInsightGroupTickets.mockReturnValue(groupAnswered(FINDING_TICKET, RULE_TICKET));
      const html = draw('group-1');
      expect(count(html, FINDING_TICKET.title)).toBe(1);
      expect(count(html, RULE_TICKET.title)).toBe(1);
    });

    it('draws nothing while the group read is on its way, even with the finding’s rows in', () => {
      useAssignedItems.mockReturnValue(findingRead(FINDING_TICKET));
      useInsightGroupTickets.mockReturnValue(groupLoading());
      expect(draw('group-1')).toBe('');
    });

    it('draws the reason when the group read failed and the finding has no tickets', () => {
      useAssignedItems.mockReturnValue(findingRead());
      useInsightGroupTickets.mockReturnValue(groupFailed());
      const html = draw('group-1');
      expect(html).toContain('Assigned Ticket');
      expect(html).toContain('load assigned items');
    });

    it('draws the finding’s rows and the reason when the group read failed', () => {
      useAssignedItems.mockReturnValue(findingRead(FINDING_TICKET));
      useInsightGroupTickets.mockReturnValue(groupFailed());
      const html = draw('group-1');
      expect(html).toContain(FINDING_TICKET.title);
      expect(html).toContain('load assigned items');
      expect(html).toContain('Retry');
    });
  });
});
