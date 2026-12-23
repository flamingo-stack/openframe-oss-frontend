import { beforeEach, describe, expect, it } from 'vitest';
import { authSessionQueryKey, type MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import { getQueryClient } from '@/lib/query-client';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { permissionAllowed } from './permission-allowed';

const signIn = (permissions: string[], features?: MeResponse['features']) =>
  getQueryClient().setQueryData<MeResponse>(authSessionQueryKey, { authenticated: true, permissions, features });

/** The server's answer for the `roles` flag; `undefined`: a server that does not know the flag. */
const answerRoles = (enabled?: boolean) =>
  useFeatureFlagsStore.getState().setFlags(enabled === undefined ? [] : [{ name: 'roles', enabled }]);

describe('permissionAllowed', () => {
  const allowed = () => permissionAllowed('AUDIT_LOG_VIEW');

  beforeEach(() => {
    getQueryClient().clear();
    useFeatureFlagsStore.getState().reset();
  });

  it('is no until /me answers, and for a person signed out', () => {
    answerRoles(false);
    expect(allowed()).toBe(false);
    getQueryClient().setQueryData(authSessionQueryKey, null);
    expect(allowed()).toBe(false);
  });

  it('follows what /me lists while roles are on', () => {
    answerRoles(true);
    signIn(['AUDIT_LOG_VIEW'], { roles: true });
    expect(allowed()).toBe(true);
    signIn(['DEVICES_VIEW'], { roles: true });
    expect(allowed()).toBe(false);
  });

  it('allows everything once the roles flag is off, or unknown to the server', () => {
    signIn([], { roles: true });
    answerRoles(false);
    expect(allowed()).toBe(true);
    answerRoles();
    expect(allowed()).toBe(true);
  });

  it('does not take a flag not answered yet for off', () => {
    signIn(['DEVICES_VIEW'], { roles: true });
    expect(allowed()).toBe(false);
    signIn(['AUDIT_LOG_VIEW'], { roles: true });
    expect(allowed()).toBe(true);
  });

  it('allows everything on a backend that does not run roles, without waiting for the flag', () => {
    signIn([]);
    expect(allowed()).toBe(true);
    answerRoles(true);
    expect(allowed()).toBe(true);
  });
});
