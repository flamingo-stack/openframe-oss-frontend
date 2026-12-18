import type { autoUpdateCoverageQuery$data } from '@/__generated__/autoUpdateCoverageQuery.graphql';
import { pluralize } from '@/lib/pluralize';

/** The tenant's Windows devices by where they stand (`osUpdatePolicyDeviceCounts`): the four counts add up. */
export type CoverageCounts = autoUpdateCoverageQuery$data['osUpdatePolicyDeviceCounts'];

/** Where the line is: the OS & Updates page (designs U1, U1b, U1f2) or its Settings (P1, P1e, U1f). */
export type CoverageSurface = 'updates' | 'settings';

/** What the link in the line opens: the devices with no auto-update, or Settings. */
export type CoverageLinkTarget = 'devices' | 'settings';

/** One sentence in three runs: the text, the link, the text after it. */
export interface CoverageCopy {
  lead: string;
  link: { label: string; target: CoverageLinkTarget } | null;
  tail: string;
}

/** "7 aren't in any policy, 2 are in a policy that is off": the devices a turn-on would add. */
function outParts(counts: CoverageCounts): string[] {
  const parts: string[] = [];
  const none = counts.noPolicyDeviceCount;
  const off = counts.disabledPolicyDeviceCount;
  if (none > 0) parts.push(`${none} ${none === 1 ? "isn't" : "aren't"} in any policy`);
  if (off > 0) parts.push(`${off} ${off === 1 ? 'is' : 'are'} in a policy that is off`);
  return parts;
}

/** The OS & Updates page: off for all (the way is Settings), on for some (the rest open), on for all. */
function updatesCopy(counts: CoverageCounts): CoverageCopy {
  const total = pluralize(counts.deviceCount, 'device');
  const unmanaged = counts.notManageableDeviceCount;
  if (counts.enabledPolicyDeviceCount === 0) {
    return {
      lead: `Auto-update is off for all ${total}. `,
      link: { label: 'Turn it on in Settings.', target: 'settings' },
      tail: '',
    };
  }
  const lead = `Auto-update is on for ${counts.enabledPolicyDeviceCount} of ${total}. `;
  const parts = outParts(counts);
  if (parts.length > 0) {
    return {
      lead,
      link: { label: parts.join(', '), target: 'devices' },
      tail: unmanaged > 0 ? `, and OpenFrame can't manage ${unmanaged}.` : '.',
    };
  }
  if (unmanaged > 0) return { lead, link: { label: `${unmanaged} stay out.`, target: 'devices' }, tail: '' };
  return { lead: `Auto-update is on for all ${total}.`, link: null, tail: '' };
}

/** Settings: the same counts as one sentence, and View Devices whenever a device has no auto-update. */
function settingsCopy(counts: CoverageCounts): CoverageCopy {
  const total = pluralize(counts.deviceCount, 'device');
  const unmanaged = counts.notManageableDeviceCount;
  const parts = outParts(counts);
  const view = parts.length > 0 || unmanaged > 0 ? { label: 'View Devices', target: 'devices' as const } : null;

  // Read from the counts, not from the policy list: a policy that names no device yet changes nothing here.
  if (counts.enabledPolicyDeviceCount + counts.disabledPolicyDeviceCount === 0) {
    const cant = unmanaged > 0 ? ` OpenFrame can't manage ${unmanaged} of them.` : '';
    return {
      lead: `No device is in a policy yet, so none of the ${total} has auto-update.${cant} `,
      link: view,
      tail: '',
    };
  }
  const enabled = counts.enabledPolicyDeviceCount;
  const head =
    enabled === 0 || enabled === counts.deviceCount
      ? `Auto-update is ${enabled === 0 ? 'off' : 'on'} for all ${total}.`
      : `Auto-update is on for ${enabled} of ${total}.`;
  const rest = [...parts];
  if (unmanaged > 0) rest.push(`OpenFrame can't manage ${unmanaged}${parts.length > 0 ? ' more' : ''}`);
  const sentence = rest.length > 0 ? ` ${capitalize(joinAnd(rest))}.` : '';
  return { lead: `${head}${sentence}${view ? ' ' : ''}`, link: view, tail: '' };
}

function joinAnd(parts: readonly string[]): string {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * How many of the tenant's Windows devices get updates on their own, as one line. Null = nothing to say: no Windows
 * device, or none OpenFrame can manage.
 */
export function coverageCopy(surface: CoverageSurface, counts: CoverageCounts): CoverageCopy | null {
  if (counts.deviceCount === 0 || counts.deviceCount - counts.notManageableDeviceCount <= 0) return null;
  return surface === 'settings' ? settingsCopy(counts) : updatesCopy(counts);
}
