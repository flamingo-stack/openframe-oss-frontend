import { type MingoMemoryTab, TAB_IDS } from '@/lib/routes';
import type { MemoryScopeKind } from '../api/memory-api';
import { PICKABLE_SCOPES } from './memory-presentation';

/** The `layer` param's value for every layer. */
export const ALL_LAYERS = 'all';

/** The list a `tab` param names; Rules for a value nobody wrote. */
export function knownTab(value: string): MingoMemoryTab {
  return TAB_IDS.mingoMemory.find(tab => tab === value) ?? 'rules';
}

/** The layer a `layer` param names; null for all of them. */
export function knownLayer(value: string): MemoryScopeKind | null {
  return PICKABLE_SCOPES.find(scope => scope === value) ?? null;
}
