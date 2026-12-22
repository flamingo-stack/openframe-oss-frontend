import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): Guardrails & AI Settings need View on Settings; anyone else sees an access message (`AreaGate`). */
export default function SettingsAiSettingsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SETTINGS_VIEW">{children}</AreaGate>;
}
