/**
 * The Security tab's Disk Encryption card, state by state (Figma 6158:251244, 251289, 253144, 257239, 257284), built
 * from what oss-lib main sends: `drive`, `protectors` and the viewer stay empty there until their resolvers land.
 */
import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { asInstant } from '@/lib/graphql-scalars';
import { type DiskEncryptionCardSource, diskEncryptionCard } from './disk-encryption-card';
import { bitLockerProtectorsLabel, diskEncryptionStateLabel } from './mdm-presentation';

const STORED_AT = asInstant('2026-11-20T17:02:00Z');
const VIEWED_AT = asInstant('2026-11-20T16:41:00Z');
const WIPED_AT = asInstant('2026-11-26T18:30:00Z');
const CONTEXT = { deviceName: 'NW-LT-007', organization: 'Summit Law' };

type Encryption = NonNullable<DiskEncryptionCardSource['encryption']>;

function source(
  encryption: Partial<Encryption>,
  rest: Partial<DiskEncryptionCardSource> = {},
): DiskEncryptionCardSource {
  return {
    status: 'ENROLLED',
    wipedAt: null,
    canViewKey: false,
    encryption: {
      state: 'ENCRYPTED',
      bitLockerOn: true,
      error: null,
      drive: null,
      protectors: [],
      keyProtectorId: null,
      recoveryKeyStored: false,
      recoveryKeyStoredAt: null,
      recoveryKeyLastViewedAt: null,
      recoveryKeyLastViewedBy: null,
      ...encryption,
    },
    ...rest,
  };
}

const KEY_STORED: Partial<Encryption> = {
  recoveryKeyStored: true,
  recoveryKeyStoredAt: STORED_AT,
  keyProtectorId: '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77',
};

function rowsOf(card: ReturnType<typeof diskEncryptionCard>) {
  return card?.rows.map(row => [row.label, row.value]);
}

