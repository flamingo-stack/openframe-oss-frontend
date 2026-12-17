'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { OsPolicyForm } from '../../../components/os-updates/policy/os-policy-form';
import { NEW_POLICY_VALUES } from '../../../components/os-updates/policy/os-policy-schema';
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
        <OsPolicyForm policyId={null} initialValues={NEW_POLICY_VALUES} loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
