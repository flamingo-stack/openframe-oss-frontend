'use client';
'use no memo';

import { Button, ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller } from 'react-hook-form';
import { CustomerSelect } from '@/app/(app)/cloud-tenant-management/components/tenant-form/customer-select';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { ContactNotesField, ContactTextField } from '../user-edit/contact-fields';
import { PhonesField } from '../user-edit/phones-field';
import { ADD_CONTACT_TITLE } from './add-contact-form';
import { useAddContactForm } from './use-add-contact-form';

interface AddContactModalProps {
  /** A customer's Users tab: the contact is that customer's. Absent on `/users`, where the form asks. */
  organizationId?: string;
  onClose: () => void;
}

/**
 * Add Contact (prototype tab 1): a person with no account, such as a vendor or a shared front-desk phone. Mounted only
 * while open, so every opening starts from an empty form.
 */
export function AddContactModal({ organizationId, onClose }: AddContactModalProps) {
  const { form, isSubmitting, handleAdd } = useAddContactForm(organizationId, onClose);
  const { control } = form;

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>{ADD_CONTACT_TITLE}</ModalV2Title>
          <p className="mt-1 text-ods-text-secondary text-h6">
            A person with no account, such as a vendor or a shared phone. Everything here is kept in OpenFrame.
          </p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-lf)]"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="button" onClick={handleAdd} disabled={isSubmitting} loading={isSubmitting}>
            {ADD_CONTACT_TITLE}
          </Button>
        </>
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
        label="Name"
        placeholder="Enter Name"
        disabled={isSubmitting}
        required
      />
      <ContactTextField
        control={control}
        name="jobTitle"
        label="Job Title"
        placeholder="Enter Job Title"
        disabled={isSubmitting}
      />
      <ContactTextField
        control={control}
        name="email"
        label="Email"
        placeholder="name@company.com"
        disabled={isSubmitting}
      />
      <PhonesField control={control} disabled={isSubmitting} />
      <ContactNotesField control={control} disabled={isSubmitting} />
    </SimpleModal>
  );
}
