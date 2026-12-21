/** The words of the primary user of a device (17tkuw6e7w4, CONTRACT.md 0.15 t6). */
import { describe, expect, it } from 'vitest';
import { formatDate } from '@/lib/format-date';
import { asInstant, parseInstant } from '@/lib/graphql-scalars';
import {
  canSetMachineUse,
  howItBecameTheirs,
  machineName,
  machineUseTag,
  primaryUserErrorsDescription,
  primaryUserSourceLabel,
  spareLine,
  technicianName,
} from './primary-user-presentation';

const OCT_3 = asInstant('2026-10-03T09:00:00Z');
const onOct3 = formatDate(parseInstant(OCT_3) ?? new Date(Number.NaN));

describe('machineUseTag', () => {
  it('names each use and keeps an unknown one readable', () => {
    expect(machineUseTag('PRIMARY_USER')).toEqual({ label: 'Primary user', variant: 'success' });
    expect(machineUseTag('SPARE')).toEqual({ label: 'Spare', variant: 'warning' });
    expect(machineUseTag('SHARED')).toEqual({ label: 'Shared', variant: 'grey' });
    expect(machineUseTag('UNASSIGNED')).toEqual({ label: 'Nobody decided', variant: 'grey' });
    expect(machineUseTag('LOANED')).toEqual({ label: 'LOANED', variant: 'grey' });
  });
});

describe('canSetMachineUse', () => {
  it('offers Spare and Shared only on a device with no primary user', () => {
    expect(canSetMachineUse('PRIMARY_USER')).toBe(false);
    expect(canSetMachineUse('SPARE')).toBe(true);
    expect(canSetMachineUse('SHARED')).toBe(true);
    expect(canSetMachineUse('UNASSIGNED')).toBe(true);
  });
});

describe('technicianName', () => {
  it('takes the full name, else the address, else nothing', () => {
    expect(technicianName({ firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' })).toBe('Kai Novak');
    expect(technicianName({ firstName: null, lastName: null, email: 'kai@msp.test' })).toBe('kai@msp.test');
    expect(technicianName({})).toBeNull();
    expect(technicianName(null)).toBeNull();
  });
});

describe('howItBecameTheirs', () => {
  it('says who set it and when, and that the sync leaves it', () => {
    expect(howItBecameTheirs('TECHNICIAN', { firstName: 'Kai', lastName: 'Novak' }, OCT_3)).toBe(
      `Set by a technician by Kai Novak on ${onOct3}. The directory sync does not change it.`,
    );
    expect(howItBecameTheirs('TECHNICIAN', null, null)).toBe(
      'Set by a technician. The directory sync does not change it.',
    );
  });

  it('names the directory and a join', () => {
    expect(howItBecameTheirs('DIRECTORY', null, OCT_3)).toBe('The directory names this person as the primary user.');
    expect(howItBecameTheirs('JOIN', null, OCT_3)).toBe(`Came with a join of two profiles on ${onOct3}.`);
  });

  it('shows an unknown source as it came', () => {
    expect(howItBecameTheirs('IMPORT', null, null)).toBe('IMPORT');
  });
});

describe('primaryUserSourceLabel', () => {
  it('has a short form for each source', () => {
    expect(primaryUserSourceLabel('TECHNICIAN')).toBe('Set by a technician');
    expect(primaryUserSourceLabel('DIRECTORY')).toBe('From the directory');
    expect(primaryUserSourceLabel('JOIN')).toBe('From a join');
  });
});

describe('spareLine', () => {
  it('says since when a spare waits, and where', () => {
    expect(spareLine('SPARE', OCT_3, 'Northwind Logistics')).toBe(`Spare since ${onOct3} at Northwind Logistics`);
    expect(spareLine('SPARE', null, null)).toBe('Spare');
  });

  it('says nobody decided on a device with no mark', () => {
    expect(spareLine('UNASSIGNED', null, 'Northwind Logistics')).toBe('Nobody decided at Northwind Logistics');
  });
});

describe('primaryUserErrorsDescription', () => {
  it("uses the contract's words for a known code and the API's for another, each once", () => {
    expect(
      primaryUserErrorsDescription([
        { code: 'MACHINE_HAS_PRIMARY_USER', message: 'raw' },
        { code: 'MACHINE_HAS_PRIMARY_USER', message: 'raw' },
        { code: 'SOMETHING_NEW', message: 'The API says no.' },
      ]),
    ).toBe('This device already belongs to someone else. The API says no.');
  });

  it('falls back to a retry hint when a refusal has no words', () => {
    expect(primaryUserErrorsDescription([{ code: 'SOMETHING_NEW', message: '' }])).toBe('Try again in a moment.');
  });
});

describe('machineName', () => {
  it("names a device as every screen does: nickname, then OpenFrame's name, then the host name, else its id", () => {
    expect(
      machineName({ machineId: 'm-1', nickname: "Priya's laptop", displayName: 'NW-LT-0455', hostname: 'nw-lt-0455' }),
    ).toBe("Priya's laptop");
    expect(machineName({ machineId: 'm-1', nickname: null, displayName: 'NW-LT-0455', hostname: 'nw-lt-0455' })).toBe(
      'NW-LT-0455',
    );
    expect(machineName({ machineId: 'm-1', nickname: '', displayName: '', hostname: 'nw-lt-0455' })).toBe('nw-lt-0455');
    expect(machineName({ machineId: 'm-1', nickname: null })).toBe('m-1');
  });
});
