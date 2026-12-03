/**
 * Which lists page back on the server (CU-17tkuw68auf), per app mode. SaaS runs the backend that pages back; the OSS
 * tenant pins an older oss-lib where `before` answers the wrong page, so its oss-lib lists keep what they had.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ appMode: 'saas-tenant' as 'saas-tenant' | 'oss-tenant' }));

vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => env.appMode } };
});

import { PAGED_LISTS, type PagedListId } from './paged-lists';

const PAGE_INDEX_LISTS: PagedListId[] = [
  'softwares',
  'softwareActions',
  'softwareDevices',
  'softwareVulnerabilities',
  'vulnerabilities',
  'vulnerabilityDevices',
  'deviceSoftware',
  'deviceVulnerabilities',
];
const KEYSET_OSS_LIB_LISTS: PagedListId[] = [
  'devices',
  'assignedDevices',
  'logs',
  'users',
  'invitations',
  'timeEntries',
  'knowledgeBaseItems',
  'archivedArticles',
  'assignedItems',
];
const SAAS_ONLY_LISTS: PagedListId[] = ['remoteSessions', 'insights'];

beforeEach(() => {
  env.appMode = 'saas-tenant';
});

describe('PAGED_LISTS', () => {
  it('in SaaS mode the lists the backend fixed page back on the server', () => {
    for (const id of [...KEYSET_OSS_LIB_LISTS, ...SAAS_ONLY_LISTS]) {
      expect(PAGED_LISTS[id], id).toEqual({ serverPrev: true, reliableHasPrev: false });
    }
    for (const id of PAGE_INDEX_LISTS) {
      expect(PAGED_LISTS[id], id).toEqual({ serverPrev: true, reliableHasPrev: true });
    }
  });

  it('on the OSS tenant the oss-lib lists keep what its older backend can do', () => {
    env.appMode = 'oss-tenant';
    for (const id of KEYSET_OSS_LIB_LISTS) {
      expect(PAGED_LISTS[id], id).toEqual({ serverPrev: false, reliableHasPrev: false });
    }
    for (const id of PAGE_INDEX_LISTS) {
      expect(PAGED_LISTS[id], id).toEqual({ serverPrev: false, reliableHasPrev: true });
    }
  });
});
