import type { JoinMoves } from './join-texts';

/**
 * The people of the join tests and a server that answers for them as the contract says (CONTRACT.md 0.12 §1
 * `joinPreview`, `joinProfiles`): no test of a screen that opens Join Profiles writes the preview by hand.
 */

export interface FakePerson {
  id: string;
  displayName: string;
  jobTitle: string | null;
  email: string | null;
  createdBy: string;
  createdAt: string;
  notAPerson: boolean;
  editableFields: string[];
  linkedAccounts: { id: string; system: string; state: string }[];
  phones: { number: string; type: string }[];
  customers: { organizationId: string; name: string }[];
}

export const NORTHWIND = { organizationId: 'org-1', name: 'Northwind Logistics' };

/** A contact: added by hand, no directory account, every field open. */
export function contact(id: string, displayName: string, fields: Partial<FakePerson> = {}): FakePerson {
  return {
    id,
    displayName,
    jobTitle: null,
    email: `${id}@northwind.test`,
    createdBy: 'HAND',
    createdAt: '2026-12-02T10:00:00Z',
    notAPerson: false,
    editableFields: ['DISPLAY_NAME', 'JOB_TITLE', 'EMAIL', 'PHONES', 'ALIASES', 'NOTES'],
    linkedAccounts: [],
    phones: [],
    customers: [NORTHWIND],
    ...fields,
  };
}

/** A person the directory made, with one live account in it: the name and the title are the directory's. */
export function synced(
  id: string,
  displayName: string,
  fields: Partial<FakePerson> = {},
  system = 'MICROSOFT_365',
): FakePerson {
  return contact(id, displayName, {
    createdBy: 'SYNC',
    createdAt: '2026-09-02T10:00:00Z',
    editableFields: ['PHONES', 'ALIASES', 'NOTES'],
    linkedAccounts: [{ id: `account-${id}`, system, state: 'ACTIVE' }],
    ...fields,
  });
}

export const profileNode = (person: FakePerson) => ({
  __typename: 'Profile',
  ...person,
  linkedAccounts: person.linkedAccounts.map(account => ({ __typename: 'LinkedAccount', ...account })),
  customers: person.customers.map(customer => ({
    __typename: 'Organization',
    id: customer.organizationId,
    ...customer,
  })),
});

const NOTHING: JoinMoves = { directoryAccounts: 0, phones: 0, aliases: 0, devices: 0, tickets: 0 };

export class JoinServer {
  people: Record<string, FakePerson> = {};
  suggestedKeepId: string | null = null;
  blockedBy: string | null = null;
  /** What moves off a profile when it folds, by its id. */
  moves: Record<string, Partial<JoinMoves>> = {};
  /** The next answers of `joinProfiles` that refuse; an empty list lets the join land. */
  refusals: { code: string; message: string }[][] = [];
  /** The code the preview is refused with, or null. */
  previewError: string | null = null;

  add(...people: FakePerson[]): void {
    for (const person of people) this.people[person.id] = person;
  }

  private preview(keepId: string, foldId: string) {
    return {
      keep: profileNode(this.people[keepId]),
      fold: profileNode(this.people[foldId]),
      suggestedKeepId: this.suggestedKeepId,
      blockedBy: this.blockedBy,
      moves: { ...NOTHING, ...this.moves[foldId] },
    };
  }

  /** The answer of an operation of the modal, or null for one that is another screen's. */
  answer(name: string, variables: Record<string, unknown>): Record<string, unknown> | null {
    if (name === 'joinProfilesModalQuery') {
      if (this.previewError) {
        return { data: null, errors: [{ message: 'Refused', extensions: { code: this.previewError } }] };
      }
      const { firstId, secondId } = variables as { firstId: string; secondId: string };
      return { data: { intoFirst: this.preview(firstId, secondId), intoSecond: this.preview(secondId, firstId) } };
    }
    if (name === 'useJoinProfilesMutation') {
      const { keepId, foldId } = variables.input as { keepId: string; foldId: string };
      const userErrors = this.refusals.shift() ?? [];
      const landed = userErrors.length === 0;
      return {
        data: {
          joinProfiles: {
            profile: landed ? profileNode(this.people[keepId]) : null,
            foldedId: landed ? foldId : null,
            userErrors: userErrors.map(error => ({ __typename: 'UserError', ...error })),
          },
        },
      };
    }
    return null;
  }
}
