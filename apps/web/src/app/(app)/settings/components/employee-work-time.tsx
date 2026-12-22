'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { WorkTimeTable } from '@/app/components/shared/work-time-table';
import { useAdminRoleGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { ADMIN_ROLE_REASON } from '@/lib/access';

/**
 * RBAC (the backend's `TimeEntryAccess`): logging time for this employee is open to the Owner and Admins, and to the
 * employee themself with Time entries Manage. Unmet only once the answer is a definite no, so the button never flashes
 * disabled while `/me` is read; with roles off it is met.
 */
function useAddWorkTimeRequirement(userId: string): ActionRequirement | undefined {
  const { me } = useAuthSession();
  const role = useAdminRoleGate();
  const manage = usePermissionRequirement('TIME_ENTRIES_MANAGE');
  if (role !== 'denied') return undefined;
  const self = me?.user?.id ?? me?.user?.userId;
  return self === userId ? manage : { met: false, reason: ADMIN_ROLE_REASON };
}

export function EmployeeWorkTime({ userId }: { userId: string }) {
  const [addOpen, setAddOpen] = useState(false);
  const requires = useAddWorkTimeRequirement(userId);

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
