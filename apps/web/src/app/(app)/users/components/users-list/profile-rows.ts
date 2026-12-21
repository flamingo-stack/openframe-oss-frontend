import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql, readInlineData } from 'react-relay';
import type { profileRows_leftOut$key } from '@/__generated__/profileRows_leftOut.graphql';
import type { profileRows_profile$data, profileRows_profile$key } from '@/__generated__/profileRows_profile.graphql';
import { DirectoryReadability, TopAdminState } from '@/generated/schema-enums';
import { toClaimingCustomer, toCustomer } from '@/graphql/directory/customer-claim-fields';
import { toCustomerOption } from '@/graphql/directory/customer-option';
import { parseInstant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';
import { machineName } from '../../utils/primary-user-presentation';
import {
  CONTACT_TAG,
  deprovisionedSinceLabel,
  deprovisionedTag,
  LEFT_OUT_TAG,
  leftOutReasonLabel,
  mergedStatus,
  phoneTypeLabel,
} from '../../utils/profile-presentation';
import {
  lastSignInLabel,
  providerMarks,
  topAdminRole,
  userStatusTag,
  userStatusTooltip,
} from '../../utils/user-presentation';
import { deviceNames } from './device-names';
import type { UserRow } from './user-row-cells';

/**
 * One row of the profiles list (CONTRACT.md 0.12 §2, "Users list"): a person, whatever directories they are in. The
 * columns of Tenant Management's list read the person's directory accounts; Customer, Devices and Phone read the
 * profile (Devices: the devices the person is the primary user of, CONTRACT.md 0.15 t6).
 */
const profileRowFragment = graphql`
  fragment profileRows_profile on Profile @inline {
    id
    displayName
    jobTitle
    email
    deprovisionedSince
    customers {
      ...customerOption_organization
    }
    phones {
      number
      type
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
      id
      source
      signInName
      status
      statusReason
      statusDetail
      topAdmin
      lastSignInAt
      signInData
      connection {
        name
        provider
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
      displayName
      email
      signInName
      source
      status
      statusReason
      statusDetail
      topAdmin
      connection {
        name
        provider
      }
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

export function toProfileRow(ref: profileRows_profile$key): UserRow {
  const profile = readInlineData(profileRowFragment, ref);
  const accounts = profile.directoryAccounts;
  const [firstAccount] = accounts;
  const address = profile.email ?? accounts.find(account => account.signInName)?.signInName ?? null;
  const adminAccount = accounts.find(account => account.topAdmin === TopAdminState.YES);
  const [phone] = profile.phones;
  const base: UserRow = {
    id: profile.id,
    href: routes.users.details(profile.id),
    name: profile.displayName,
    // Name, title and address (CONTRACT.md 0.12 §2): the title and the address share the line under the name.
    email: [profile.jobTitle, address].filter(Boolean).join(' · ') || null,
    providers: [...new Set(accounts.map(account => account.source))].flatMap(providerMarks),
    roleTag: adminAccount ? topAdminRole(TopAdminState.YES, adminAccount.source) : null,
    customers: profile.customers.map(organization => toCustomer(toCustomerOption(organization))),
    tenant: firstAccount?.connection
      ? { name: firstAccount.connection.name, provider: firstAccount.connection.provider }
      : null,
    // F136: the devices the person is the primary user of (17tkuw6e7w4), the first shown and the rest counted.
    devices: profile.devices.map(device => machineName(device.machine)),
    licenses: [...new Map(accounts.flatMap(account => account.licenses).map(l => [l.skuId, l.name])).values()],
    phone: phone ? { number: phone.number, type: phoneTypeLabel(phone.type) } : null,
  };

  if (accounts.length === 0) {
    // A contact: no directory account, so no directory status and no sign-in.
    return { ...base, status: CONTACT_TAG, statusTooltip: null, statusNote: null };
  }
  const latest = accounts
    .map(account => account.lastSignInAt)
    .filter((at): at is NonNullable<typeof at> => at != null)
    .sort((a, b) => (parseInstant(b)?.getTime() ?? 0) - (parseInstant(a)?.getTime() ?? 0))[0];
  const signInData =
    accounts.find(account => account.signInData !== DirectoryReadability.READ)?.signInData ?? DirectoryReadability.READ;
  const lastSignIn = lastSignInLabel(latest, signInData, 'relative');

  if (profile.deprovisionedSince) {
    return {
      ...base,
      status: deprovisionedTag(),
      statusTooltip: deprovisionedSinceLabel(profile.deprovisionedSince),
      lastSignIn,
    };
  }
  const status = mergedStatus(accounts.map(account => account.status)) ?? firstAccount.status;
  const statusAccount = accounts.find(account => account.status === status) ?? firstAccount;
  const shared = accounts.every(account => account.status === status);
  return {
    ...base,
    status: userStatusTag(status),
    statusTooltip: shared
      ? userStatusTooltip(statusAccount.statusReason, statusAccount.statusDetail)
      : accounts.map(accountStatusLine).join('; '),
    lastSignIn,
  };
}

export function toLeftOutRow(ref: profileRows_leftOut$key): UserRow {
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
    providers: providerMarks(account.source),
    roleTag: topAdminRole(account.topAdmin, account.source),
    customers: account.customers.map(toClaimingCustomer),
    tenant: account.connection ? { name: account.connection.name, provider: account.connection.provider } : null,
    devices: deviceNames(account.devices),
    status: LEFT_OUT_TAG,
    // The directory's own status stays readable: Left out is OpenFrame's word, not the directory's.
    statusTooltip: [`In the directory: ${directoryStatus}`, statusDetail].filter(Boolean).join('. '),
    statusNote: leftOutReasonLabel(reason),
    licenses: account.licenses.map(license => license.name),
    phone: null,
    directoryAccountId: account.id,
  };
}
