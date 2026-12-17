import { pluralize } from '@/lib/pluralize';
import type { InstallMode } from '../install-updates-modal';

/** The words of the two install modals: Update All and Retry All. */
export const INSTALL_COPY = {
  install: {
    title: 'Update All Now',
    intro:
      'Installs these updates now, without waiting for an install window or the days after release. Skipped updates and drivers are left out.',
    devicesHeader: 'Devices',
    confirm: 'Update All',
    sentTitle: 'Updates sent',
    nothing: 'Every device has the updates it needs: there is nothing to install.',
  },
  retry: {
    title: 'Retry All Failed Installs',
    intro: 'Installs these updates again now on the devices where they failed, without waiting for an install window.',
    devicesHeader: 'Failed on',
    confirm: 'Retry All',
    sentTitle: 'Retry sent',
    nothing: 'No install has failed: there is nothing to retry.',
  },
} satisfies Record<InstallMode, Record<string, string>>;

interface DeviceSplit {
  readonly onlineDeviceCount: number;
  readonly offlineDeviceCount: number;
}

/** When the devices start and how they restart, under the list. */
export function installStartSentence(preview: DeviceSplit, mode: InstallMode): string {
  const parts: string[] = [];
  if (preview.onlineDeviceCount > 0) {
    const verb = preview.onlineDeviceCount === 1 ? 'starts' : 'start';
    parts.push(`${pluralize(preview.onlineDeviceCount, 'online device')} ${verb} now`);
  }
  if (preview.offlineDeviceCount > 0) {
    const one = preview.offlineDeviceCount === 1;
    parts.push(
      `${pluralize(preview.offlineDeviceCount, 'offline device')} ${one ? 'starts' : 'start'} when ${one ? "it's" : "they're"} back online`,
    );
  }
  const restart =
    mode === 'install'
      ? 'Each device restarts as its policy says; a device without a policy restarts when its user restarts it.'
      : 'Each device restarts as its policy says.';
  return parts.length > 0 ? `${parts.join(', and ')}. ${restart}` : restart;
}
