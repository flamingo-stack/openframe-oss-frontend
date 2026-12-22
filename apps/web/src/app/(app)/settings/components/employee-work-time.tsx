'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { WorkTimeTable } from '@/app/components/shared/work-time-table';
import { useTimeEntryAccess } from '@/app/hooks/use-permission-gate';

export function EmployeeWorkTime({ userId }: { userId: string }) {
  const [addOpen, setAddOpen] = useState(false);
  // RBAC: this employee's entry, so the Owner and Admins, or the employee themself with Time entries Manage.
  const mayAdd = useTimeEntryAccess().canChange(userId);

  return (
    <section className="flex flex-col gap-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]">
      <div className="flex items-center justify-between gap-[var(--spacing-system-m)]">
        <h2 className="text-ods-text-primary text-h2">Employee Work Time</h2>
        {mayAdd && (
          <Button
            variant="outline"
            onClick={() => setAddOpen(true)}
            leftIcon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
          >
            Add Work Time
          </Button>
        )}
      </div>

      <WorkTimeTable showCustomer employeeId={userId} addWorkTimeOpen={addOpen} onAddWorkTimeOpenChange={setAddOpen} />
    </section>
  );
}
