'use client';

import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import type { ContextItemsProps } from './items-shared';
import { MdmProfileItemsList } from './mdm-profile-items-list';

export function MdmProfileItems(props: ContextItemsProps) {
  const enabled = useWindowsMdmProfilesGate() === 'on';
  return enabled ? <MdmProfileItemsList {...props} /> : null;
}
