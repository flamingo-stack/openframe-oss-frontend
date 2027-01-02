'use client';

import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import {
  LoadingWhen,
  NotFoundError,
  type PageActionButton,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { recordLevels } from '@/app/components/shared/record-levels';
import { routes } from '@/lib/routes';
import { EditUserFields } from './edit-user-fields';
import { EDIT_USER_TITLE } from './edit-user-form';
import { EditUserRecordLoader, type EditUserRecordState } from './edit-user-record-loader';
import { useEditUserForm } from './use-edit-user-form';

const RECORD_LOADING: EditUserRecordState = { status: 'loading' };

/**
 * `/users/edit` (Figma 1040:37391, 1104:3, 1104:87693): the form, rendered from the first paint and locked until the
 * record seeds it. Compiled: it only passes the form down and never reads form state in render.
 */
export function EditUserView({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<EditUserRecordState>(RECORD_LOADING);
  const ready = state.status === 'ready';
  // `record` is the one the form was seeded from, not the latest read: the fields lock by what Save diffs against. It
  // is never cleared, so Save also waits on a read that still finds the user.
  const { form, record, isSubmitting, handleSave } = useEditUserForm(ready ? state.record : null);
  const handleBack = useLeavePage(routes.users.details(id));

  const person = ready ? { name: state.record.displayName } : null;

  const actions: PageActionButton[] = [
    { label: 'Cancel', onClick: handleBack, variant: 'outline', showOnlyMobile: true },
    {
      label: 'Save User',
      variant: 'accent',
      onClick: handleSave,
      disabled: !ready || !record || record.customers.length === 0 || isSubmitting,
      loading: isSubmitting,
    },
  ];

  return (
    <PageLayout
      title={EDIT_USER_TITLE}
      breadcrumbs={recordLevels(routes.users.details(id), person, state.status === 'loading')}
      actions={actions}
      actionsVariant="primary-buttons"
    >
      <EditUserRecordLoader id={id} onResolved={setState} />
      {state.status === 'missing' ? (
        <NotFoundError message="User not found" onHome={() => router.replace(routes.users.list)} />
      ) : (
        <LoadingWhen loading={state.status === 'loading'}>
          <EditUserFields form={form} record={record} disabled={isSubmitting} />
        </LoadingWhen>
      )}
    </PageLayout>
  );
}
