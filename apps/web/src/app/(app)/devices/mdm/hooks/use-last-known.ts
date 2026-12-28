'use client';

import { useState } from 'react';

/**
 * The last answer about `machineId` that had an MDM state in it. The device page, its MDM and Security tabs and the
 * Delete dialog read one store record through different queries, so a null from any of them (an HTTP 200 whose
 * `device` or `mdm` failed) empties it for all: on a Windows PC a null says its state could not be read, not that it
 * has none. `answer` is the object Relay returned, which stays the same until its data changes; pass null for one that
 * has no MDM state, or only the fields another query asked for.
 */
export function useLastKnown<T extends object>(machineId: string, answer: T | null): T | null {
  const [known, setKnown] = useState<{ machineId: string; answer: T } | null>(null);
  if (answer && (known?.answer !== answer || known.machineId !== machineId)) setKnown({ machineId, answer });
  return answer ?? (known?.machineId === machineId ? known.answer : null);
}
