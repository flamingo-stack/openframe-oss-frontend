/**
 * The rules of the Link accounts wizard (17tkuw6e7w1): reasons and likelihood, the search's two characters, which
 * profile stays, how the name and the title come out, the blocks and refusals, what moves, and the note of a join.
 */

import { describe, expect, it } from 'vitest';
import {
  AccessChangeAction,
  JoinBlock,
  JoinSide,
  LinkedAccountState,
  LinkedSystem,
  MatchHint,
  MatchLikelihood,
  ProfileField,
  ProfileOrigin,
} from '@/generated/schema-enums';
import {
  candidateSearch,
  firstNameOf,
  joinBlockMessage,
  joinRefusalMessage,
  type JoinSideProfile,
  joinSide,
  joinValueRule,
  joinedSummary,
  keptProfileId,
  latestJoin,
  likelihoodTag,
  matchReasonsText,
  moveLines,
  profileOriginLabel,
  refusalNeedsNewPreview,
  shownProfileId,
} from './join-presentation';

const ALL_FIELDS = [
  ProfileField.DISPLAY_NAME,
  ProfileField.JOB_TITLE,
  ProfileField.EMAIL,
  ProfileField.PHONES,
  ProfileField.ALIASES,
  ProfileField.NOTES,
];
const LOCKED_FIELDS = [ProfileField.PHONES, ProfileField.ALIASES, ProfileField.NOTES];

const contact = (id: string, displayName: string, jobTitle: string | null = null): JoinSideProfile => ({
  id,
  displayName,
  jobTitle,
  editableFields: ALL_FIELDS,
  linkedAccounts: [],
});
const synced = (id: string, displayName: string, jobTitle: string | null, system: string): JoinSideProfile => ({
  id,
  displayName,
  jobTitle,
  editableFields: LOCKED_FIELDS,
  linkedAccounts: [{ system, state: LinkedAccountState.ACTIVE }],
});

describe('candidates (F44, F135)', () => {
  it('says Likely or Possible, and nothing for a search result with no reason', () => {
    expect(likelihoodTag(MatchLikelihood.LIKELY)?.label).toBe('Likely the same person');
    expect(likelihoodTag(MatchLikelihood.POSSIBLE)?.label).toBe('Possibly the same person');
    expect(likelihoodTag(null)).toBeNull();
  });

  it('names every reason, in the order the API gives them', () => {
    expect(matchReasonsText([MatchHint.SURNAME, MatchHint.FIRST_NAME_SHORT_FORM, MatchHint.PHONE])).toBe(
      'Same surname · Same first name or a short form of it · Same phone number',
    );
    expect(matchReasonsText([MatchHint.ADDRESS_LOCAL_PART, MatchHint.ALIAS])).toBe(
      'Same address before the @ · Same address or alias',
    );
    expect(matchReasonsText([])).toBe('');
  });

  it('says where each profile came from', () => {
    expect(profileOriginLabel(ProfileOrigin.SYNC)).toBe('Synced from the directory');
    expect(profileOriginLabel(ProfileOrigin.HAND)).toBe('Added by hand');
    expect(profileOriginLabel(ProfileOrigin.MIGRATION)).toBe('Moved from the customer record');
    expect(profileOriginLabel(ProfileOrigin.TECHNICIAN_DECISION)).toBe('Made from a Left out account');
  });
});

describe('"Someone else?" (F45, F124)', () => {
  it('searches from two characters, trimmed', () => {
    expect(candidateSearch('')).toBeNull();
    expect(candidateSearch(' a ')).toBeNull();
    expect(candidateSearch(' an ')).toBe('an');
    expect(candidateSearch('ana@brooks')).toBe('ana@brooks');
  });
});

describe('which profile stays (F46, D10)', () => {
  const pair = { pageId: 'p-page', otherId: 'p-other' };

  it('pre-selects the suggested profile', () => {
    expect(keptProfileId(pair, null, 'p-other')).toBe('p-other');
    expect(keptProfileId(pair, null, 'p-page')).toBe('p-page');
  });

  it('lets the technician pick the other one', () => {
    expect(keptProfileId(pair, 'p-page', 'p-other')).toBe('p-page');
  });

  it('keeps the page person when there is no usable suggestion', () => {
    expect(keptProfileId(pair, null, null)).toBe('p-page');
    expect(keptProfileId(pair, null, 'p-elsewhere')).toBe('p-page');
    expect(keptProfileId(pair, 'p-elsewhere', null)).toBe('p-page');
  });
});

