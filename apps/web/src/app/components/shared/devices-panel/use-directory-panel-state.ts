'use client';

import { useEffect } from 'react';
import { useTenantManagementGate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { useDirectoryGateAnswer } from '@/app/(app)/devices/hooks/use-directory-gate';
import { rememberDirectoryColumns, useDirectoryColumnsShownLast } from './devices-directory-columns';

export interface DirectoryPanelState {
  /** USER and SOURCES are drawn (Figma 865:55733, 187:61663), and those filters in the address apply. */
  columns: boolean;
  /** The count is out: the answer that would add two columns is on its way. */
  countOut: boolean;
  /** USER and SOURCES in the loading table: the answer, or while it is out what this browser's last list had. */
  pendingColumns: boolean;
}

/**
 * The devices panel's one read of the directory gate. Only the drawing of the rows waits for it (`DevicesPanelContent`):
 * the list is asked for at once, so the count costs a list that fails no extra time. `withoutDirectory` is the panel's
 * prop of that name: the Trash, which never has the two columns.
 */
export function useDirectoryPanelState(withoutDirectory = false): DirectoryPanelState {
  const { gate, counted } = useDirectoryGateAnswer();
  const flag = useTenantManagementGate();
  const shownLast = useDirectoryColumnsShownLast();
  // Only the count's answer is kept: a failed count says nothing about the tenant, and a flag is read on every visit.
  const answered = !withoutDirectory && counted;
  useEffect(() => {
    if (answered) rememberDirectoryColumns(gate === 'on');
  }, [answered, gate]);
  if (withoutDirectory) return { columns: false, countOut: false, pendingColumns: false };
  return {
    columns: gate === 'on',
    countOut: flag === 'on' && gate === 'loading',
    pendingColumns: gate === 'loading' ? shownLast : gate === 'on',
  };
}
