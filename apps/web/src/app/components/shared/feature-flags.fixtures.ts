import type { FeatureFlagName } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

/**
 * The server's answer for several flags at once. `setFlags` replaces the whole map, so flags a screen reads together
 * (the table flag and its own) are answered in one call: answering them one by one keeps only the last. A flag left
 * out reads as off; `setTableGridFlag('loading')` is the state before any answer.
 */
export function answerFeatureFlags(answers: Partial<Record<FeatureFlagName, boolean>>): void {
  const store = useFeatureFlagsStore.getState();
  store.reset();
  store.setFlags(Object.entries(answers).map(([name, enabled]) => ({ name, enabled: enabled === true })));
}
