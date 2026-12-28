/**
 * The lock screen message as the backend takes it: up to 240 Unicode code points, where an emoji is one and a line break
 * counts, and no control character but the line break.
 */

import { describe, expect, it } from 'vitest';
import {
  customerDeviceGuardrailsSchema,
  customerPermissionLabel,
  TENANT_DEFAULT,
} from './customer-device-guardrails.types';

const TOO_LONG = 'Lock screen message must be at most 240 characters';
const REFUSED = "Lock screen message can't have tabs or other control characters";

const errorOf = (lockScreenMessage: string) =>
  customerDeviceGuardrailsSchema.safeParse({ permission: TENANT_DEFAULT, lockScreenMessage }).error?.issues[0]?.message;

describe('lock screen message', () => {
  it.each([
    ['no text', ''],
    ['240 characters', 'a'.repeat(240)],
    ['240 emoji, each two UTF-16 units', '🔒'.repeat(240)],
    ['240 characters with the line breaks counted', `${'a'.repeat(119)}\n${'b'.repeat(119)}\n`],
  ])('takes %s', (_case, text) => {
    expect(errorOf(text)).toBeUndefined();
  });

  it.each([
    ['241 characters', 'a'.repeat(241), TOO_LONG],
    ['241 emoji', '🔒'.repeat(241), TOO_LONG],
    ['a line break over the limit', `${'a'.repeat(240)}\n`, TOO_LONG],
    ['a tab', 'Call\tus', REFUSED],
    ['a control character above ASCII', 'Call\u0085us', REFUSED],
    ['half of an emoji', 'Call \ud83d', REFUSED],
  ])('refuses %s', (_case, text, message) => {
    expect(errorOf(text)).toBe(message);
  });
});

describe('customerPermissionLabel', () => {
  it('names the mode the default resolves to once it is known', () => {
    expect(customerPermissionLabel(TENANT_DEFAULT)).toBe('Default');
    expect(customerPermissionLabel(TENANT_DEFAULT, 'NOTIFY_ONLY')).toBe('Default (Notify Only)');
    expect(customerPermissionLabel('NOTIFY_ONLY', 'DENY_ACCESS')).toBe('Notify Only');
  });
});
