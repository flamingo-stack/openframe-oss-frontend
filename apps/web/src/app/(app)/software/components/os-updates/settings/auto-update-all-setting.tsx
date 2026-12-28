'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateAllSettingQuery as SettingQueryType } from '@/__generated__/autoUpdateAllSettingQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { SwitchCard } from '../shared/switch-card';
import { useAddNewDevicesSetting } from './use-add-new-devices-setting';

const autoUpdateAllSettingQuery = graphql`
  query autoUpdateAllSettingQuery {
    osUpdateSettings {
      addNewDevicesAutomatically
    }
    # A handful at most, unpaged: only whether there is one.
    osUpdatePolicies {
      id
    }
  }
`;

const LABEL = 'Auto-update all devices';
const DESCRIPTION =
  'Every device gets the policy for its customer and type (workstation or server), or else the one for all customers of that type. New devices join by themselves.';

interface AutoUpdateAllSettingProps {
  /** Turning it on: Turn On for All, which puts the devices in and switches it on once confirmed. */
  onTurnOn: () => void;
  /** Bumped by the page after a change, so the policies are read again. */
  revision: number;
  loading: boolean;
}

/**
 * "Auto-update all devices" (design P1): on = every device is in a policy and new ones join by themselves. Switching it
 * on asks first (Turn On for All); switching it off is saved at once and stops new devices joining.
 *
 * The stored setting is on by default, and a new device joins only a policy that exists: with no policy it updates
 * nothing, so the switch reads off until the first one.
 */
export function AutoUpdateAllSetting({ onTurnOn, revision, loading }: AutoUpdateAllSettingProps) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the setting">
      <AutoUpdateAllReader onTurnOn={onTurnOn} revision={revision} />
    </LoadingSuspense>
  );
}

function AutoUpdateAllReader(props: Omit<AutoUpdateAllSettingProps, 'loading'>) {
  if (useLoadingScope())
    return <SwitchCard label={LABEL} description={DESCRIPTION} checked={false} onCheckedChange={() => {}} loading />;
  return <AutoUpdateAllSwitch {...props} />;
}

function AutoUpdateAllSwitch({ onTurnOn, revision }: Omit<AutoUpdateAllSettingProps, 'loading'>) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SettingQueryType>(
    autoUpdateAllSettingQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${revision}` },
  );
  const { save, saving } = useAddNewDevicesSetting();
  // RBAC: the OS update settings need Manage on Software, and every customer: they are one set for all of them.
  const requires = useEveryCustomerRequirement('SOFTWARE_MANAGE');
  return (
    <SwitchCard
      label={LABEL}
      description={DESCRIPTION}
      checked={data.osUpdateSettings.addNewDevicesAutomatically && data.osUpdatePolicies.length > 0}
      onCheckedChange={next => (next ? onTurnOn() : save(false))}
      disabled={saving}
      requires={requires}
    />
  );
}
