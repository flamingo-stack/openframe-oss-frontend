'use client';

import { AreaGate } from '@/app/components/access/area-gate';
import { SsoConfigurationTab } from '../components/tabs/sso-configuration';

/**
 * RBAC (CU-17tkuw6b73x): opening the page needs Manage on Settings, on top of the View its layout asks for. The backend
 * answers a provider's configuration with its client secret, so it refuses even the read without Manage.
 */
export default function SsoConfigurationPage() {
  return (
    <AreaGate permission="SETTINGS_MANAGE">
      <SsoConfigurationTab />
    </AreaGate>
  );
}
