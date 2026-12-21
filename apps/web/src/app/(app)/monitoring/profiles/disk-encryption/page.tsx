'use client';

import { notFound } from 'next/navigation';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { DiskEncryptionPage } from '../disk-encryption-page';

/** Under the profiles' layout (`windows-mdm-profiles`), and Windows MDM's own (`windows-mdm`) on top. */
export default function DiskEncryptionRoute() {
  const gate = useWindowsMdmGate();
  if (gate === 'off') notFound();
  return gate === 'on' ? (
    <TableLayoutScope>
      <DiskEncryptionPage />
    </TableLayoutScope>
  ) : null;
}
