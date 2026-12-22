'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { WorkTimeTable } from '@/app/components/shared/work-time-table';
import { useTimeEntryRequirements } from '@/app/components/shared/work-time-table/use-time-entry-requirements';

export function EmployeeWorkTime({ userId }: { userId: string }) {
  const [addOpen, setAddOpen] = useState(false);
  // RBAC (the backend's `TimeEntryAccess`): logging time for this employee is what changing an entry of theirs needs.
  const requires = useTimeEntryRequirements().entryOf(userId);

  return (
    <section className="flex flex-col gap-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]">
      <div className="flex items-center justify-between gap-[var(--spacing-system-m)]">
        <h2 className="text-ods-text-primary text-h2">Employee Work Time</h2>
        <RequirementTooltip requires={requires}>
          <Button
            variant="outline"
            onClick={() => setAddOpen(true)}
            disabled={isUnmet(requires)}
            leftIcon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
          >
            Add Work Time
          </Button>
        </RequirementTooltip>
      </div>

      <WorkTimeTable showCustomer employeeId={userId} addWorkTimeOpen={addOpen} onAddWorkTimeOpenChange={setAddOpen} />
    </section>
  );
}
