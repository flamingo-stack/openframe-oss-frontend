'use client';
'use no memo';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller } from 'react-hook-form';
import { CustomerSelect } from '@/app/(app)/cloud-tenant-management/components/tenant-form/customer-select';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { ContactNotesField, ContactTextField } from '../user-edit/contact-fields';
import { ADD_CONTACT_TITLE } from './add-contact-form';
import { AddContactPhones } from './add-contact-phones';
import { useAddContactForm } from './use-add-contact-form';

interface AddContactModalProps {
  /** A customer's Users tab: the contact is that customer's. Absent on `/users`, where the form asks. */
  organizationId?: string;
  onClose: () => void;
}

const keepOpen = () => {};

/**
 * Add Contact (Figma "IAM" 1.2): a person with no account, such as a vendor or a shared front-desk phone. Mounted only
 * while open, so every opening starts from an empty form. It stays open while the contact is saved: closed then, it
 * would open the contact's page over whatever came next.
 */
export function AddContactModal({ organizationId, onClose }: AddContactModalProps) {
  const { form, isSubmitting, handleAdd } = useAddContactForm(organizationId, onClose);
  const { control } = form;

  return (
    <SimpleModal
      isOpen
      onClose={isSubmitting ? keepOpen : onClose}
      className="max-w-[600px]"
      title={ADD_CONTACT_TITLE}
      contentClassName="flex flex-col gap-[var(--spacing-system-lf)]"
      footer={
        <div className="grid flex-1 grid-cols-2 gap-[var(--spacing-system-lf)]">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="button" onClick={handleAdd} disabled={isSubmitting} loading={isSubmitting}>
            {ADD_CONTACT_TITLE}
          </Button>
        </div>
      }
    >
      {!organizationId && (
        <Controller
          name="customerId"
          control={control}
          render={({ field, fieldState: { error } }) => (
            <CustomerSelect
              label="Customer"
              value={field.value}
              onChange={field.onChange}
              disabled={isSubmitting}
              invalid={!!error}
              error={error?.message}
            />
          )}
        />
      )}
      <ContactTextField
        control={control}
        name="name"
        label="Full Name"
        placeholder="First and last name"
        disabled={isSubmitting}
        required
      />
      <ContactTextField
        control={control}
        name="email"
        label="Email (optional)"
        placeholder="name@company.com"
        disabled={isSubmitting}
      />
      <AddContactPhones control={control} disabled={isSubmitting} />
      <ContactTextField
        control={control}
        name="jobTitle"
        label="Job Title (optional)"
        placeholder="Job title"
        disabled={isSubmitting}
      />
      <ContactNotesField
        control={control}
        disabled={isSubmitting}
        label="Notes (optional)"
        placeholder="Add a note"
        compact
      />
    </SimpleModal>
  );
}
