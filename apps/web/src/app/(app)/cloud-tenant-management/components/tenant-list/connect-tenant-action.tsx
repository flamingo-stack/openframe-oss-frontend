'use client';

import { ArrowRightUpIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  type PageActionButton,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';

const CONNECT_TENANT_LABEL = 'Connect Tenant';

/**
 * The "Connect Tenant" split button (Figma 1699-8249): the label opens the connect page in place, the arrow in a new
 * tab, since the flow hands off to someone else's admin console. Connecting needs Cloud tenants Manage (RBAC): unmet,
 * the lib draws the split button disabled whole, but its row in the mobile "…" menu keeps the arrow live, so the arrow
 * is disabled here too.
 */
export function connectTenantAction(requires: ActionRequirement): PageActionButton {
  return {
    label: CONNECT_TENANT_LABEL,
    variant: 'outline',
    href: routes.cloudTenantManagement.new(),
    requires,
    iconAction: {
      icon: <ArrowRightUpIcon className="h-5 w-5" />,
      'aria-label': 'Open Connect Tenant in a new tab',
      href: routes.cloudTenantManagement.new(),
      openInNewTab: true,
      disabled: isUnmet(requires),
    },
  };
}

/**
 * The empty list's Connect Tenant, drawn as the lib's empty state draws its own button (`NoData`), which takes no
 * requirement: without Cloud tenants Manage it is disabled with the reason as its tooltip.
 */
export function ConnectTenantButton() {
  const requires = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  return (
    <RequirementTooltip requires={requires} className="w-full content-md:w-auto">
      <Button
        variant="outline"
        href={routes.cloudTenantManagement.new()}
        disabled={isUnmet(requires)}
        className="w-full content-md:w-auto"
      >
        {CONNECT_TENANT_LABEL}
      </Button>
    </RequirementTooltip>
  );
}
