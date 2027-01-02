'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadError, LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams, useContentMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { notFound } from 'next/navigation';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { useRowDialog } from '@/app/components/shared/use-row-dialog';
import { useHeldPermissions, useOwnRoleId, usePermissionGate, useRolesGate } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { useDiscardQuestion } from '../hooks/use-discard-question';
import { useRoleDraft } from '../hooks/use-role-draft';
import { useRoles } from '../hooks/use-roles';
import { LOADING_DATA } from '../utils/loading-form';
import { createProblem, editorOf, limitReached } from '../utils/role-access';
import type { RoleRecord } from '../utils/role-record';
import { DeleteRoleDialog } from './delete-role-dialog';
import { DiscardChangesDialog } from './discard-changes-dialog';
import { NewRoleModal } from './new-role-modal';
import { RoleEditor } from './role-editor';
import { RoleList } from './role-list';

const ROLES_TITLE = 'Roles';

/**
 * `/settings/roles` (RBAC, CU-17tkuw6b73y): the tenant's roles, and the one in `?role=` in the editor beside them. On a
 * narrow page the list and the role are two views: the role once one is picked.
 */
export function RolesView() {
  const gate = useRolesGate();
  if (gate === 'off') notFound();

  const manage = usePermissionGate('USERS_AND_ROLES_MANAGE');
  const canManage = manage === 'allowed';
  const { data, isLoading, refetch } = useRoles(gate === 'on' && manage !== 'loading', canManage);
  const edits = useRoleDraft(data?.roles ?? null, refetch);
  const { question, leave, mayLeave, cancel, confirm } = useDiscardQuestion(edits);
  const { dialog, open, close } = useRowDialog<RoleRecord | null, 'new' | 'delete'>();
  const { params, setParam } = useApiParams({ role: { type: 'string', default: '' } });
  const held = useHeldPermissions();
  const ownRoleId = useOwnRoleId();

  const loading = data === null && (isLoading || gate === 'loading' || manage === 'loading');
  const { roles, sections, hiddenAreas, grantable, rules } = data ?? LOADING_DATA;
  const editor = editorOf([...sections.flatMap(section => section.areas), ...hiddenAreas], held, {
    canManage,
    ownRoleId,
    grantable,
  });
  const opened = roles.find(({ id }) => id === params.role);
  const selected = edits.changedRole ?? opened ?? roles.find(role => !role.locked) ?? roles[0];
  // Which of the two views a narrow page is on. Until the roles are read, whatever `?role=` names.
  const showsRole = opened !== undefined || (loading && params.role !== '');
  // There the role is a page of its own, under the list.
  const underList = useContentMdUp() === false && opened !== undefined;
  const list = routes.settings.roles();
  useColumnParents(
    underList
      ? [
          {
            label: ROLES_TITLE,
            href: list,
            onClick: event => {
              event.preventDefault();
              setParam('role', '');
            },
          },
        ]
      : [],
    {
      current: underList ? selected?.name : undefined,
      // A breadcrumb asks about unsaved changes too, as picking another role does. The list keeps them and asks nothing.
      onLeave: href => href === list || mayLeave(),
    },
  );
  const cannotCreate = data ? createProblem(roles, editor) : undefined;
  // Said only to those who could make a role.
  const limit = canManage ? limitReached(roles) : null;

  const show = (id: string) => setParam('role', id, { history: params.role ? 'replace' : 'push' });
  const select = (id: string) => {
    if (id === selected?.id) show(id);
    else leave(() => show(id));
  };

  return (
    <>
      <PageLayout
        title={ROLES_TITLE}
        subtitle="Who may do what. A person has one role; what they reach is the role’s levels within their customers."
        breadcrumbs={[]}
        actions={[
          {
            label: 'New role',
            icon: <PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />,
            variant: 'outline',
            onClick: () => leave(() => open(null, 'new')),
            disabled: data === null,
            requires: { met: cannotCreate === undefined, reason: cannotCreate ?? '' },
          },
        ]}
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      >
        {limit && <AttentionAlert variant="warning" title={limit.title} description={limit.description} />}
        {data === null && !loading ? (
          <LoadError message="Couldn't load the roles." onRetry={() => void refetch()} />
        ) : (
          <LoadingWhen
            loading={loading}
            label="Loading roles"
            className="grid items-start gap-[var(--spacing-system-l)] content-md:grid-cols-[15rem_minmax(0,1fr)] content-lg:grid-cols-[18rem_minmax(0,1fr)]"
          >
            <div className={cn(showsRole && 'hidden content-md:block')}>
              <RoleList
                roles={roles}
                selectedId={selected?.id ?? ''}
                changedId={edits.changedRole?.id ?? null}
                onSelect={select}
              />
            </div>
            {selected && (
              <div
                className={cn(
                  'flex min-w-0 flex-col gap-[var(--spacing-system-m)]',
                  !showsRole && 'hidden content-md:flex',
                )}
              >
                <RoleEditor
                  key={selected.id}
                  role={selected}
                  data={{ roles, sections, hiddenAreas, grantable, rules }}
                  editor={editor}
                  edits={edits}
                  onDuplicate={() => leave(() => open(selected, 'new'))}
                  onDelete={() => open(selected, 'delete')}
                />
              </div>
            )}
          </LoadingWhen>
        )}
      </PageLayout>

      <NewRoleModal
        isOpen={dialog?.kind === 'new' && dialog.isOpen}
        onClose={close}
        copied={dialog?.row ?? null}
        roles={roles}
        grantable={grantable}
        hiddenAreas={hiddenAreas}
        onCreated={id => {
          show(id);
          void refetch();
        }}
        onRefused={() => void refetch()}
      />
      {dialog?.kind === 'delete' && dialog.row && (
        <DeleteRoleDialog
          role={dialog.row}
          isOpen={dialog.isOpen}
          onClose={close}
          onDeleted={() => {
            edits.discard();
            setParam('role', '');
          }}
          onRefused={() => void refetch()}
        />
      )}
      {question && (
        <DiscardChangesDialog
          isOpen={question.isOpen}
          roleName={question.roleName}
          changes={question.changes}
          onCancel={cancel}
          onDiscard={confirm}
        />
      )}
    </>
  );
}
