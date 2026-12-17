import { formatDate } from '@/lib/format-date';
import { parseLocalDate } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { osVersionLabel } from '../shared/os-update-presentation';
import type { OsVersionRow } from './os-version-row';

interface OsVersionSupportAdviceProps {
  /** The version, its device count included: the advice counts every device on it, not the ones the modal lists. */
  version: OsVersionRow;
  /** The newest version on the fleet's devices, which the advice names. */
  newestVersion: string | null;
}

/** Above a version's devices: until when Microsoft updates it, or, once it stopped, what to upgrade them to. */
export function OsVersionSupportAdvice({ version, newestVersion }: OsVersionSupportAdviceProps) {
  const { deviceCount } = version;
  const ended = version.endOfSupportAt ? parseLocalDate(version.endOfSupportAt) : null;
  if (!ended) return null;
  if (!version.supportEnded) {
    return <p className="text-ods-text-secondary text-h6">Microsoft updates it until {formatDate(ended)}.</p>;
  }
  const upgradeTo = newestVersion && newestVersion !== version.osVersion ? ` to ${osVersionLabel(newestVersion)}` : '';
  return (
    <p className="text-ods-text-secondary text-h6">
      Microsoft&apos;s updates for it ended on {formatDate(ended)}. Upgrade{' '}
      {deviceCount === 1 ? 'this device' : `these ${pluralize(deviceCount, 'device')}`}
      {upgradeTo} to keep {deviceCount === 1 ? 'it' : 'them'} patched.
    </p>
  );
}
