import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): Branding needs View on Settings, as its card does; anyone else sees an access message. */
export default function SettingsBrandingLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SETTINGS_VIEW">{children}</AreaGate>;
}
