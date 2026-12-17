'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { useOsPatchingPageGate } from '../../components/os-updates/shared/use-os-patching-gate';
import { OsUpdateDetailView } from '../../components/os-updates/update-detail/os-update-detail-view';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';

export default function SoftwareOsUpdatePage() {
  const gate = useOsPatchingPageGate();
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
