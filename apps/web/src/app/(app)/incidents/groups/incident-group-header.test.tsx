import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useMingoContextStore } from '../../mingo/stores/mingo-context-store';
import { incidentGroup } from './incident-group.fixtures';

const reads = vi.hoisted(() => ({ group: vi.fn() }));
vi.mock('react-relay', () => ({ graphql: () => null }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => undefined }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionRequirement: () => ({ met: true }) }));
vi.mock('./use-incident-group', () => ({ useIncidentGroup: reads.group }));
vi.mock('./use-incident-lead', () => ({ useIncidentLead: () => null }));
vi.mock('../hooks/use-customer-email-menu', () => ({ useCustomerEmailMenu: () => ({ dialog: null }) }));
vi.mock('../hooks/use-insurance-report-menu', () => ({ useInsuranceReportMenu: () => ({ dialog: null }) }));

import { IncidentGroupHeader } from './incident-group-header';

beforeEach(stubLayoutApis);
afterEach(() => {
  unmountAll();
  reads.group.mockReset();
  useMingoContextStore.getState().clearRecentViews();
});

it('gives Mingo the raw group id and title only while the incident is open', () => {
  const group = incidentGroup();
  reads.group.mockReturnValue(group);
  const { unmount } = mount(
    <IncidentGroupHeader
      groupId={group.id}
      actions={{} as never}
      onResolve={vi.fn()}
      onReportDownloaded={vi.fn()}
      onCustomerEmailQueued={vi.fn()}
    />,
  );

  expect(useMingoContextStore.getState().openView).toMatchObject({
    type: 'INSIGHT',
    id: group.insightGroupId,
    label: group.title,
  });
  unmount();
  expect(useMingoContextStore.getState().openView).toBeNull();
});

describe('the incident header while the incident is read', () => {
  it('holds Create Ticket, Resolve and the "…", and reads nothing', () => {
    const noop = () => undefined;
    const { container } = mount(
      <LoadingWhen loading>
        <IncidentGroupHeader
          groupId="g"
          actions={{} as never}
          onResolve={noop}
          onReportDownloaded={noop}
          onCustomerEmailQueued={noop}
        />
      </LoadingWhen>,
    );

    expect(container.textContent).toContain('Incident Details');
    expect(container.textContent).toContain('Create Ticket');
    expect(container.textContent).toContain('Resolve');
    const unnamed = [...container.querySelectorAll('button')].filter(button => !button.textContent);
    expect(unnamed.length).toBeGreaterThan(0);
    expect(reads.group).not.toHaveBeenCalled();
  });
});
