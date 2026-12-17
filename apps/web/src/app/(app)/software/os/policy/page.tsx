'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { EditOsPolicyView } from '../../components/os-updates/policy/edit-os-policy-view';
import { useOsPatchingPageGate } from '../../components/os-updates/shared/use-os-patching-gate';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';

export default function SoftwareOsPolicyPage() {
  const gate = useOsPatchingPageGate();
  const policyId = useRequiredIdParam(routes.software.osSettings);
  if (!policyId) return null;
  return (
    <SoftwarePageShell title="Policy" errorMessage="Couldn't load this policy." listHref={routes.software.osSettings}>
      <TableLayoutScope>
        <EditOsPolicyView policyId={policyId} loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
