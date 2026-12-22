'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateAllSettingQuery as SettingQueryType } from '@/__generated__/autoUpdateAllSettingQuery.graphql';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { SwitchCard } from '../shared/switch-card';
import { useAddNewDevicesSetting } from './use-add-new-devices-setting';

const autoUpdateAllSettingQuery = graphql`
  query autoUpdateAllSettingQuery {
    osUpdateSettings {
      addNewDevicesAutomatically
    }
  }
`;

const LABEL = 'Auto-update all devices';
const DESCRIPTION =
  'Every device gets the policy for its customer and type (workstation or server), or else the one for all customers of that type. New devices join by themselves.';

interface AutoUpdateAllSettingProps {
  /** Turning it on: Turn On for All, which puts the devices in and switches it on once confirmed. */
  onTurnOn: () => void;
  loading: boolean;
}

/**
 * "Auto-update all devices" (design P1): on = every device is in a policy and new ones join by themselves. Switching it
 * on asks first (Turn On for All); switching it off is saved at once and stops new devices joining.
 */
export function AutoUpdateAllSetting({ onTurnOn, loading }: AutoUpdateAllSettingProps) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the setting">
      <AutoUpdateAllReader onTurnOn={onTurnOn} />
    </LoadingSuspense>
  );
}

function AutoUpdateAllReader({ onTurnOn }: { onTurnOn: () => void }) {
  if (useLoadingScope())
    return <SwitchCard label={LABEL} description={DESCRIPTION} checked={false} onCheckedChange={() => {}} loading />;
  return <AutoUpdateAllSwitch onTurnOn={onTurnOn} />;
}

function AutoUpdateAllSwitch({ onTurnOn }: { onTurnOn: () => void }) {
  const data = useLazyLoadQuery<SettingQueryType>(autoUpdateAllSettingQuery, {}, { fetchPolicy: 'store-and-network' });
  const { save, saving } = useAddNewDevicesSetting();
  // RBAC: the OS update settings need Manage on Software.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');
  return (
    <SwitchCard
      label={LABEL}
      description={DESCRIPTION}
      checked={data.osUpdateSettings.addNewDevicesAutomatically}
      onCheckedChange={next => (next ? onTurnOn() : save(false))}
      disabled={saving}
      requires={requires}
    />
  );
}
