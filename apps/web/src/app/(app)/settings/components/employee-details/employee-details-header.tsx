'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { CrownIcon, PenEditIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { type ActionsMenuGroup, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { employeeDetailsHeader_user$key } from '@/__generated__/employeeDetailsHeader_user.graphql';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { usePermissionRequirement, useRolesGate } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { UserRole } from '@/generated/schema-enums';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { routes } from '@/lib/routes';
import { DeleteAccountModal } from '../delete-account-modal';
import { EditProfileModal } from '../edit-profile-modal';
import { ChangeAccessModal } from '../employees/change-access-modal';
import { EMPLOYEES_TITLE } from '../employees/employees-title';
import { useAccessActionLabel, userActionRequirements } from '../employees/user-action-requirements';
import { TransferOwnershipModal, useCanTransferOwnership } from '../transfer-ownership-modal';
import { ConfirmDeleteUserModal } from './confirm-delete-user-modal';
import { EMPLOYEE_DETAILS_TITLE } from './employee-details-title';

const employeeDetailsHeaderFragment = graphql`
  fragment employeeDetailsHeader_user on User {
    roles
    ...userSummaryFields_user
    ...confirmDeleteUserModal_user
    ...changeAccessModal_user
    ...userActionRequirements_user
  }
`;

type HeaderDialog = 'edit' | 'access' | 'transfer' | 'delete' | 'delete-account';

/**
 * The page title IS the user, with the actions menu. Your own page edits your profile, hands the ownership over (the
 * Owner, with roles drawn) and deletes your account (the same flow as the /settings kebab). Another user's page changes
 * their access (roles drawn) and deletes them, unless the backend would refuse: with roles off that is the owner and a
 * person already deleted. Null for an unknown id, and while the record is read (a loading scope, where the title is its
 * bar): the Back button is drawn either way.
 */
export function EmployeeDetailsHeader({ user }: { user: employeeDetailsHeader_user$key | null }) {
  const loading = useLoadingScope();
  const data = useFragment(employeeDetailsHeaderFragment, user);
  const currentUser = useAuthStore(state => state.user);
  const router = useRouter();
  const handleBack = useSafeBack(routes.settings.employees);
  // The header's breadcrumbs: Settings / <the Employees page's title> / <the user>.
  useColumnParents([{ label: EMPLOYEES_TITLE, href: routes.settings.employees }]);
  const [dialog, setDialog] = useState<HeaderDialog | null>(null);
  const rolesOn = useRolesGate() === 'on';
  const accessLabel = useAccessActionLabel();
  const canTransfer = useCanTransferOwnership();
  // Deleting another user needs Users and roles Manage (RBAC); your own profile and account are yours to change.
  const manage = usePermissionRequirement('USERS_AND_ROLES_MANAGE');
  const backButton = { label: 'Back', onClick: handleBack };

  if (!data) {
    // In a loading scope a read title arrives as '' and the title block draws its bar.
    return <TitleBlock title={loading ? '' : EMPLOYEE_DETAILS_TITLE} backButton={backButton} />;
  }

  const { rawId, name, deleted } = toUserSummary(data);
  const isSelf = currentUser?.id === rawId;
  const closeDialog = () => setDialog(null);

  const ownActions: ActionsMenuGroup[] = [
    {
      items: [
        {
          id: 'edit',
          label: 'Edit Profile',
          icon: <PenEditIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: () => setDialog('edit'),
        },
        ...(canTransfer
          ? [
              {
                id: 'transfer',
                label: 'Transfer Ownership',
                icon: <CrownIcon className="h-5 w-5 text-ods-text-secondary" />,
                onClick: () => setDialog('transfer'),
              },
            ]
          : []),
      ],
      separator: true,
    },
    {
      items: [
        {
          id: 'delete-account',
          label: 'Delete Account',
          icon: <TrashIcon className="h-5 w-5 text-ods-error" />,
          danger: true,
          disabled: deleted,
          onClick: () => setDialog('delete-account'),
        },
      ],
    },
  ];

  // With roles drawn the backend says what may be done to this person, and why not.
  const requires = userActionRequirements(data);
  const othersActions: ActionsMenuGroup[] = [
    ...(rolesOn
      ? [
          {
            items: [
              {
                id: 'access',
                label: accessLabel,
                icon: <PenEditIcon className="h-5 w-5 text-ods-text-secondary" />,
                requires: requires.changeAccess,
                onClick: () => setDialog('access'),
              },
            ],
            separator: true,
          },
        ]
      : []),
    {
      items: [
        {
          id: 'delete',
          label: 'Delete',
          icon: <TrashIcon className="h-5 w-5 text-ods-error" />,
          danger: true,
          disabled: !rolesOn && (deleted || data.roles.includes(UserRole.OWNER)),
          requires: rolesOn ? requires.remove : manage,
          onClick: () => setDialog('delete'),
        },
      ],
    },
  ];

  return (
    <>
      <TitleBlock title={name} backButton={backButton} menuActions={isSelf ? ownActions : othersActions} />
      {isSelf ? (
        <>
          <EditProfileModal isOpen={dialog === 'edit'} onClose={closeDialog} user={currentUser} />
          {canTransfer && <TransferOwnershipModal isOpen={dialog === 'transfer'} onClose={closeDialog} />}
          <DeleteAccountModal
            open={dialog === 'delete-account'}
            onOpenChange={open => {
              if (!open) closeDialog();
            }}
          />
        </>
      ) : (
        <>
          <ChangeAccessModal user={data} isOpen={dialog === 'access'} onClose={closeDialog} />
          <ConfirmDeleteUserModal
            user={data}
            isOpen={dialog === 'delete'}
            onClose={closeDialog}
            onDeleted={() => router.push(routes.settings.employees)}
          />
        </>
      )}
    </>
  );
}
