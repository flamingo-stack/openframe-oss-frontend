/**
 * The words of the Join Profiles modal (17tkuw6hqk3; Figma "IAM" 2.3, 2.5, 4.2, 4.6, 10.5): the frames' own texts for
 * the pairs they draw, and what each says for a pair no frame has (Google Workspace, two directories, several customers).
 */

import { describe, expect, it } from 'vitest';
import { JoinBlock, LinkedAccountState, LinkedSystem, ProfileField, ProfileOrigin } from '@/generated/schema-enums';
import { asInstant } from '@/lib/graphql-scalars';
import { joinValueRule } from './join-presentation';
import {
  blockedOption,
  customersText,
  fixedValuesText,
  type JoinMoves,
  type JoinProfile,
  joinBlockText,
  joinedText,
  joinIntoLabel,
  joinIntoOption,
  joinIntro,
  joinLinksNote,
  joinMovesText,
  joinUndoText,
  liveSystems,
} from './join-texts';
import { type FakePerson, contact as fakeContact, synced as fakeSynced, NORTHWIND } from './join.fixtures';

const asProfile = (person: FakePerson): JoinProfile => ({ ...person, createdAt: asInstant(person.createdAt) });
const contact = (...args: Parameters<typeof fakeContact>) => asProfile(fakeContact(...args));
const synced = (...args: Parameters<typeof fakeSynced>) => asProfile(fakeSynced(...args));

const NOTHING: JoinMoves = { directoryAccounts: 0, phones: 0, aliases: 0, devices: 0, tickets: 0 };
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
        'It keeps all accounts, phones, emails, devices and tickets of both.',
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

describe('joinLinksNote', () => {
  it('is for two contacts only', () => {
    expect(joinLinksNote(contact('a', 'Olivia Grant'), contact('b', 'Olivia Grant'))).toBe(
      'Links to the other profile will open this one.',
    );
    expect(joinLinksNote(synced('a', 'Olivia Grant'), contact('b', 'Olivia Grant'))).toBeNull();
  });
});

describe('Join into', () => {
  const fromDirectory = synced('s', 'Dana Reyes');
  const byHand = contact('h', 'Dana Reyes');

  it('says which directory is the reason of the suggestion', () => {
    expect(joinIntoLabel(fromDirectory, byHand, 's')).toBe('Join into (the Microsoft 365 profile is suggested)');
    const google = synced('g', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE);
    expect(joinIntoLabel(byHand, google, 'g')).toBe('Join into (the Google Workspace profile is suggested)');
    const both = synced('b', 'Dana Reyes', {
      linkedAccounts: [account('1', LinkedSystem.GOOGLE_WORKSPACE), account('2', LinkedSystem.MICROSOFT_365)],
    });
    expect(joinIntoLabel(both, byHand, 'b')).toBe('Join into (the directory profile is suggested)');
  });

  it('gives no reason when an account is not what the suggestion rests on', () => {
    expect(joinIntoLabel(contact('a', 'Olivia'), contact('b', 'Olivia'), 'a')).toBe('Join into');
    expect(joinIntoLabel(fromDirectory, synced('t', 'Dana Reyes'), 's')).toBe('Join into');
    expect(joinIntoLabel(fromDirectory, byHand, null)).toBe('Join into');
  });

  it('tells the one made by hand from the directory’s', () => {
    expect(joinIntoOption(fromDirectory, byHand)).toBe('Dana Reyes');
    expect(joinIntoOption(byHand, fromDirectory)).toBe('Dana Reyes (by hand)');
    const noAccountLeft = contact('u', 'Dana Reyes', { createdBy: ProfileOrigin.SYNC });
    expect(joinIntoOption(noAccountLeft, fromDirectory)).toBe('Dana Reyes (no account)');
  });

  it('tells two contacts by the one that was there first', () => {
    const older = contact('a', 'Olivia Grant', { createdAt: '2026-09-01T10:00:00Z' });
    const newer = contact('b', 'Olivia Grant', { createdAt: '2026-10-01T10:00:00Z' });
    expect(joinIntoOption(older, newer)).toBe('Olivia Grant (added first)');
    expect(joinIntoOption(newer, older)).toBe('Olivia Grant');
  });

  it('tells two directory profiles by their directories, or by the address in one directory', () => {
    const google = synced('g', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE);
    expect(joinIntoOption(fromDirectory, google)).toBe('Dana Reyes (Microsoft 365)');
    expect(joinIntoOption(google, fromDirectory)).toBe('Dana Reyes (Google Workspace)');
    expect(joinIntoOption(fromDirectory, synced('t', 'Dana Reyes'))).toBe('Dana Reyes (s@northwind.test)');
  });
});

