'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useReducer } from 'react';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { AutoUpdateBanner } from '../shared/auto-update-banner';
import { AddNewDevicesSetting } from './add-new-devices-setting';
import { OsPoliciesTable } from './os-policies-table';

/**
 * `/software/os/settings` (design P1): how OpenFrame installs Windows updates — the devices without auto-update, the
 * policies and the setting that puts new devices into them. No "Incident Defaults": the backend has nowhere to keep
 * them yet, each policy carries its own incident settings.
 */
export function OsSettingsView({ loading }: { loading: boolean }) {
  const handleBack = useSafeBack(routes.software.os);
  const [revision, bump] = useReducer((value: number) => value + 1, 0);

  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <TitleBlock
        title="Settings"
        subtitle="How OpenFrame installs Windows updates on your devices and what happens when one goes wrong."
        backButton={{ label: 'OS & Updates', onClick: handleBack }}
      />
      <AutoUpdateBanner
        surface="settings"
        organizationIds={[]}
        revision={revision}
        onChanged={bump}
        loading={loading}
      />
      <section className="flex flex-col gap-[var(--spacing-system-m)]">
        <div className="flex items-center justify-between gap-[var(--spacing-system-m)]">
          <h2 className="text-ods-text-primary text-h2">Policies</h2>
          <Button
            variant="accent"
            href={routes.software.osPolicyNew}
            leftIcon={<PlusCircleIcon className="text-ods-text-on-accent" />}
          >
            Add Policy
          </Button>
        </div>
        <AddNewDevicesSetting loading={loading} />
        <OsPoliciesTable revision={revision} loading={loading} />
      </section>
    </div>
  );
}
