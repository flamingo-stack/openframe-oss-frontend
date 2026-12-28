'use client';

import { ActionsMenuDropdown, type ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { NO_ITEMS } from './no-next-page';

/**
 * A row's "…" while its list is read: the loaded row's own trigger, drawn for real and inert, so the button is in its
 * place before the row's actions are known. `trigger` is the loaded menu's `customTrigger` (a grid table's bare button).
 * Only for a list whose loaded rows have a menu.
 */
export function RowMenuPending({ trigger }: { trigger?: ReactNode }) {
  return <ActionsMenuDropdown loading groups={NO_ITEMS} customTrigger={trigger} />;
}

/** {@link RowMenuPending} as a columns builder's row renderer, for a list whose menu has its default trigger. */
export const renderRowMenuPending = (): ReactNode => <RowMenuPending />;

/**
 * A page header's `menuActions` while its record is read. The header draws its "…" only for a menu that holds
 * something; the trigger is inert there, so the one item is never shown.
 */
export const PENDING_PAGE_MENU: ActionsMenuGroup[] = [{ items: [{ id: 'pending', label: 'Loading' }] }];
