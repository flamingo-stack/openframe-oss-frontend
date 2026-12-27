'use client';

import {
  DataTable,
  FloatingTooltip,
  SquareAvatar,
  Tag,
  type TagProps,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ClaimingCustomer } from '@/graphql/directory/customer-claim-fields';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { firstAndCount } from '../../utils/user-presentation';

type TextTone = 'primary' | 'secondary';

/**
 * One row of the profiles list (`client-identity`) as its cells read it: a person, or a Left out directory account.
 * Every field but `id` is absent on a loading row, which the table draws with these same cells.
 */
export interface ProfileListRow {
  id: string;
  href?: string;
  name?: string;
  email?: string | null;
  /** The first number, null when the person has none. */
  phone?: string | null;
  customers?: readonly Pick<ClaimingCustomer, 'name' | 'claim'>[];
  /** Plain words without a `variant` (Active, Contact), a tag with one. */
  status?: { label: string; variant?: TagProps['variant'] };
  statusTooltip?: string | null;
  /** Why the account has no profile, beside its Left out tag. */
  leftOutReason?: string;
  devices?: readonly string[];
  licenses?: readonly string[];
  /** A Left out row: the directory account behind it, which Mark as a Person makes a person. */
  directoryAccountId?: string;
}

/** A fact that may be missing: the empty mark once it is read, no text (the cell's own bar) before. */
const factText = (value: string | null | undefined) => (value === undefined ? '' : value || EMPTY_VALUE);

/** USER column in the grid: the avatar and the name. */
export function ProfileUserGridCell({ row }: { row: ProfileListRow }) {
  const name = row.name ?? '';
  return <DataTable.Cell leading={{ type: 'avatar', name }} text={name} />;
}

/** USER in the card rows: the name over the address, which has a column of its own only in the grid. */
export function ProfileUserCell({ row }: { row: ProfileListRow }) {
  const loading = useLoadingScope();
  const name = row.name ?? '';
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-mf)]">
      <SquareAvatar alt={name} fallback={name} size="sm" variant="round" loading={loading} />
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <TruncateText>{name}</TruncateText>
        <TruncateText variant="h6" tone="secondary">
          {factText(row.email)}
        </TruncateText>
      </div>
    </div>
  );
}

/** A one-line fact, the empty mark when the person has none. */
export function ProfileFactCell({ value, tone }: { value: string | null | undefined; tone?: TextTone }) {
  return <TruncateText tone={value ? tone : 'secondary'}>{factText(value)}</TruncateText>;
}

/**
 * "NW-LT-0455 +1": the first name, the others counted; `details` are the tooltip's lines, when it has more to say than
 * the cell.
 */
function FirstOfManyCell({
  names,
  details,
  tone,
}: {
  names: readonly string[] | undefined;
  details?: readonly string[];
  tone?: TextTone;
}) {
  const loading = useLoadingScope();
  const { first, more } = firstAndCount(names ?? []);
  return (
    <FloatingTooltip
      disabled={!details?.length}
      triggerClassName="min-w-0"
      content={details?.map((line, index) => (
        // Two devices can share a name.
        <p key={`${index}-${line}`}>{line}</p>
      ))}
    >
      <div className="flex w-full min-w-0 items-center gap-[var(--spacing-system-xxs)]">
        <TruncateText loading={loading} tone={names?.length ? tone : 'secondary'}>
          {first}
        </TruncateText>
        {more > 0 && <span className="shrink-0 text-ods-text-secondary text-h4">+{more}</span>}
      </div>
    </FloatingTooltip>
  );
}

/** CUSTOMER: the first customer, the others counted; the tooltip adds the rule that brought each one in. */
export function ProfileCustomersCell({ row }: { row: ProfileListRow }) {
  const customers = row.customers ?? [];
  const addsToTheCell = customers.length > 1 || customers.some(customer => customer.claim);
  return (
    <FirstOfManyCell
      names={customers.map(customer => customer.name)}
      details={addsToTheCell ? customers.map(({ name, claim }) => (claim ? `${name} — ${claim}` : name)) : undefined}
    />
  );
}

/** DEVICES and LICENCES: the first name, the others counted and named in the tooltip. */
export function ProfileNamesCell({ names }: { names: readonly string[] | undefined }) {
  return <FirstOfManyCell names={names} details={names && names.length > 1 ? names : undefined} tone="secondary" />;
}

function StatusMark({ row }: { row: ProfileListRow }) {
  const { label, variant } = row.status ?? { label: '' };
  return (
    <FloatingTooltip content={row.statusTooltip} disabled={!row.statusTooltip} as="span">
      {variant ? (
        <Tag label={label} variant={variant} />
      ) : (
        <span className="text-ods-text-secondary text-h4">{label}</span>
      )}
    </FloatingTooltip>
  );
}

/** STATUS column in the grid: one line, a Left out account's reason beside its tag. */
export function ProfileStatusGridCell({ row }: { row: ProfileListRow }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell tag={<StatusMark row={row} />} secondary={row.leftOutReason} />;
}

/** STATUS in the card rows: the reason under the tag, at every width. */
export function ProfileStatusCell({ row }: { row: ProfileListRow }) {
  const loading = useLoadingScope();
  if (loading) return <Tag label="" loading />;
  return (
    <div className="flex min-w-0 flex-col items-start justify-center">
      <StatusMark row={row} />
      {row.leftOutReason && (
        <TruncateText variant="h6" tone="secondary">
          {row.leftOutReason}
        </TruncateText>
      )}
    </div>
  );
}
