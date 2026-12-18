'use client';

import { useEffect } from 'react';
import { recordChipRead } from './record-chip-failures';

/**
 * Put beside the chip's reader, inside its suspense boundary: it commits only once every read of the chip has
 * rendered (a chain of reads included, and a read answered from the store), never after a failure or while loading.
 * Then the record's row of failures ends, so a later failure waits the first wait again.
 */
export function RecordChipRead({ recordKey, fetchKey }: { recordKey: string; fetchKey: number | undefined }) {
  useEffect(() => {
    recordChipRead(recordKey, fetchKey);
  }, [recordKey, fetchKey]);
  return null;
}