describe('fixedValuesText', () => {
  const texts = (first: JoinProfile, second: JoinProfile) =>
    fixedValuesText(
      joinValueRule(ProfileField.DISPLAY_NAME, first, second),
      joinValueRule(ProfileField.JOB_TITLE, first, second),
      [first, second],
    );

  it("says the directory's name and title stay", () => {
    expect(texts(synced('s', 'Dana Reyes', { jobTitle: 'Accountant' }), contact('h', 'D. Reyes'))).toBe(
      'Name and job title stay as in Microsoft 365: Dana Reyes, Accountant.',
    );
    expect(texts(contact('h', 'D. Reyes'), synced('s', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE))).toBe(
      'Name and job title stay as in Google Workspace: Dana Reyes, no job title.',
    );
  });

  it('is absent for two contacts: they are picked, or are the same', () => {
    expect(texts(contact('a', 'Olivia'), contact('b', 'Liv'))).toBeNull();
  });
});

describe('joinMovesText', () => {
  it('counts what comes over and leaves out a kind with nothing', () => {
    const keep = synced('s', 'Dana Reyes');
    const fold = contact('h', 'Dana Reyes');
    expect(joinMovesText(keep, fold, { ...NOTHING, phones: 1, aliases: 2, tickets: 3 })).toBe(
      'From the Dana Reyes profile added by hand: 1 phone, 2 emails and 3 tickets.',
    );
    expect(joinMovesText(fold, keep, { ...NOTHING, directoryAccounts: 1, devices: 1 })).toBe(
      'From the Dana Reyes profile in Microsoft 365: 1 account and 1 device.',
    );
    expect(joinMovesText(keep, fold, NOTHING)).toBe('From the Dana Reyes profile added by hand: nothing new.');
  });

  it('names two contacts, or "the other" of one name', () => {
    expect(
      joinMovesText(contact('a', 'Olivia Grant'), contact('b', 'Liv Grant'), { ...NOTHING, phones: 1, aliases: 1 }),
    ).toBe('From Liv Grant, Olivia Grant gets 1 phone and 1 email.');
    expect(joinMovesText(contact('a', 'Olivia Grant'), contact('b', 'Olivia Grant'), { ...NOTHING, tickets: 2 })).toBe(
      'From the other Olivia Grant profile: 2 tickets.',
    );
  });
});

describe('joinUndoText', () => {
  it('promises no way back the backend does not have', () => {
    expect(joinUndoText('Olivia Grant', contact('a', 'Olivia Grant'), contact('b', 'Liv Grant'))).toBe(
      "You can't undo this. Neither profile has a directory account to unlink.",
    );
    expect(joinUndoText('Dana Reyes', synced('s', 'Dana Reyes'), contact('h', 'Dana Reyes'))).toBe(
      "You can't fully undo this. The Microsoft 365 account can be unlinked on Dana Reyes's page and marked as a " +
        'person, but it gets a new, empty profile: phones, notes, tickets and devices stay with Dana Reyes.',
    );
    const google = synced('g', 'Dana Reyes', {}, LinkedSystem.GOOGLE_WORKSPACE);
    expect(joinUndoText('Dana Reyes', synced('s', 'Dana Reyes'), google)).toContain('A directory account can be');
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

  it('says every other block in the same form', () => {
    const named = (block: string, a: JoinProfile = first, b: JoinProfile = second) =>
      joinBlockText(block, a, b)?.replace(/^.* can't be joined/, '');
    expect(named(JoinBlock.NO_COMMON_CUSTOMER)).toBe(': they have no customer in common.');
    expect(named(JoinBlock.BOTH_HAVE_SIGN_IN)).toBe(': both can sign in, so they stay separate.');
    expect(named('NEW_BLOCK')).toBe('.');
    const printer = contact('x', 'Front Desk', { notAPerson: true });
    expect(named(JoinBlock.NOT_A_PERSON, first, printer)).toBe(': Front Desk is marked as not a person.');
    expect(named(JoinBlock.NOT_A_PERSON, first, { ...second, notAPerson: true })).toBe(
      ': one of them is marked as not a person.',
    );
    expect(named(JoinBlock.NOT_A_PERSON, printer, printer)).toBe(': both are marked as not a person.');
  });

  it('leaves out an address nobody knows', () => {
    expect(joinBlockText('NEW_BLOCK', contact('a', 'Ana', { email: null }), contact('b', 'Bo'))).toBe(
      "Ana and Bo (b@northwind.test) can't be joined.",
    );
  });
});

describe('blockedOption', () => {
  it('says whose account stands in the way, and where', () => {
    expect(blockedOption(synced('dana', 'Dana Reyes'))).toEqual({
      label: 'Dana Reyes, from Microsoft 365',
      description: 'dana@northwind.test, Microsoft 365 account at Northwind Logistics.',
    });
    expect(blockedOption(contact('h', 'Dana Reyes'))).toEqual({
      label: 'Dana Reyes, added by hand',
      description: 'h@northwind.test, no directory account at Northwind Logistics.',
    });
    expect(blockedOption(contact('h', 'Dana Reyes', { email: null })).description).toBe(
      'No directory account at Northwind Logistics.',
    );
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
