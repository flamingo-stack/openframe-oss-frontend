import type { Instant } from '@/lib/graphql-scalars';

export type ProfileResultRow = {
  key: string;
  profileId: string | null;
  machineId: string;
  name: string;
  customer: { id: string; name: string } | null;
  status: string;
  detail: string | null;
  updatedAt: Instant | null;
  incidentId: string | null;
};
