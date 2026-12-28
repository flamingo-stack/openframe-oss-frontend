'use client';
'use no memo';

import { Label, SquareAvatar, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller } from 'react-hook-form';
import type { PickerCustomer } from '@/app/(app)/cloud-tenant-management/components/tenant-form/attribution-helpers';
import { CustomerSelect } from '@/app/(app)/cloud-tenant-management/components/tenant-form/customer-select';
import { getFullImageUrl } from '@/lib/image-url';
import { type ContactCustomer, type ContactFormData, fromDirectoryHint, UNNAMED_DIRECTORY } from './contact-form';

const CUSTOMERS_LABEL_ID = 'profile-customers-label';

/** A customer: with `onRemove` one set by hand, with `title` a locked one, saying why. */
function CustomerTag({
  customer,
  onRemove,
  title,
}: {
  customer: ContactCustomer;
  onRemove?: () => void;
  title?: string;
}) {
  return (
    <Tag
      variant="grey"
      label={customer.name}
      icon={
        <SquareAvatar src={customer.imageUrl} alt={customer.name} fallback={customer.name} size="sm" variant="square" />
      }
      onClose={onRemove}
      title={title}
    />
  );
}

interface ProfileCustomersFieldProps {
  control: Control<ContactFormData>;
  /** The customers a directory rule gives: shown, never removed here (D17). */
  directoryCustomers: readonly ContactCustomer[];
  /** Where those come from, by name. */
  directory?: string;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
}

/**
 * The person's customers (CONTRACT.md 0.12 §1, `organizationIds`): the directory's ones locked, the ones set by hand
 * removable, and a picker that adds one. A person keeps at least one (Q50).
 */
export function ProfileCustomersField({
  control,
  directoryCustomers,
  directory = UNNAMED_DIRECTORY,
  disabled,
}: ProfileCustomersFieldProps) {
  return (
    <Controller
      name="handCustomers"
      control={control}
      render={({ field, fieldState: { error } }) => {
        const handCustomers = field.value;
        const shown = [...directoryCustomers, ...handCustomers];
        const add = (organizationId: string, organization?: PickerCustomer) => {
          if (!organization || shown.some(customer => customer.id === organizationId)) return;
          field.onChange([
            ...handCustomers,
            {
              id: organizationId,
              name: organization.name,
              imageUrl: getFullImageUrl(organization.image?.imageUrl, organization.image?.hash),
            },
          ]);
        };
        return (
          <div
            role="group"
            aria-labelledby={CUSTOMERS_LABEL_ID}
            className="flex flex-col gap-[var(--spacing-system-sf)]"
          >
            <Label id={CUSTOMERS_LABEL_ID} variant="large">
              Customers
            </Label>
            {shown.length === 0 ? (
              <p className="text-ods-text-secondary text-h6">No customers yet.</p>
            ) : (
              <div className="flex flex-wrap gap-[var(--spacing-system-xsf)]">
                {directoryCustomers.map(customer => (
                  <CustomerTag
                    key={`directory-${customer.id}`}
                    customer={customer}
                    title={fromDirectoryHint(directory)}
                  />
                ))}
                {handCustomers.map(customer => (
                  <CustomerTag
                    key={`hand-${customer.id}`}
                    customer={customer}
                    onRemove={
                      disabled ? undefined : () => field.onChange(handCustomers.filter(kept => kept.id !== customer.id))
                    }
                  />
                ))}
              </div>
            )}
            <div className="content-md:max-w-[360px]">
              <CustomerSelect
                label="Add a Customer"
                value=""
                onChange={add}
                exclude={shown.map(customer => customer.id)}
                disabled={disabled}
                invalid={!!error}
                error={error?.message}
              />
            </div>
          </div>
        );
      }}
    />
  );
}
