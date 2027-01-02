'use client';

import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, type PageActionButton, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { recordLevels } from '@/app/components/shared/record-levels';
import { routes } from '@/lib/routes';
import { EditUserView } from './edit-user-view';
import { ProfileEditFields } from './profile-edit-fields';
import { EDIT_PROFILE_TITLE } from './profile-edit-form';
import { ProfileEditRecordLoader, type ProfileEditRecordState } from './profile-edit-record-loader';
import { useProfileEditForm } from './use-profile-edit-form';

const RECORD_LOADING: ProfileEditRecordState = { status: 'loading' };

/**
 * `/users/edit` with `client-identity` on (CONTRACT.md 0.12 §1, `updateProfile`): a person's form, rendered from the
 * first paint and locked until the record seeds it. An id that names no profile is a directory account's ("Edit User"
 * on the account's own actions), and opens today's Edit User.
 */
export function ProfileEditView({ id }: { id: string }) {
  const [state, setState] = useState<ProfileEditRecordState>(RECORD_LOADING);
  if (state.status === 'account') return <EditUserView id={id} />;
  return <ProfileEditPage id={id} state={state} onResolved={setState} />;
}

function ProfileEditPage({
  id,
  state,
  onResolved,
}: {
  id: string;
  state: ProfileEditRecordState;
  onResolved: (state: ProfileEditRecordState) => void;
}) {
  const ready = state.status === 'ready';
  // `record` is the one the form was seeded from, not the latest read: the fields lock by what Save diffs against.
  const { form, record, isSubmitting, handleSave } = useProfileEditForm(ready ? state.record : null);
  const handleBack = useLeavePage(routes.users.details(id));

  const person = ready ? { name: state.record.displayName } : null;

  const actions: PageActionButton[] = [
    { label: 'Cancel', onClick: handleBack, variant: 'outline', showOnlyMobile: true },
    {
      label: 'Save Profile',
      variant: 'accent',
      onClick: handleSave,
      disabled: !ready || !record || isSubmitting,
      loading: isSubmitting,
    },
  ];

  return (
    <PageLayout
      title={EDIT_PROFILE_TITLE}
      breadcrumbs={recordLevels(routes.users.details(id), person, !ready)}
      actions={actions}
      actionsVariant="primary-buttons"
    >
      <ProfileEditRecordLoader id={id} onResolved={onResolved} />
      <LoadingWhen loading={!ready}>
        <ProfileEditFields form={form} record={record} disabled={isSubmitting} />
      </LoadingWhen>
    </PageLayout>
  );
}
