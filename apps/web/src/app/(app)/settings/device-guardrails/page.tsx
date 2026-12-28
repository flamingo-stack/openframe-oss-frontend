'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import { EditLinkGate } from '@/app/components/access/edit-link-gate';
import { isSaasTenantMode } from '@/lib/app-mode';
import { routes } from '@/lib/routes';
import { DeviceGuardrailsView } from './device-guardrails-view';

/**
 * Settings › Device Guardrails (`DeviceGuardrailsView`), a SaaS tenant's Settings card of its own, shown while
 * `remote-access-approval` is on, as the tab was. With the flag off the address opens Settings, which then has no card
 * for it. Until the flag answers the page draws itself in its loading state and goes nowhere: a wrong early answer
 * would send it away for good.
 *
 * An OSS tenant keeps the Settings card's Device Guardrails tab: the address opens that tab, in its edit form when
 * asked (`?edit=true`). That form needs Settings Manage and every customer (RBAC, `EditLinkGate`).
 */
export default function DeviceGuardrailsPage() {
  const router = useRouter();
  const edit = useSearchParams().get('edit') === 'true';
  const gate = useRemoteAccessApprovalGate();

  const away = !isSaasTenantMode()
    ? routes.settings.aiSettings({ tab: 'device-guardrails', edit: edit || undefined })
    : gate === 'off'
      ? routes.settings.root()
      : null;

  useEffect(() => {
    if (away) router.replace(away);
  }, [away, router]);

  if (away) return null;
  return (
    <EditLinkGate permission="SETTINGS_MANAGE">
      <DeviceGuardrailsView loading={gate === 'loading'} />
    </EditLinkGate>
  );
}
