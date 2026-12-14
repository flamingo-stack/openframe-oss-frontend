'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { ProfilesTable } from './profiles-table';

export function WindowsProfiles() {
  return (
    <TableLayoutScope>
      <ProfilesTable />
    </TableLayoutScope>
  );
}
