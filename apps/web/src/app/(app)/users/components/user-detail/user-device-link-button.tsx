'use client';

import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';

/**
 * Link a record to an OpenFrame device. The backend's `linkDirectoryDevice` asks for Manage on Cloud tenants (RBAC,
 * CU-17tkuw6b73x), like every other write on the user pages: without it the button is drawn disabled with the reason.
 * `grid`: the button's form in a grid table's action column, the 40px button with no border or fill of its own (the
 * shared `OpenRowButton`'s grid form).
 */
export function UserDeviceLinkButton({
  name,
  onClick,
  grid = false,
}: {
  name: string;
  onClick: () => void;
  grid?: boolean;
}) {
  const requires = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={requires}>
        <Button
          variant={grid ? 'transparent' : 'outline'}
          size="icon"
          onClick={onClick}
          disabled={isUnmet(requires)}
          leftIcon={<Link01Icon className="h-5 w-5" />}
          aria-label={`Link ${name}`}
          className={grid ? 'size-10 border-0 md:size-10' : 'bg-ods-card'}
        />
      </RequirementTooltip>
    </div>
  );
}
