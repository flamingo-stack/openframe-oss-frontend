import { describe, expect, it } from 'vitest';
import { AuditActorType } from '@/generated/schema-enums';
import { auditActorDisplay } from './audit-actor';

describe('auditActorDisplay', () => {
  it('names the person behind Mingo', () => {
    expect(
      auditActorDisplay({ actorType: AuditActorType.MINGO, actorName: 'Mingo', onBehalfOfName: 'Kai Novak' }),
    ).toEqual({
      primary: 'Kai Novak',
      secondary: 'via Mingo',
    });
  });

  it('names the device behind Fae, from the event or the device as it is now', () => {
    expect(auditActorDisplay({ actorType: AuditActorType.FAE, onBehalfOfName: 'NW-LT-0455' })).toEqual({
      primary: 'NW-LT-0455',
      secondary: 'via Fae',
    });
    expect(auditActorDisplay({ actorType: AuditActorType.FAE, device: { hostname: 'nw-lt-0455' } })).toEqual({
      primary: 'nw-lt-0455',
      secondary: 'via Fae',
    });
  });

  it('names a gone device behind Fae or a device agent by its name at the time of the event', () => {
    expect(auditActorDisplay({ actorType: AuditActorType.FAE, device: null, deviceName: 'NW-LT-0455' })).toEqual({
      primary: 'NW-LT-0455',
      secondary: 'via Fae',
    });
    expect(
      auditActorDisplay({ actorType: AuditActorType.DEVICE, device: null, deviceName: ' NW-LT-0455 ' }).primary,
    ).toBe('NW-LT-0455');
    expect(
      auditActorDisplay({
        actorType: AuditActorType.FAE,
        device: { displayName: 'Reception PC' },
        deviceName: 'NW-LT-0455',
      }).primary,
    ).toBe('Reception PC');
  });

  it('names the owner of an API key, else the key', () => {
    expect(
      auditActorDisplay({ actorType: AuditActorType.API_KEY, actorName: 'Zapier key', onBehalfOfName: 'Owen Hart' }),
    ).toEqual({ primary: 'Owen Hart', secondary: 'via API key' });
    expect(auditActorDisplay({ actorType: AuditActorType.API_KEY, actorName: 'Old Zapier key' })).toEqual({
      primary: 'Old Zapier key',
      secondary: null,
    });
  });

  it('shows the hostname for an end user and a device agent', () => {
    expect(auditActorDisplay({ actorType: AuditActorType.END_USER, actorName: 'NW-LT-0455' }).primary).toBe(
      'NW-LT-0455',
    );
    expect(
      auditActorDisplay({ actorType: AuditActorType.DEVICE, device: { displayName: 'Reception PC' } }).primary,
    ).toBe('Reception PC');
  });

  it('marks OpenFrame staff and shows a job by its name', () => {
    expect(auditActorDisplay({ actorType: AuditActorType.STAFF, actorName: 'Noor A.' })).toEqual({
      primary: 'Noor A.',
      secondary: '· OpenFrame staff',
    });
    expect(auditActorDisplay({ actorType: AuditActorType.SYSTEM, actorName: 'Scheduler' }).primary).toBe('Scheduler');
  });

  it('falls back to the email for a user, and to nothing when nothing is stored', () => {
    expect(auditActorDisplay({ actorType: AuditActorType.USER, actorEmail: 'kai@example.com' }).primary).toBe(
      'kai@example.com',
    );
    expect(auditActorDisplay({ actorType: AuditActorType.SYSTEM, actorName: '  ' })).toEqual({
      primary: null,
      secondary: null,
    });
  });
});
