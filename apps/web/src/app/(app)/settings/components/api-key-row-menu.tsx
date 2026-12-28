'use client';

import {
  BannedIcon,
  CheckCircleIcon,
  EyeIcon,
  PenEditIcon,
  Refresh02VrIcon,
  TrashIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ActionsMenuDropdown, type ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import { canDelete, canRegenerate, isDisabledBySystem } from '../utils/api-key-status';

const MENU_ICON = 'w-6 h-6 text-ods-text-secondary';
/** No color class: `danger` paints label and icon via currentColor. */
const DANGER_ICON = 'h-6 w-6';

interface ApiKeyRowMenuProps {
  apiKey: ApiKeyRecord;
  onDetails: (apiKey: ApiKeyRecord) => void;
  onEdit: (apiKey: ApiKeyRecord) => void;
  onRegenerate: (apiKey: ApiKeyRecord) => void;
  onDisable: (apiKey: ApiKeyRecord) => void;
  onEnable: (apiKey: ApiKeyRecord) => void;
  /** Left out while roles are not drawn: the menu then has no Delete. */
  onDelete?: (apiKey: ApiKeyRecord) => void;
}

/** A key's actions. */
export function ApiKeyRowMenu({
  apiKey,
  onDetails,
  onEdit,
  onRegenerate,
  onDisable,
  onEnable,
  onDelete,
}: ApiKeyRowMenuProps) {
  const actions: ActionsMenuItem[] = [
    { id: 'edit', label: 'Edit', icon: <PenEditIcon className={MENU_ICON} />, onClick: () => onEdit(apiKey) },
  ];
  if (canRegenerate(apiKey)) {
    actions.push({
      id: 'regenerate',
      label: 'Regenerate',
      icon: <Refresh02VrIcon className={MENU_ICON} />,
      onClick: () => onRegenerate(apiKey),
    });
  }
  // A key the system disabled is never enabled again, and there is nothing left to disable.
  if (!isDisabledBySystem(apiKey)) {
    actions.push(
      apiKey.enabled
        ? {
            id: 'disable',
            label: 'Disable',
            icon: <BannedIcon className={DANGER_ICON} />,
            danger: true,
            onClick: () => onDisable(apiKey),
          }
        : {
            id: 'enable',
            label: 'Enable',
            icon: <CheckCircleIcon className={MENU_ICON} />,
            onClick: () => onEnable(apiKey),
          },
    );
  }
  if (onDelete && canDelete(apiKey)) {
    actions.push({
      id: 'delete',
      label: 'Delete',
      icon: <TrashIcon className={DANGER_ICON} />,
      danger: true,
      onClick: () => onDelete(apiKey),
    });
  }
  return (
    <ActionsMenuDropdown
      groups={[
        {
          items: [
            {
              id: 'details',
              label: 'Details',
              icon: <EyeIcon className={MENU_ICON} />,
              onClick: () => onDetails(apiKey),
            },
          ],
        },
        { items: actions },
      ]}
    />
  );
}
