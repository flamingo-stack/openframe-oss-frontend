import { describe, expect, it } from 'vitest';
import { MdmStatus } from '@/generated/schema-enums';
import { deviceHeaderStatus } from './device-header-status';

describe('deviceHeaderStatus', () => {
  it('puts a managed device in the subtitle instead of a tag, in the lifecycle display', () => {
    for (const status of ['MANAGED', 'ONLINE', 'offline']) {
      expect(deviceHeaderStatus(status, 'lifecycle', 'Updated 41 days ago')).toEqual({
        tag: false,
        subtitle: 'Managed · Updated 41 days ago',
      });
    }
    expect(deviceHeaderStatus('MANAGED', 'lifecycle', undefined)).toEqual({ tag: false, subtitle: 'Managed' });
  });

  it("says Wiped in Managed's place on a PC wiped through MDM, and only on it", () => {
    expect(deviceHeaderStatus('MANAGED', 'lifecycle', 'Updated 16h ago', MdmStatus.WIPED)).toEqual({
      tag: false,
      subtitle: 'Wiped · Updated 16h ago',
    });
    expect(deviceHeaderStatus('MANAGED', 'lifecycle', undefined, MdmStatus.WIPED).subtitle).toBe('Wiped');
    for (const status of [MdmStatus.ENROLLED, MdmStatus.LOCKED, MdmStatus.WIPE_PENDING, null, undefined]) {
      expect(deviceHeaderStatus('MANAGED', 'lifecycle', 'Updated 16h ago', status).subtitle).toBe(
        'Managed · Updated 16h ago',
      );
    }
  });

  it('leaves the tag and the subtitle of a wiped PC that is no longer managed, or in the legacy display', () => {
    const plain = { tag: true, subtitle: 'Updated 16h ago' };
    expect(deviceHeaderStatus('ARCHIVED', 'lifecycle', 'Updated 16h ago', MdmStatus.WIPED)).toEqual(plain);
    expect(deviceHeaderStatus('MANAGED', 'legacy', 'Updated 16h ago', MdmStatus.WIPED)).toEqual(plain);
  });

  it('keeps the tag for every other status', () => {
    for (const status of ['PENDING', 'PENDING_DELETION', 'DELETED', 'ARCHIVED', null, undefined]) {
      expect(deviceHeaderStatus(status, 'lifecycle', 'Updated 1 hour ago')).toEqual({
        tag: true,
        subtitle: 'Updated 1 hour ago',
      });
    }
  });

  it('keeps the tag and the plain subtitle in the legacy display', () => {
    expect(deviceHeaderStatus('MANAGED', 'legacy', 'Updated 1 hour ago')).toEqual({
      tag: true,
      subtitle: 'Updated 1 hour ago',
    });
    expect(deviceHeaderStatus('ONLINE', 'legacy', undefined)).toEqual({ tag: true, subtitle: undefined });
  });
});
