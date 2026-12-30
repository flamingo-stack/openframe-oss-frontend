'use client';

import { InfoCircleIcon, PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, InertWhileLoading, TextHold } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { aiSettingsHref } from '@/lib/ai-settings-href';
import { routes } from '@/lib/routes';

const DEFAULTS_TITLE = 'Using Default Settings';
const DEFAULTS_TEXT = 'This customer follows guardrails defaults.';

/**
 * Says which of the guardrails are the customer's own, and leads to where they are changed. One row from `content-sm`:
 * a tablet's content is narrower than `content-md`, and its frame (Figma 6195:310427) keeps the button at the end.
 */
export function GuardrailsBanner({
  organizationId,
  customerName,
  loading,
  own,
  showsMessage,
  total,
}: {
  organizationId: string;
  customerName: string;
  loading: boolean;
  /** The names of the guardrails the customer has its own value for. */
  own: readonly string[];
  /** The lock screen message is on the card. */
  showsMessage: boolean;
  /** How many guardrails the card shows. */
  total: number;
}) {
  const router = useRouter();
  const isCustom = own.length > 0;
  const customText = `${customerName} has its own ${own.join(' and ')}.${
    own.length < total ? ' Other device guardrails follow the defaults.' : ''
  }`;
  // The defaults page holds the permission alone (OpenFrame's lock screen text is fixed), so with the message on the
  // card the button leads to the customer, where both are set.
  const editsDefaults = !isCustom && !showsMessage;
  // RBAC: the defaults live in Settings and every customer shares them, the customer's own values are on its edit page;
  // drawn disabled with the reason.
  const manageDefaults = useEveryCustomerRequirement('SETTINGS_MANAGE');
  const manageCustomers = usePermissionRequirement('CUSTOMERS_MANAGE');
  const requires = editsDefaults ? manageDefaults : manageCustomers;
  const buttonLabel = editsDefaults ? 'Edit Default Guardrails' : 'Edit Guardrails';

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-panel p-[var(--spacing-system-m)] content-sm:flex-row content-sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-m)]">
        <InfoCircleIcon className="size-4 shrink-0 text-ods-text-secondary content-sm:size-5" />
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <p className="text-ods-text-primary text-h3">
            {loading ? <TextHold>{DEFAULTS_TITLE}</TextHold> : isCustom ? 'Custom settings' : DEFAULTS_TITLE}
          </p>
          <p className="break-words text-ods-text-secondary text-h6">
            {loading ? <TextHold>{DEFAULTS_TEXT}</TextHold> : isCustom ? customText : DEFAULTS_TEXT}
          </p>
        </div>
      </div>
      {/* What it says and where it leads follow from the values, so it is held with them. */}
      <InertWhileLoading loading={loading} className="contents">
        <RequirementTooltip requires={requires} className="w-full shrink-0 content-sm:w-auto">
          <Button
            variant="outline"
            onClick={() =>
              router.push(
                editsDefaults
                  ? aiSettingsHref({ tab: 'device-guardrails', edit: true })
                  : routes.customers.edit(organizationId, { tab: 'device-guardrails' }),
              )
            }
            disabled={isUnmet(requires)}
            leftIcon={editsDefaults ? <PenEditIcon className="size-5 text-ods-text-secondary" /> : undefined}
            className="w-full shrink-0 content-sm:w-auto"
          >
            {loading ? <TextHold>{buttonLabel}</TextHold> : buttonLabel}
          </Button>
        </RequirementTooltip>
      </InertWhileLoading>
    </div>
  );
}
