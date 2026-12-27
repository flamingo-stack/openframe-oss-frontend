import { pluralNoun, pluralize } from '@/lib/pluralize';

/** Who holds a role, as the backend counts them. */
export interface HolderCounts {
  /** Active people. */
  readonly users: number;
  /** Open invitations. */
  readonly invitations: number;
  /** API keys, enabled or not. */
  readonly apiKeys: number;
}

/** "a, b and c" */
export function inAList(items: readonly string[]): string {
  const last = items.at(-1) ?? '';
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${last}` : last;
}

/** "2 people", "1 open invitation", "3 API keys": only who there is. */
export function holdersInWords({ users, invitations, apiKeys }: HolderCounts): string[] {
  return [
    users > 0 && `${users} ${pluralNoun(users, 'person', 'people')}`,
    invitations > 0 && pluralize(invitations, 'open invitation'),
    apiKeys > 0 && pluralize(apiKeys, 'API key'),
  ].filter(part => part !== false);
}

const totalOf = ({ users, invitations, apiKeys }: HolderCounts) => users + invitations + apiKeys;

/** "2 people and 1 API key have this role"; "Nobody has this role yet". */
export function whoHasTheRole(holders: HolderCounts): string {
  if (totalOf(holders) === 0) return 'Nobody has this role yet';
  return `${inAList(holdersInWords(holders))} ${totalOf(holders) === 1 ? 'has' : 'have'} this role`;
}

/** Why a held role cannot be deleted; undefined when nobody holds it. */
export function heldReason(holders: HolderCounts): string | undefined {
  if (totalOf(holders) === 0) return undefined;
  const whose = totalOf(holders) === 1 ? 'Change its role first' : 'Change their role first';
  return `Held by ${inAList(holdersInWords(holders))}. ${whose}.`;
}
