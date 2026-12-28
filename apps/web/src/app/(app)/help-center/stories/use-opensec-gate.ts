'use client';

import { notFound } from 'next/navigation';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';

/**
 * The gate of the security stories' routes: each hands its page `loading` until the flag answers, so the page draws its
 * own loading form and asks for nothing. Only a definitive "off" is not found: `notFound()` throws, and throwing while
 * the flags are unanswered cannot be undone (see `use-feature-flag.ts`).
 */
export function useOpensecGate(): 'loading' | 'on' {
  const gate = useFeatureFlagGate('opensec');
  if (gate === 'off') notFound();
  return gate;
}
