'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { isSaasTenantMode } from '@/lib/app-mode';
import { ProfileDetail } from '../profile-detail';
import { PROFILES_HREF } from '../profiles-list';

export default function MdmProfileDetailsPage() {
  const id = useRequiredIdParam(PROFILES_HREF);
  return id && isSaasTenantMode() ? (
    <TableLayoutScope>
      <ProfileDetail id={id} />
    </TableLayoutScope>
  ) : null;
}
