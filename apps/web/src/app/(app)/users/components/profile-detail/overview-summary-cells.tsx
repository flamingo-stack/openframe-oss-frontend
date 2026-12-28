'use client';

import type { overviewSummaryCard_profile$data } from '@/__generated__/overviewSummaryCard_profile.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { firstPlusMore, isKeptLink, personStatus } from '../../utils/person-presentation';
import { machineName } from '../../utils/primary-user-presentation';
import { linkedSystemName } from '../../utils/profile-presentation';
import { CustomersValue } from './customers-value';
import { LinkValue } from './link-value';
import { OpenTicketsCell } from './open-tickets-cell';
import { OverviewCard, presentCells } from './overview-card';
import { useProfileJoin } from './use-profile-join';

/**
 * The Summary of a person who has been read: a cell for each value they have.
 *
 * TODO(BE, Oleksandr Didukh, asked of PM): Figma's Audit Log row ("View in Logs") waits for the audit log to record
 * what is done to a person; no action of it names a profile, a contact, a link or a primary user yet.
 */
export function OverviewSummaryCells({ profile }: { profile: overviewSummaryCard_profile$data }) {
  const join = useProfileJoin(profile.id);
  // RBAC (CU-17tkuw6b73x): the count is a read of the Tickets area.
  const ticketsView = usePermissionGate('TICKETS_VIEW');
  const status = personStatus(profile);
  const accounts = firstPlusMore(
    profile.linkedAccounts.filter(link => isKeptLink(link.state)).map(link => linkedSystemName(link.system)),
  );
  const devices = firstPlusMore(profile.devices.map(({ machine }) => machineName(machine)));
  const accountsAndDevices = routes.users.details(profile.id, { tab: 'accounts' });
  return (
    <OverviewCard
      title="Summary"
      cells={presentCells([
        status && { key: 'status', node: <InfoCell label="Status" value={status} /> },
        profile.customers.length > 0 && {
          key: 'customers',
          node: (
            <InfoCell
              label={profile.customers.length > 1 ? 'Customers' : 'Customer'}
              value={<CustomersValue customers={profile.customers} />}
            />
          ),
        },
        {
          key: 'accounts',
          node: (
            <InfoCell
              label="Linked Accounts"
              value={<LinkValue href={accountsAndDevices}>{accounts ?? 'Not linked'}</LinkValue>}
            />
          ),
        },
        devices && {
          key: 'devices',
          node: <InfoCell label="Devices" value={<LinkValue href={accountsAndDevices}>{devices}</LinkValue>} />,
        },
        ticketsView !== 'denied' && {
          key: 'openTickets',
          node: <OpenTicketsCell personId={profile.id} enabled={ticketsView === 'allowed'} />,
        },
        profile.deprovisionedSince && {
          key: 'deprovisionedSince',
          node: (
            <InfoCell label="Deprovisioned Since" value={formatDateTime(parseInstant(profile.deprovisionedSince))} />
          ),
        },
        join && {
          key: 'joinedWith',
          node: <InfoCell label={`Joined With ${join.foldedName}`} value={formatDateTime(parseInstant(join.at))} />,
        },
        join?.actorName && { key: 'joinedBy', node: <InfoCell label="Joined By" value={join.actorName} /> },
      ])}
    />
  );
}
