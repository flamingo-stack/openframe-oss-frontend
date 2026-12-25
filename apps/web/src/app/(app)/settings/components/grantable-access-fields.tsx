'use client';

import { Button, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { GrantableRole, useGrantableAccess } from '../hooks/use-grantable-access';
import { type AccessChoice, type AccessOffer, chosenCustomers, takesCustomers } from '../utils/access-offer';
import { GrantableCustomersField } from './grantable-customers-field';
import { GrantableRoleSelect, type NoRoleOption } from './grantable-role-select';

const NO_ROLES: readonly GrantableRole[] = [];

export interface GrantableAccessFieldsProps {
  choice: AccessChoice;
  /** The field that changed. */
  onChange: (change: Partial<AccessChoice>) => void;
  /** What may be given; null while it is read, or when reading it failed. */
  offer: AccessOffer | null;
  read: Pick<ReturnType<typeof useGrantableAccess>, 'isLoading' | 'isRefetching' | 'refetch'>;
  errors: { role?: string; customers?: string };
  disabled: boolean;
  /** The option that names no role; left out where a role has to be named. */
  noRole?: NoRoleOption;
  /** What the picked role means. */
  roleHelp?: string;
  /** What naming customers means. */
  customersHelp?: string;
}

/** The role and the customers to give, out of what the signed-in person may give, with a Retry when that is not read. */
export function GrantableAccessFields({
  choice,
  onChange,
  offer,
  read,
  errors,
  disabled,
  noRole,
  roleHelp,
  customersHelp,
}: GrantableAccessFieldsProps) {
  return (
    <>
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <LoadingWhen loading={read.isLoading} label="Loading the roles you can give">
          <GrantableRoleSelect
            value={choice.role}
            onChange={role => onChange({ role })}
            roles={offer?.roles ?? NO_ROLES}
            noRole={noRole}
            help={roleHelp}
            error={errors.role}
            disabled={disabled || !offer}
          />
        </LoadingWhen>
        {!offer && !read.isLoading && (
          <div role="alert" className="flex items-center gap-[var(--spacing-system-sf)]">
            <p className="text-ods-error text-h6">Couldn&apos;t load the roles you can give.</p>
            <Button type="button" variant="outline" size="small" onClick={read.refetch} loading={read.isRefetching}>
              Retry
            </Button>
          </div>
        )}
      </div>
      {offer && takesCustomers(choice, offer) && (
        <GrantableCustomersField
          value={chosenCustomers(choice, offer)}
          onChange={customers => onChange({ customers })}
          own={offer.everyCustomer ? null : offer.customers}
          help={customersHelp}
          error={errors.customers}
          disabled={disabled}
        />
      )}
    </>
  );
}
