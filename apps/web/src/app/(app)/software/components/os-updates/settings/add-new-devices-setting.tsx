'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { addNewDevicesSettingQuery as SettingQueryType } from '@/__generated__/addNewDevicesSettingQuery.graphql';
import { SwitchCard } from '../shared/switch-card';
import { useAddNewDevicesSetting } from './use-add-new-devices-setting';

const addNewDevicesSettingQuery = graphql`
  query addNewDevicesSettingQuery {
    osUpdateSettings {
      addNewDevicesAutomatically
    }
  }
`;

const LABEL = 'Add new devices automatically';
const DESCRIPTION =
  'A new device joins a policy by itself: the one for its customer and type (workstation or server), or else the one for all customers of that type. If neither exists, it waits in the banner above.';

/** "Add new devices automatically" (design P1): the tenant's one OS update setting, saved as it is switched. */
export function AddNewDevicesSetting({ loading }: { loading: boolean }) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the setting">
      <AddNewDevicesReader />
    </LoadingSuspense>
  );
}

function AddNewDevicesReader() {
  if (useLoadingScope())
    return <SwitchCard label={LABEL} description={DESCRIPTION} checked={false} onCheckedChange={() => {}} loading />;
  return <AddNewDevicesSwitch />;
}

function AddNewDevicesSwitch() {
  const data = useLazyLoadQuery<SettingQueryType>(addNewDevicesSettingQuery, {}, { fetchPolicy: 'store-and-network' });
  const { save, saving } = useAddNewDevicesSetting();
  return (
    <SwitchCard
      label={LABEL}
      description={DESCRIPTION}
      checked={data.osUpdateSettings.addNewDevicesAutomatically}
      onCheckedChange={save}
      disabled={saving}
    />
  );
}
