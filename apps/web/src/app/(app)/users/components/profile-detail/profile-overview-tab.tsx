'use client';

import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  profileOverviewTab_profile$data,
  profileOverviewTab_profile$key,
} from '@/__generated__/profileOverviewTab_profile.graphql';
import { CustomerInfoCell } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { ClientAccountState } from '@/generated/schema-enums';
import { toCustomerOption } from '@/graphql/directory/customer-option';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { getFullImageUrl } from '@/lib/image-url';
import { routes } from '@/lib/routes';
import { isAddedByHand, phoneTypeLabel } from '../../utils/profile-presentation';
import { DETAIL_CARD_CLASSES, DetailCell, RowDivider } from '../user-detail/detail-card';
import { UserTabHeading } from '../user-detail/user-tab-heading';
import { ProfileJoinNote } from './profile-join-note';

/**
 * The Overview of a person (CONTRACT.md 0.12 §2, "User page"): what the profile holds, whatever directories the person
 * is in. A row whose value is empty is left out.
 *
 * TODO(FE question #11, design): what At a glance keeps in phase 1, without account state, apps, last sign-in and the
 * onboarding run. No frame exists; these are the contract's rows in the user page's card.
 */
const profileOverviewTabFragment = graphql`
  fragment profileOverviewTab_profile on Profile {
    id
    email
    aliases
    otherNames
    jobTitle
    notes
    accountState
    deprovisionedSince
    phones {
      number
      type
      source
    }
    customers {
      ...customerOption_organization
    }
  }
`;

/** "added by hand": a value typed in OpenFrame, not copied from a directory (CONTRACT.md 0.12 §2). */
function AddedByHand() {
  return <Tag label="Added by hand" variant="grey" />;
}

type Phone = profileOverviewTab_profile$data['phones'][number];

function PhonesValue({ phones }: { phones: readonly Phone[] }) {
  return (
    <span className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
      {phones.map(phone => (
        <span
          key={`${phone.number}:${phone.type}`}
          className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]"
        >
          <span className="truncate">{`${phone.number} · ${phoneTypeLabel(phone.type)}`}</span>
          {isAddedByHand(phone.source) && <AddedByHand />}
        </span>
      ))}
    </span>
  );
}

type Customer = ReturnType<typeof toCustomerOption>;

/** The person's customers: the ones the directory rules give, in rule order, then the ones set by hand. */
function CustomersValue({ customers }: { customers: readonly Customer[] }) {
  if (customers.length === 1) {
    const [customer] = customers;
    return (
      <CustomerInfoCell
        label="Customer"
        customer={{
          id: customer.organizationId,
          name: customer.name,
          logoUrl: getFullImageUrl(customer.image?.imageUrl, customer.image?.hash),
        }}
      />
    );
  }
  return (
    <InfoCell
      label="Customers"
      value={
        customers.length === 0
          ? null
          : customers.map(({ organizationId, name }, index) => (
              <span key={organizationId}>
                {index > 0 && ', '}
                <Link
                  href={routes.customers.details(organizationId)}
                  className="text-ods-accent underline hover:opacity-80"
                >
                  {name}
                </Link>
              </span>
            ))
      }
    />
  );
}

type Cell = { key: string; node: ReactNode };

/** The cells, one column each, with the line between two rows where the card's width ends a row. */
function Cells({ cells }: { cells: readonly Cell[] }) {
  return cells.map(({ key, node }, index) => (
    <Fragment key={key}>
      {index > 0 && index % 2 === 0 && <RowDivider at={index % 4 === 0 ? 'all' : 'narrow'} />}
      <DetailCell>{node}</DetailCell>
    </Fragment>
  ));
}

export function ProfileOverviewTab({ profile: profileKey }: { profile: profileOverviewTab_profile$key }) {
  const profile = useFragment(profileOverviewTabFragment, profileKey);
  const deprovisionedSince = profile.deprovisionedSince ? parseInstant(profile.deprovisionedSince) : null;
  const candidates: (Cell | false | '' | null | undefined)[] = [
    profile.email && { key: 'email', node: <InfoCell label="Email" value={profile.email} /> },
    profile.aliases.length > 0 && {
      key: 'aliases',
      node: <InfoCell label="Also known as" value={profile.aliases.join(', ')} />,
    },
    // F123: the names this person was known by before a join; search finds the person by them.
    profile.otherNames.length > 0 && {
      key: 'otherNames',
      node: <InfoCell label="Other known names" value={profile.otherNames.join(', ')} />,
    },
    profile.phones.length > 0 && {
      key: 'phones',
      node: <InfoCell label="Phones" value={<PhonesValue phones={profile.phones} />} />,
    },
    profile.jobTitle && { key: 'title', node: <InfoCell label="Job title" value={profile.jobTitle} /> },
    {
      key: 'customers',
      node: <CustomersValue customers={profile.customers.map(customer => toCustomerOption(customer))} />,
    },
    {
      key: 'account',
      // Phase 1 has one state, a contact: nobody signs in to OpenFrame yet (CONTRACT.md 0.12 §3).
      node: (
        <InfoCell
          label="OpenFrame account"
          value={profile.accountState === ClientAccountState.CONTACT ? 'No account' : profile.accountState}
        />
      ),
    },
    deprovisionedSince && {
      key: 'deprovisioned',
      node: <InfoCell label="Deprovisioned since" value={formatDate(deprovisionedSince)} />,
    },
    profile.notes && { key: 'notes', node: <InfoCell label="Notes" value={profile.notes} /> },
  ];
  const cells = candidates.filter((cell): cell is Cell => !!cell);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <UserTabHeading title="Overview" />
      <div className={DETAIL_CARD_CLASSES}>
        <Cells cells={cells} />
      </div>
      <ProfileJoinNote profileId={profile.id} />
    </div>
  );
}
