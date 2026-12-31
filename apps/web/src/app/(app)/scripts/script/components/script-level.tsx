'use client';

import { HeaderLevels } from '@/app/components/shared/header-levels';
import { routes } from '@/lib/routes';
import { scriptColumnParent } from './script-column-parent';

interface ScriptLevelProps {
  scriptId: string;
  /** Where the script's read stands; its values once it is ready. */
  record: { status: 'loading' | 'missing' | 'ready'; values?: { name: string } | null };
}

/** The script being edited, as its level in the header's breadcrumbs; none when it is not there. */
export function ScriptLevel({ scriptId, record }: ScriptLevelProps) {
  if (record.status === 'missing') return null;
  const script = record.status === 'ready' ? { name: record.values?.name } : undefined;
  return <HeaderLevels parents={[scriptColumnParent(routes.scripts.details(scriptId), script)]} />;
}
