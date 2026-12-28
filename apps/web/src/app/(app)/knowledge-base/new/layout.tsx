import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a page that only creates an article needs Manage on Knowledge base (`AreaGate`).
 */
export default function NewArticleLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="KNOWLEDGE_BASE_MANAGE">{children}</AreaGate>;
}
