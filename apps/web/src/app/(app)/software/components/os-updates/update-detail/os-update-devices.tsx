'use client';

import { ContentErrorBoundary } from '@/app/components/shared';
import { useRevealWait } from '@/app/components/shared/reveal-together';
import { SoftwareListFrame } from '../../shared/software-list-frame';
import {
  OS_UPDATE_DEVICES_FILTER_KEYS,
  OS_UPDATE_DEVICES_PAGE_SIZE,
  OS_UPDATE_DEVICES_SORTABLE_IDS,
} from './os-update-devices-columns';
import { OsUpdateDevicesTable } from './os-update-devices-table';
import { OS_UPDATE_REVEAL } from './os-update-reveal';

/** The update's devices (design U2): where it is installed, pending or failed, narrowed by status. */
export function OsUpdateDevicesSection({ osUpdateId, loading }: { osUpdateId: string; loading: boolean }) {
  useRevealWait(OS_UPDATE_REVEAL.devices, true);
  return (
    <section className="grid grid-cols-1 gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">Devices</h2>
      {/* Its own boundary: a devices read that fails (an id that names no update) leaves the update above in place. */}
      <ContentErrorBoundary message="Couldn't load this update's devices.">
        <SoftwareListFrame
          paging={{ pageSize: OS_UPDATE_DEVICES_PAGE_SIZE, list: 'osUpdateDevices', keepScroll: true }}
          placeholder={null}
          sortableIds={OS_UPDATE_DEVICES_SORTABLE_IDS}
          filterKeys={OS_UPDATE_DEVICES_FILTER_KEYS}
          loading={loading}
        >
          {list => <OsUpdateDevicesTable osUpdateId={osUpdateId} list={list} />}
        </SoftwareListFrame>
      </ContentErrorBoundary>
    </section>
  );
}
