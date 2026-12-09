import type { MdmProfileStatus } from '@/generated/schema-enums';

type ProfileStatusCounts = Record<'verified' | 'verifying' | 'pending' | 'failed', number>;

/** Each status's count on a profile: complete over the schema's statuses, so a new status cannot miss the total. */
export const statusCountKey = {
  VERIFIED: 'verified',
  VERIFYING: 'verifying',
  PENDING: 'pending',
  FAILED: 'failed',
} as const satisfies Record<MdmProfileStatus, keyof ProfileStatusCounts>;

/** The devices the profile reaches, whatever their status. */
export function profileDeviceTotal(profile: ProfileStatusCounts): number {
  return Object.values(statusCountKey).reduce((total, key) => total + profile[key], 0);
}
