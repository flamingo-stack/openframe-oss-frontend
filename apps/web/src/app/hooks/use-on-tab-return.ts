'use client';

import { useEffect, useEffectEvent } from 'react';

/** Calls `onReturn` each time the tab comes back into view: once per hidden → visible, never while it stays shown. */
export function useOnTabReturn(onReturn: () => void): void {
  const handleReturn = useEffectEvent(onReturn);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') handleReturn();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);
}
