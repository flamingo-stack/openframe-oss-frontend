import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Knowledge Base') };

/** RBAC (CU-17tkuw6b73x): the Knowledge Base pages need View on Knowledge base; anyone else sees an access message (`AreaGate`). */
export default function KnowledgeBaseLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="KNOWLEDGE_BASE_VIEW">{children}</AreaGate>;
}
