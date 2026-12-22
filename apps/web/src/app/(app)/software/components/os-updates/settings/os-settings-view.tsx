'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useReducer } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { SOFTWARE_SECTIONS } from '../../shared/software-sections';
import { AutoUpdateCoverage } from '../shared/auto-update-coverage';
import { AutoUpdateModals } from '../shared/auto-update-coverage/auto-update-modals';
import { useAutoUpdateModals } from '../shared/auto-update-coverage/use-auto-update-modals';
import { OS_SETTINGS_TITLE } from '../shared/os-column-parents';
import { AutoUpdateAllSetting } from './auto-update-all-setting';
import { IncidentDefaultsSetting } from './incident-defaults-setting';
import { OsPoliciesTable } from './os-policies-table';

const ALL_CUSTOMERS: readonly string[] = [];

/**
 * `/software/os/settings` (designs P1, P1e, U1f): "Auto-update all devices" and how many devices it covers, the
 * policies, then the Incident Defaults new policies start with. The subtitle stops before the design's "…and what
 * happens when one goes wrong": the frozen `TitleBlock` cuts that sentence off in the middle in the split view.
 */
export function OsSettingsView({ loading }: { loading: boolean }) {
  const handleBack = useSafeBack(routes.software.os);
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  const modals = useAutoUpdateModals(bump);
  // RBAC: a new policy needs Manage on Software.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');

  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <TitleBlock
        title={OS_SETTINGS_TITLE}
        subtitle="How OpenFrame installs Windows updates on your devices."
        backButton={{ label: SOFTWARE_SECTIONS.os.label, onClick: handleBack }}
      />
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <AutoUpdateAllSetting onTurnOn={modals.openTurnOn} loading={loading} />
        <AutoUpdateCoverage
          surface="settings"
          organizationIds={ALL_CUSTOMERS}
          revision={revision}
          onOpenDevices={modals.openDevices}
          loading={loading}
        />
      </div>
      <section className="flex flex-col gap-[var(--spacing-system-m)]">
        <div className="flex items-center justify-between gap-[var(--spacing-system-m)]">
          <h2 className="text-ods-text-primary text-h2">Policies</h2>
          <RequirementTooltip requires={requires}>
            <Button
              variant="accent"
              href={routes.software.osPolicyNew}
              disabled={isUnmet(requires)}
              leftIcon={<PlusCircleIcon className="text-ods-text-on-accent" />}
            >
              Add Policy
            </Button>
          </RequirementTooltip>
        </div>
        <OsPoliciesTable revision={revision} loading={loading} />
      </section>
      <IncidentDefaultsSetting loading={loading} />
      <AutoUpdateModals state={modals} organizationIds={ALL_CUSTOMERS} />
    </div>
  );
}
