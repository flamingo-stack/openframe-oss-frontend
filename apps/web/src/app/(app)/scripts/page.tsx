'use client';

import { AreaGate } from '@/app/components/access/area-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import { ScriptsTable } from './script/components/scripts-table';
import { ScriptsTabNavigation } from './shared/components/scripts-tabs';

/**
 * The script library. Its own gate rather than the `/scripts` segment's: the schedules and runs under it need Script
 * runs, not Script library (RBAC, CU-17tkuw6b73x), so each sub-route carries its own `AreaGate`.
 */
export default function ScriptsPage() {
  return (
    <AreaGate permission="SCRIPT_LIBRARY_VIEW">
      <div className="flex w-full flex-col">
        <ScriptsTabNavigation activeTab="list" />
        <ContentErrorBoundary title="Scripts" message="Couldn't load scripts.">
          <ScriptsTable />
        </ContentErrorBoundary>
      </div>
    </AreaGate>
  );
}
