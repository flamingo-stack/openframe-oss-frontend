'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { ProfileDetail } from '../profile-detail';

export default function MdmProfileDetailsPage() {
  const id = useRequiredIdParam(routes.monitoring.profiles);
  return id ? (
    <TableLayoutScope>
      <ProfileDetail id={id} />
    </TableLayoutScope>
  ) : null;
}
