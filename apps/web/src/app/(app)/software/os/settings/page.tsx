'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { OsSettingsView } from '../../components/os-updates/settings/os-settings-view';
import { OS_SETTINGS_TITLE, OS_UPDATES_PARENTS } from '../../components/os-updates/shared/os-column-parents';
import { useOsPatchingPageGate } from '../../components/os-updates/shared/use-os-patching-gate';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';

export default function SoftwareOsSettingsPage() {
  const gate = useOsPatchingPageGate();
  useColumnParents(OS_UPDATES_PARENTS);
  return (
    <SoftwarePageShell
      title={OS_SETTINGS_TITLE}
      errorMessage="Couldn't load the OS update settings."
      listHref={routes.software.os}
    >
      <TableLayoutScope>
        <OsSettingsView loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
