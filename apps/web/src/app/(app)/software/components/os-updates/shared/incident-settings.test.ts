import { describe, expect, it, vi } from 'vitest';
import { OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import { incidentSettingsInput, knownSeverity } from './incident-settings';
import { editionsLabel } from './os-update-presentation';

// vitest runs without the Relay transform: the module's graphql tag must not run.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

const settings = {
  createIncident: true,
  severity: OsUpdateIncidentSeverity.HIGH,
  createTicket: true,
  ticketStatusId: 'status-1',
  ticketAssigneeId: 'user-1',
};

describe('incidentSettingsInput', () => {
  it('sends an incident with its severity, ticket and ticket fields', () => {
    expect(incidentSettingsInput(settings)).toEqual(settings);
  });

  it('sends no severity and no ticket without an incident', () => {
    expect(incidentSettingsInput({ ...settings, createIncident: false })).toMatchObject({
      createIncident: false,
      severity: null,
      createTicket: false,
    });
  });

  it('gives an incident with no stored severity the default one', () => {
    expect(incidentSettingsInput({ ...settings, severity: null }).severity).toBe(OsUpdateIncidentSeverity.MEDIUM);
  });
});

describe('knownSeverity', () => {
  it('drops a severity this build does not know', () => {
    expect(knownSeverity('APOCALYPTIC')).toBeNull();
    expect(knownSeverity(OsUpdateIncidentSeverity.LOW)).toBe(OsUpdateIncidentSeverity.LOW);
  });
});

describe('editionsLabel', () => {
  it('names the first edition and counts the rest', () => {
    expect(editionsLabel(['Windows 11 Enterprise', 'Windows 11 Pro', 'Windows 11 Pro N'])).toBe(
      'Windows 11 Enterprise +2',
    );
    expect(editionsLabel(['Windows 11 Pro'])).toBe('Windows 11 Pro');
  });

  it('is null when no device reported its edition', () => {
    expect(editionsLabel([])).toBeNull();
  });
});
