import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const reads = vi.hoisted(() => ({ group: vi.fn() }));
vi.mock('react-relay', () => ({ graphql: () => null }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => undefined }));
vi.mock('./use-incident-group', () => ({ useIncidentGroup: reads.group }));
vi.mock('./use-incident-lead', () => ({ useIncidentLead: () => null }));
vi.mock('../hooks/use-customer-email-menu', () => ({ useCustomerEmailMenu: () => ({ dialog: null }) }));
vi.mock('../hooks/use-insurance-report-menu', () => ({ useInsuranceReportMenu: () => ({ dialog: null }) }));

import { IncidentGroupHeader } from './incident-group-header';

beforeEach(stubLayoutApis);
afterEach(unmountAll);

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
