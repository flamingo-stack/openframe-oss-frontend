'use client';

import {
  BannedIcon,
  CheckCircleIcon,
  KeyIcon,
  PenEditIcon,
  Refresh02VrIcon,
  Send01Icon,
  TrashIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  ActionsMenuDropdown,
  type ActionsMenuItem,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRef } from 'react';
import type { DeliveryFacts, WebhookDialog } from '../../utils/webhook-dialog';
import type { WebhookRow } from '../../utils/webhook-row';

const MENU_ICON = 'w-6 h-6 text-ods-text-secondary';
/** No colour class: `danger` paints the label and the icon. */
const DANGER_ICON = 'h-6 w-6';

/**
 * `opener` gets the focus back when the dialog closes; the focused element when absent. A row's menu names its own
 * button: the menu row that was pressed is gone by then.
 */
export type OpenWebhookDialog = (dialog: WebhookDialog, opener?: HTMLElement | null) => void;

interface WebhookRowMenuProps {
  webhook: WebhookRow;
  delivery: DeliveryFacts;
  /** What every action needs: unmet, each is disabled with the reason. */
  requires: ActionRequirement;
  onOpen: OpenWebhookDialog;
  onEnable: (webhook: WebhookRow) => void;
}

/** A webhook's actions. Enabling applies at once; everything else opens its dialog. */
export function WebhookRowMenu({ webhook, delivery, requires, onOpen, onEnable }: WebhookRowMenuProps) {
  const trigger = useRef<HTMLSpanElement>(null);
  const open = (dialog: WebhookDialog) => onOpen(dialog, trigger.current?.querySelector('button') ?? null);
  const enabled = webhook.state === 'active' || webhook.state === 'failing';
  const items: ActionsMenuItem[] = [
    {
      id: 'edit',
      label: 'Edit',
      icon: <PenEditIcon className={MENU_ICON} />,
      onClick: () => open({ kind: 'edit', webhook, delivery }),
    },
    {
      id: 'test',
      label: 'Send Test Event',
      // The API refuses a test to a webhook that is off.
      description: enabled ? undefined : 'Enable the webhook first',
      disabled: !enabled,
      icon: <Send01Icon className={MENU_ICON} />,
      onClick: () => open({ kind: 'test', webhook, delivery }),
    },
    {
      id: 'secret',
      label: 'Signing Secret',
      icon: <KeyIcon className={MENU_ICON} />,
      onClick: () => open({ kind: 'secret', webhook }),
    },
    {
      id: 'regenerate',
      label: 'Regenerate Secret',
      icon: <Refresh02VrIcon className={MENU_ICON} />,
      onClick: () => open({ kind: 'regenerate', webhook }),
    },
    enabled
      ? {
          id: 'disable',
          label: 'Disable',
          icon: <BannedIcon className={DANGER_ICON} />,
          danger: true,
          onClick: () => open({ kind: 'disable', webhook }),
        }
      : {
          id: 'enable',
          label: 'Enable',
          icon: <CheckCircleIcon className={MENU_ICON} />,
          onClick: () => onEnable(webhook),
        },
    {
      id: 'delete',
      label: 'Delete',
      icon: <TrashIcon className={DANGER_ICON} />,
      danger: true,
      onClick: () => open({ kind: 'delete', webhook }),
    },
  ];
  return (
    <span ref={trigger} className="contents">
      <ActionsMenuDropdown groups={[{ requires, items }]} />
    </span>
  );
}
