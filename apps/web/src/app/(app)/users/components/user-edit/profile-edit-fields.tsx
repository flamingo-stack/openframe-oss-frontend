'use client';
'use no memo';

import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { UseFormReturn } from 'react-hook-form';
import { TenantNotice } from '@/app/(app)/cloud-tenant-management/components/tenant-detail/tenant-notice';
import { AliasesField } from './aliases-field';
import { ContactNotesField, ContactTextField } from './contact-fields';
import type { ContactFormData, LockableContactField } from './contact-form';
import { PhonesField } from './phones-field';
import { ProfileCustomersField } from './profile-customers-field';
import { type ProfileEditRecord, profileEditNotice, profileFieldLocked } from './profile-edit-form';

// Field errors hang below their control out of flow (core `FieldWrapper`): every gap is the 24px that keeps them off
// the next row.
const FIELD_GRID = 'grid grid-cols-1 gap-[var(--spacing-system-lf)] content-md:grid-cols-2 content-lg:grid-cols-3';

interface ProfileEditFieldsProps {
  form: UseFormReturn<ContactFormData>;
  /** Null until the record has seeded the form: the fields stay locked. */
  record: ProfileEditRecord | null;
  /** A write is in flight. */
  disabled: boolean;
}

/**
 * The Edit Profile form (prototype tab 2, "Edit"). A field the directory owns stays visible, read-only, saying where it
 * is changed.
 */
export function ProfileEditFields({ form: { control }, record, disabled }: ProfileEditFieldsProps) {
  const notice = record ? profileEditNotice(record) : null;
  const locked = disabled || !record;
  const fromDirectory = (field: LockableContactField) => !!record && profileFieldLocked(record, field);
  const directoryOf = (field: LockableContactField) => (fromDirectory(field) ? record?.directory : undefined);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-lf)]">
      {notice && (
        <TenantNotice icon={<AlertTriangleIcon size={24} />} title={notice.title} description={notice.description} />
      )}
      <div className={FIELD_GRID}>
        <ContactTextField
          control={control}
          name="name"
          label="Name"
          placeholder="Enter Name"
          disabled={locked}
          directory={directoryOf('name')}
          required
        />
        <ContactTextField
          control={control}
          name="jobTitle"
          label="Job Title"
          placeholder="Enter Job Title"
          disabled={locked}
          directory={directoryOf('jobTitle')}
        />
        <ContactTextField
          control={control}
          name="email"
          label="Email"
          placeholder="name@company.com"
          disabled={locked}
          directory={directoryOf('email')}
        />
      </div>
      <AliasesField control={control} disabled={locked || fromDirectory('aliases')} />
      <PhonesField
        control={control}
        disabled={locked || fromDirectory('phones')}
        directory={record?.directory}
        markAddedByHand
      />
      <ProfileCustomersField
        control={control}
        directoryCustomers={record?.directoryCustomers ?? []}
        directory={record?.directory}
        disabled={locked}
      />
      <ContactNotesField control={control} disabled={locked || fromDirectory('notes')} />
    </div>
  );
}
