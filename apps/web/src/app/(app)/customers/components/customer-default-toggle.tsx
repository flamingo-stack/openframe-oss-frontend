'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button, CheckboxBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

interface CustomerDefaultToggleProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The trailing button ("Edit Default Guardrails") and where it leads: the tenant default, in Settings' edit mode. */
  editLabel: string;
  editHref: string;
  /** Settings Manage (`usePermissionRequirement`, RBAC): unmet, the box and the button are disabled with the reason. */
  requires?: ActionRequirement;
}

/**
 * The "Use the default …" row of the customer edit page's AI blocks: checked, the customer inherits the tenant default;
 * its button opens that default for editing.
 */
export function CustomerDefaultToggle({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  editLabel,
  editHref,
  requires,
}: CustomerDefaultToggleProps) {
  const router = useRouter();
  const readOnly = isUnmet(requires);
  return (
    <RequirementTooltip requires={requires} className="w-full">
      <CheckboxBlock
        id={id}
        label={label}
        description={description}
        checked={checked}
        onCheckedChange={next => onCheckedChange(Boolean(next))}
        disabled={readOnly}
        trailing={
          <Button
            type="button"
            variant="outline"
            onClick={e => {
              // The row is a label: without this the click would also toggle the box.
              e.preventDefault();
              router.push(editHref);
            }}
            disabled={readOnly}
            leftIcon={<PenEditIcon className="size-5 text-ods-text-secondary" />}
            className="w-full content-md:w-auto"
          >
            {editLabel}
          </Button>
        }
      />
    </RequirementTooltip>
  );
}
