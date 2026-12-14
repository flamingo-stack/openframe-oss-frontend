import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fleetApiClient } from './fleet-api-client';
import { getFleetErrorReasons } from './handle-api-error';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock('./api-client', () => ({ apiClient: { request: mocks.request } }));
vi.mock('./runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => 'https://tenant.example.com' } }));

const policy = { name: 'Disk', query: '', description: '' };

describe('getFleetErrorReasons', () => {
  it('returns the reasons of a Fleet error body', () => {
    expect(
      getFleetErrorReasons({
        message: 'Bad request',
        errors: [{ name: 'base', reason: 'policy payload verification: policy query cannot be empty' }],
      }),
    ).toBe('policy payload verification: policy query cannot be empty');
  });

  it('joins several reasons and drops repeats and blanks', () => {
    expect(
      getFleetErrorReasons({
        errors: [{ reason: 'a' }, { reason: ' a ' }, { reason: '' }, { name: 'x' }, null, 'b', { reason: 'c' }],
      }),
    ).toBe('a\nc');
  });

  it('is undefined for a body without reasons', () => {
    expect(getFleetErrorReasons(undefined)).toBeUndefined();
    expect(getFleetErrorReasons({ message: 'Bad request' })).toBeUndefined();
    expect(getFleetErrorReasons({ errors: 'nope' })).toBeUndefined();
    expect(getFleetErrorReasons({ errors: [{ name: 'base' }] })).toBeUndefined();
  });
});

describe('fleetApiClient error text', () => {
  beforeEach(() => mocks.request.mockReset());

  it("replaces Fleet's status-only message with its reasons", async () => {
    mocks.request.mockResolvedValue({
      ok: false,
      status: 400,
      error: 'Bad request',
      data: { message: 'Bad request', errors: [{ name: 'base', reason: 'policy query cannot be empty' }] },
    });

    const res = await fleetApiClient.createPolicy(policy);

    expect(res).toMatchObject({ ok: false, status: 400, error: 'policy query cannot be empty' });
    expect(mocks.request).toHaveBeenCalledWith(
      'https://tenant.example.com/tools/fleetmdm-server/api/latest/fleet/policies',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('keeps the client error when the body has no reasons', async () => {
    const failed = { ok: false, status: 0, error: 'Network error' };
    mocks.request.mockResolvedValue(failed);

    expect(await fleetApiClient.createPolicy(policy)).toBe(failed);
  });

  it('passes a success through untouched', async () => {
    const ok = { ok: true, status: 200, data: { policy: { id: 7 }, errors: [{ reason: 'ignored' }] } };
    mocks.request.mockResolvedValue(ok);

    expect(await fleetApiClient.createPolicy(policy)).toBe(ok);
  });
});
