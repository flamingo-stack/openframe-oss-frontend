import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentGroupDetailsPanel } from './incident-group-details-panel';
import type { IncidentGroup } from './insight-group-fields';
import type { IncidentLead } from './use-incident-lead';

const GROUP_ID = 'SW5zaWdodEdyb3VwOmctMQ==';
const LEAD_FINDING_ID = 'SW5zaWdodDppLTE=';
const DETECTED_AT = '2026-12-22T11:00:00Z';
const TECHNIQUE = {
  id: 'T1021.001',
  name: 'Remote Desktop Protocol',
  url: 'https://attack.mitre.org/techniques/T1021/001/',
};
const GROUP: IncidentGroup = {
  id: GROUP_ID,
  insightGroupId: 'g-1',
  title: 'Successful Windows RDP logon',
  check: 'event-win-rdp-logon',
  type: 'SECURITY',
  severity: 'MEDIUM',
  status: 'NEW',
  snoozedUntil: null,
  acknowledgedUntil: null,
  resolvedBySystem: false,
  detectedAt: DETECTED_AT,
  lastDetectedAt: DETECTED_AT,
  deviceCount: 2,
  organizationId: 'o-1',
  organizationName: 'Test customer',
  assignee: null,
  acknowledgedAt: null,
  acknowledgedByName: null,
  autoResolvedAt: null,
};
const LEAD: IncidentLead = {
  member: {
    id: LEAD_FINDING_ID,
    insightId: 'i-1',
    status: 'NEW',
    state: 'OPEN',
    clearedAt: null,
    joinedAt: DETECTED_AT,
    machineId: 'm-1',
    hasDevice: true,
    deviceName: 'Test Windows',
    deviceType: null,
    threshold: null,
    appliesTo: null,
  },
  description: 'Windows recorded a successful RDP logon.',
  interval: 3600,
};

const spies = vi.hoisted(() => ({
  useIncidentLead: vi.fn<() => IncidentLead | null>(),
  useLazyLoadQuery: vi.fn(),
}));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
  useLazyLoadQuery: spies.useLazyLoadQuery,
}));
vi.mock('../hooks/use-incidents-gate', () => ({ useIncidentSource: () => false }));
vi.mock('./use-incident-group', () => ({ useIncidentGroup: () => GROUP }));
vi.mock('./use-incident-lead', () => ({ useIncidentLead: spies.useIncidentLead }));
vi.mock('./incident-group-assignee', () => ({ IncidentGroupAssignee: () => <span>Unassigned</span> }));
vi.mock('../components/incident-check-link-cell', () => ({
  IncidentCheckLinkCell: () => <span data-testid="check-cell">Check</span>,
}));

async function openDetails(verify: (container: HTMLDivElement) => void) {
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<IncidentGroupDetailsPanel groupId={GROUP_ID} onAssignmentChanged={vi.fn()} />));
    verify(container);
  } finally {
    await act(async () => root.unmount());
  }
}

describe('IncidentGroupDetailsPanel ATT&CK', () => {
  beforeEach(() => {
    spies.useIncidentLead.mockReset().mockReturnValue(LEAD);
    spies.useLazyLoadQuery.mockReset().mockReturnValue({ insight: { attackTechnique: TECHNIQUE } });
  });

  it('shows one saved technique below Check using the finding that opened the group', async () => {
    await openDetails(container => {
      expect(spies.useLazyLoadQuery).toHaveBeenCalledWith(
        expect.anything(),
        { id: LEAD_FINDING_ID },
        expect.anything(),
      );
      const links = container.querySelectorAll(`a[href="${TECHNIQUE.url}"]`);
      expect(links).toHaveLength(1);
      expect(links[0]?.textContent).toContain('T1021.001 · Remote Desktop Protocol');
      expect(links[0]?.textContent).toContain('MITRE ATT&CK');
      expect(container.querySelector('[data-testid="check-cell"]')?.parentElement?.contains(links[0])).toBe(true);
    });
  });

  it('keeps Check visible in a group with no sample finding', async () => {
    spies.useIncidentLead.mockReturnValue(null);

    await openDetails(container => {
      expect(spies.useLazyLoadQuery).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="check-cell"]')).not.toBeNull();
      expect(container.textContent).not.toContain('MITRE ATT&CK');
    });
  });

  it('keeps Check visible when the finding has no saved technique', async () => {
    spies.useLazyLoadQuery.mockReturnValue({ insight: { attackTechnique: null } });

    await openDetails(container => {
      expect(container.querySelector('[data-testid="check-cell"]')).not.toBeNull();
      expect(container.textContent).not.toContain('MITRE ATT&CK');
    });
  });

  it('keeps the group details visible against an older API schema', async () => {
    spies.useLazyLoadQuery.mockImplementation(() => {
      throw new Error('Cannot query field "attackTechnique" on type "Insight".');
    });

    await openDetails(container => {
      expect(container.textContent).toContain(GROUP.title);
      expect(container.querySelector('[data-testid="check-cell"]')).not.toBeNull();
      expect(container.textContent).not.toContain('MITRE ATT&CK');
      expect(container.textContent).not.toContain("Couldn't load this content.");
    });
  });
});
