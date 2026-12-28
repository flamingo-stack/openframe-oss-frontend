/** The words of the primary user of a device (17tkuw6e7w4, CONTRACT.md 0.15 t6). */
import { describe, expect, it } from 'vitest';
import {
  deviceAddedBy,
  deviceModel,
  machineName,
  machineUseTag,
  primaryUserErrorsDescription,
  primaryUserSourceLabel,
  technicianName,
} from './primary-user-presentation';

describe('machineUseTag', () => {
  it('names each use and keeps an unknown one readable', () => {
    expect(machineUseTag('PRIMARY_USER')).toEqual({ label: 'Primary user', variant: 'success' });
    expect(machineUseTag('SPARE')).toEqual({ label: 'Spare', variant: 'warning' });
    expect(machineUseTag('SHARED')).toEqual({ label: 'Shared', variant: 'grey' });
    expect(machineUseTag('UNASSIGNED')).toEqual({ label: 'Nobody decided', variant: 'grey' });
    expect(machineUseTag('LOANED')).toEqual({ label: 'LOANED', variant: 'grey' });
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

describe('deviceAddedBy', () => {
  const KAI = { firstName: 'Kai', lastName: 'Novak' };
  const by = (source: string, setBy: typeof KAI | null, directorySources: string[], personSystems: string[]) =>
    deviceAddedBy({ source, setBy, directorySources }, personSystems);

  it('names the technician, for a device that came with a join too', () => {
    expect(by('TECHNICIAN', KAI, ['MICROSOFT_365'], ['MICROSOFT_365'])).toBe('Kai Novak');
    expect(by('JOIN', KAI, [], [])).toBe('Kai Novak');
    expect(by('JOIN', null, [], [])).toBe('From a join');
  });

  it('names the directory when only one can be meant', () => {
    expect(by('DIRECTORY', null, ['GOOGLE_WORKSPACE'], ['MICROSOFT_365', 'GOOGLE_WORKSPACE'])).toBe('Google Workspace');
    expect(by('DIRECTORY', null, ['MICROSOFT_365', 'GOOGLE_WORKSPACE'], ['MICROSOFT_365', 'MICROSOFT_365'])).toBe(
      'Microsoft 365',
    );
    expect(by('DIRECTORY', null, [], ['MICROSOFT_365', 'GOOGLE_WORKSPACE'])).toBe('From the directory');
  });
});

describe('deviceModel', () => {
  it('says the maker once, and only what is known', () => {
    expect(deviceModel({ manufacturer: 'Dell', model: 'Latitude 5440' })).toBe('Dell Latitude 5440');
    expect(deviceModel({ manufacturer: 'Dell', model: 'Dell Latitude 5440' })).toBe('Dell Latitude 5440');
    expect(deviceModel({ manufacturer: null, model: 'Latitude 5440' })).toBe('Latitude 5440');
    expect(deviceModel({ manufacturer: '', model: null })).toBeUndefined();
  });
});

describe('primaryUserSourceLabel', () => {
  it('has a short form for each source', () => {
    expect(primaryUserSourceLabel('TECHNICIAN')).toBe('Set by a technician');
    expect(primaryUserSourceLabel('DIRECTORY')).toBe('From the directory');
    expect(primaryUserSourceLabel('JOIN')).toBe('From a join');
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

  it('names the device, the person and the owner where the caller knows them', () => {
    const taken = [{ code: 'MACHINE_HAS_PRIMARY_USER', message: '' }];
    expect(primaryUserErrorsDescription(taken, { device: 'NW-LT-0512', owner: 'Anastasia Brooks' })).toBe(
      'NW-LT-0512 already belongs to Anastasia Brooks. Pick another device.',
    );
    expect(primaryUserErrorsDescription(taken, { device: 'NW-LT-0512', owner: null })).toBe(
      'NW-LT-0512 already belongs to someone else. Pick another device.',
    );
    expect(
      primaryUserErrorsDescription([{ code: 'PRIMARY_USER_NOT_ELIGIBLE', message: '' }], { person: 'Priya Raman' }),
    ).toBe("Priya Raman can't be the primary user of this device.");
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
