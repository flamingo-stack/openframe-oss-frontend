import { describe, expect, it } from 'vitest';
import { memoryRequestId } from './memory-request-id';

describe('memoryRequestId', () => {
  it('is UUID-shaped however many customers are picked', async () => {
    const customers = Array.from({ length: 50 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`);
    const id = await memoryRequestId([
      'TWluZ29NZW1vcnlSZXZpc2lvbjpmMzZlZjg5Yi0zYThk',
      'RULE',
      'CUSTOMER',
      ...customers,
    ]);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('is the same key for the same choice and a different one for another', async () => {
    const a = await memoryRequestId(['rev-1', 'RULE', 'PERSONAL']);
    expect(await memoryRequestId(['rev-1', 'RULE', 'PERSONAL'])).toBe(a);
    expect(await memoryRequestId(['rev-1', 'NOTE', 'PERSONAL'])).not.toBe(a);
    expect(await memoryRequestId(['rev-1', 'RULE', 'CUSTOMER', 'org-1'])).not.toBe(
      await memoryRequestId(['rev-1', 'RULE', 'CUSTOMER', 'org-2']),
    );
  });
});
