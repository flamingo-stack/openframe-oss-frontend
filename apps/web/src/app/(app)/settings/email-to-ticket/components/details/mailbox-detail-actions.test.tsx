/**
 * A mailbox's page actions (RBAC): Disconnect, Edit Mailbox, Check Forwarding and Sign In each change the mailbox, which
 * the backend keeps in Settings, so each carries the page's Settings Manage requirement for the lib to draw.
 */
import { describe, expect, it, vi } from 'vitest';

// Vitest runs no Relay Babel transform: the module's `graphql` tags are never read here.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));

import { mailboxDetailActions } from './mailbox-detail-view';

const RUNNING = { onClick: () => {}, running: false };

describe('mailboxDetailActions', () => {
  it('puts the requirement on every action', () => {
    const requires = { met: false, reason: 'Needs Manage on Settings' };
    const actions = mailboxDetailActions('mailbox-1', () => {}, RUNNING, RUNNING, requires);
    expect(actions.map(action => [action.label, action.requires])).toEqual([
      ['Disconnect', requires],
      ['Edit Mailbox', requires],
      ['Check Forwarding', requires],
      ['Sign In', requires],
    ]);
  });

  it('with none given, draws them as before', () => {
    const actions = mailboxDetailActions('mailbox-1', () => {});
    expect(actions.map(action => [action.label, action.requires])).toEqual([
      ['Disconnect', undefined],
      ['Edit Mailbox', undefined],
    ]);
  });
});
