'use client';

import { useState } from 'react';

/**
 * A key for a dialog's form, new at each opening: closing keeps the old form on screen through the animation, opening
 * starts an empty one. 0 until the first opening, when there is nothing to draw.
 */
export function useOpeningKey(isOpen: boolean): number {
  const [opening, setOpening] = useState({ count: 0, isOpen: false });
  if (opening.isOpen !== isOpen) setOpening({ count: opening.count + (isOpen ? 1 : 0), isOpen });
  return opening.count;
}
