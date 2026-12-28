/**
 * The words of the Join Profiles modal (17tkuw6hqk3; Figma "IAM 20261225" 2.3, 2.5, 2.9, 4.2, 4.6, 10.1): the frames' own texts for
 * the pairs they draw, and what each says for a pair no frame has (Google Workspace, two directories, several customers).
 */

import { describe, expect, it } from 'vitest';
import { JoinBlock, LinkedAccountState, LinkedSystem, ProfileField, ProfileOrigin } from '@/generated/schema-enums';
import { asInstant } from '@/lib/graphql-scalars';
import { joinValueRule } from './join-presentation';
import {
  customersText,
  fixedValuesText,
  type JoinProfile,
  joinBlockText,
  joinedText,
  joinIntoOption,
  joinIntro,
  joinRefusal,
  liveSystems,
  picksKeptProfile,
} from './join-texts';
import { type FakePerson, contact as fakeContact, synced as fakeSynced, NORTHWIND } from './join.fixtures';

const asProfile = (person: FakePerson): JoinProfile => ({ ...person, createdAt: asInstant(person.createdAt) });
const contact = (...args: Parameters<typeof fakeContact>) => asProfile(fakeContact(...args));
const synced = (...args: Parameters<typeof fakeSynced>) => asProfile(fakeSynced(...args));

const CONTOSO = { organizationId: 'org-2', name: 'Contoso' };

const account = (id: string, system: string, state: string = LinkedAccountState.ACTIVE) => ({ id, system, state });

describe('liveSystems', () => {
  it('names each directory with a live account once, Microsoft 365 first', () => {
    const both = contact('p', 'Ana', {
      linkedAccounts: [
        account('1', LinkedSystem.GOOGLE_WORKSPACE),
        account('2', LinkedSystem.MICROSOFT_365),
        account('3', LinkedSystem.MICROSOFT_365),
      ],
    });
    expect(liveSystems(both)).toEqual(['Microsoft 365', 'Google Workspace']);
  });

  it('leaves out an account that was unlinked', () => {
    const unlinked = contact('p', 'Ana', {
      linkedAccounts: [account('1', LinkedSystem.MICROSOFT_365, LinkedAccountState.UNLINKED)],
    });
    expect(liveSystems(unlinked)).toEqual([]);
  });
});

describe('customersText', () => {
  it('names one or two customers, and counts the rest', () => {
    expect(customersText([])).toBeNull();
    expect(customersText([NORTHWIND])).toBe('Northwind Logistics');
    expect(customersText([NORTHWIND, CONTOSO])).toBe('Northwind Logistics and Contoso');
    expect(customersText([NORTHWIND, CONTOSO, { name: 'Globex' }])).toBe('Northwind Logistics and 2 other customers');
  });
});

describe('joinIntro', () => {
  it('speaks of two profiles of one name, and of two people by their names', () => {
    expect(joinIntro(synced('s', 'Dana Reyes'), contact('h', 'dana reyes'))).toBe(
      'The two Dana Reyes profiles become one at Northwind Logistics. ' +
        'It keeps the accounts, phones, emails, devices and tickets of both.',
    );
    expect(joinIntro(contact('a', 'Olivia Grant'), contact('b', 'Liv Grant'))).toBe(
      'Olivia Grant and Liv Grant become one profile at Northwind Logistics. ' +
        'It keeps all phones, emails, devices and tickets of both.',
    );
  });

  it('names only the customers both are at', () => {
    const everywhere = synced('s', 'Dana Reyes', { customers: [CONTOSO, NORTHWIND] });
    expect(joinIntro(everywhere, contact('h', 'Dana Reyes'))).toContain('become one at Northwind Logistics.');
    expect(joinIntro(everywhere, contact('h', 'Dana Reyes', { customers: [] }))).toContain('profiles become one. ');
  });
});

describe('Join into (4.6)', () => {
  it('is asked only between two with no directory account', () => {
    expect(picksKeptProfile(contact('a', 'Olivia'), contact('b', 'Liv'))).toBe(true);
    expect(picksKeptProfile(synced('s', 'Dana Reyes'), contact('h', 'Dana Reyes'))).toBe(false);
    const google = synced('g', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE);
    expect(picksKeptProfile(synced('s', 'Dana Reyes'), google)).toBe(false);
    const unlinked = contact('u', 'Dana Reyes', {
      createdBy: ProfileOrigin.SYNC,
      linkedAccounts: [account('1', LinkedSystem.MICROSOFT_365, LinkedAccountState.UNLINKED)],
    });
    expect(picksKeptProfile(unlinked, contact('h', 'Dana Reyes'))).toBe(true);
  });

  it('tells the two by the one that was there first', () => {
    const older = contact('a', 'Olivia Grant', { createdAt: '2026-09-01T10:00:00Z' });
    const newer = contact('b', 'Olivia Grant', { createdAt: '2026-10-01T10:00:00Z' });
    expect(joinIntoOption(older, newer)).toBe('Olivia Grant (added first)');
    expect(joinIntoOption(newer, older)).toBe('Olivia Grant');
  });
});

