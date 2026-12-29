/**
 * A 403 on the GraphQL endpoint comes from the gateway, before any GraphQL ran, so its body is no GraphQL answer. One
 * of them says the browser is signed in to another tenant (`TENANT_MISMATCH`, CU-17tkuw6j7ea): the session has to ask
 * `/me` again. The request fails the same way whatever the body is.
 */

import { fetchQuery } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useGrantableAccessQuery from '@/__generated__/useGrantableAccessQuery.graphql';
import { onAccessRefused } from '../access';
import { getRelayEnvironment, resetRelayEnvironment } from './environment';

const session = vi.hoisted(() => ({ refresh: vi.fn(), forceLogout: vi.fn() }));
vi.mock('../session-ready', () => ({ waitForSessionReady: () => Promise.resolve() }));
vi.mock('../subscription-gate', () => ({
  waitForSubscriptionGate: () => Promise.resolve(),
  markSubscriptionLocked: vi.fn(),
}));
vi.mock('../token-refresh-manager', () => ({ refreshTokens: session.refresh }));
vi.mock('../force-logout', () => ({ forceLogout: session.forceLogout }));
vi.mock('../connectivity', () => ({ isOnline: () => true, subscribeConnectivity: () => () => undefined }));

const refused = vi.fn();
let unsubscribe: () => void;

function answer403(body: string, contentType: string) {
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response(body, { status: 403, statusText: 'Forbidden', headers: { 'Content-Type': contentType } }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const runQuery = () => fetchQuery(getRelayEnvironment(), useGrantableAccessQuery, { list: true }).toPromise();

beforeEach(() => {
  unsubscribe = onAccessRefused(refused);
});

afterEach(() => {
  unsubscribe();
  refused.mockReset();
  session.refresh.mockReset();
  session.forceLogout.mockReset();
  vi.unstubAllGlobals();
  resetRelayEnvironment();
});

describe('a Relay request the gateway answers with a 403', () => {
  it("has the session checked when it is another tenant's, and leaves that session alone", async () => {
    const fetchMock = answer403(JSON.stringify({ code: 'TENANT_MISMATCH', message: 'No' }), 'application/json');
    await expect(runQuery()).rejects.toThrow('Relay fetch failed: 403 Forbidden');
    expect(refused).toHaveBeenCalledExactlyOnceWith(null);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(session.refresh).not.toHaveBeenCalled();
    expect(session.forceLogout).not.toHaveBeenCalled();
  });

  it.each([
    ['another refusal', JSON.stringify({ code: 'MACHINE_TENANT_MISMATCH' }), 'application/json'],
    ["a firewall's page", '<html>Forbidden</html>', 'text/html'],
    ['a body cut short', '{"code":"TENANT_', 'application/json'],
    ['no body', '', 'application/json'],
  ])('fails the same way on %s, with no check', async (_answer, body, contentType) => {
    answer403(body, contentType);
    await expect(runQuery()).rejects.toThrow('Relay fetch failed: 403 Forbidden');
    expect(refused).not.toHaveBeenCalled();
  });
});
