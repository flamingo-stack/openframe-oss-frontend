import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the Employees pages need View on Users and roles; anyone else sees an access message (`AreaGate`). */
export default function SettingsEmployeesLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="USERS_AND_ROLES_VIEW">{children}</AreaGate>;
}
