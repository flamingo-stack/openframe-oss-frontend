import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql, readInlineData } from 'react-relay';
import type { profileRows_leftOut$key } from '@/__generated__/profileRows_leftOut.graphql';
import type { profileRows_profile$data, profileRows_profile$key } from '@/__generated__/profileRows_profile.graphql';
import { OrgUserStatus } from '@/generated/schema-enums';
import { toClaimingCustomer } from '@/graphql/directory/customer-claim-fields';
import { routes } from '@/lib/routes';
import { machineName } from '../../utils/primary-user-presentation';
import {
  CONTACT_TAG,
  deprovisionedSinceLabel,
  LEFT_OUT_TAG,
  leftOutReasonLabel,
  linkedSystemName,
  mergedStatus,
} from '../../utils/profile-presentation';
import { userStatusTag, userStatusTooltip } from '../../utils/user-presentation';
import { deviceNames } from './device-names';
import type { ProfileListRow } from './profile-list-cells';

/**
 * One row of the profiles list (CONTRACT.md 0.12 §2, "Users list"): a person, whatever directories they are in. Status
 * and Licences read the person's directory accounts; Customer, Devices and Phone read the profile (Devices: the devices
 * the person is the primary user of, CONTRACT.md 0.15 t6).
 */
const profileRowFragment = graphql`
  fragment profileRows_profile on Profile @inline {
    id
    displayName
    email
    deprovisionedSince
    customers {
      name
    }
    phones {
      number
    }
    devices {
      machine {
        machineId
        nickname
        displayName
        hostname
      }
    }
    directoryAccounts {
      source
      signInName
      status
      statusReason
      statusDetail
      connection {
        name
      }
      licenses {
        skuId
        name
      }
    }
  }
`;

/** One Left out row (CONTRACT.md 0.12 §1, "The Left out list"): a directory account with no profile, and why. */
const leftOutRowFragment = graphql`
  fragment profileRows_leftOut on LeftOutAccount @inline {
    id
    reason
    account {
      id
      source
      displayName
      email
      signInName
      status
      statusReason
      statusDetail
      licenses {
        name
      }
      customers {
        ...customerClaimFields_claim
      }
      devices {
        ...deviceNames_devices
      }
    }
  }
`;

/** "Microsoft 365 · Contoso: Active", one per account, for a person whose accounts do not share one status. */
function accountStatusLine(account: profileRows_profile$data['directoryAccounts'][number]): string {
  const where = account.connection
    ? `${providerMark(account.source).label} · ${account.connection.name}`
    : providerMark(account.source).label;
  return `${where}: ${userStatusTag(account.status).label}`;
}

/**
 * A directory status as this list draws it (Figma "IAM" 1.1, 1.3, 1.7): Active and Provisioned are plain words, so a tag
 * marks only what needs attention, and Deprovisioned is grey here, where every row of its list has it.
 */
function listStatus(status: string): NonNullable<ProfileListRow['status']> {
  const { label, variant } = userStatusTag(status);
  if (status === OrgUserStatus.ACTIVE || status === OrgUserStatus.PROVISIONED) return { label };
  return { label, variant: status === OrgUserStatus.DEPROVISIONED ? 'grey' : variant };
}

/** The person's status over their directory accounts, and what its tooltip adds. A person with none is a contact. */
function profileStatus({
  directoryAccounts: accounts,
  deprovisionedSince,
}: profileRows_profile$data): Pick<ProfileListRow, 'status' | 'statusTooltip'> {
  const [firstAccount] = accounts;
  if (!firstAccount) return { status: { label: CONTACT_TAG.label }, statusTooltip: null };
  if (deprovisionedSince) {
    return {
      status: listStatus(OrgUserStatus.DEPROVISIONED),
      statusTooltip: deprovisionedSinceLabel(deprovisionedSince),
    };
  }
  const status = mergedStatus(accounts.map(account => account.status)) ?? firstAccount.status;
  const statusAccount = accounts.find(account => account.status === status) ?? firstAccount;
  const shared = accounts.every(account => account.status === status);
  return {
    status: listStatus(status),
    statusTooltip: shared
      ? userStatusTooltip(statusAccount.statusReason, statusAccount.statusDetail)
      : accounts.map(accountStatusLine).join('; '),
  };
}

export function toProfileRow(ref: profileRows_profile$key): ProfileListRow {
  const profile = readInlineData(profileRowFragment, ref);
  const accounts = profile.directoryAccounts;
  return {
    id: profile.id,
    href: routes.users.details(profile.id),
    name: profile.displayName,
    email: profile.email ?? accounts.find(account => account.signInName)?.signInName ?? null,
    phone: profile.phones[0]?.number ?? null,
    customers: profile.customers.map(({ name }) => ({ name, claim: null })),
    ...profileStatus(profile),
    // F136: the devices the person is the primary user of (17tkuw6e7w4), the first shown and the rest counted.
    devices: profile.devices.map(device => machineName(device.machine)),
    licenses: [...new Map(accounts.flatMap(account => account.licenses).map(l => [l.skuId, l.name])).values()],
  };
}

export function toLeftOutRow(ref: profileRows_leftOut$key): ProfileListRow {
  const { id, reason, account } = readInlineData(leftOutRowFragment, ref);
  const directoryStatus = userStatusTag(account.status).label;
  const statusDetail = userStatusTooltip(account.statusReason, account.statusDetail);
  return {
    id,
    // The account's own page: a left-out account has no profile, and the user page opens an account id as Tenant
    // Management does.
    href: routes.users.details(account.id),
    name: account.displayName,
    email: account.email ?? account.signInName ?? null,
    phone: null,
    customers: account.customers.map(toClaimingCustomer),
    status: LEFT_OUT_TAG,
    // The directory's own status stays readable: Left out is OpenFrame's word, not the directory's.
    statusTooltip: [`In ${linkedSystemName(account.source)}: ${directoryStatus}`, statusDetail]
      .filter(Boolean)
      .join('. '),
    leftOutReason: leftOutReasonLabel(reason),
    devices: deviceNames(account.devices),
    licenses: account.licenses.map(license => license.name),
    leftOutAccount: { id: account.id, system: account.source },
  };
}
