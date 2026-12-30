'use client';

import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';

export function CustomerNames({ ids, fallback }: { ids: readonly string[]; fallback: string }) {
  const { options } = useProfileCustomers(ids);
  const byId = new Map(options.map(option => [option.value, option.label]));
  const names = ids.map(id => byId.get(id)).filter(Boolean);
  return <>{names.length > 0 ? names.join(', ') : fallback}</>;
}
