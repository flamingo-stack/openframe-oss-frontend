import type { linkedAccountsSection_profile$data } from '@/__generated__/linkedAccountsSection_profile.graphql';
import type { linkedAccountsSectionConnectionsQuery$data } from '@/__generated__/linkedAccountsSectionConnectionsQuery.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { howLinkedLabel, isKeptLink, isLiveAccount, linkedAccountStatus } from '../../utils/person-presentation';
import { isLiveLink, linkedSystemName } from '../../utils/profile-presentation';
import { canUnlink, type UnlinkTarget } from './use-unlink-account';

export const LINKED_ACCOUNTS_TITLE = 'Linked Accounts';
export const LINK_ACCOUNTS_LABEL = 'Link Accounts';

/** A row as its cells read it; every field but `id` is absent on a loading row. */
export interface LinkedAccountRow {
  id: string;
  directory?: string;
  signsInAs?: string;
  howLinked?: string;
  /** The account's status in its directory; null for a directory with no account linked. */
  status?: string | null;
  linkedOn?: string;
  /** What the row's icon does; null where the row offers nothing (a person marked not a person). */
  action?: { kind: 'unlink'; target: UnlinkTarget } | { kind: 'link' } | null;
}

type Profile = linkedAccountsSection_profile$data;
type Connection = linkedAccountsSectionConnectionsQuery$data['directoryConnections']['edges'][number]['node'];

/** What the section reads: the person's links, their accounts as the directories know them, and their customers' directories. */
export interface LinkedAccountRowsInput extends Pick<Profile, 'notAPerson' | 'linkedAccounts' | 'directoryAccounts'> {
  connections: readonly Pick<Connection, 'id' | 'name' | 'provider'>[];
}

/**
 * The Linked Accounts rows: every account linked to the person, one deleted in its directory included, then every
 * connected directory with none. An unlinked account has no row (it is under Left out), so its directory reads as not
 * linked. The directory is told by its connection's name too where two rows are of one provider.
 */
export function linkedAccountRows({
  notAPerson,
  linkedAccounts,
  directoryAccounts,
  connections,
}: LinkedAccountRowsInput): LinkedAccountRow[] {
  const links = linkedAccounts.filter(link => isKeptLink(link.state));
  const missing = connections.filter(
    connection =>
      !links.some(link =>
        link.connection ? link.connection.id === connection.id : link.system === connection.provider,
      ),
  );
  const systems = [...links.map(link => link.system), ...missing.map(connection => connection.provider)];
  const directory = (system: string, name: string | undefined) => {
    const label = linkedSystemName(system);
    return name && systems.filter(other => other === system).length > 1 ? `${label} · ${name}` : label;
  };

  return [
    ...links.map((link): LinkedAccountRow => {
      // A link's account is the one of its key.
      const account = directoryAccounts.find(({ sourceId }) => sourceId === link.externalKey);
      return {
        id: link.id,
        directory: directory(link.system, link.connection?.name),
        signsInAs: link.signInName || EMPTY_VALUE,
        howLinked: howLinkedLabel(link.matchedBy),
        status: linkedAccountStatus(link.state, account?.status),
        linkedOn: formatDateTime(parseInstant(link.linkedAt)),
        action: canUnlink(notAPerson, link.state)
          ? {
              kind: 'unlink',
              target: {
                linkedAccountId: link.id,
                system: link.system,
                signInName: link.signInName ?? null,
                live: isLiveLink(link.state) && (!account || isLiveAccount(account)),
              },
            }
          : null,
      };
    }),
    ...missing.map((connection): LinkedAccountRow => ({
      id: connection.id,
      directory: directory(connection.provider, connection.name),
      signsInAs: 'No account linked',
      howLinked: EMPTY_VALUE,
      status: null,
      linkedOn: EMPTY_VALUE,
      action: notAPerson ? null : { kind: 'link' },
    })),
  ];
}

/** "Nothing to link: Northwind Logistics has no Microsoft 365 or Google Workspace connected." */
export function nothingToLink(customers: readonly { readonly name: string }[]): string {
  const [only] = customers.length === 1 ? customers : [];
  if (only) return `Nothing to link: ${only.name} has no Microsoft 365 or Google Workspace connected.`;
  if (customers.length === 0) return 'Nothing to link: no customer with Microsoft 365 or Google Workspace connected.';
  return `Nothing to link: ${customers.map(({ name }) => name).join(' and ')} have no Microsoft 365 or Google Workspace connected.`;
}
