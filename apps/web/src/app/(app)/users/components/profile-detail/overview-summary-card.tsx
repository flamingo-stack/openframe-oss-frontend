'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  overviewSummaryCard_profile$data,
  overviewSummaryCard_profile$key,
} from '@/__generated__/overviewSummaryCard_profile.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { useRequesterOpenTickets } from '../../../tickets/requester/use-ticket-requester';
import { firstPlusMore, isKeptLink, personStatus } from '../../utils/person-presentation';
import { machineName } from '../../utils/primary-user-presentation';
import { linkedSystemName } from '../../utils/profile-presentation';
import { LinkValue } from './link-value';
import { OverviewCard, type OverviewCell, presentCells } from './overview-card';
import { useProfileJoin } from './use-profile-join';

/**
 * TODO(BE, Oleksandr Didukh, asked of PM): Figma's Audit Log row ("View in Logs") waits for the audit log to record
 * what is done to a person; no action of it names a profile, a contact, a link or a primary user yet.
 */
const overviewSummaryCardFragment = graphql`
  fragment overviewSummaryCard_profile on Profile {
    id
    notAPerson
    deprovisionedSince
    customers {
      organizationId
      name
    }
    linkedAccounts {
      system
      state
    }
    devices {
      machine {
        machineId
        nickname
        displayName
        hostname
      }
    }
  }
`;

type Summary = overviewSummaryCard_profile$data;

/** The rows most people have, their labels known before the person is. */
const LOADING_CELLS: OverviewCell[] = [
  { key: 'customer', node: <InfoCell label="Customer" value={null} /> },
  { key: 'accounts', node: <InfoCell label="Linked Accounts" value={null} skeletonWidth="w-24" /> },
];

/** The person's customers: the ones the directory rules give, in rule order, then the ones set by hand. */
function CustomersValue({ customers }: { customers: Summary['customers'] }): ReactNode {
  const [only, ...others] = customers;
  if (only && others.length === 0) {
    return <LinkValue href={routes.customers.details(only.organizationId)}>{only.name}</LinkValue>;
  }
  return (
    <span className="whitespace-normal break-words">
      {customers.map(({ organizationId, name }, index) => (
        <span key={organizationId}>
          {index > 0 && ', '}
          <Link href={routes.customers.details(organizationId)} className="text-ods-accent hover:underline">
            {name}
          </Link>
        </span>
      ))}
    </span>
  );
}

/** The number the ticket page shows for the same person: neither Resolved nor Archived. Unread, the empty mark. */
function OpenTicketsCell({ personId, enabled }: { personId: string; enabled: boolean }) {
  const { data, isLoading } = useRequesterOpenTickets(rawIdOfType('Profile', personId), { enabled });
  const count = data?.filteredCount;
  return (
    <InfoCell
      label="Open Tickets"
      loading={!enabled || isLoading}
      skeletonWidth="w-6"
      value={
        count === undefined ? null : (
          <LinkValue href={routes.users.details(personId, { tab: 'tickets' })}>{String(count)}</LinkValue>
        )
      }
    />
  );
}

function SummaryCells({ profile }: { profile: Summary }) {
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

/** Summary (Figma IAM, 3.1, 3.6, 3.12, 4.3, 7.1): what the person is tied to, each value a way to it. */
export function OverviewSummaryCard({
  profile: profileKey,
}: {
  profile: overviewSummaryCard_profile$key | null | undefined;
}) {
  const profile = useFragment(overviewSummaryCardFragment, profileKey);
  return profile ? <SummaryCells profile={profile} /> : <OverviewCard title="Summary" cells={LOADING_CELLS} />;
}
