// Which failed reads say "this record is not there" (RBAC customer scope, CU-17tkuw6b742): the backend's answers for a
// record of a customer the person does not have, and the refusals that are about something else.

import { describe, expect, it } from 'vitest';
import { isMissingRecord, MissingRecordError } from './missing-record';

const relayError = (...errors: object[]) => Object.assign(new Error('refused'), { source: { errors } });
const refusal = (code: string, path: string[], extra: object = {}) => ({ path, extensions: { code, ...extra } });

describe('isMissingRecord', () => {
  it.each([
    ['no record and no error', new MissingRecordError()],
    ['not found', relayError(refusal('NOT_FOUND', ['device']))],
    ["the type's own not-found code", relayError(refusal('OS_UPDATE_POLICY_NOT_FOUND', ['device']))],
    ['an argument naming an outside customer', relayError(refusal('FORBIDDEN', ['device']))],
    ['a refusal with no path', relayError({ extensions: { code: 'FORBIDDEN' } })],
    ['a raw-POST read, whose error carries the code itself', Object.assign(new Error('x'), { code: 'NOT_FOUND' })],
  ])('yes: %s', (_name, error) => {
    expect(isMissingRecord(error, 'device')).toBe(true);
  });

  it.each([
    ['the role lacks the permission', relayError(refusal('FORBIDDEN', ['device'], { permission: 'DEVICES_VIEW' }))],
    ['another field of the same request', relayError(refusal('NOT_FOUND', ['tags']))],
    ['the server failed', relayError(refusal('INTERNAL', ['device']))],
    ['a code that only contains the words', relayError(refusal('NOT_FOUND_RETRY', ['device']))],
    ['the network', new TypeError('Failed to fetch')],
    ['no error', null],
  ])('no: %s', (_name, error) => {
    expect(isMissingRecord(error, 'device')).toBe(false);
  });

  it('any of the fields the record may come by', () => {
    const error = relayError(refusal('NOT_FOUND', ['insightGroup', 'insights']));
    expect(isMissingRecord(error, ['insight', 'insightGroup'])).toBe(true);
    expect(isMissingRecord(error, ['insight'])).toBe(false);
  });
});
