'use client';

import { RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { routes } from '@/lib/routes';
import { MDM_PROFILE_RECORD_TYPE } from '../context-types';

/** Its page exists only behind the profiles flag: a skeleton until the flag answers, then linked, or with no page. */
export function MdmProfileRecordChip({ id, label }: { id: string; label?: string }) {
  const gate = useWindowsMdmProfilesGate();
  return (
    <RecordChip
      type={MDM_PROFILE_RECORD_TYPE}
      id={id}
      label={label || 'Configuration Profile'}
      href={gate === 'off' ? null : routes.monitoring.profile(id)}
      loading={gate === 'loading'}
    />
  );
}
