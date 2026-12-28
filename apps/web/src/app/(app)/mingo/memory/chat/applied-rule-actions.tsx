'use client';

import {
  BrainIcon,
  EraserIcon,
  ExternalLinkIcon,
  PenEditIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ActionsMenuDropdown, type ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { useRowDialog } from '@/app/components/shared/use-row-dialog';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { fetchMemoryEntry, type MemoryEntry, memoryQueryKeys } from '../api/memory-api';
import { resolveManageMemoryHref } from '../api/memory-chat-api';
import { MemoryFactModal } from '../components/memory-fact-modal';
import { FORGET_DESCRIPTION, MemoryRemovalDialog } from '../components/memory-removal-dialog';
import { memorySourceDialogId } from '../utils/memory-presentation';

const MENU_ICON = 'size-[var(--icon-size-icon-size)]';

export function AppliedRuleActions({
  entryId,
  dialogId,
  navigate,
}: {
  entryId: string;
  dialogId: string | null;
  navigate: (href: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const manage = usePermissionRequirement('MINGO_MANAGE');
  const { dialog, open, close } = useRowDialog<MemoryEntry, 'edit' | 'forget'>();
  const currentRule = useQuery({
    queryKey: memoryQueryKeys.entry(entryId),
    queryFn: ({ signal }) => fetchMemoryEntry(entryId, signal),
    enabled: menuOpen,
    staleTime: 0,
    retry: false,
  });
  const reading = currentRule.isPending || currentRule.isFetching;
  const entry = reading || currentRule.isError ? null : currentRule.data;
  const sourceDialogId = entry && memorySourceDialogId(entry);
  const items: ActionsMenuItem[] = [];

  if (entry?.allowedActions.includes('EDIT')) {
    items.push({
      id: 'edit',
      label: 'Edit',
      icon: <PenEditIcon className={MENU_ICON} />,
      onClick: () => open(entry, 'edit'),
      requires: manage,
    });
  }
  if (entry?.allowedActions.includes('FORGET')) {
    items.push({
      id: 'forget',
      label: 'Forget',
      icon: <EraserIcon className={MENU_ICON} />,
      onClick: () => open(entry, 'forget'),
      requires: manage,
    });
  }
  if (sourceDialogId) {
    items.push({
      id: 'openSource',
      label: 'Open Original Chat',
      icon: <ExternalLinkIcon className={MENU_ICON} />,
      onClick: () => openMingoDialog(sourceDialogId, { navigate }),
    });
  }
  if (!reading)
    items.push({
      id: 'manageMemory',
      label: 'Manage Memory',
      icon: <BrainIcon className={MENU_ICON} />,
      onClick: () => {
        void resolveManageMemoryHref(dialogId).then(navigate);
      },
    });

  return (
    <>
      <ActionsMenuDropdown
        side="top"
        groups={[{ items }]}
        triggerAriaLabel="Rule actions"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        header={
          menuOpen && (reading || currentRule.isError) ? (
            <p role="status" className="p-[var(--spacing-system-s)] text-ods-text-secondary text-h6">
              {reading ? 'Loading the current rule…' : 'Could not load the current rule.'}
            </p>
          ) : undefined
        }
      />
      {dialog?.kind === 'edit' && (
        <MemoryFactModal
          key={dialog.row.currentRevision.id}
          mode="edit"
          entry={dialog.row}
          dialogId={dialogId ?? undefined}
          isOpen={dialog.isOpen}
          onClose={close}
        />
      )}
      {dialog?.kind === 'forget' && (
        <MemoryRemovalDialog
          key={dialog.row.currentRevision.id}
          entry={dialog.row}
          choice="forget"
          title="Forget rule"
          dialogId={dialogId ?? undefined}
          isOpen={dialog.isOpen}
          onClose={close}
        >
          {() => <p className="text-ods-text-secondary text-h6">{FORGET_DESCRIPTION}</p>}
        </MemoryRemovalDialog>
      )}
    </>
  );
}
