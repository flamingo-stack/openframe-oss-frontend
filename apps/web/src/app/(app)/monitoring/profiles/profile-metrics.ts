import type { ProfileListItem } from './use-profiles';

const PERCENT_SCALE = 100;

function totalDevices(profile: ProfileListItem): number {
  return profile.verified + profile.verifying + profile.pending + profile.failed;
}

export function profileMetrics(profiles: readonly ProfileListItem[] | undefined) {
  if (!profiles) {
    const unavailable = { value: '—', percentage: undefined };
    return { totalProfiles: '—', verified: unavailable, failed: unavailable, pending: unavailable };
  }
  const counts = profiles.reduce(
    (summary, profile) => ({
      verified: summary.verified + profile.verified,
      total: summary.total + totalDevices(profile),
      failed: summary.failed + profile.failed,
      pending: summary.pending + profile.pending + profile.verifying,
    }),
    { verified: 0, total: 0, failed: 0, pending: 0 },
  );
  const percentage = (count: number) => (counts.total ? Math.round((PERCENT_SCALE * count) / counts.total) : 0);
  return {
    totalProfiles: profiles.length,
    verified: { value: `${counts.verified}/${counts.total}`, percentage: percentage(counts.verified) },
    failed: { value: counts.failed, percentage: percentage(counts.failed) },
    pending: { value: counts.pending, percentage: percentage(counts.pending) },
  };
}
