'use client';

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { OsSettingsView } from '../../components/os-updates/settings/os-settings-view';
import { useOsPatchingPageGate } from '../../components/os-updates/shared/use-os-patching-gate';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';

export default function SoftwareOsSettingsPage() {
  const gate = useOsPatchingPageGate();
  return (
    <SoftwarePageShell
      title="Settings"
      errorMessage="Couldn't load the OS update settings."
      listHref={routes.software.os}
    >
      <TableLayoutScope>
        <OsSettingsView loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
