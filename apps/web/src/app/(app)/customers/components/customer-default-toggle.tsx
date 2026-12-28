'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button, CheckboxBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';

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
 * its button opens that default for editing, which every customer shares: a person limited to some customers may still
 * switch their own customer to it and back, but the button is disabled with the reason.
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
  const editDefault = useEveryCustomerRequirement('SETTINGS_MANAGE');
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
          // The row is a label: without this a click here, on the disabled button too, would also toggle the box.
          <span role="presentation" className="contents" onClick={event => event.preventDefault()}>
            {/* The whole row is disabled: its reason is on the row, not once more here. */}
            <RequirementTooltip requires={readOnly ? undefined : editDefault} className="w-full content-md:w-auto">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push(editHref)}
                disabled={readOnly || isUnmet(editDefault)}
                leftIcon={<PenEditIcon className="size-5 text-ods-text-secondary" />}
                className="w-full content-md:w-auto"
              >
                {editLabel}
              </Button>
            </RequirementTooltip>
          </span>
        }
      />
    </RequirementTooltip>
  );
}