describe('name and title (FE question #15, A32 to A34)', () => {
  it('is a choice when neither profile has a live directory account', () => {
    const rule = joinValueRule(ProfileField.DISPLAY_NAME, contact('k', 'Ana Brooks'), contact('f', 'Anastasia Brooks'));
    expect(rule).toEqual({
      kind: 'choice',
      options: [
        { profileId: 'k', value: 'Ana Brooks' },
        { profileId: 'f', value: 'Anastasia Brooks' },
      ],
    });
  });

  it("is the directory's value, fixed, when either profile has a live directory account", () => {
    const keep = contact('k', 'Ana Brooks', 'HR consultant');
    const fold = synced('f', 'Anastasia Brooks', 'HR Business Partner', LinkedSystem.MICROSOFT_365);
    expect(joinValueRule(ProfileField.DISPLAY_NAME, keep, fold)).toEqual({
      kind: 'fixed',
      profileId: 'f',
      value: 'Anastasia Brooks',
    });
    expect(joinValueRule(ProfileField.JOB_TITLE, keep, fold)).toEqual({
      kind: 'fixed',
      profileId: 'f',
      value: 'HR Business Partner',
    });
  });

  it('takes Microsoft 365 before Google Workspace when both are locked', () => {
    const keep = synced('k', 'Ana B', null, LinkedSystem.GOOGLE_WORKSPACE);
    const fold = synced('f', 'Anastasia Brooks', null, LinkedSystem.MICROSOFT_365);
    expect(joinValueRule(ProfileField.DISPLAY_NAME, keep, fold)).toMatchObject({ kind: 'fixed', profileId: 'f' });
  });

  it('offers nothing to pick when both hold the same value, whatever the case', () => {
    expect(joinValueRule(ProfileField.DISPLAY_NAME, contact('k', 'Ana Brooks'), contact('f', 'ana brooks'))).toEqual({
      kind: 'same',
      value: 'Ana Brooks',
    });
    expect(joinValueRule(ProfileField.JOB_TITLE, contact('k', 'A'), contact('f', 'B'))).toEqual({
      kind: 'same',
      value: null,
    });
  });

  it("sends the other profile's side only for a choice where the other one was picked", () => {
    const choice = joinValueRule(ProfileField.DISPLAY_NAME, contact('k', 'Ana'), contact('f', 'Anastasia'));
    expect(joinSide(choice, null, 'f')).toBe(JoinSide.KEPT_PROFILE);
    expect(joinSide(choice, 'k', 'f')).toBe(JoinSide.KEPT_PROFILE);
    expect(joinSide(choice, 'f', 'f')).toBe(JoinSide.OTHER_PROFILE);
    const fixed = joinValueRule(
      ProfileField.DISPLAY_NAME,
      contact('k', 'Ana'),
      synced('f', 'Anastasia', null, LinkedSystem.MICROSOFT_365),
    );
    expect(joinSide(fixed, 'f', 'f')).toBe(JoinSide.KEPT_PROFILE);
  });

  it('shows the kept value until the other one is picked, and the fixed one always', () => {
    const choice = joinValueRule(ProfileField.DISPLAY_NAME, contact('k', 'Ana'), contact('f', 'Anastasia'));
    expect(shownProfileId(choice, null, 'k')).toBe('k');
    expect(shownProfileId(choice, 'f', 'k')).toBe('f');
    // A pick made before the profile that stays changed still names one of the two.
    expect(shownProfileId(choice, 'x', 'k')).toBe('k');
    const fixed = joinValueRule(
      ProfileField.DISPLAY_NAME,
      contact('k', 'Ana'),
      synced('f', 'Anastasia', null, LinkedSystem.MICROSOFT_365),
    );
    expect(shownProfileId(fixed, 'k', 'k')).toBe('f');
  });
});

describe('blocks and refusals (FE question #16)', () => {
  it('says why Join is off for each block, and nothing for a clean preview', () => {
    expect(joinBlockMessage(null)).toBeNull();
    expect(joinBlockMessage(JoinBlock.NOT_A_PERSON)).toBe('One of them is marked Not a person.');
    expect(joinBlockMessage(JoinBlock.NO_COMMON_CUSTOMER)).toBe('These two are at different customers.');
    expect(joinBlockMessage(JoinBlock.SAME_DIRECTORY)).toBe(
      'Each has an account in the same directory. Unlink one of the two accounts, then join.',
    );
    expect(joinBlockMessage(JoinBlock.BOTH_HAVE_SIGN_IN)).toBe('Both can sign in, so they stay separate.');
    expect(joinBlockMessage('NEW_BLOCK')).toBe('These two cannot be joined.');
  });

  it("shows the backend's working message, and the contract's when it sends none", () => {
    expect(
      joinRefusalMessage([{ code: 'JOIN_SAME_DIRECTORY', message: 'Each has an account in the same directory.' }]),
    ).toBe('Each has an account in the same directory.');
    expect(joinRefusalMessage([{ code: 'JOIN_CHANGED_MEANWHILE', message: '' }])).toBe(
      'One of them changed during the join. Try again.',
    );
    expect(joinRefusalMessage([{ code: 'SOMETHING_NEW', message: ' ' }])).toBe(
      'The two profiles were not joined. Try again.',
    );
    expect(joinRefusalMessage([])).toBe('The two profiles were not joined. Try again.');
  });

  it('says one message once', () => {
    const error = { code: 'PROFILE_FOLDED', message: 'This person was joined with another. Open the other profile.' };
    expect(joinRefusalMessage([error, error])).toBe(error.message);
  });

  it('reads the preview again after a refusal that means it is out of date', () => {
    expect(refusalNeedsNewPreview([{ code: 'JOIN_CHANGED_MEANWHILE', message: '' }])).toBe(true);
    expect(refusalNeedsNewPreview([{ code: 'PROFILE_FOLDED', message: '' }])).toBe(true);
    expect(refusalNeedsNewPreview([{ code: 'JOIN_SAME_PROFILE', message: '' }])).toBe(false);
  });
});

