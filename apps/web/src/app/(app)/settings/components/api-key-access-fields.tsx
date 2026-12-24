'use client';

import { Button, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { CustomerOption, GrantableRole, useGrantableAccess } from '../hooks/use-grantable-access';
import { chosenCustomers, type KeyAccessChoice, type KeyAccessOffer, ownKeyRoleName } from '../utils/api-key-access';
import { GrantableCustomersField } from './grantable-customers-field';
import { GrantableRoleSelect } from './grantable-role-select';

const NO_ROLES: readonly GrantableRole[] = [];

interface ApiKeyAccessFieldsProps {
  choice: KeyAccessChoice;
  onRoleChange: (role: GrantableRole | null) => void;
  onCustomersChange: (customers: CustomerOption[] | null) => void;
  /** What may be given; null while it is read, or when reading it failed. */
  offer: KeyAccessOffer | null;
  read: Pick<ReturnType<typeof useGrantableAccess>, 'isLoading' | 'isRefetching' | 'refetch'>;
  errors: { role?: string; customers?: string };
  disabled: boolean;
}

/** What the picked role means for the key, or why there is none to pick. */
function roleHelp(choice: KeyAccessChoice, offer: KeyAccessOffer | null, isOwner: boolean): string {
  if (choice.role) return 'The key keeps this role. It is disabled if your own access falls below it.';
  const follows = isOwner
    ? "The key follows your role and customers as they change. An Owner's key acts as Admin."
    : 'The key follows your role and customers as they change.';
  if (!offer || offer.roles.length > 0) return follows;
  return offer.everyCustomer
    ? `${follows} There is no other role you can give.`
    : `${follows} Your access is limited to some customers, and there is no other role you can give with them.`;
}

/**
 * The role and customers of a new key. Until the person names a role the key follows them, so a key can be created while
 * the roles are still read, and when reading them failed.
 */
export function ApiKeyAccessFields({
  choice,
  onRoleChange,
  onCustomersChange,
  offer,
  read,
  errors,
  disabled,
}: ApiKeyAccessFieldsProps) {
  const { me } = useAuthSession();
  const ownRole = ownKeyRoleName(me);
  const namesCustomers = offer !== null && choice.role !== null && !choice.role.locked && offer.picksCustomers;

  return (
    <>
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <LoadingWhen loading={read.isLoading} label="Loading the roles you can give">
          <GrantableRoleSelect
            value={choice.role}
            onChange={onRoleChange}
            roles={offer?.roles ?? NO_ROLES}
            noRoleLabel={ownRole ? `Same as your role (${ownRole})` : 'Same as your role'}
            help={roleHelp(choice, offer, me?.role?.id === 'OWNER')}
            error={errors.role}
            disabled={disabled || !offer}
          />
        </LoadingWhen>
        {!offer && !read.isLoading && (
          <div role="alert" className="flex items-center gap-[var(--spacing-system-sf)]">
            <p className="text-ods-error text-h6">Couldn&apos;t load the other roles you can give.</p>
            <Button type="button" variant="outline" size="small" onClick={read.refetch} loading={read.isRefetching}>
              Retry
            </Button>
          </div>
        )}
      </div>
      {namesCustomers && (
        <GrantableCustomersField
          value={chosenCustomers(choice, offer)}
          onChange={onCustomersChange}
          own={offer.everyCustomer ? null : offer.customers}
          help="A key limited to some customers cannot use Monitoring."
          error={errors.customers}
          disabled={disabled}
        />
      )}
    </>
  );
}
