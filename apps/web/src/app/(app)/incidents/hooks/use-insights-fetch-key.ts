import { useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';

/** The key that reads an incidents page again: after a retry, and after an action changed the incidents lists. */
export function useInsightsFetchKey(): string {
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('insights');
  return `${retryKey}:${changed}`;
}