describe('fixedValuesText', () => {
  const texts = (first: JoinProfile, second: JoinProfile) =>
    fixedValuesText(
      joinValueRule(ProfileField.DISPLAY_NAME, first, second),
      joinValueRule(ProfileField.JOB_TITLE, first, second),
      [first, second],
    );

  it('says which directory the name and the title come from', () => {
    expect(texts(synced('s', 'Dana Reyes', { jobTitle: 'Accountant' }), contact('h', 'D. Reyes'))).toBe(
      'Name and job title come from Microsoft 365: Dana Reyes, Accountant.',
    );
    expect(texts(contact('h', 'D. Reyes'), synced('s', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE))).toBe(
      'Name and job title come from Google Workspace: Dana Reyes, no job title.',
    );
  });

  it('is absent for two contacts: they are picked, or are the same', () => {
    expect(texts(contact('a', 'Olivia'), contact('b', 'Liv'))).toBeNull();
  });
});

describe('joinBlockText', () => {
  const first = synced('dana', 'Dana Reyes');
  const second = synced('d2', 'Dana Reyes');

  it('is absent for a pair that can be joined', () => {
    expect(joinBlockText(null, first, second)).toBeNull();
  });

  it('names both by address, the reason and, for one directory, the way out', () => {
    expect(joinBlockText(JoinBlock.SAME_DIRECTORY, first, second)).toBe(
      "Dana Reyes (dana@northwind.test) and Dana Reyes (d2@northwind.test) can't be joined: each has their own " +
        'Microsoft 365 account. To join them, unlink one of the accounts on its user page first.',
    );
  });

  it('says why any other pair stays two', () => {
    expect(joinBlockText(JoinBlock.NO_COMMON_CUSTOMER, first, second)).toBe(
      "Dana Reyes (dana@northwind.test) and Dana Reyes (d2@northwind.test) can't be joined: they have no customer in common.",
    );
    expect(joinBlockText(JoinBlock.NOT_A_PERSON, first, second)).toBe(
      "Dana Reyes (dana@northwind.test) and Dana Reyes (d2@northwind.test) can't be joined: one of them is in Left out.",
    );
    expect(joinBlockText(JoinBlock.BOTH_HAVE_SIGN_IN, first, second)).toBe(
      "Dana Reyes (dana@northwind.test) and Dana Reyes (d2@northwind.test) can't be joined: each has a separate " +
        'sign-in to Fae. They stay two profiles.',
    );
  });

  it('leaves out an address nobody knows', () => {
    expect(joinBlockText('NEW_BLOCK', contact('a', 'Ana', { email: null }), contact('b', 'Bo'))).toBe(
      "Ana and Bo (b@northwind.test) can't be joined.",
    );
  });
});

describe('a refused join (10.1, 10.5)', () => {
  const first = synced('dana', 'Dana Reyes');
  const second = synced('d2', 'Dana Reyes');
  const refusal = (...errors: { code: string; message: string }[]) => joinRefusal(errors, first, second);

  it('is a pair that is gone when one of the two was joined or removed meanwhile', () => {
    for (const code of ['PROFILE_FOLDED', 'PROFILE_NOT_FOUND', 'JOIN_SAME_PROFILE']) {
      expect(refusal({ code, message: 'Whatever the API says.' })).toEqual({ kind: 'gone' });
    }
  });

  it('says to try again when one of them changed during the join', () => {
    expect(refusal({ code: 'JOIN_CHANGED_MEANWHILE', message: 'Changed.' })).toEqual({
      kind: 'refused',
      message: 'One of them changed while joining. Nothing was saved. Try again.',
    });
  });

  it.each([
    ['JOIN_SAME_DIRECTORY', JoinBlock.SAME_DIRECTORY],
    ['JOIN_NOT_A_PERSON', JoinBlock.NOT_A_PERSON],
    ['JOIN_NO_COMMON_CUSTOMER', JoinBlock.NO_COMMON_CUSTOMER],
    ['JOIN_BOTH_HAVE_SIGN_IN', JoinBlock.BOTH_HAVE_SIGN_IN],
  ])('says %s in the words the window has for it', (code, block) => {
    const message = joinBlockText(block, first, second);
    expect(message).toBeTruthy();
    expect(refusal({ code, message: 'The API' })).toEqual({ kind: 'refused', message });
  });

  it("shows any other refusal in the API's words, one message once, and says nothing was saved without any", () => {
    const error = { code: 'SOMETHING_NEW', message: 'Something new.' };
    expect(refusal(error, error)).toEqual({ kind: 'refused', message: error.message });
    const silent = { kind: 'refused', message: 'Nothing was saved. Try again.' };
    expect(refusal({ code: 'SOMETHING_NEW', message: ' ' })).toEqual(silent);
    expect(refusal()).toEqual(silent);
  });
});

describe('joinedText', () => {
  it('names both when they differ, and tells one name apart by where the profile stood', () => {
    expect(joinedText(contact('a', 'Olivia Grant'), contact('b', 'Liv Grant'), 'Olivia Grant')).toBe(
      'Liv Grant is now part of Olivia Grant.',
    );
    expect(joinedText(synced('s', 'Dana Reyes'), contact('h', 'Dana Reyes'), 'Dana Reyes')).toBe(
      'The Dana Reyes profile added by hand is now part of Dana Reyes.',
    );
    expect(joinedText(contact('a', 'Olivia Grant'), contact('b', 'Olivia Grant'), 'Olivia Grant')).toBe(
      'The other Olivia Grant profile is now part of Olivia Grant.',
    );
  });
});
