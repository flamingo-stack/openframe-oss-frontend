import { describe, expect, it, vi } from 'vitest';
import { devicesToMove, policiesLeft, type PolicyDevice } from './policy-device';

// vitest has no Relay transform: the device mapper's graphql tags would throw on import.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

const WORKSTATIONS = { id: 'p1', name: 'Workstations' };
const SERVERS = { id: 'p2', name: 'Servers' };
const device = (machineId: string, currentPolicy: PolicyDevice['currentPolicy']) =>
  ({ id: machineId, machineId, currentPolicy }) as PolicyDevice;

describe('devicesToMove', () => {
  it('is the picks another policy names, not those in no policy', () => {
    const picks = [device('a', null), device('b', WORKSTATIONS), device('c', undefined)];
    expect(devicesToMove(picks).map(item => item.machineId)).toEqual(['b']);
  });
});

describe('policiesLeft', () => {
  it('counts the devices per policy, the most first', () => {
    const moved = [device('a', SERVERS), device('b', WORKSTATIONS), device('c', WORKSTATIONS)];
    expect(policiesLeft(moved)).toBe('Workstations (2 devices), Servers (1 device)');
  });

  it('keeps two policies of one name apart', () => {
    const moved = [device('a', SERVERS), device('b', { id: 'p3', name: 'Servers' })];
    expect(policiesLeft(moved)).toBe('Servers (1 device), Servers (1 device)');
  });
});