describe('what moves (F47, A20)', () => {
  it('counts accounts, phones and addresses, 0 shown as 0, with no devices or tickets in phase 1', () => {
    expect(moveLines({ directoryAccounts: 1, phones: 0, aliases: 2 })).toEqual([
      { key: 'directoryAccounts', label: 'Directory accounts', value: '1 account moves over' },
      { key: 'phones', label: 'Phones', value: '0 numbers are added' },
      { key: 'aliases', label: 'Addresses', value: '2 addresses become aliases' },
    ]);
  });

  it('says it in the past once joined', () => {
    expect(moveLines({ directoryAccounts: 2, phones: 1, aliases: 1 }, 'done').map(line => line.value)).toEqual([
      '2 accounts moved over',
      '1 number added',
      '1 address became an alias',
    ]);
  });
});

describe('the Joined step (F125)', () => {
  it('names both profiles as they were before the join', () => {
    expect(
      joinedSummary({ foldedName: 'Anastasia Brooks', keptNameBefore: 'Ana Brooks', keptName: 'Ana Brooks' }),
    ).toEqual({
      title: 'Anastasia Brooks and Ana Brooks are one profile now',
      description: 'Recorded in Access changes with your name. Old links to Anastasia Brooks open Ana Brooks.',
    });
  });

  it("does not name one profile twice when the one that stays took the other's name", () => {
    expect(
      joinedSummary({ foldedName: 'Joanna Joincheck', keptNameBefore: 'Joan Joincheck', keptName: 'Joanna Joincheck' }),
    ).toEqual({
      title: 'Joanna Joincheck and Joan Joincheck are one profile now',
      description:
        'Recorded in Access changes with your name. Old links to the profile that moved open Joanna Joincheck.',
    });
  });

  it('speaks of one person when both profiles had the same name', () => {
    expect(
      joinedSummary({ foldedName: 'Ana Brooks', keptNameBefore: 'ana brooks', keptName: 'ana brooks' }).title,
    ).toBe('The two profiles of ana brooks are one now');
  });
});

describe('the note of a join (F137)', () => {
  const row = (action: string, foldedName: string | null, at = '2026-12-16T10:00:00Z') => ({
    action,
    at,
    actor: { firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' },
    details: foldedName ? [{ key: 'foldedName', value: foldedName }] : [],
  });

  it('is the newest PROFILES_JOINED row', () => {
    expect(
      latestJoin([
        row(AccessChangeAction.PROFILE_UPDATED, null),
        row(AccessChangeAction.PROFILES_JOINED, 'Anastasia Brooks', '2026-12-16T10:00:00Z'),
        row(AccessChangeAction.PROFILES_JOINED, 'A. Brooks', '2026-12-01T10:00:00Z'),
      ]),
    ).toEqual({ foldedName: 'Anastasia Brooks', at: '2026-12-16T10:00:00Z', actorName: 'Kai Novak' });
  });

  it('is absent when the person was never joined', () => {
    expect(latestJoin([row(AccessChangeAction.CONTACT_ADDED, null)])).toBeNull();
  });

  it('names the actor by address when the name is unknown, and nobody for no actor', () => {
    expect(
      latestJoin([{ ...row(AccessChangeAction.PROFILES_JOINED, null), actor: { email: 'kai@msp.test' } }]),
    ).toEqual({ foldedName: 'another profile', at: '2026-12-16T10:00:00Z', actorName: 'kai@msp.test' });
    expect(latestJoin([{ ...row(AccessChangeAction.PROFILES_JOINED, 'Ana'), actor: null }])?.actorName).toBeNull();
  });
});

describe('firstNameOf', () => {
  it('prefers the stored first name, else the first word of the shown name', () => {
    expect(firstNameOf({ firstName: 'Ana', displayName: 'Ana Brooks' })).toBe('Ana');
    expect(firstNameOf({ firstName: null, displayName: '  Misha  Nosan ' })).toBe('Misha');
    expect(firstNameOf({ displayName: 'Cher' })).toBe('Cher');
  });
});
