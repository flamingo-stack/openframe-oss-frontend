import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentGroupDetailsView } from './incident-group-details-view';
import type { IncidentLead } from './use-incident-lead';

const GROUP_ID = btoa('InsightGroup:g-1');
const RAW_GROUP_ID = 'g-1';
const LEAD_ID = btoa('Insight:i-1');

const spies = vi.hoisted(() => ({
  assignedTickets: vi.fn((_: { incidentId: string | null; insightGroupId: string | null }) => null),
  useIncidentLead: vi.fn<(insightGroupId: string) => IncidentLead | null>(),
}));

vi.mock('react-relay', () => ({ graphql: () => null }));
vi.mock('../components/incident-assigned-tickets', () => ({ IncidentAssignedTickets: spies.assignedTickets }));
vi.mock('./use-incident-lead', () => ({ useIncidentLead: spies.useIncidentLead }));
vi.mock('./use-incident-group', () => ({ useIncidentGroup: () => ({ id: GROUP_ID, insightGroupId: RAW_GROUP_ID }) }));
vi.mock('./use-incident-group-actions', () => ({
  useIncidentGroupActions: () => ({ snoozeTarget: null, isResolving: false, isSnoozing: false }),
}));
vi.mock('../components/incident-mingo-summary', () => ({ IncidentMingoSummary: () => null }));
vi.mock('../components/snooze-incident-modal', () => ({ SnoozeIncidentModal: () => null }));
vi.mock('./incident-group-details-panel', () => ({ IncidentGroupDetailsPanel: () => null }));
vi.mock('./incident-group-header', () => ({ IncidentGroupHeader: () => null, IncidentGroupTitleBlock: () => null }));
vi.mock('./incident-group-state-line', () => ({ IncidentGroupStateLine: () => null }));
vi.mock('./incident-group-tabs', () => ({ IncidentGroupTabs: () => null }));
vi.mock('./resolve-incident-group-dialog', () => ({ ResolveIncidentGroupDialog: () => null }));

async function openIncident() {
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<IncidentGroupDetailsView groupId={GROUP_ID} />));
  act(() => root.unmount());
}

describe('IncidentGroupDetailsView: Assigned Ticket', () => {
  beforeEach(() => {
    spies.assignedTickets.mockClear();
    spies.useIncidentLead.mockReset();
  });

  it('reads the tickets of the finding that opened the incident and of the incident itself', async () => {
    spies.useIncidentLead.mockReturnValue({
      member: { id: LEAD_ID },
      description: null,
      interval: null,
    } as IncidentLead);
    await openIncident();
    expect(spies.useIncidentLead).toHaveBeenCalledWith(RAW_GROUP_ID);
    expect(spies.assignedTickets.mock.lastCall?.[0]).toEqual({ incidentId: LEAD_ID, insightGroupId: RAW_GROUP_ID });
  });

  it('still reads the incident’s own tickets when its findings are all gone', async () => {
    spies.useIncidentLead.mockReturnValue(null);
    await openIncident();
    expect(spies.assignedTickets.mock.lastCall?.[0]).toEqual({ incidentId: null, insightGroupId: RAW_GROUP_ID });
  });
});
