'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { NewOsPolicyView } from '../../../components/os-updates/policy/new-os-policy-view';
import { OS_SETTINGS_PARENTS } from '../../../components/os-updates/shared/os-column-parents';
import { useOsPatchingPageGate } from '../../../components/os-updates/shared/use-os-patching-gate';
import { SoftwarePageShell } from '../../../components/shared/software-page-shell';

export default function SoftwareOsPolicyNewPage() {
  const gate = useOsPatchingPageGate();
  useColumnParents(OS_SETTINGS_PARENTS);
  return (
    <SoftwarePageShell
      title="New Policy"
      errorMessage="Couldn't load the policy form."
      listHref={routes.software.osSettings}
    >
      <TableLayoutScope>
        <NewOsPolicyView loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
