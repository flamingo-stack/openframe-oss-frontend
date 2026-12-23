import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a page that only edits an article needs Manage on Knowledge base (`AreaGate`).
 */
export default function EditArticleLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="KNOWLEDGE_BASE_MANAGE">{children}</AreaGate>;
}
