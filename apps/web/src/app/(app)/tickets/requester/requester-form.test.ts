/**
 * The Requester field and the ticket's Customer (17tkuw6e7w3; 17tkuw64b10 A7, A8): a requester stays only while they
 * are at the ticket's customer, a person at one customer brings it to a ticket with none, New Ticket for this person
 * starts with the person, and Edit Ticket with the ticket's own requester.
 */
import { describe, expect, it } from 'vitest';
import {
  customerOfPickedPerson,
  isPersonAt,
  requesterAfterCustomerChange,
  requesterOfPrefill,
  savedRequester,
} from './requester-form';
import type { PersonOption } from './requester-form';

const NORTHWIND = { organizationId: 'org-nw', name: 'Northwind Logistics' };
const CALDERON = { organizationId: 'org-ca', name: 'Calderon Orthodontics' };
const PRIYA: PersonOption = { value: 'person-1', label: 'Priya Raman', customers: [NORTHWIND] };
const SAM: PersonOption = { value: 'person-2', label: 'Sam Okafor', customers: [NORTHWIND, CALDERON] };

describe('isPersonAt', () => {
  it('is true only at one of the person’s customers', () => {
    expect(isPersonAt(PRIYA, 'org-nw')).toBe(true);
    expect(isPersonAt(PRIYA, 'org-ca')).toBe(false);
    expect(isPersonAt(PRIYA, null)).toBe(false);
  });
});

describe('requesterAfterCustomerChange', () => {
  it('keeps the requester at the new customer', () => {
    expect(requesterAfterCustomerChange(SAM, 'org-ca')).toBe(SAM);
  });

  it('clears a requester who is not at the new customer (the backend would refuse them)', () => {
    expect(requesterAfterCustomerChange(PRIYA, 'org-ca')).toBeNull();
  });

  it('keeps anyone on a ticket with no customer', () => {
    expect(requesterAfterCustomerChange(PRIYA, null)).toBe(PRIYA);
  });
});

describe('customerOfPickedPerson', () => {
  it('brings the customer of a person at exactly one to a ticket with none', () => {
    expect(customerOfPickedPerson(PRIYA, null)).toEqual(NORTHWIND);
  });

  it('brings none for a person at several customers, or to a ticket that has one', () => {
    expect(customerOfPickedPerson(SAM, null)).toBeNull();
    expect(customerOfPickedPerson(PRIYA, 'org-nw')).toBeNull();
    expect(customerOfPickedPerson(null, null)).toBeNull();
  });
});

describe('requesterOfPrefill', () => {
  it('starts New Ticket for this person with the person, at the customer it was given', () => {
    expect(
      requesterOfPrefill({
        requesterId: 'person-1',
        requesterName: 'Priya Raman',
        organizationId: 'org-nw',
        organizationName: 'Northwind Logistics',
      }),
    ).toEqual(PRIYA);
  });

  it('starts with nobody when no person was given', () => {
    expect(requesterOfPrefill({ organizationId: 'org-nw' })).toBeNull();
    expect(requesterOfPrefill(undefined)).toBeNull();
  });
});

describe('savedRequester', () => {
  const person = { profileId: 'person-1', displayName: 'Priya Raman', jobTitle: null, email: null, phones: [] };

  it('is the person the ticket has, by the id a new choice is compared with', () => {
    expect(savedRequester(person)).toEqual({ value: 'person-1', label: 'Priya Raman', customers: [] });
  });

  it('keeps a removed contact’s stored name, and is nobody for a ticket with none', () => {
    expect(savedRequester({ ...person, profileId: null })?.label).toBe('Priya Raman');
    expect(savedRequester(null)).toBeNull();
  });
});
