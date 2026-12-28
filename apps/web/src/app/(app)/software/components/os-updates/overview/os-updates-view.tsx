'use client';

import {
  Refresh02HrIcon,
  Rocket01Icon,
  Settings02Icon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useReducer, useState } from 'react';
import { OrganizationFilter } from '@/app/(app)/tickets/components/organization-filter';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { RevealTogether } from '@/app/components/shared/reveal-together';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { SoftwareListFrame } from '../../shared/software-list-frame';
import { SOFTWARE_SECTIONS } from '../../shared/software-sections';
import { AutoUpdateCoverage } from '../shared/auto-update-coverage';
import { AutoUpdateModals } from '../shared/auto-update-coverage/auto-update-modals';
import { useAutoUpdateModals } from '../shared/auto-update-coverage/use-auto-update-modals';
import { type InstallMode, InstallUpdatesModal } from '../shared/install-updates-modal';
import { customersLabel, useOsCustomers } from '../shared/use-os-customers';
import { OS_UPDATES_FILTER_KEYS, OS_UPDATES_PAGE_SIZE, OS_UPDATES_SORTABLE_IDS } from './os-updates-columns';
import { OsUpdatesList } from './os-updates-list';
import { OsVersionsSection } from './os-versions-section';

/**
 * `/software/os` — OS & Updates (design 6489:155548): how many devices get Windows updates on their own, the updates
 * the fleet has (Retry All, Update All), and the Windows versions with their end of support. Everything on it follows
 * the customer filter in the header.
 */
export function OsUpdatesView({ loading = false }: { loading?: boolean }) {
  const { customers, setCustomers } = useOsCustomers();
  // Bumped after Turn On for All or a send, so the counts and versions are read again.
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  const [installMode, setInstallMode] = useState<InstallMode | null>(null);
  const modals = useAutoUpdateModals(bump);
  // RBAC: retrying and sending OS updates need Manage on Software.
  const manageRequires = usePermissionRequirement('SOFTWARE_MANAGE');

  return (
    <PageLayout
      title={SOFTWARE_SECTIONS.os.label}
      subtitle="Windows updates and versions on your devices."
      actions={[
        {
          label: 'Settings',
          variant: 'outline',
          href: routes.software.osSettings,
          icon: <Settings02Icon size={24} className="text-ods-text-secondary" />,
        },
      ]}
      // `menu-primary`, not `primary-buttons`: that variant draws no selector, and the customer filter is one.
      actionsVariant="menu-primary"
      selector={<OrganizationFilter value={customers} onChange={setCustomers} className="min-w-[240px]" />}
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
    >
      <RevealTogether>
        <AutoUpdateCoverage
          surface="updates"
          organizationIds={customers}
          revision={revision}
          onOpenDevices={modals.openDevices}
          loading={loading}
        />
        <SoftwareListFrame
          paging={{ pageSize: OS_UPDATES_PAGE_SIZE, list: 'osUpdates' }}
          placeholder="Search for Updates"
          sortableIds={OS_UPDATES_SORTABLE_IDS}
          filterKeys={OS_UPDATES_FILTER_KEYS}
          loading={loading}
          toolbar={{
            filterModal: true,
            actions: (
              <>
                <ResponsiveActionButton
                  label="Retry All"
                  disabled={loading}
                  onClick={() => setInstallMode('retry')}
                  icon={<Refresh02HrIcon className="text-ods-text-secondary" />}
                  requires={manageRequires}
                />
                <ResponsiveActionButton
                  label="Update All"
                  disabled={loading}
                  onClick={() => setInstallMode('install')}
                  icon={<Rocket01Icon className="text-ods-text-secondary" />}
                  requires={manageRequires}
                />
              </>
            ),
          }}
        >
          {list => <OsUpdatesList list={list} organizationIds={customers} />}
        </SoftwareListFrame>
        <OsVersionsSection organizationIds={customers} revision={revision} loading={loading} />
        <InstallUpdatesModal
          mode={installMode ?? 'install'}
          isOpen={installMode !== null}
          onClose={() => setInstallMode(null)}
          scope={{ organizationIds: customers }}
          customersLabel={customersLabel(customers)}
          onSent={bump}
        />
        <AutoUpdateModals state={modals} organizationIds={customers} />
      </RevealTogether>
    </PageLayout>
  );
}
