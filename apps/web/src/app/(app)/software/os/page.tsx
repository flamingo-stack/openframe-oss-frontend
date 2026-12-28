'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { OsUpdatesView } from '../components/os-updates/overview/os-updates-view';
import { useOsPatchingPageGate } from '../components/os-updates/shared/use-os-patching-gate';
import { SoftwarePageShell } from '../components/shared/software-page-shell';
import { SOFTWARE_SECTIONS } from '../components/shared/software-sections';

export default function SoftwareOsPage() {
  const gate = useOsPatchingPageGate();
  return (
    <SoftwarePageShell section="os" title={SOFTWARE_SECTIONS.os.label} errorMessage="Couldn't load OS updates.">
      <TableLayoutScope>
        <OsUpdatesView loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
