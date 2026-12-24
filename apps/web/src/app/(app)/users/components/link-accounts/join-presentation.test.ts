/**
 * The rules of joining two profiles (17tkuw6e7w1, 17tkuw6hqk3): reasons and likelihood, the search's two characters,
 * which profile stays, how the name and the title come out, what a refusal means, and the note of a join.
 */

import { describe, expect, it } from 'vitest';
import {
  AccessChangeAction,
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
  joinRefusal,
  type JoinSideProfile,
  joinSide,
  joinValueRule,
  keptProfileId,
  latestJoin,
  likelihoodTag,
  matchReasonsText,
  profileOriginLabel,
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
    expect(likelihoodTag(MatchLikelihood.LIKELY)?.label).toBe('Likely');
    expect(likelihoodTag(MatchLikelihood.POSSIBLE)?.label).toBe('Possible');
    expect(likelihoodTag(null)).toBeNull();
  });

  it('names every reason, in the order the API gives them', () => {
    expect(matchReasonsText([MatchHint.SURNAME, MatchHint.FIRST_NAME_SHORT_FORM, MatchHint.PHONE])).toBe(
      'Same surname, same first name or a short form of it, same phone',
    );
    expect(matchReasonsText([MatchHint.ADDRESS_LOCAL_PART, MatchHint.ALIAS])).toBe(
      'Same address before the @, same address or alias',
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
  const pair = { firstId: 'p-page', secondId: 'p-other' };

  it('pre-selects the suggested profile', () => {
    expect(keptProfileId(pair, null, 'p-other')).toBe('p-other');
    expect(keptProfileId(pair, null, 'p-page')).toBe('p-page');
  });

  it('lets the technician pick the other one', () => {
    expect(keptProfileId(pair, 'p-page', 'p-other')).toBe('p-page');
  });

  it('keeps the first one when there is no usable suggestion', () => {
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

describe('a refused join (FE question #16)', () => {
  it('is a pair that is gone when one of the two was joined or removed meanwhile', () => {
    for (const code of ['PROFILE_FOLDED', 'PROFILE_NOT_FOUND', 'JOIN_SAME_PROFILE']) {
      expect(joinRefusal([{ code, message: 'Whatever the API says.' }])).toEqual({ kind: 'gone' });
    }
  });

  it('says to try again when one of them changed during the join', () => {
    expect(joinRefusal([{ code: 'JOIN_CHANGED_MEANWHILE', message: 'Changed.' }])).toEqual({
      kind: 'refused',
      message: 'One of them changed while joining. Nothing was saved. Try again.',
    });
  });

  it("shows any other refusal in the API's words, one message once, and says nothing was saved without any", () => {
    const error = { code: 'JOIN_SAME_DIRECTORY', message: 'Each has an account in the same directory.' };
    expect(joinRefusal([error, error])).toEqual({ kind: 'refused', message: error.message });
    const silent = { kind: 'refused', message: 'Nothing was saved. Try again.' };
    expect(joinRefusal([{ code: 'SOMETHING_NEW', message: ' ' }])).toEqual(silent);
    expect(joinRefusal([])).toEqual(silent);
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
