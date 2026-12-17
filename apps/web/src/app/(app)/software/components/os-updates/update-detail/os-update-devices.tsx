'use client';

import { SoftwareListFrame } from '../../shared/software-list-frame';
import {
  OS_UPDATE_DEVICES_FILTER_KEYS,
  OS_UPDATE_DEVICES_PAGE_SIZE,
  OS_UPDATE_DEVICES_SORTABLE_IDS,
} from './os-update-devices-columns';
import { OsUpdateDevicesTable } from './os-update-devices-table';

/** The update's devices (design U2): where it is installed, pending or failed, narrowed by status. */
export function OsUpdateDevicesSection({ osUpdateId, loading }: { osUpdateId: string; loading: boolean }) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">Devices</h2>
      <SoftwareListFrame
        paging={{ pageSize: OS_UPDATE_DEVICES_PAGE_SIZE, list: 'osUpdateDevices' }}
        placeholder={null}
        sortableIds={OS_UPDATE_DEVICES_SORTABLE_IDS}
        filterKeys={OS_UPDATE_DEVICES_FILTER_KEYS}
        loading={loading}
      >
        {list => <OsUpdateDevicesTable osUpdateId={osUpdateId} list={list} />}
      </SoftwareListFrame>
    </section>
  );
}
