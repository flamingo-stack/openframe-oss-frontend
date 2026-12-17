import type { autoUpdateBannerQuery$data } from '@/__generated__/autoUpdateBannerQuery.graphql';
import { pluralize } from '@/lib/pluralize';
import type { OsNoticeTone } from '../os-notice';

type Counts = autoUpdateBannerQuery$data['osUpdatePolicyDeviceCounts'];

/** Where the notice is: the OS & Updates page (designs U1, U1b, U1f) or its Settings (P1). */
export type AutoUpdateBannerSurface = 'updates' | 'settings';

/** The notice to draw: its words and which buttons it carries. */
export interface AutoUpdateNoticeContent {
  tone: OsNoticeTone;
  title: string;
  description: string;
  /** View Devices (the ones without a policy). */
  view: boolean;
  /** Turn On for All. */
  turnOn: boolean;
  /** The success notice closes with its ×. */
  dismissible: boolean;
}

function noPolicySentence(counts: Counts): string {
  const parts: string[] = [];
  if (counts.noPolicyDeviceCount > 0) {
    parts.push(
      `${pluralize(counts.noPolicyDeviceCount, 'device')} ${counts.noPolicyDeviceCount === 1 ? "isn't" : "aren't"} in any policy and update only when you run "Update All".`,
    );
  }
  if (counts.disabledPolicyDeviceCount > 0) {
    parts.push(
      `${pluralize(counts.disabledPolicyDeviceCount, 'device')} ${counts.disabledPolicyDeviceCount === 1 ? 'is' : 'are'} in a policy that is off.`,
    );
  }
  if (counts.notManageableDeviceCount > 0) {
    parts.push(`OpenFrame can't manage ${counts.notManageableDeviceCount} more.`);
  }
  return parts.join(' ');
}

/** Settings (P1): the devices without a policy, the first ones by name. */
function settingsNotice(counts: Counts, named: readonly string[]): AutoUpdateNoticeContent | null {
  if (counts.noPolicyDeviceCount === 0) return null;
  const more = counts.noPolicyDeviceCount - named.length;
  const list = more > 0 ? `${named.join(', ')} and ${more} more` : named.join(', ');
  const unmanaged =
    counts.notManageableDeviceCount > 0 ? ` OpenFrame can't manage ${counts.notManageableDeviceCount} more.` : '';
  return {
    tone: 'info',
    title: `${pluralize(counts.noPolicyDeviceCount, 'device')} ${counts.noPolicyDeviceCount === 1 ? 'has' : 'have'} no auto-update`,
    description: `${list} update only when you run "Update All".${unmanaged}`,
    view: true,
    turnOn: true,
    dismissible: false,
  };
}

/** The OS & Updates page (U1, U1b, U1f): auto-update off for all, on for some, or on for every device. */
function updatesNotice(counts: Counts): AutoUpdateNoticeContent {
  if (counts.enabledPolicyDeviceCount === 0) {
    return {
      tone: 'warning',
      title: `Auto-update is off for all ${pluralize(counts.deviceCount, 'device')}`,
      description: `Devices get Windows updates only when you run "Update All". "Turn On for All" turns auto-update on for every device that OpenFrame can manage.`,
      view: false,
      turnOn: true,
      dismissible: false,
    };
  }
  const title = `Auto-update is on for ${counts.enabledPolicyDeviceCount} of ${pluralize(counts.deviceCount, 'device')}`;
  if (counts.noPolicyDeviceCount + counts.disabledPolicyDeviceCount > 0) {
    return { tone: 'info', title, description: noPolicySentence(counts), view: true, turnOn: true, dismissible: false };
  }
  return {
    tone: 'success',
    title,
    description:
      counts.notManageableDeviceCount > 0
        ? `OpenFrame can't manage the other ${counts.notManageableDeviceCount}.`
        : 'Every device gets Windows updates on its own.',
    view: false,
    turnOn: false,
    dismissible: true,
  };
}

/**
 * How many of the tenant's Windows devices get updates on their own, and the way to the rest. Null = nothing to say:
 * no Windows device, none OpenFrame can manage, or (on Settings) none without a policy.
 */
export function autoUpdateNoticeContent(
  surface: AutoUpdateBannerSurface,
  counts: Counts,
  named: readonly string[],
): AutoUpdateNoticeContent | null {
  if (counts.deviceCount === 0 || counts.deviceCount - counts.notManageableDeviceCount <= 0) return null;
  return surface === 'settings' ? settingsNotice(counts, named) : updatesNotice(counts);
}
