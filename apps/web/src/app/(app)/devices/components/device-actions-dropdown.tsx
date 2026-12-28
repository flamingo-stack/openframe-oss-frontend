'use client';

import type { ActionsMenuGroup, ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { ActionsMenuDropdown } from '@flamingo-stack/openframe-frontend-core';
import { useMemo } from 'react';
import { DEFAULT_ICON_SIZE, useDeviceActionsMenu } from '../hooks/use-device-actions-menu';
import { useMdmMenu } from '../mdm/hooks/use-device-mdm-menu';
import { useRowMdmSource } from '../mdm/hooks/use-row-mdm';
import type { Device } from '../types/device.types';

interface DeviceActionsDropdownProps {
  device: Device;
  context: 'table' | 'detail';
  onActionComplete?: () => void;
  onRunScript?: () => void;
}

export function DeviceActionsDropdown({ device, context, onActionComplete, onRunScript }: DeviceActionsDropdownProps) {
  // Lock Device (or How to Unlock) and Wipe Device, from the table's read of its rows; none outside a device table.
  const mdmMenu = useMdmMenu(device, useRowMdmSource(device), { iconSize: DEFAULT_ICON_SIZE });
  const { items, dialogs } = useDeviceActionsMenu(device, {
    onRunScript,
    onActionComplete,
    navigateOnDestructive: context === 'detail',
    policyContext: context === 'table' ? 'row' : 'page',
    commandsBlockedReason: mdmMenu.commandsBlockedReason,
  });

  const menuGroups = useMemo((): ActionsMenuGroup[] => {
    const groups: ActionsMenuGroup[] = [];
    const actionItems: ActionsMenuItem[] = [];

    // In detail context, Remote Shell/Control/Files are exposed as separate buttons elsewhere.
    if (context === 'table') {
      actionItems.push(items.remoteShell);
      if (items.remoteControl) actionItems.push(items.remoteControl);
      actionItems.push(items.manageFiles);
    }
    actionItems.push(items.runScript);
    if (items.editDisplayName) actionItems.push(items.editDisplayName);
    if (items.reboot) actionItems.push(items.reboot);

    if (actionItems.length > 0) {
      groups.push({ items: actionItems, separator: true });
    }
    if (mdmMenu.items.length > 0) {
      groups.push({ items: mdmMenu.items, separator: true });
    }

    const destructiveItems: ActionsMenuItem[] = [];
    if (items.delete) destructiveItems.push(items.delete);
    if (items.forceDelete) destructiveItems.push(items.forceDelete);

    if (destructiveItems.length > 0) {
      groups.push({ items: destructiveItems });
    }

    return groups;
  }, [context, items, mdmMenu.items]);

  if (menuGroups.length === 0) {
    return null;
  }

  return (
    <div data-no-row-click>
      <ActionsMenuDropdown groups={menuGroups} />
      {dialogs}
      {mdmMenu.dialogs}
    </div>
  );
}
