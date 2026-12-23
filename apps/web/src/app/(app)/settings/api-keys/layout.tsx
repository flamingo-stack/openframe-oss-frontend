import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the API keys pages need View on API keys; anyone else sees an access message (`AreaGate`). */
export default function SettingsApiKeysLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="API_KEYS_VIEW">{children}</AreaGate>;
}
