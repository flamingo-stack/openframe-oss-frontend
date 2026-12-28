import Link from 'next/link';
import type { ReactNode } from 'react';
import { machineUseTag } from '@/app/(app)/users/utils/primary-user-presentation';
import { InfoCell } from '@/app/components/shared/info-cell';
import { MachineUse } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import type { DevicePrimaryUserCard } from '../hooks/use-device-primary-user-menu';
import { formatDateWithTime } from './device-date-value';

const PRIMARY_USER = 'Primary User';

function addedCells(addedBy: ReactNode, addedOn: ReactNode, loading = false): ReactNode[] {
  return [
    <InfoCell key="by" label="Primary User Added By" value={addedBy} loading={loading} skeletonWidth="w-28" />,
    <InfoCell key="on" label="Primary User Added On" value={addedOn} loading={loading} skeletonWidth="w-40" />,
  ];
}

/**
 * The primary user as cells of the device card (Figma IAM 6.3, 6.4, 6.5, 6.7): who it is, and the cells beside it.
 * With a primary user (and while it is read) those are who added them and when; without one, what the device is for,
 * or nothing on a device nobody decided on. `use` decides, not the person: a device that has a primary user the answer
 * does not name reads the empty mark, never "No primary user".
 */
export function devicePrimaryUserCells(card: DevicePrimaryUserCard): { person: ReactNode; beside: ReactNode[] } {
  if (card === 'loading') {
    return {
      person: <InfoCell label={PRIMARY_USER} value={null} loading skeletonWidth="w-28" />,
      beside: addedCells(null, null, true),
    };
  }
  if (card === 'unread') {
    const failed = <span className="text-ods-text-secondary">Couldn't load</span>;
    return { person: <InfoCell label={PRIMARY_USER} value={failed} />, beside: [] };
  }

  const { use, person, addedBy, addedOn } = card;
  if (use === MachineUse.PRIMARY_USER) {
    const link = person && (
      <Link href={routes.users.details(person.id)} className="text-ods-accent underline hover:text-ods-accent-hover">
        {person.name}
      </Link>
    );
    return {
      person: <InfoCell label={PRIMARY_USER} value={link} />,
      beside: addedCells(addedBy, formatDateWithTime(addedOn)),
    };
  }
  return {
    person: <InfoCell label={PRIMARY_USER} value="No primary user" />,
    beside: use === MachineUse.UNASSIGNED ? [] : [<InfoCell key="use" label="Use" value={machineUseTag(use).label} />],
  };
}