describe('diskEncryptionCard', () => {
  it('draws every row of an encrypted PC whose key OpenFrame holds, with Show', () => {
    const card = diskEncryptionCard(
      source(
        { ...KEY_STORED, protectors: ['TPM', 'RECOVERY_PASSWORD'], drive: 'C:', recoveryKeyLastViewedAt: VIEWED_AT },
        { canViewKey: true },
      ),
      CONTEXT,
    );

    expect(card?.alert).toBeNull();
    expect(card?.description).toBeNull();
    expect(rowsOf(card)).toEqual([
      ['Status', 'Encrypted'],
      ['Drive', 'C: (system drive only)'],
      ['Protectors', 'TPM + recovery password'],
      ['Key ID', '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77'],
      ['Stored', formatDateTime(STORED_AT)],
      ['Required by', 'Disk encryption'],
      ['Last viewed', formatDateTime(VIEWED_AT)],
      ['Recovery key', 'Show'],
    ]);
    expect(card?.rows[0]?.tone).toBe('success');
    expect(card?.rows.find(row => row.label === 'Required by')?.action).toBe('open-disk-encryption');
    expect(card?.rows.at(-1)?.action).toBe('reveal-key');
  });

  it('names the technician beside the time once the backend sends them', () => {
    const card = diskEncryptionCard(
      source({ ...KEY_STORED, recoveryKeyLastViewedAt: VIEWED_AT, recoveryKeyLastViewedBy: 'Kai Novak' }),
      CONTEXT,
    );

    expect(card?.rows.find(row => row.label === 'Last viewed')?.value).toBe(`Kai Novak · ${formatDateTime(VIEWED_AT)}`);
  });

  it('leaves out Protectors while the PC reports none, and the drive defaults to C:', () => {
    const card = diskEncryptionCard(source(KEY_STORED), CONTEXT);

    expect(card?.rows.map(row => row.label)).not.toContain('Protectors');
    expect(card?.rows[1]?.value).toBe('C: (system drive only)');
    expect(card?.rows.find(row => row.label === 'Last viewed')?.value).toBe('—');
  });

  it('draws no Show when the key cannot be viewed', () => {
    const card = diskEncryptionCard(source(KEY_STORED, { canViewKey: false }), CONTEXT);

    expect(card?.rows.map(row => row.label)).not.toContain('Recovery key');
  });

  it('says the key is on its way while OpenFrame verifies it', () => {
    const card = diskEncryptionCard(source({ state: 'VERIFYING' }), CONTEXT);

    expect(card?.description).toBe(
      "OpenFrame doesn't have this device's recovery key yet. The device sends it at its next check-in.",
    );
    expect(rowsOf(card)).toEqual([
      ['Status', 'Verifying'],
      ['Drive', 'C: (system drive only)'],
      ['Key ID', '—'],
      ['Stored', 'Not received yet'],
      ['Required by', 'Disk encryption'],
    ]);
    expect(card?.rows[0]?.tone).toBe('neutral');
  });

  it('puts the PC’s reason above a failed card and keeps its rows to Status, Drive and Required by', () => {
    const card = diskEncryptionCard(source({ state: 'FAILED', error: 'No TPM found', bitLockerOn: false }), CONTEXT);

    expect(card?.alert).toEqual({ variant: 'error', title: "BitLocker couldn't start", description: 'No TPM found' });
    expect(rowsOf(card)).toEqual([
      ['Status', 'Failed'],
      ['Drive', 'C: (system drive only)'],
      ['Required by', 'Disk encryption'],
    ]);
    expect(card?.rows[0]?.tone).toBe('error');
  });

  it('draws the failure without a reason when the PC sent none', () => {
    const card = diskEncryptionCard(source({ state: 'FAILED', error: null }), CONTEXT);

    expect(card?.alert).toEqual({ variant: 'error', title: "BitLocker couldn't start", description: undefined });
  });

  it('says a customer outside Disk encryption is not encrypted, as the PC reports BitLocker', () => {
    const off = diskEncryptionCard(source({ state: 'NOT_REQUIRED', bitLockerOn: false }), CONTEXT);

    expect(off?.description).toBe(
      "Summit Law isn't in Disk encryption, so OpenFrame doesn't turn BitLocker on for its devices.",
    );
    expect(rowsOf(off)).toEqual([
      ['Status', 'Not encrypted'],
      ['Drive', 'C: (system drive only)'],
      ['Required by', '—'],
    ]);
    expect(off?.rows[0]?.tone).toBe('error');
    expect(off?.rows.at(-1)?.action).toBeUndefined();

    const on = diskEncryptionCard(source({ state: 'NOT_REQUIRED', bitLockerOn: true }), CONTEXT);
    expect(on?.rows[0]).toMatchObject({ value: 'Encrypted', tone: 'success' });

    const unreported = diskEncryptionCard(source({ state: 'NOT_REQUIRED', bitLockerOn: null }), CONTEXT);
    expect(unreported?.rows[0]).toMatchObject({ value: '—', tone: 'neutral' });
  });

  it('keeps the key of a customer taken out of Disk encryption', () => {
    const card = diskEncryptionCard(source({ ...KEY_STORED, state: 'NOT_REQUIRED' }, { canViewKey: true }), CONTEXT);

    expect(card?.rows.map(row => row.label)).toEqual([
      'Status',
      'Drive',
      'Key ID',
      'Stored',
      'Required by',
      'Last viewed',
      'Recovery key',
    ]);
  });

  it('marks the key of a wiped PC as old, with no Show: the backend refuses it', () => {
    const card = diskEncryptionCard(
      source({ ...KEY_STORED, state: 'NOT_MANAGED' }, { status: 'WIPED', wipedAt: WIPED_AT, canViewKey: false }),
      CONTEXT,
    );

    expect(card?.alert).toEqual({
      variant: 'neutral',
      title: `Old key · NW-LT-007 was wiped on ${formatDate(WIPED_AT)}`,
      description: 'This key no longer opens its drive. It stays here for the record.',
    });
    expect(rowsOf(card)).toEqual([
      ['Status', 'Not reported since the wipe'],
      ['Drive', 'C: (system drive only)'],
      ['Key ID', '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77'],
      ['Stored', `${formatDateTime(STORED_AT)} · old key`],
      ['Required by', 'Disk encryption'],
      ['Last viewed', '—'],
    ]);
    expect(card?.description).toBeNull();
  });

  it('draws a wiped PC with no key without the old-key notice, and with nothing that required it', () => {
    const card = diskEncryptionCard(source({ state: 'NOT_MANAGED' }, { status: 'WIPED' }), CONTEXT);

    expect(card?.alert).toBeNull();
    expect(rowsOf(card)).toEqual([
      ['Status', 'Not reported since the wipe'],
      ['Drive', 'C: (system drive only)'],
      ['Required by', '—'],
    ]);
    expect(card?.rows.find(row => row.label === 'Required by')?.action).toBeUndefined();
  });

  it('leaves the device’s own encryption row to a PC MDM does not manage, and to one with no record', () => {
    expect(diskEncryptionCard(source({ state: 'NOT_MANAGED' }), CONTEXT)).toBeNull();
    expect(diskEncryptionCard({ ...source({}), encryption: null }, CONTEXT)).toBeNull();
  });

  it('draws a state this build does not know by its own name', () => {
    const card = diskEncryptionCard(source({ state: 'SUSPENDED' }), CONTEXT);

    expect(card?.rows[0]).toMatchObject({ value: 'SUSPENDED', tone: 'neutral' });
  });
});

describe('diskEncryptionStateLabel', () => {
  it('uses the backend’s words', () => {
    expect(diskEncryptionStateLabel('VERIFYING')).toBe('Verifying');
    expect(diskEncryptionStateLabel('ENCRYPTED')).toBe('Encrypted');
    expect(diskEncryptionStateLabel('NOT_REQUIRED')).toBe('Not required');
  });
});

describe('bitLockerProtectorsLabel', () => {
  it('joins the protectors and capitalizes the first', () => {
    expect(bitLockerProtectorsLabel(['TPM', 'RECOVERY_PASSWORD'])).toBe('TPM + recovery password');
    expect(bitLockerProtectorsLabel(['STARTUP_KEY', 'RECOVERY_PASSWORD'])).toBe('Startup key + recovery password');
    expect(bitLockerProtectorsLabel(['NEW_PROTECTOR'])).toBe('NEW_PROTECTOR');
    expect(bitLockerProtectorsLabel([])).toBe('');
  });
});
