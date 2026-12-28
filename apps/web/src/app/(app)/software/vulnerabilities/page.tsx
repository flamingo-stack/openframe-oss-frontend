'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { SoftwarePageShell } from '../components/shared/software-page-shell';
import { SOFTWARE_SECTIONS } from '../components/shared/software-sections';
import { useSoftwareManagementGate } from '../components/shared/use-software-management-gate';
import { VulnerabilityListView } from '../components/vulnerability-list/vulnerability-list-view';

export default function SoftwareVulnerabilitiesPage() {
  const gate = useSoftwareManagementGate();

  return (
    <SoftwarePageShell
      section="vulnerabilities"
      title={SOFTWARE_SECTIONS.vulnerabilities.label}
      errorMessage="Couldn't load vulnerabilities."
    >
      <TableLayoutScope>
        <VulnerabilityListView loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
