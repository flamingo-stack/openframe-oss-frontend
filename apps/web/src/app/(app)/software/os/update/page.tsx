'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { OS_UPDATES_PARENTS } from '../../components/os-updates/shared/os-column-parents';
import { useOsPatchingPageGate } from '../../components/os-updates/shared/use-os-patching-gate';
import { OsUpdateDetailView } from '../../components/os-updates/update-detail/os-update-detail-view';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';

export default function SoftwareOsUpdatePage() {
  const gate = useOsPatchingPageGate();
  useColumnParents(OS_UPDATES_PARENTS);
  const osUpdateId = useRequiredIdParam(routes.software.os);
  if (!osUpdateId) return null;
  return (
    <SoftwarePageShell title="OS Update" errorMessage="Couldn't load this update." listHref={routes.software.os}>
      <TableLayoutScope>
        <OsUpdateDetailView osUpdateId={osUpdateId} loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
